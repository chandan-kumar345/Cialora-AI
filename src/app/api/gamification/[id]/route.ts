import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  GAMIFICATION_CAMPAIGN_TYPE,
  GAMIFICATION_SPIN_ACTION,
  decodeSpinConfig,
  getRewardRedemptionStatus,
  getSpinCampaignAvailability,
  getUpcomingSpecialDates,
  sendGamificationWhatsAppReward,
  type SpinEntryRecord,
} from "@/lib/gamification";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";

type RouteParams = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const campaign = await prisma.campaign.findFirst({
      where: { id, userId: user.id, type: GAMIFICATION_CAMPAIGN_TYPE },
    });
    if (!campaign) return apiError("Gamification campaign not found.", 404);

    const config = decodeSpinConfig(campaign.actionsJson, campaign.footerText || "spin");
    const logs = await prisma.auditLog.findMany({
      where: {
        userId: user.id,
        action: GAMIFICATION_SPIN_ACTION,
        entityType: "Campaign",
        entityId: campaign.id,
      },
      orderBy: { createdAt: "desc" },
      take: 1000,
      select: { id: true, metadataJson: true, createdAt: true },
    });

    const entries = logs
      .map((row) => {
        if (!row.metadataJson) return null;
        try {
          const parsed = JSON.parse(row.metadataJson) as Partial<SpinEntryRecord>;
          const rec: SpinEntryRecord = {
            entryId: parsed.entryId || row.id,
            slug: parsed.slug || config.slug,
            name: parsed.name || "Customer",
            phone: parsed.phone || "",
            email: parsed.email ?? null,
            birthday: parsed.birthday ?? null,
            anniversary: parsed.anniversary ?? null,
            familyDetails: parsed.familyDetails ?? null,
            rewardSliceId: parsed.rewardSliceId || "",
            rewardLabel: parsed.rewardLabel || "",
            couponCode: parsed.couponCode || "",
            isNoPrize: Boolean(parsed.isNoPrize),
            waStatus:
              parsed.waStatus === "SENT" || parsed.waStatus === "FAILED"
                ? parsed.waStatus
                : "NOT_CONFIGURED",
            waProvider: parsed.waProvider ?? null,
            waMessageId: parsed.waMessageId ?? null,
            waError: parsed.waError ?? null,
            spunAt: parsed.spunAt || row.createdAt.toISOString(),
            redeemed: parsed.redeemed === true,
            redeemedAt: parsed.redeemedAt ?? null,
            redeemedNote: parsed.redeemedNote ?? null,
            redeemedBy: parsed.redeemedBy ?? null,
            gameType: parsed.gameType === "JELLY_POP" ? "JELLY_POP" : "SPIN_WHEEL",
            gameScore: typeof parsed.gameScore === "number" ? parsed.gameScore : null,
            gameMaxCombo:
              typeof parsed.gameMaxCombo === "number" ? parsed.gameMaxCombo : null,
          };
          const sliceColor =
            config.slices.find((s) => s.id === rec.rewardSliceId)?.color ||
            config.slices.find((s) => s.label === rec.rewardLabel)?.color ||
            "#7C3AED";
          const red = getRewardRedemptionStatus(rec, config.expiresDays);
          return {
            ...rec,
            campaignId: campaign.id,
            campaignName: campaign.name,
            expiresDays: config.expiresDays,
            sliceColor,
            redemptionStatus: red.status,
            expiresAt: red.expiresAt,
          };
        } catch {
          return null;
        }
      })
      .filter((e): e is NonNullable<typeof e> => Boolean(e));

    const uniquePhones = new Set(entries.map((e) => e.phone.replace(/\D/g, "")).filter(Boolean));
    const stockUsedBySliceId: Record<string, number> = {};
    for (const e of entries) {
      if (e.rewardSliceId) {
        stockUsedBySliceId[e.rewardSliceId] = (stockUsedBySliceId[e.rewardSliceId] || 0) + 1;
      }
    }
    const totalWeight = config.slices.reduce((sum, s) => sum + Math.max(0, s.weight), 0);
    const sliceBreakdown = config.slices.map((s) => {
      const won = stockUsedBySliceId[s.id] || 0;
      const targetPct = totalWeight > 0 ? Math.round((Math.max(0, s.weight) / totalWeight) * 100) : 0;
      const actualPct = entries.length > 0 ? Math.round((won / entries.length) * 100) : 0;
      return {
        id: s.id,
        label: s.label,
        color: s.color,
        isNoPrize: Boolean(s.isNoPrize),
        stockLimit: s.stockLimit ?? null,
        won,
        targetPct,
        actualPct,
      };
    });

    const rewardsWon = entries.filter((e) => !e.isNoPrize).length;
    const redeemedCount = entries.filter((e) => e.redeemed).length;
    const availability = getSpinCampaignAvailability(config, entries.length);
    const upcomingDates = getUpcomingSpecialDates(entries, 30);

    return apiOk({
      campaign: {
        id: campaign.id,
        name: campaign.name,
        slug: config.slug,
        status: campaign.status,
        availabilityStatus: availability.status,
        leadCount: campaign.leadCount,
        createdAt: campaign.createdAt.toISOString(),
        updatedAt: campaign.updatedAt.toISOString(),
        config,
        stockUsedBySliceId,
      },
      entries,
      sliceBreakdown,
      upcomingDates,
      stats: {
        totalPlays: entries.length,
        uniqueCustomers: uniquePhones.size,
        rewardsWon,
        redeemedCount,
        redemptionRate: rewardsWon > 0 ? Math.round((redeemedCount / rewardsWon) * 100) : 0,
        activeCoupons: entries.filter((e) => e.redemptionStatus === "ACTIVE").length,
        expiredCoupons: entries.filter((e) => e.redemptionStatus === "EXPIRED").length,
        waSent: entries.filter((e) => e.waStatus === "SENT").length,
        waFailed: entries.filter((e) => e.waStatus === "FAILED").length,
      },
    });
  });
}

