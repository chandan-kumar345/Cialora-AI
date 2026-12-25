import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import {
  extractRequestMeta,
  withProtectedRoute,
  writeAuditLog,
} from "@/lib/auth";
import {
  decodeBulkMeta,
  encodeBulkMeta,
  validateWhatsAppMediaUrl,
} from "@/lib/bulk-messaging";
import {
  convertCopyToMetaTemplateBody,
  resolveWhatsAppCloudAuth,
  slugifyMetaTemplateName,
  submitMetaMessageTemplate,
} from "@/lib/meta-templates";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";

type RouteParams = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const campaign = await prisma.campaign.findFirst({
      where: { id, userId: user.id },
      include: {
        bulkMessages: {
          orderBy: { createdAt: "desc" },
          take: 5,
        },
      },
    });

    if (!campaign) return apiError("Campaign not found.", 404);
    if (campaign.channel !== "WHATSAPP") {
      return apiError("Only WhatsApp campaigns are submitted to Meta Message Templates.", 400);
    }

    const auth = await resolveWhatsAppCloudAuth(user.id);
    if (!auth) {
      return apiError("Connect WhatsApp Cloud API under Integrations first.", 409);
    }

    const templateRecord =
      campaign.bulkMessages.find((bm) => decodeBulkMeta(bm.audienceFilter).isTemplateRecord) ??
      campaign.bulkMessages[0] ??
      null;
    const existingMeta = templateRecord
      ? decodeBulkMeta(templateRecord.audienceFilter)
      : null;

    const rawBody = (campaign.description || templateRecord?.body || "").trim();
    if (rawBody.length < 4) {
      return apiError("Write message copy before submitting to Meta.", 400);
    }

    const converted = convertCopyToMetaTemplateBody(rawBody);
    const tplName = slugifyMetaTemplateName(existingMeta?.templateName || campaign.name);
    const tplLang = existingMeta?.templateLanguage || "en_US";
    const category: "MARKETING" | "UTILITY" =
      existingMeta?.messageCategory === "UTILITY" ||
      campaign.type === "UTILITY" ||
      campaign.type === "TRANSACTIONAL"
        ? "UTILITY"
        : "MARKETING";

    let parsedActions: Array<{ type?: string; label?: string; url?: string }> = [];
    if (campaign.actionsJson) {
      try {
        const p = JSON.parse(campaign.actionsJson);
        if (Array.isArray(p)) parsedActions = p;
      } catch {
        parsedActions = [];
      }
    }

    const buttons = parsedActions
      .filter((a) => typeof a.label === "string" && a.label.trim().length > 0)
      .slice(0, 3)
      .map((a) => {
        if (a.type === "VISIT_WEBSITE" && a.url) {
          return { type: "VISIT_WEBSITE" as const, label: a.label!.trim(), url: a.url };
        }
        if (a.type === "CALL_PHONE" && a.url) {
          return { type: "CALL_PHONE" as const, label: a.label!.trim(), url: a.url };
        }
        return { type: "QUICK_REPLY" as const, label: a.label!.trim() };
      });

    const headerImageUrl =
      campaign.mediaType === "IMAGE" ? validateWhatsAppMediaUrl(campaign.mediaUrl) : null;

    const submitted = await submitMetaMessageTemplate(auth, {
      name: tplName,
      language: tplLang,
      category,
      bodyText: converted.bodyText,
      footerText: campaign.footerText || existingMeta?.footerText || null,
      headerImageUrl,
      sampleValues: converted.sampleValues,
      buttons,
    });

    const checkedIso = new Date().toISOString();

    if (!submitted.ok) {
      if (templateRecord && existingMeta) {
        await prisma.bulkMessage.update({
          where: { id: templateRecord.id },
          data: {
            audienceFilter: encodeBulkMeta({
              ...existingMeta,
              metaTemplateStatus: "SUBMIT_ERROR",
              metaRejectionReason: submitted.error,
              metaLastCheckedAt: checkedIso,
            }),
          },
        });
      }
      return apiError(submitted.error, submitted.status ?? 400);
    }

    const nextMeta = encodeBulkMeta({
      filter: existingMeta?.filter ?? "ALL_LEADS",
      messageCategory:
        submitted.template.category === "UTILITY" ? "UTILITY" : "MARKETING",
      footerText: submitted.template.footerText,
      links: existingMeta?.links ?? [],
      providerMode: "CLOUD_API",
      templateName: submitted.template.name,
      templateLanguage: submitted.template.language,
      templateParams: converted.varTokens,
      templateHeaderHasImage: submitted.template.hasImageHeader,
      mediaUrl: headerImageUrl,
      delayMs: existingMeta?.delayMs ?? 200,
      skipDuplicates: true,
      isTemplateRecord: true,
      metaTemplateId: submitted.template.id,
      metaTemplateStatus: submitted.template.status,
      metaRejectionReason: submitted.template.rejectedReason,
      metaSubmittedAt: checkedIso,
      metaLastCheckedAt: checkedIso,
      recipients: [],
    });

    if (templateRecord && existingMeta?.isTemplateRecord) {
      await prisma.bulkMessage.update({
        where: { id: templateRecord.id },
        data: {
          title: campaign.name,
          body: rawBody,
          audienceFilter: nextMeta,
        },
      });
    } else {
      await prisma.bulkMessage.create({
        data: {
          userId: user.id,
          campaignId: campaign.id,
          title: campaign.name,
          channel: "WHATSAPP",
          body: rawBody,
          audienceFilter: nextMeta,
          recipientCount: 0,
          deliveredCount: 0,
          failedCount: 0,
          status: "DRAFT",
        },
      });
    }

    const reqMeta = extractRequestMeta(request);
    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: "CAMPAIGN_SUBMITTED_TO_META",
      entityType: "Campaign",
      entityId: campaign.id,
      ipAddress: reqMeta.ipAddress,
      userAgent: reqMeta.userAgent,
      metadata: {
        templateName: submitted.template.name,
        status: submitted.template.status,
      },
    });

    return apiOk({
      metaTemplate: {
        id: submitted.template.id,
        name: submitted.template.name,
        language: submitted.template.language,
        category: submitted.template.category,
        status: submitted.template.status,
        rejectionReason: submitted.template.rejectedReason,
        hasImageHeader: submitted.template.hasImageHeader,
        variableCount: submitted.template.variableCount,
        submittedAt: checkedIso,
        lastCheckedAt: checkedIso,
      },
    });
  });
}
