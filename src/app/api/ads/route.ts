import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { withProtectedRoute } from "@/lib/auth";
import { apiError, apiOk } from "@/lib/security";
import { adCampaignCreateSchema } from "@/lib/validation";
import {
  getMetaAdsCapabilities,
  launchLiveMetaAdForUser,
} from "@/lib/meta-ads";
import { getOrCreateWallet } from "@/lib/wallet";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const platform = request.nextUrl.searchParams.get("platform")?.trim();
    const [ads, wallet, capabilities] = await Promise.all([
      prisma.adCampaign.findMany({
        where: {
          userId: user.id,
          ...(platform && platform !== "ALL" ? { platform } : {}),
        },
        orderBy: { createdAt: "desc" },
      }),
      getOrCreateWallet(user.id, user.currency),
      getMetaAdsCapabilities(user.id, user.currency),
    ]);

    return apiOk({ ads, wallet, capabilities });
  });
}

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const body = await request.json();
    const data = adCampaignCreateSchema.parse(body);

    let verifiedCampaignId: string | null = null;
    if (data.campaignId) {
      const parent = await prisma.campaign.findFirst({
        where: { id: data.campaignId, userId: user.id },
        select: { id: true },
      });
      verifiedCampaignId = parent?.id ?? null;
    }

    // Option 0: Local tracking only (preserves existing default behavior)
    if (data.billingMode === "TRACK_ONLY") {
      const ad = await prisma.adCampaign.create({
        data: {
          userId: user.id,
          campaignId: verifiedCampaignId,
          name: data.name,
          platform: data.platform,
          objective: data.objective,
          billingMode: "TRACK_ONLY",
          syncStatus: "LOCAL",
          status: data.status,
          dailyBudgetCents: data.dailyBudgetCents,
          spendCents: data.spendCents,
          impressionsCount: data.impressionsCount,
          clicksCount: data.clicksCount,
          conversionsCount: data.conversionsCount,
          revenueCents: data.revenueCents,
          headline: data.headline ?? null,
          primaryText: data.primaryText ?? null,
          destinationUrl: data.destinationUrl ?? null,
          callToAction: data.callToAction ?? null,
          mediaUrl: data.mediaUrl ?? null,
          targetingJson: data.targeting ? JSON.stringify(data.targeting) : null,
          placementsJson: data.placements ? JSON.stringify(data.placements) : null,
          startDate: data.startTime
            ? new Date(data.startTime)
            : data.status === "ACTIVE"
              ? new Date()
              : null,
          endDate: data.endTime ? new Date(data.endTime) : null,
        },
      });
      return apiOk({ ad }, 201);
    }

    // Live Meta Ads (OWN_ACCOUNT or PREPAID_WALLET)
    if (data.platform !== "META_ADS") {
      return apiError(
        "Live billing execution is currently supported for Meta Ads (Instagram & Facebook) only.",
        400
      );
    }

    if (data.budgetType === "LIFETIME") {
      if (data.lifetimeBudgetCents < 100) {
        return apiError(
          "Lifetime budget must be at least 100 minor units (e.g. $1.00 or ₹1.00).",
          400
        );
      }
      if (!data.endTime) {
        return apiError(
          "Pick an end date & time for Lifetime Budget campaigns.",
          400
        );
      }
    }

    const result = await launchLiveMetaAdForUser({
      userId: user.id,
      currency: user.currency,
      locale: user.locale,
      country: user.country,
      campaignId: verifiedCampaignId,
      name: data.name,
      objective: data.objective,
      billingMode: data.billingMode,
      status: data.status === "PAUSED" ? "PAUSED" : "ACTIVE",
      budgetType: data.budgetType,
      dailyBudgetCents: data.dailyBudgetCents,
      lifetimeBudgetCents: data.lifetimeBudgetCents,
      lifetimeCapCents: data.lifetimeCapCents,
      startTime: data.startTime ?? null,
      endTime: data.endTime ?? null,
      specialAdCategories: data.specialAdCategories,
      pixelId: data.pixelId ?? null,
      customEventType: data.customEventType ?? null,
      placements: data.placements,
      headline: data.headline ?? "",
      primaryText: data.primaryText ?? "",
      description: data.description ?? null,
      destinationUrl: data.destinationUrl ?? "",
      destinationType: data.destinationType,
      callToAction: data.callToAction,
      mediaUrl: data.mediaUrl ?? null,
      targeting: data.targeting,
    });

    if (!result.ok) {
      return apiError(result.error, result.status);
    }
    return apiOk(
      { ad: result.ad, ...(result.wallet ? { wallet: result.wallet } : {}) },
      201
    );
  });
}
