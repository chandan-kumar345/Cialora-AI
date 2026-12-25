import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  GAMIFICATION_CAMPAIGN_TYPE,
  GAMIFICATION_SPIN_ACTION,
  decodeSpinConfig,
  sendGamificationWhatsAppReward,
  type SpinEntryRecord,
} from "@/lib/gamification";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";

type RouteParams = { params: Promise<{ id: string }> };

const resendSchema = z.object({
  entryId: z.string().trim().min(1).max(80),
});

export async function POST(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const { entryId } = resendSchema.parse(await request.json());

    const campaign = await prisma.campaign.findFirst({
      where: { id, userId: user.id, type: GAMIFICATION_CAMPAIGN_TYPE },
    });
    if (!campaign) return apiError("Spin & Win campaign not found.", 404);

    const logs = await prisma.auditLog.findMany({
      where: {
        userId: user.id,
        action: GAMIFICATION_SPIN_ACTION,
        entityType: "Campaign",
        entityId: campaign.id,
      },
      orderBy: { createdAt: "desc" },
      take: 300,
    });

    const targetLog = logs.find((l) => {
      if (!l.metadataJson) return false;
      try {
        const parsed = JSON.parse(l.metadataJson) as Partial<SpinEntryRecord>;
        return parsed.entryId === entryId || l.id === entryId;
      } catch {
        return false;
      }
    });
    if (!targetLog?.metadataJson) return apiError("Spin entry not found.", 404);

    const entry = JSON.parse(targetLog.metadataJson) as SpinEntryRecord;
    const config = decodeSpinConfig(campaign.actionsJson, campaign.footerText || "spin");

    const waResult = await sendGamificationWhatsAppReward({
      userId: user.id,
      phone: entry.phone,
      name: entry.name,
      rewardLabel: entry.rewardLabel,
      couponCode: entry.couponCode,
      birthday: entry.birthday,
      anniversary: entry.anniversary,
      config,
    });

    const nextEntry: SpinEntryRecord = {
      ...entry,
      waStatus: waResult.status,
      waProvider: waResult.provider,
      waMessageId: waResult.messageId,
      waError: waResult.error,
    };

    await prisma.auditLog.update({
      where: { id: targetLog.id },
      data: { metadataJson: JSON.stringify(nextEntry) },
    });

    if (waResult.status === "SENT" && entry.waStatus !== "SENT") {
      await prisma.campaign.update({
        where: { id: campaign.id },
        data: { sentCount: { increment: 1 }, deliveredCount: { increment: 1 } },
      });
    }

    return apiOk({ ok: waResult.status === "SENT", waResult, entry: nextEntry });
  });
}

export async function DELETE(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const res = await prisma.campaign.deleteMany({
      where: { id, userId: user.id, type: GAMIFICATION_CAMPAIGN_TYPE },
    });
    if (res.count === 0) return apiError("Spin & Win campaign not found.", 404);
    return apiOk({ ok: true });
  });
}
