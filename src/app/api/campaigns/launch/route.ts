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
import { launchLiveMetaAdForUser } from "@/lib/meta-ads";
import {
  convertCopyToMetaTemplateBody,
  resolveWhatsAppCloudAuth,
  slugifyMetaTemplateName,
  submitMetaMessageTemplate,
} from "@/lib/meta-templates";
import { dispatchDueSocialPosts } from "@/lib/social-scheduler";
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

    if (isSocial && (data.mode === "SEND_NOW" || data.mode === "SCHEDULE")) {
      if (data.description.trim().length < 2) {
        return apiError(
          "Write your post caption before scheduling or publishing.",
          400
        );
      }
    }

    const scheduledAtDate =
      data.mode === "SCHEDULE" && data.scheduledAt
        ? new Date(data.scheduledAt)
        : isSocial && data.mode === "SEND_NOW"
          ? now
          : null;

    // For Social SEND_NOW, keep campaign DRAFT until real API dispatch confirms published/processing
    const targetCampaignStatus =
      data.mode === "DRAFT" || data.mode === "SUBMIT_META"
        ? "DRAFT"
        : data.mode === "SCHEDULE"
          ? "SCHEDULED"
          : isSocial
            ? "DRAFT"
            : isAd &&
                data.channel === "META_ADS" &&
                data.adConfig?.billingMode &&
                data.adConfig.billingMode !== "TRACK_ONLY"
              ? "DRAFT"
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

    // Derive Social meta options cleanly
    const socialCfg = data.socialConfig;
    const publicSocialMedia =
      data.mediaType !== "NONE" && data.mediaUrl && isSafeHttpUrl(data.mediaUrl)
        ? data.mediaUrl
        : null;
    const socialPostType = socialCfg?.postType ?? "POST";
    const resolvedSocialMediaType: "NONE" | "IMAGE" | "VIDEO" =
      socialPostType === "REEL"
        ? "VIDEO"
        : socialCfg?.mediaType === "VIDEO" || data.mediaType === "VIDEO"
          ? "VIDEO"
          : publicSocialMedia
            ? "IMAGE"
            : "NONE";
    const firstWebsiteUrl =
      socialCfg?.linkUrl ||
      actionsPayload.find((a) => a.type === "VISIT_WEBSITE" && a.url && isSafeHttpUrl(a.url))
        ?.url ||
      undefined;
    const socialMetaOptions = socialCfg
      ? {
          hashtags: socialCfg.hashtags ?? [],
          hashtagPlacement: socialCfg.hashtagPlacement ?? "CAPTION",
          ...(socialCfg.firstComment?.trim()
            ? { firstComment: socialCfg.firstComment.trim() }
            : {}),
          shareToFeed: socialCfg.shareToFeed !== false,
          ...(socialCfg.coverUrl ? { coverUrl: socialCfg.coverUrl } : {}),
          ...(socialCfg.altText?.trim() ? { altText: socialCfg.altText.trim() } : {}),
          ...(socialCfg.locationName?.trim()
            ? { locationName: socialCfg.locationName.trim() }
            : {}),
          ...(firstWebsiteUrl ? { linkUrl: firstWebsiteUrl } : {}),
          ...(socialCfg.collaborators?.length
            ? { collaborators: socialCfg.collaborators }
            : {}),
          ...(socialCfg.carouselUrls?.length
            ? { carouselUrls: socialCfg.carouselUrls }
            : {}),
        }
      : firstWebsiteUrl
        ? { linkUrl: firstWebsiteUrl }
        : null;

    // Derive Ad fields cleanly
    const adCfg = data.adConfig;
    const adBillingMode = adCfg?.billingMode ?? "TRACK_ONLY";
    const adObjective =
      adCfg?.objective ?? TYPE_TO_AD_OBJECTIVE[data.type] ?? "CONVERSIONS";
    const adDailyBudgetCents =
      typeof adCfg?.dailyBudgetCents === "number"
        ? adCfg.dailyBudgetCents
        : data.budgetCents;
    const adDestinationUrl =
      adCfg?.destinationUrl ||
      actionsPayload.find((a) => a.type === "VISIT_WEBSITE" && a.url && isSafeHttpUrl(a.url))
        ?.url ||
      null;
    const adHeadline = adCfg?.headline?.trim() || data.name.slice(0, 120);
    const adPrimaryText =
      adCfg?.primaryText?.trim() || data.description.trim() || null;
    const adPlacements =
      adCfg?.placements && adCfg.placements.length > 0
        ? adCfg.placements
        : data.channel === "META_ADS"
          ? (["INSTAGRAM", "FACEBOOK"] as Array<"INSTAGRAM" | "FACEBOOK">)
          : null;
    const adMediaUrl =
      data.mediaType === "IMAGE" && data.mediaUrl && isSafeHttpUrl(data.mediaUrl)
        ? data.mediaUrl
        : null;

    // 1. Persist Campaign (+ linked Broadcast / SocialPost / AdCampaign)
    const txResult = await prisma.$transaction(async (tx) => {
      const campaignData = {
        name: data.name,
        description: data.description.trim() || null,
        channel: data.channel,
        type: data.type,
        status: targetCampaignStatus,
        mediaType: data.mediaType,
        mediaUrl: data.mediaType !== "NONE" ? (data.mediaUrl ?? null) : null,
        footerText: data.footerText ?? null,
        actionsJson:
          actionsPayload.length > 0 ? JSON.stringify(actionsPayload) : null,
        budgetCents: isAd ? adDailyBudgetCents : data.budgetCents,
        scheduledAt:
          data.mode === "SCHEDULE" && data.scheduledAt
            ? new Date(data.scheduledAt)
            : null,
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

      // Social Post upsert (prevents duplicates on edit!)
      let linkedSocialPost: {
        id: string;
        platform: string;
        status: string;
        postType: string;
        scheduledAt: Date | null;
      } | null = null;
      const shouldSyncSocial =
        isSocial &&
        (data.createLinkedSocialPost || data.mode === "SCHEDULE" || data.mode === "SEND_NOW") &&
        data.description.trim().length >= 2;

      if (shouldSyncSocial) {
        const existingPost = existingCampaign
          ? await tx.socialPost.findFirst({
              where: {
                userId: user.id,
                campaignId: campaign.id,
                status: { in: ["DRAFT", "SCHEDULED", "FAILED"] },
              },
              orderBy: { createdAt: "desc" },
              select: { id: true },
            })
          : null;

        const postData = {
          campaignId: campaign.id,
          platform: data.channel,
          postType: socialPostType,
          mediaType: resolvedSocialMediaType,
          title: data.name,
          content: data.description.trim(),
          mediaUrl: publicSocialMedia,
          metaOptionsJson: socialMetaOptions
            ? JSON.stringify(socialMetaOptions)
            : null,
          status:
            data.mode === "SCHEDULE" || data.mode === "SEND_NOW"
              ? "SCHEDULED"
              : "DRAFT",
          scheduledAt: scheduledAtDate,
          lastError: null,
          containerId: null,
        };

        linkedSocialPost = existingPost
          ? await tx.socialPost.update({
              where: { id: existingPost.id },
              data: postData,
              select: {
                id: true,
                platform: true,
                status: true,
                postType: true,
                scheduledAt: true,
              },
            })
          : await tx.socialPost.create({
              data: { userId: user.id, ...postData },
              select: {
                id: true,
                platform: true,
                status: true,
                postType: true,
                scheduledAt: true,
              },
            });
      }

      // AdCampaign upsert (for TRACK_ONLY or pre-launch draft; live Meta launch runs right after tx)
      let linkedAd: {
        id: string;
        platform: string;
        status: string;
        billingMode: string;
        syncStatus: string;
        metaCampaignId: string | null;
      } | null = null;
      const shouldSyncAd =
        isAd &&
        (data.createLinkedAd ||
          data.mode === "SEND_NOW" ||
          data.mode === "SCHEDULE" ||
          Boolean(adCfg));

      const shouldLaunchLiveMetaNow =
        isAd &&
        data.channel === "META_ADS" &&
        adBillingMode !== "TRACK_ONLY" &&
        data.mode === "SEND_NOW";

      if (shouldSyncAd) {
        const existingAd = existingCampaign
          ? await tx.adCampaign.findFirst({
              where: { userId: user.id, campaignId: campaign.id },
              orderBy: { createdAt: "desc" },
              select: {
                id: true,
                metaCampaignId: true,
                billingMode: true,
                syncStatus: true,
                status: true,
              },
            })
          : null;

        if (!existingAd?.metaCampaignId) {
          const adData = {
            campaignId: campaign.id,
            name: data.name,
            platform: data.channel,
            objective: adObjective,
            billingMode: shouldLaunchLiveMetaNow ? adBillingMode : adBillingMode,
            syncStatus: shouldLaunchLiveMetaNow ? "PENDING_LAUNCH" : "LOCAL",
            status: shouldLaunchLiveMetaNow
              ? "DRAFT"
              : data.mode === "SEND_NOW"
                ? "ACTIVE"
                : "DRAFT",
            dailyBudgetCents: adDailyBudgetCents,
            lifetimeCapCents:
              adBillingMode === "PREPAID_WALLET"
                ? (adCfg?.lifetimeCapCents ?? 0)
                : 0,
            placementsJson: adPlacements ? JSON.stringify(adPlacements) : null,
            headline: adHeadline,
            primaryText: adPrimaryText,
            destinationUrl: adDestinationUrl,
            callToAction: adCfg?.callToAction ?? "LEARN_MORE",
            mediaUrl: adMediaUrl,
            targetingJson: adCfg?.targeting
              ? JSON.stringify(adCfg.targeting)
              : null,
            startDate:
              data.mode === "SEND_NOW" && !shouldLaunchLiveMetaNow
                ? now
                : scheduledAtDate,
          };

          linkedAd = existingAd
            ? await tx.adCampaign.update({
                where: { id: existingAd.id },
                data: adData,
                select: {
                  id: true,
                  platform: true,
                  status: true,
                  billingMode: true,
                  syncStatus: true,
                  metaCampaignId: true,
                },
              })
            : await tx.adCampaign.create({
                data: { userId: user.id, ...adData },
                select: {
                  id: true,
                  platform: true,
                  status: true,
                  billingMode: true,
                  syncStatus: true,
                  metaCampaignId: true,
                },
              });
        } else {
          // Existing live Meta ad — only update safe metadata fields
          linkedAd = await tx.adCampaign.update({
            where: { id: existingAd.id },
            data: { name: data.name, headline: adHeadline },
            select: {
              id: true,
              platform: true,
              status: true,
              billingMode: true,
              syncStatus: true,
              metaCampaignId: true,
            },
          });
        }
      }

      return { campaign, broadcastRecord, linkedSocialPost, linkedAd };
    });

    let finalCampaign = txResult.campaign;
    let finalSocialPost = txResult.linkedSocialPost;
    let finalAd = txResult.linkedAd;

    // 2. If Social SEND_NOW, dispatch immediately via Social Scheduler (Instagram / Facebook / LinkedIn)
    let socialDispatch: Awaited<ReturnType<typeof dispatchDueSocialPosts>> | null = null;
    let warning: string | null = null;
    if (isSocial && data.mode === "SEND_NOW" && finalSocialPost) {
      socialDispatch = await dispatchDueSocialPosts(user.id, {
        postId: finalSocialPost.id,
        actorEmail: user.email,
      });
      const detail = socialDispatch.details[0];
      const refreshedPost = await prisma.socialPost.findUnique({
        where: { id: finalSocialPost.id },
        select: {
          id: true,
          platform: true,
          status: true,
          postType: true,
          scheduledAt: true,
        },
      });
      if (refreshedPost) finalSocialPost = refreshedPost;

      if (detail?.outcome === "published" || detail?.outcome === "processing") {
        finalCampaign = await prisma.campaign.update({
          where: { id: finalCampaign.id },
          data: { status: "ACTIVE", startedAt: finalCampaign.startedAt ?? now },
        });
      } else {
        warning =
          detail?.reason ||
          "Post saved as draft. Connect this social account in Integrations to publish automatically.";
      }
    }

    // 3. If live Meta Ads launch requested (OWN_ACCOUNT or PREPAID_WALLET)
    if (
      isAd &&
      data.channel === "META_ADS" &&
      adBillingMode !== "TRACK_ONLY" &&
      data.mode === "SEND_NOW" &&
      finalAd &&
      !finalAd.metaCampaignId
    ) {
      const liveRes = await launchLiveMetaAdForUser({
        userId: user.id,
        currency: user.currency,
        locale: user.locale,
        country: user.country,
        campaignId: finalCampaign.id,
        existingAdId: finalAd.id,
        name: data.name,
        objective: adObjective,
        billingMode: adBillingMode,
        status: adCfg?.launchStatus ?? "ACTIVE",
        dailyBudgetCents: adDailyBudgetCents,
        lifetimeCapCents: adCfg?.lifetimeCapCents ?? 0,
        placements: adPlacements ?? ["INSTAGRAM", "FACEBOOK"],
        headline: adHeadline,
        primaryText: adPrimaryText ?? "",
        destinationUrl: adDestinationUrl ?? "",
        callToAction: adCfg?.callToAction ?? "LEARN_MORE",
        mediaUrl: adMediaUrl,
        targeting: adCfg?.targeting
          ? {
              countries: adCfg.targeting.countries,
              ageMin: adCfg.targeting.ageMin,
              ageMax: adCfg.targeting.ageMax,
            }
          : undefined,
      });

      if (!liveRes.ok) {
        return apiError(liveRes.error, liveRes.status);
      }

      finalAd = {
        id: liveRes.ad.id,
        platform: liveRes.ad.platform,
        status: liveRes.ad.status,
        billingMode: liveRes.ad.billingMode,
        syncStatus: liveRes.ad.syncStatus,
        metaCampaignId: liveRes.ad.metaCampaignId,
      };
      finalCampaign = await prisma.campaign.update({
        where: { id: finalCampaign.id },
        data: {
          status: liveRes.ad.status === "PAUSED" ? "PAUSED" : "ACTIVE",
          startedAt: finalCampaign.startedAt ?? now,
        },
      });
    }

    // 4. If SUBMIT_META on WhatsApp, submit immediately to Meta Message Templates API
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
    } else if (data.mode === "DRAFT" || (isSocial && data.mode === "SCHEDULE")) {
      await prisma.notification.create({
        data: {
          userId: user.id,
          title:
            data.mode === "SCHEDULE" ? "Post scheduled" : "Campaign draft saved",
          message:
            data.mode === "SCHEDULE"
              ? `"${finalCampaign.name}" (${finalCampaign.channel}) is scheduled in Publish Calendar.`
              : `"${finalCampaign.name}" (${finalCampaign.channel}) is saved as draft.`,
          category: "CAMPAIGN",
          actionUrl: `/campaigns/${finalCampaign.id}`,
        },
      });
    }

    // 5. Optional immediate dispatch for legacy direct SEND_NOW on messaging channels
    let dispatchResult: Awaited<ReturnType<typeof dispatchBulkMessage>> | null = null;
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
        socialOutcome: socialDispatch?.details[0]?.outcome ?? null,
        adSyncStatus: finalAd?.syncStatus ?? null,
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
        socialDispatch,
        linkedSocialPost: finalSocialPost,
        linkedAd: finalAd,
        ...(warning ? { warning } : {}),
      },
      existingCampaign ? 200 : 201
    );
  });
}
