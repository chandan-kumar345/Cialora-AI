import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { withProtectedRoute } from "@/lib/auth";
import { decodeBulkMeta, encodeBulkMeta } from "@/lib/bulk-messaging";
import {
  fetchMetaMessageTemplates,
  resolveWhatsAppCloudAuth,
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
          take: 10,
        },
      },
    });
    if (!campaign) return apiError("Campaign not found.", 404);

    const templateRecord =
      campaign.bulkMessages.find((bm) => {
        const m = decodeBulkMeta(bm.audienceFilter);
        return m.isTemplateRecord || Boolean(m.templateName);
      }) ?? null;
    if (!templateRecord) {
      return apiError("This campaign has not been submitted to Meta yet.", 404);
    }

    const meta = decodeBulkMeta(templateRecord.audienceFilter);
    if (!meta.templateName) {
      return apiError("Template name is missing for this campaign.", 400);
    }

    const auth = await resolveWhatsAppCloudAuth(user.id);
    if (!auth) {
      return apiError("Connect WhatsApp Cloud API under Integrations to check status.", 409);
    }

    const fetched = await fetchMetaMessageTemplates(auth, meta.templateName);
    if (!fetched.ok) {
      return apiError(fetched.error, 502);
    }

    const matched =
      fetched.templates.find(
        (t) =>
          (meta.metaTemplateId && t.id === meta.metaTemplateId) ||
          (t.name === meta.templateName &&
            (!meta.templateLanguage || t.language === meta.templateLanguage))
      ) || fetched.templates.find((t) => t.name === meta.templateName);

    if (!matched) {
      return apiError(
        `Template "${meta.templateName}" was not found in Meta WhatsApp Manager.`,
        404
      );
    }

    const prevStatus = meta.metaTemplateStatus;
    const checkedIso = new Date().toISOString();
    meta.metaTemplateId = matched.id;
    meta.metaTemplateStatus = matched.status;
    meta.metaRejectionReason = matched.rejectedReason;
    meta.messageCategory = matched.category === "UTILITY" ? "UTILITY" : "MARKETING";
    meta.templateHeaderHasImage = matched.hasImageHeader;
    meta.metaLastCheckedAt = checkedIso;

    await prisma.bulkMessage.update({
      where: { id: templateRecord.id },
      data: { audienceFilter: encodeBulkMeta(meta) },
    });

    if (prevStatus !== matched.status && (matched.status === "APPROVED" || matched.status === "REJECTED")) {
      await prisma.notification.create({
        data: {
          userId: user.id,
          title:
            matched.status === "APPROVED"
              ? "Campaign approved by Meta!"
              : "Meta template rejected",
          message:
            matched.status === "APPROVED"
              ? `"${campaign.name}" is APPROVED and ready to send.`
              : `"${campaign.name}" was rejected: ${matched.rejectedReason || "Check Meta guidelines."}`,
          category: "CAMPAIGN",
          actionUrl: `/campaigns/${campaign.id}`,
        },
      });
    }

    return apiOk({
      metaTemplate: {
        id: matched.id,
        name: matched.name,
        language: matched.language,
        category: matched.category,
        status: matched.status,
        rejectionReason: matched.rejectedReason,
        hasImageHeader: matched.hasImageHeader,
        variableCount: matched.variableCount,
        submittedAt: meta.metaSubmittedAt ?? null,
        lastCheckedAt: checkedIso,
      },
    });
  });
}
