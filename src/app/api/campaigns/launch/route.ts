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
  decodeBulkMeta,
  dispatchBulkMessage,
  encodeBulkMeta,
  resolveBulkRecipientsForUser,
  validateWhatsAppMediaUrl,
} from "@/lib/bulk-messaging";
import {
  convertCopyToMetaTemplateBody,
  resolveWhatsAppCloudAuth,
  slugifyMetaTemplateName,
  submitMetaMessageTemplate,
} from "@/lib/meta-templates";
import { apiError, apiOk, isSafeHttpUrl } from "@/lib/security";
import { campaignLaunchSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 60;

const MESSAGING_CHANNELS = new Set(["WHATSAPP", "SMS", "EMAIL"]);
const SOCIAL_CHANNELS = new Set(["INSTAGRAM", "FACEBOOK", "LINKEDIN"]);
const AD_CHANNELS = new Set(["META_ADS", "GOOGLE_ADS"]);

const TYPE_TO_AD_OBJECTIVE: Record<
  string,
  "CONVERSIONS" | "TRAFFIC" | "LEAD_GENERATION" | "BRAND_AWARENESS"
> = {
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
    const isWhatsApp = data.channel === "WHATSAPP";
    const isSocial = SOCIAL_CHANNELS.has(data.channel);
    const isAd = AD_CHANNELS.has(data.channel);
    const now = new Date();

    let existingCampaign: {
      id: string;
      startedAt: Date | null;
      completedAt: Date | null;
    } | null = null;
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

    if (isWhatsApp && data.mode === "SUBMIT_META") {
      if (data.description.trim().length < 4) {
        return apiError(
          "Write your WhatsApp message body (at least 4 characters) before submitting to Meta.",
          400
        );
      }
    }

    const scheduledAtDate =
      data.mode === "SCHEDULE" && data.scheduledAt
        ? new Date(data.scheduledAt)
        : null;

    const targetCampaignStatus =
      data.mode === "DRAFT" || data.mode === "SUBMIT_META"
        ? "DRAFT"
        : data.mode === "SCHEDULE"
          ? "SCHEDULED"
          : "ACTIVE";

    const actionsPayload =
      data.actions && data.actions.length > 0 ? data.actions : [];

    const bulkLinks = actionsPayload
      .filter((a) => a.type === "VISIT_WEBSITE" && a.url && /^https:\/\//i.test(a.url))
      .map((a) => ({ label: a.label.slice(0, 25), url: a.url! }))
      .slice(0, 3);

    const safeBroadcastMediaUrl =
      data.mediaType === "IMAGE" ? validateWhatsAppMediaUrl(data.mediaUrl) : null;

    const templateSlug = isWhatsApp
      ? slugifyMetaTemplateName(data.templateName || data.name)
      : null;
    const templateLang = isWhatsApp ? data.templateLanguage?.trim() || "en_US" : null;
    const categoryNormalized: "MARKETING" | "UTILITY" =
      data.messageCategory === "UTILITY" || data.type === "UTILITY" || data.type === "TRANSACTIONAL"
        ? "UTILITY"
        : "MARKETING";

    // Optional recipients only when explicitly launching legacy SEND_NOW/SCHEDULE directly
    let resolvedRecipients: Awaited<ReturnType<typeof resolveBulkRecipientsForUser>> | null = null;
    if (isMessaging && (data.mode === "SEND_NOW" || data.mode === "SCHEDULE")) {
      resolvedRecipients = await resolveBulkRecipientsForUser({
        userId: user.id,
        channel: data.channel as "WHATSAPP" | "SMS" | "EMAIL",
        audienceFilter: data.audienceFilter,
        tags: data.tags,
        leadIds: data.leadIds,
        customContactsText: data.customContactsText,
        skipDuplicates: data.skipDuplicates,
      });
      if (resolvedRecipients.recipients.length === 0) {
        return apiError(
          data.channel === "EMAIL"
            ? "No valid email recipients found for this audience."
            : "No valid phone recipients found for this audience (include country code, e.g. +919876543210).",
          400
        );
      }
    }

    const defaultDelay = isWhatsApp
      ? data.providerMode === "QR_DEVICE"
        ? DEFAULT_QR_DELAY_MS
        : DEFAULT_CLOUD_DELAY_MS
      : DEFAULT_GENERIC_DELAY_MS;
    const delayMs = typeof data.delayMs === "number" ? data.delayMs : defaultDelay;

    const convertedTemplate = isWhatsApp
      ? convertCopyToMetaTemplateBody(data.description || data.name)
      : null;

    // 1. Persist Campaign (+ template record BulkMessage for WhatsApp / draft messaging)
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
        audienceFilter: string;
      } | null = null;

      if (isMessaging) {
        const isTemplateDraft =
          isWhatsApp && (data.mode === "DRAFT" || data.mode === "SUBMIT_META");

        const existingTemplateOrDraft = existingCampaign
          ? await tx.bulkMessage.findFirst({
              where: {
                userId: user.id,
                campaignId: campaign.id,
                status: { in: ["DRAFT", "SCHEDULED"] },
              },
              orderBy: { createdAt: "desc" },
              select: { id: true, audienceFilter: true },
            })
          : null;

        const prevMeta = existingTemplateOrDraft
          ? decodeBulkMeta(existingTemplateOrDraft.audienceFilter)
          : null;

        const metaJson = encodeBulkMeta({
          filter: data.audienceFilter,
          messageCategory: categoryNormalized,
          footerText: data.footerText?.trim() || null,
          links: bulkLinks,
          tags: data.tags,
          leadIds: data.leadIds,
          customContactsText:
            data.audienceFilter === "CUSTOM_LIST"
              ? data.customContactsText ?? null
              : null,
          providerMode: isWhatsApp ? data.providerMode : "AUTO",
          deviceSessionId:
            isWhatsApp && data.providerMode === "QR_DEVICE"
              ? data.deviceSessionId ?? null
              : null,
          templateName: isWhatsApp ? templateSlug : null,
          templateLanguage: isWhatsApp ? templateLang : null,
          templateParams: isWhatsApp
            ? convertedTemplate?.varTokens.length
              ? convertedTemplate.varTokens
              : data.templateParams ?? []
            : undefined,
          templateHeaderHasImage: isWhatsApp
            ? Boolean(safeBroadcastMediaUrl || data.templateHeaderHasImage)
            : false,
          mediaUrl: safeBroadcastMediaUrl,
          delayMs,
          skipDuplicates: data.skipDuplicates,
          invalidCount: resolvedRecipients?.invalidCount ?? 0,
          duplicateCount: resolvedRecipients?.duplicateCount ?? 0,
          lastError: null,
          isTemplateRecord: isTemplateDraft ? true : prevMeta?.isTemplateRecord ?? false,
          metaTemplateId: prevMeta?.metaTemplateId ?? null,
          metaTemplateStatus: isWhatsApp
            ? prevMeta?.metaTemplateStatus ?? "NOT_SUBMITTED"
            : null,
          metaRejectionReason: prevMeta?.metaRejectionReason ?? null,
          metaSubmittedAt: prevMeta?.metaSubmittedAt ?? null,
          metaLastCheckedAt: prevMeta?.metaLastCheckedAt ?? null,
          recipients: isTemplateDraft ? [] : (resolvedRecipients?.recipients ?? []),
        });

        const broadcastData = {
          title: data.name,
          channel: data.channel,
          subject: data.channel === "EMAIL" ? (data.subject?.trim() || null) : null,
          body: data.description.trim() || data.name,
          audienceFilter: metaJson,
          recipientCount: isTemplateDraft ? 0 : (resolvedRecipients?.recipients.length ?? 0),
          deliveredCount: 0,
          failedCount: 0,
          status: data.mode === "SCHEDULE" ? "SCHEDULED" : "DRAFT",
          scheduledAt: scheduledAtDate,
          sentAt: null,
        };

        broadcastRecord = existingTemplateOrDraft
          ? await tx.bulkMessage.update({
              where: { id: existingTemplateOrDraft.id },
              data: broadcastData,
              select: {
                id: true,
                status: true,
                recipientCount: true,
                deliveredCount: true,
                failedCount: true,
                audienceFilter: true,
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
                audienceFilter: true,
              },
            });
      }

      let linkedSocialPost: { id: string; platform: string; status: string } | null = null;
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

      return { campaign, broadcastRecord, linkedSocialPost, linkedAd };
    });

    // 2. If SUBMIT_META on WhatsApp, submit immediately to Meta Message Templates API
    let metaSubmission: {
      ok: boolean;
      status?: string;
      templateId?: string;
      templateName?: string;
      rejectedReason?: string | null;
      error?: string;
    } | null = null;

    if (isWhatsApp && data.mode === "SUBMIT_META" && txResult.broadcastRecord) {
      const auth = await resolveWhatsAppCloudAuth(user.id);
      const bmMeta = decodeBulkMeta(txResult.broadcastRecord.audienceFilter);

      if (!auth) {
        bmMeta.metaTemplateStatus = "SUBMIT_ERROR";
        bmMeta.metaRejectionReason =
          "Connect WhatsApp Cloud API under Integrations to submit templates to Meta.";
        await prisma.bulkMessage.update({
          where: { id: txResult.broadcastRecord.id },
          data: { audienceFilter: encodeBulkMeta(bmMeta) },
        });
        metaSubmission = {
          ok: false,
          status: "SUBMIT_ERROR",
          error: bmMeta.metaRejectionReason,
        };
      } else {
        const metaButtons = actionsPayload
          .filter((a) => a.label.trim().length > 0)
          .slice(0, 3)
          .map((a) => {
            if (a.type === "VISIT_WEBSITE" && a.url) {
              return { type: "VISIT_WEBSITE" as const, label: a.label.trim(), url: a.url };
            }
            if (a.type === "CALL_PHONE" && a.url) {
              return { type: "CALL_PHONE" as const, label: a.label.trim(), url: a.url };
            }
            return { type: "QUICK_REPLY" as const, label: a.label.trim() };
          });

        const submitted = await submitMetaMessageTemplate(auth, {
          name: templateSlug!,
          language: templateLang!,
          category: categoryNormalized,
          bodyText: convertedTemplate?.bodyText || data.description.trim(),
          footerText: data.footerText?.trim() || null,
          headerImageUrl: safeBroadcastMediaUrl,
          sampleValues: convertedTemplate?.sampleValues ?? [],
          buttons: metaButtons,
        });

        const checkedIso = new Date().toISOString();
        if (!submitted.ok) {
          bmMeta.metaTemplateStatus = "SUBMIT_ERROR";
          bmMeta.metaRejectionReason = submitted.error;
          bmMeta.metaLastCheckedAt = checkedIso;
          await prisma.bulkMessage.update({
            where: { id: txResult.broadcastRecord.id },
            data: { audienceFilter: encodeBulkMeta(bmMeta) },
          });
          metaSubmission = {
            ok: false,
            status: "SUBMIT_ERROR",
            error: submitted.error,
          };
        } else {
          bmMeta.metaTemplateId = submitted.template.id;
          bmMeta.templateName = submitted.template.name;
          bmMeta.templateLanguage = submitted.template.language;
          bmMeta.messageCategory =
            submitted.template.category === "UTILITY" ? "UTILITY" : "MARKETING";
          bmMeta.metaTemplateStatus = submitted.template.status;
          bmMeta.metaRejectionReason = submitted.template.rejectedReason;
          bmMeta.metaSubmittedAt = checkedIso;
          bmMeta.metaLastCheckedAt = checkedIso;
          await prisma.bulkMessage.update({
            where: { id: txResult.broadcastRecord.id },
            data: { audienceFilter: encodeBulkMeta(bmMeta) },
          });

          await prisma.notification.create({
            data: {
              userId: user.id,
              title:
                submitted.template.status === "APPROVED"
                  ? "Meta template approved!"
                  : "Submitted to Meta for approval",
              message: `"${txResult.campaign.name}" (${submitted.template.name}) is now ${submitted.template.status} in Meta Message Templates.`,
              category: "CAMPAIGN",
              actionUrl: `/campaigns/${txResult.campaign.id}`,
            },
          });

          metaSubmission = {
            ok: true,
            status: submitted.template.status,
            templateId: submitted.template.id,
            templateName: submitted.template.name,
            rejectedReason: submitted.template.rejectedReason,
          };
        }
      }
    } else if (data.mode === "DRAFT") {
      await prisma.notification.create({
        data: {
          userId: user.id,
          title: "Campaign draft saved",
          message: `"${txResult.campaign.name}" (${txResult.campaign.channel}) is saved as draft.`,
          category: "CAMPAIGN",
          actionUrl: `/campaigns/${txResult.campaign.id}`,
        },
      });
    }

    // 3. Optional immediate dispatch for legacy direct SEND_NOW
    let dispatchResult: Awaited<ReturnType<typeof dispatchBulkMessage>> | null = null;
    let finalCampaign = txResult.campaign;
    if (isMessaging && data.mode === "SEND_NOW" && txResult.broadcastRecord) {
      dispatchResult = await dispatchBulkMessage(txResult.broadcastRecord.id, user.id, {
        requireWalletBalance: true,
      });
      const refreshed = await prisma.campaign.findUnique({
        where: { id: txResult.campaign.id },
      });
      if (refreshed) finalCampaign = refreshed;
    }

    const reqMeta = extractRequestMeta(request);
    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action:
        data.mode === "SUBMIT_META"
          ? "CAMPAIGN_SUBMITTED_TO_META"
          : data.mode === "SEND_NOW"
            ? "CAMPAIGN_LAUNCHED"
            : data.mode === "SCHEDULE"
              ? "CAMPAIGN_SCHEDULED"
              : existingCampaign
                ? "CAMPAIGN_DRAFT_UPDATED"
                : "CAMPAIGN_DRAFT_CREATED",
      entityType: "Campaign",
      entityId: finalCampaign.id,
      ipAddress: reqMeta.ipAddress,
      userAgent: reqMeta.userAgent,
      metadata: {
        channel: finalCampaign.channel,
        mode: data.mode,
        metaStatus: metaSubmission?.status ?? null,
      },
    });

    if (metaSubmission && !metaSubmission.ok) {
      return apiOk(
        {
          campaign: finalCampaign,
          metaSubmission,
          warning: metaSubmission.error,
        },
        existingCampaign ? 200 : 201
      );
    }

    return apiOk(
      {
        campaign: finalCampaign,
        broadcast: txResult.broadcastRecord
          ? {
              id: txResult.broadcastRecord.id,
              status: txResult.broadcastRecord.status,
              recipientCount: txResult.broadcastRecord.recipientCount,
              deliveredCount: txResult.broadcastRecord.deliveredCount,
              failedCount: txResult.broadcastRecord.failedCount,
            }
          : null,
        metaSubmission,
        dispatch: dispatchResult,
        linkedSocialPost: txResult.linkedSocialPost,
        linkedAd: txResult.linkedAd,
      },
      existingCampaign ? 200 : 201
    );
  });
}