const resendSchema = z.object({
  entryId: z.string().trim().min(1).max(80),
});

const redeemSchema = z.object({
  entryId: z.string().trim().min(1).max(80),
  redeemed: z.boolean(),
  note: z.string().trim().max(240).nullable().optional(),
});

async function findSpinEntryLog(userId: string, campaignId: string, entryId: string) {
  const logs = await prisma.auditLog.findMany({
    where: {
      userId,
      action: GAMIFICATION_SPIN_ACTION,
      entityType: "Campaign",
      entityId: campaignId,
    },
    orderBy: { createdAt: "desc" },
    take: 1000,
  });

  return (
    logs.find((l) => {
      if (!l.metadataJson) return false;
      try {
        const parsed = JSON.parse(l.metadataJson) as Partial<SpinEntryRecord>;
        return parsed.entryId === entryId || l.id === entryId;
      } catch {
        return false;
      }
    }) || null
  );
}

export async function POST(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const { entryId } = resendSchema.parse(await request.json());

    const campaign = await prisma.campaign.findFirst({
      where: { id, userId: user.id, type: GAMIFICATION_CAMPAIGN_TYPE },
    });
    if (!campaign) return apiError("Spin & Win campaign not found.", 404);

    const targetLog = await findSpinEntryLog(user.id, campaign.id, entryId);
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

export async function PATCH(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const { entryId, redeemed, note } = redeemSchema.parse(await request.json());

    const campaign = await prisma.campaign.findFirst({
      where: { id, userId: user.id, type: GAMIFICATION_CAMPAIGN_TYPE },
      select: { id: true },
    });
    if (!campaign) return apiError("Spin & Win campaign not found.", 404);

    const targetLog = await findSpinEntryLog(user.id, campaign.id, entryId);
    if (!targetLog?.metadataJson) return apiError("Spin entry not found.", 404);

    const entry = JSON.parse(targetLog.metadataJson) as SpinEntryRecord;
    if (entry.isNoPrize && redeemed) {
      return apiError("No-prize spins cannot be marked as redeemed.", 400);
    }

    const nextEntry: SpinEntryRecord = {
      ...entry,
      redeemed,
      redeemedAt: redeemed ? entry.redeemedAt || new Date().toISOString() : null,
      redeemedBy: redeemed ? user.email || "staff" : null,
      redeemedNote:
        note !== undefined ? (note?.trim() || null) : redeemed ? (entry.redeemedNote ?? null) : null,
    };

    await prisma.auditLog.update({
      where: { id: targetLog.id },
      data: { metadataJson: JSON.stringify(nextEntry) },
    });

    return apiOk({ ok: true, entry: nextEntry });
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
