import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import {
  extractRequestMeta,
  withProtectedRoute,
  writeAuditLog,
} from "@/lib/auth";
import {
  DEFAULT_CLOUD_DELAY_MS,
  DEFAULT_QR_DELAY_MS,
  decodeBulkMeta,
  dispatchBulkMessage,
  encodeBulkMeta,
  resolveBulkRecipientsForUser,
  validateWhatsAppMediaUrl,
} from "@/lib/bulk-messaging";
import { apiError, apiOk } from "@/lib/security";
import { campaignSendSchema } from "@/lib/validation";
import { getOrCreateWallet, getWhatsAppMessageRateCents } from "@/lib/wallet";

export const runtime = "nodejs";
export const maxDuration = 60;

type RouteParams = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const data = campaignSendSchema.parse(await request.json());

    const campaign = await prisma.campaign.findFirst({
      where: { id, userId: user.id },
      include: {
        bulkMessages: {
          orderBy: { createdAt: "desc" },
          take: 10,
        },
      },
    });
    if (!campaign) return apiError("Campaign not found.", 404);
    if (campaign.channel !== "WHATSAPP") {
      return apiError(
        "Direct WhatsApp campaign send is for WhatsApp campaigns. Use Bulk Messaging for SMS/Email.",
        400
      );
    }

    const templateRec =
      campaign.bulkMessages.find((bm) => {
        const m = decodeBulkMeta(bm.audienceFilter);
        return m.isTemplateRecord || Boolean(m.templateName);
      }) ?? null;
    const tplMeta = templateRec ? decodeBulkMeta(templateRec.audienceFilter) : null;

    // Enforce Meta approval strictly when sending over Official WhatsApp Cloud API
    if (data.channelMode === "CLOUD_API") {
      const approvalStatus = tplMeta?.metaTemplateStatus?.toUpperCase() || "NOT_SUBMITTED";
      if (approvalStatus !== "APPROVED") {
        return apiError(
          `Cannot send via Official WhatsApp Cloud API while template status is "${approvalStatus}". Submit to Meta and wait for APPROVED status, or switch channel to a linked QR phone.`,
          409
        );
      }
      const waConn = await prisma.integrationConnection.findUnique({
        where: {
          userId_provider: { userId: user.id, provider: "WHATSAPP_CLOUD" },
        },
        select: { status: true },
      });
      if (!waConn || waConn.status !== "CONNECTED") {
        return apiError(
          "WhatsApp Cloud API is not connected. Connect it under Integrations first.",
          409
        );
      }
    } else {
      // QR_DEVICE ownership verification
      const ownedDevice = data.deviceSessionId
        ? await prisma.whatsAppLinkSession.findFirst({
            where: {
              id: data.deviceSessionId,
              userId: user.id,
              status: "CONNECTED",
              revokedAt: null,
            },
            select: { id: true },
          })
        : await prisma.whatsAppLinkSession.findFirst({
            where: {
              userId: user.id,
              status: "CONNECTED",
              revokedAt: null,
            },
            orderBy: [{ connectedAt: "desc" }, { createdAt: "desc" }],
            select: { id: true },
          });
      if (!ownedDevice) {
        return apiError(
          "No connected WhatsApp QR phone found. Link a device under Automation → Connect WhatsApp.",
          409
        );
      }
    }

    // Map recipientSource (NUMBERS | CRM | GROUPS) -> resolveBulkRecipientsForUser
    let audienceFilter:
      | "ALL_LEADS"
      | "NEW_LEADS"
      | "CONTACTED_LEADS"
      | "QUALIFIED_LEADS"
      | "PROPOSAL_LEADS"
      | "WON_LEADS"
      | "TAG_FILTER"
      | "SELECTED_LEADS"
      | "CUSTOM_LIST" = "ALL_LEADS";

    if (data.recipientSource === "NUMBERS") {
      audienceFilter = "CUSTOM_LIST";
    } else if (data.recipientSource === "CRM") {
      audienceFilter = data.crmMode === "SELECTED" ? "SELECTED_LEADS" : "ALL_LEADS";
    } else {
      audienceFilter = data.groupFilter;
    }

    const resolved = await resolveBulkRecipientsForUser({
      userId: user.id,
      channel: "WHATSAPP",
      audienceFilter,
      tags: data.tags,
      leadIds: data.leadIds,
      customContactsText:
        data.recipientSource === "NUMBERS" ? data.numbersText : null,
      skipDuplicates: data.skipDuplicates,
    });

    if (resolved.recipients.length === 0) {
      return apiError(
        "No valid WhatsApp phone numbers found. Include country code (e.g. +919876543210).",
        400
      );
    }

    // Pre-check wallet balance strictly for Official WhatsApp Cloud API sends
    const category =
      tplMeta?.messageCategory === "UTILITY" ||
      campaign.type === "UTILITY" ||
      campaign.type === "TRANSACTIONAL"
        ? "UTILITY"
        : "MARKETING";
    const unitRateCents =
      data.channelMode === "CLOUD_API"
        ? getWhatsAppMessageRateCents(user.currency, category)
        : 0;
    const estimatedCostCents = resolved.recipients.length * unitRateCents;

    if (data.channelMode === "CLOUD_API" && estimatedCostCents > 0) {
      const wallet = await getOrCreateWallet(user.id, user.currency);
      if (wallet.balanceCents < estimatedCostCents) {
        return apiOk(
          {
            error: "Insufficient wallet balance to send this campaign.",
            code: "INSUFFICIENT_WALLET",
            currency: wallet.currency,
            availableCents: wallet.balanceCents,
            requiredCents: estimatedCostCents,
            shortageCents: estimatedCostCents - wallet.balanceCents,
            ratePerMessageCents: unitRateCents,
            recipientCount: resolved.recipients.length,
          },
          402
        );
      }
    }

    let scheduledAtDate: Date | null = null;
    if (data.sendMode === "SCHEDULE") {
      if (!data.scheduledAt) {
        return apiError("Choose a schedule date and time.", 400);
      }
      scheduledAtDate = new Date(data.scheduledAt);
      if (!Number.isFinite(scheduledAtDate.getTime()) || scheduledAtDate.getTime() <= Date.now() - 60_000) {
        return apiError("Schedule time must be in the future.", 400);
      }
    }

    const headerImageUrl =
      validateWhatsAppMediaUrl(data.headerImageUrl) ||
      validateWhatsAppMediaUrl(tplMeta?.mediaUrl) ||
      validateWhatsAppMediaUrl(campaign.mediaUrl);

    const effectiveDelayMs =
      typeof data.delayMs === "number"
        ? data.delayMs
        : data.channelMode === "QR_DEVICE"
          ? DEFAULT_QR_DELAY_MS
          : DEFAULT_CLOUD_DELAY_MS;

    const sendRunMeta = encodeBulkMeta({
      filter: audienceFilter,
      messageCategory: category,
      footerText: campaign.footerText ?? tplMeta?.footerText ?? null,
      links: tplMeta?.links ?? [],
      tags: data.tags,
      leadIds: data.leadIds,
      customContactsText:
        data.recipientSource === "NUMBERS" ? data.numbersText ?? null : null,
      providerMode: data.channelMode,
      deviceSessionId:
        data.channelMode === "QR_DEVICE" ? data.deviceSessionId ?? null : null,
      templateName:
        data.channelMode === "CLOUD_API" ? tplMeta?.templateName ?? null : null,
      templateLanguage:
        data.channelMode === "CLOUD_API" ? tplMeta?.templateLanguage || "en_US" : null,
      templateParams:
        data.templateParams.length > 0
          ? data.templateParams
          : tplMeta?.templateParams ?? [],
      templateHeaderHasImage: Boolean(
        (tplMeta?.templateHeaderHasImage || headerImageUrl) &&
          data.channelMode === "CLOUD_API" &&
          headerImageUrl
      ),
      mediaUrl: headerImageUrl,
      delayMs: effectiveDelayMs,
      skipDuplicates: data.skipDuplicates,
      invalidCount: resolved.invalidCount,
      duplicateCount: resolved.duplicateCount,
      isTemplateRecord: false,
      metaTemplateId: tplMeta?.metaTemplateId ?? null,
      metaTemplateStatus: tplMeta?.metaTemplateStatus ?? null,
      chargedUnitRateCents: unitRateCents,
      totalChargedCents: 0,
      recipients: resolved.recipients,
    });

    const createdRun = await prisma.bulkMessage.create({
      data: {
        userId: user.id,
        campaignId: campaign.id,
        title: campaign.name,
        channel: "WHATSAPP",
        body: campaign.description || templateRec?.body || campaign.name,
        audienceFilter: sendRunMeta,
        recipientCount: resolved.recipients.length,
        deliveredCount: 0,
        failedCount: 0,
        status: data.sendMode === "SCHEDULE" ? "SCHEDULED" : "DRAFT",
        scheduledAt: scheduledAtDate,
      },
      select: { id: true, status: true, recipientCount: true },
    });

    if (data.sendMode === "SCHEDULE") {
      await prisma.campaign.update({
        where: { id: campaign.id },
        data: { status: "SCHEDULED", scheduledAt: scheduledAtDate },
      });
      return apiOk({
        sendRun: createdRun,
        scheduledAt: scheduledAtDate?.toISOString() ?? null,
        estimatedCostCents,
        ratePerMessageCents: unitRateCents,
      }, 201);
    }

    const dispatch = await dispatchBulkMessage(createdRun.id, user.id, {
      requireWalletBalance: data.channelMode === "CLOUD_API",
    });

    if (dispatch.status === "INSUFFICIENT_BALANCE") {
      return apiOk(
        {
          error: dispatch.lastError || "Insufficient wallet balance.",
          code: "INSUFFICIENT_WALLET",
          requiredCents: estimatedCostCents,
        },
        402
      );
    }

    const reqMeta = extractRequestMeta(request);
    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: "CAMPAIGN_SEND_DISPATCHED",
      entityType: "Campaign",
      entityId: campaign.id,
      ipAddress: reqMeta.ipAddress,
      userAgent: reqMeta.userAgent,
      metadata: {
        channelMode: data.channelMode,
        recipientSource: data.recipientSource,
        recipientCount: resolved.recipients.length,
        deliveredCount: dispatch.deliveredCount,
        failedCount: dispatch.failedCount,
        billedCents: dispatch.billedCents ?? 0,
      },
    });

    const refreshedCampaign = await prisma.campaign.findUnique({
      where: { id: campaign.id },
    });
    const refreshedWallet = await getOrCreateWallet(user.id, user.currency);

    return apiOk(
      {
        campaign: refreshedCampaign ?? campaign,
        sendRunId: createdRun.id,
        dispatch,
        walletBalanceCents: refreshedWallet.balanceCents,
        ratePerMessageCents: unitRateCents,
      },
      dispatch.status === "FAILED" ? 200 : 201
    );
  });
}
