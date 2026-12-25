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

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const auth = await resolveWhatsAppCloudAuth(user.id);
    if (!auth) {
      return apiError("Connect WhatsApp Cloud API under Integrations first.", 409);
    }

    const fetched = await fetchMetaMessageTemplates(auth);
    if (!fetched.ok) {
      return apiError(fetched.error, 502);
    }

    const campaigns = await prisma.campaign.findMany({
      where: { userId: user.id, channel: "WHATSAPP" },
      include: {
        bulkMessages: {
          orderBy: { createdAt: "desc" },
          take: 5,
        },
      },
      take: 100,
    });

    const checkedIso = new Date().toISOString();
    let updatedCount = 0;
    let newlyApproved = 0;

    for (const camp of campaigns) {
      const tplRec =
        camp.bulkMessages.find((bm) => {
          const m = decodeBulkMeta(bm.audienceFilter);
          return m.isTemplateRecord || Boolean(m.templateName);
        }) ?? null;
      if (!tplRec) continue;

      const meta = decodeBulkMeta(tplRec.audienceFilter);
      if (!meta.templateName) continue;

      const matched =
        fetched.templates.find(
          (t) =>
            (meta.metaTemplateId && t.id === meta.metaTemplateId) ||
            (t.name === meta.templateName &&
              (!meta.templateLanguage || t.language === meta.templateLanguage))
        ) || fetched.templates.find((t) => t.name === meta.templateName);

      if (!matched) continue;

      const prevStatus = meta.metaTemplateStatus;
      meta.metaTemplateId = matched.id;
      meta.metaTemplateStatus = matched.status;
      meta.metaRejectionReason = matched.rejectedReason;
      meta.messageCategory = matched.category === "UTILITY" ? "UTILITY" : "MARKETING";
      meta.templateHeaderHasImage = matched.hasImageHeader;
      meta.metaLastCheckedAt = checkedIso;

      await prisma.bulkMessage.update({
        where: { id: tplRec.id },
        data: { audienceFilter: encodeBulkMeta(meta) },
      });
      updatedCount += 1;
      if (prevStatus !== "APPROVED" && matched.status === "APPROVED") {
        newlyApproved += 1;
        await prisma.notification.create({
          data: {
            userId: user.id,
            title: "Campaign approved by Meta!",
            message: `"${camp.name}" is now APPROVED and ready to send.`,
            category: "CAMPAIGN",
            actionUrl: `/campaigns/${camp.id}`,
          },
        });
      }
    }

    return apiOk({
      checkedTemplates: fetched.templates.length,
      updatedCount,
      newlyApproved,
    });
  });
}
