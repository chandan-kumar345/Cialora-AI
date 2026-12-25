import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import {
  extractRequestMeta,
  withProtectedRoute,
  writeAuditLog,
} from "@/lib/auth";
import {
  DEFAULT_CLOUD_DELAY_MS,
  DEFAULT_GENERIC_DELAY_MS,
  DEFAULT_QR_DELAY_MS,
  dispatchBulkMessage,
  encodeBulkMeta,
  resolveBulkRecipientsForUser,
  validateWhatsAppMediaUrl,
} from "@/lib/bulk-messaging";
import { apiError, apiOk, isSafeHttpUrl } from "@/lib/security";
import { campaignLaunchSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 60;

const MESSAGING_CHANNELS = new Set(["WHATSAPP", "SMS", "EMAIL"]);
const SOCIAL_CHANNELS = new Set(["INSTAGRAM", "FACEBOOK", "LINKEDIN"]);
const AD_CHANNELS = new Set(["META_ADS", "GOOGLE_ADS"]);

const TYPE_TO_AD_OBJECTIVE: Record<string, "CONVERSIONS" | "TRAFFIC" | "LEAD_GENERATION" | "BRAND_AWARENESS"> = {
  MARKETING: "CONVERSIONS",
  PROMOTIONAL: "CONVERSIONS",
  AWARENESS: "BRAND_AWARENESS",
  UTILITY: "TRAFFIC",
  TRANSACTIONAL: "LEAD_GENERATION",
};

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const body = await request.json();
    const data = campaignLaunchSchema.parse(body);

    const isMessaging = MESSAGING_CHANNELS.has(data.channel);
    const isSocial = SOCIAL_CHANNELS.has(data.channel);
    const isAd = AD_CHANNELS.has(data.channel);
    const now = new Date();

    let existingCampaign: { id: string; startedAt: Date | null; completedAt: Date | null } | null =
      null;
    if (data.campaignId) {
      existingCampaign = await prisma.campaign.findFirst({
        where: { id: data.campaignId, userId: user.id },
        select: { id: true, startedAt: true, completedAt: true },
      });
      if (!existingCampaign) {
        return apiError("Campaign not found.", 404);
      }
    }

    if (data.mode === "SCHEDULE") {
      if (!data.scheduledAt) {
        return apiError("Choose a schedule date and time before scheduling.", 400);
      }
      const schedTime = new Date(data.scheduledAt).getTime();
      if (!Number.isFinite(schedTime) || schedTime <= Date.now() - 60_000) {
        return apiError("Scheduled time must be in the future.", 400);
      }
    }

    if (isMessaging && (data.mode === "SEND_NOW" || data.mode === "SCHEDULE")) {
      const usingTemplate = data.channel === "WHATSAPP" && Boolean(data.templateName);
      if (!usingTemplate && data.description.trim().length < 2) {
        return apiError(
          "Write your message copy (or select a WhatsApp template) before launching.",
          400
        );
      }
      if (data.channel === "EMAIL" && !data.subject?.trim()) {
        return apiError("Email subject line is required before launching.", 400);
      }
    }

    if (data.channel === "WHATSAPP" && data.deviceSessionId && data.providerMode === "QR_DEVICE") {
      const ownedDevice = await prisma.whatsAppLinkSession.findFirst({
        where: { id: data.deviceSessionId, userId: user.id, revokedAt: null },
        select: { id: true },
      });
      if (!ownedDevice) {
        return apiError("Selected WhatsApp linked device was not found.", 404);
      }
    }

    // Resolve recipients for messaging channels
    let resolvedRecipients: Awaited<ReturnType<typeof resolveBulkRecipientsForUser>> | null = null;
    if (isMessaging) {
      resolvedRecipients = await resolveBulkRecipientsForUser({
        userId: user.id,
        channel: data.channel as "WHATSAPP" | "SMS" | "EMAIL",
        audienceFilter: data.audienceFilter,
        tags: data.tags,
        leadIds: data.leadIds,
        customContactsText: data.customContactsText,
        skipDuplicates: data.skipDuplicates,
      });

      if (
        (data.mode === "SEND_NOW" || data.mode === "SCHEDULE") &&
        resolvedRecipients.recipients.length === 0
      ) {
        const hint =
          data.channel === "EMAIL"
            ? "No valid email recipients found for this audience. Add leads with emails or paste a CSV list."
            : "No valid phone recipients found for this audience (include country code, e.g. +919876543210).";
        return apiError(hint, 400);
      }
    }

    const scheduledAtDate =
      data.mode === "SCHEDULE" && data.scheduledAt
        ? new Date(data.scheduledAt)
        : null;

    const targetCampaignStatus =
      data.mode === "DRAFT"
        ? "DRAFT"
        : data.mode === "SCHEDULE"
          ? "SCHEDULED"
          : "ACTIVE";

    const actionsPayload =
      data.actions && data.actions.length > 0 ? data.actions : [];

    // Safe HTTPS links extracted from actions for BulkMessage delivery
    const bulkLinks = actionsPayload
      .filter((a) => a.type === "VISIT_WEBSITE" && a.url && /^https:\/\//i.test(a.url))
      .map((a) => ({ label: a.label.slice(0, 25), url: a.url! }))
      .slice(0, 3);

    // Media URL compatibility: Campaign stores data URLs or HTTPS; BulkMessage only accepts HTTPS
    const safeBroadcastMediaUrl =
      data.mediaType === "IMAGE" ? validateWhatsAppMediaUrl(data.mediaUrl) : null;

    const defaultDelay =
      data.channel === "WHATSAPP"
        ? data.providerMode === "QR_DEVICE"
          ? DEFAULT_QR_DELAY_MS
          : DEFAULT_CLOUD_DELAY_MS
        : DEFAULT_GENERIC_DELAY_MS;
    const delayMs =
      typeof data.delayMs === "number" ? data.delayMs : defaultDelay;

    const safeBodyForBroadcast =
      data.description.trim() ||
      (data.templateName ? `Template: ${data.templateName}` : data.name);

    const txResult = await prisma.$transaction(async (tx) => {
      const campaignData = {
        name: data.name,
        description: data.description.trim() || null,
        channel: data.channel,
        type: data.type,
        status: targetCampaignStatus,
        mediaType: data.mediaType,
        mediaUrl: data.mediaType === "IMAGE" ? (data.mediaUrl ?? null) : null,
        footerText: data.footerText ?? null,
        actionsJson:
          actionsPayload.length > 0 ? JSON.stringify(actionsPayload) : null,
        budgetCents: data.budgetCents,
        scheduledAt: scheduledAtDate,
        startedAt:
          targetCampaignStatus === "ACTIVE"
            ? (existingCampaign?.startedAt ?? now)
            : existingCampaign?.startedAt ?? null,
      };

      const campaign = existingCampaign
        ? await tx.campaign.update({
            where: { id: existingCampaign.id },
            data: campaignData,
          })
        : await tx.campaign.create({
            data: {
              userId: user.id,
              ...campaignData,
            },
          });

      let broadcastRecord: {
        id: string;
        status: string;
        recipientCount: number;
        deliveredCount: number;
        failedCount: number;
      } | null = null;

      if (isMessaging) {
        const metaJson = encodeBulkMeta({
          filter: data.audienceFilter,
          messageCategory: data.messageCategory,
          footerText: data.footerText?.trim() || null,
          links: bulkLinks,
          tags: data.tags,
          leadIds: data.leadIds,
          customContactsText:
            data.audienceFilter === "CUSTOM_LIST"
              ? data.customContactsText ?? null
              : null,
          providerMode: data.channel === "WHATSAPP" ? data.providerMode : "AUTO",
          deviceSessionId:
            data.channel === "WHATSAPP" && data.providerMode === "QR_DEVICE"
              ? data.deviceSessionId ?? null
              : null,
          templateName:
            data.channel === "WHATSAPP" ? data.templateName ?? null : null,
          templateLanguage:
            data.channel === "WHATSAPP"
              ? data.templateLanguage?.trim() || "en_US"
              : null,
          templateParams:
            data.channel === "WHATSAPP" ? data.templateParams ?? [] : undefined,
          templateHeaderHasImage:
            data.channel === "WHATSAPP"
              ? Boolean(data.templateHeaderHasImage && safeBroadcastMediaUrl)
              : false,
          mediaUrl: safeBroadcastMediaUrl,
          delayMs,
          skipDuplicates: data.skipDuplicates,
          invalidCount: resolvedRecipients?.invalidCount ?? 0,
          duplicateCount: resolvedRecipients?.duplicateCount ?? 0,
          lastError: null,
          recipients: resolvedRecipients?.recipients ?? [],
        });

        const existingDraftBroadcast = existingCampaign
          ? await tx.bulkMessage.findFirst({
              where: {
                userId: user.id,
                campaignId: campaign.id,
                status: { in: ["DRAFT", "SCHEDULED"] },
              },
              orderBy: { createdAt: "desc" },
              select: { id: true },
            })
          : null;

        const broadcastData = {
          title: data.name,
          channel: data.channel,
          subject: data.channel === "EMAIL" ? (data.subject?.trim() || null) : null,
          body: safeBodyForBroadcast,
          audienceFilter: metaJson,
          recipientCount: resolvedRecipients?.recipients.length ?? 0,
          deliveredCount: 0,
          failedCount: 0,
          status: data.mode === "SCHEDULE" ? "SCHEDULED" : "DRAFT",
          scheduledAt: scheduledAtDate,
          sentAt: null,
        };

        broadcastRecord = existingDraftBroadcast
          ? await tx.bulkMessage.update({
              where: { id: existingDraftBroadcast.id },
              data: broadcastData,
              select: {
                id: true,
                status: true,
                recipientCount: true,
                deliveredCount: true,
                failedCount: true,
              },
            })
          : await tx.bulkMessage.create({
              data: {
                userId: user.id,
                campaignId: campaign.id,
                ...broadcastData,
              },
              select: {
                id: true,
                status: true,
                recipientCount: true,
                deliveredCount: true,
                failedCount: true,
              },
            });
      }

      let linkedSocialPost: { id: string; platform: string; status: string } | null =
        null;
      if (isSocial && data.createLinkedSocialPost && data.description.trim().length >= 2) {
        const publicMedia =
          data.mediaType === "IMAGE" && data.mediaUrl && isSafeHttpUrl(data.mediaUrl)
            ? data.mediaUrl
            : null;
        linkedSocialPost = await tx.socialPost.create({
          data: {
            userId: user.id,
            platform: data.channel,
            postType: "POST",
            mediaType: publicMedia ? "IMAGE" : "NONE",
            title: data.name,
            content: data.description.trim(),
            mediaUrl: publicMedia,
            status: data.mode === "SCHEDULE" ? "SCHEDULED" : "DRAFT",
            scheduledAt: scheduledAtDate,
          },
          select: { id: true, platform: true, status: true },
        });
      }

      let linkedAd: { id: string; platform: string; status: string } | null = null;
      if (isAd && data.createLinkedAd) {
        linkedAd = await tx.adCampaign.create({
          data: {
            userId: user.id,
            name: data.name,
            platform: data.channel,
            objective: TYPE_TO_AD_OBJECTIVE[data.type] ?? "CONVERSIONS",
            billingMode: "TRACK_ONLY",
            syncStatus: "LOCAL",
            status: data.mode === "SEND_NOW" ? "ACTIVE" : "DRAFT",
            dailyBudgetCents: data.budgetCents,
            headline: data.name.slice(0, 120),
            primaryText: data.description.trim() || null,
            mediaUrl:
              data.mediaType === "IMAGE" && data.mediaUrl && isSafeHttpUrl(data.mediaUrl)
                ? data.mediaUrl
                : null,
            startDate: data.mode === "SEND_NOW" ? now : scheduledAtDate,
          },
          select: { id: true, platform: true, status: true },
        });
      }

      const notifVerb =
        data.mode === "DRAFT"
          ? "saved as draft"
          : data.mode === "SCHEDULE"
            ? "scheduled"
            : isMessaging
              ? "launched for delivery"
              : "activated";

      await tx.notification.create({
        data: {
          userId: user.id,
          title:
            data.mode === "DRAFT"
              ? "Campaign draft saved"
              : data.mode === "SCHEDULE"
                ? "Campaign scheduled"
                : "Campaign launched",
          message: `"${campaign.name}" (${campaign.channel}) is ${notifVerb}.`,
          category: "CAMPAIGN",
          actionUrl: `/campaigns/${campaign.id}`,
        },
      });

      return { campaign, broadcastRecord, linkedSocialPost, linkedAd };
    });

    let dispatchResult: Awaited<ReturnType<typeof dispatchBulkMessage>> | null = null;
    let finalCampaign = txResult.campaign;
    let finalBroadcast = txResult.broadcastRecord;

    if (isMessaging && data.mode === "SEND_NOW" && txResult.broadcastRecord) {
      dispatchResult = await dispatchBulkMessage(txResult.broadcastRecord.id, user.id);
      const [refreshedCampaign, refreshedBroadcast] = await Promise.all([
        prisma.campaign.findUnique({ where: { id: txResult.campaign.id } }),
        prisma.bulkMessage.findUnique({
          where: { id: txResult.broadcastRecord.id },
          select: {
            id: true,
            status: true,
            recipientCount: true,
            deliveredCount: true,
            failedCount: true,
          },
        }),
      ]);
      if (refreshedCampaign) finalCampaign = refreshedCampaign;
      if (refreshedBroadcast) finalBroadcast = refreshedBroadcast;
    }

    const meta = extractRequestMeta(request);
    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action:
        data.mode === "SEND_NOW"
          ? "CAMPAIGN_LAUNCHED"
          : data.mode === "SCHEDULE"
            ? "CAMPAIGN_SCHEDULED"
            : existingCampaign
              ? "CAMPAIGN_DRAFT_UPDATED"
              : "CAMPAIGN_DRAFT_CREATED",
      entityType: "Campaign",
      entityId: finalCampaign.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: {
        channel: finalCampaign.channel,
        mode: data.mode,
        recipientCount: finalBroadcast?.recipientCount ?? 0,
      },
    });

    return apiOk(
      {
        campaign: finalCampaign,
        broadcast: finalBroadcast,
        dispatch: dispatchResult,
        linkedSocialPost: txResult.linkedSocialPost,
        linkedAd: txResult.linkedAd,
      },
      existingCampaign ? 200 : 201
    );
  });
}