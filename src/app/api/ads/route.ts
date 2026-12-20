import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { withProtectedRoute } from "@/lib/auth";
import { formatCurrency } from "@/lib/format";
import { apiError, apiOk } from "@/lib/security";
import { adCampaignCreateSchema } from "@/lib/validation";
import {
  createMetaAdStack,
  getCustomerAdConnection,
  getMasterAdConnection,
  getMetaAdsCapabilities,
} from "@/lib/meta-ads";
import {
  computeFeeCents,
  getOrCreateWallet,
  getPlatformFeePercent,
  getWalletSafetyBufferCents,
  releaseWalletReserve,
  reserveWalletFundsForAd,
} from "@/lib/wallet";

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

    // Option 0: Local tracking only (preserves existing default behavior)
    if (data.billingMode === "TRACK_ONLY") {
      const ad = await prisma.adCampaign.create({
        data: {
          userId: user.id,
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
          startDate: data.status === "ACTIVE" ? new Date() : null,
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

    const headline = data.headline?.trim() || "";
    const primaryText = data.primaryText?.trim() || "";
    const destinationUrl = data.destinationUrl?.trim() || "";
    const callToAction = data.callToAction ?? "LEARN_MORE";
    const placements =
      data.placements && data.placements.length > 0
        ? data.placements
        : (["INSTAGRAM", "FACEBOOK"] as Array<"INSTAGRAM" | "FACEBOOK">);
    const targeting = data.targeting ?? {
      countries: [user.country || "US"].map((c) =>
        /^[A-Z]{2}$/i.test(c) ? c.toUpperCase() : "US"
      ),
      ageMin: 18,
      ageMax: 65,
    };

    if (targeting.ageMin > targeting.ageMax) {
      return apiError("Minimum age cannot exceed maximum age.", 400);
    }
    if (!headline || !primaryText || !destinationUrl) {
      return apiError(
        "Headline, primary ad text, and destination URL are required to launch a live Meta ad.",
        400
      );
    }
    if (data.dailyBudgetCents < 100) {
      return apiError(
        "Daily budget must be at least 100 minor units (e.g. $1.00 or ₹1.00) to launch on Meta.",
        400
      );
    }

    const targetStatus: "ACTIVE" | "PAUSED" =
      data.status === "PAUSED" ? "PAUSED" : "ACTIVE";

    // Option 2: Customer's own Meta Ad Account
    if (data.billingMode === "OWN_ACCOUNT") {
      const conn = await getCustomerAdConnection(user.id);
      if (!conn) {
        return apiError(
          "Connect your own Meta Ad Account in Integrations first (via Facebook OAuth with Ads permission or manual META_MARKETING credentials).",
          400
        );
      }
      if (!conn.pageId) {
        return apiError(
          "Connect a Facebook Page before launching Instagram or Facebook ads.",
          400
        );
      }

      let created;
      try {
        created = await createMetaAdStack(conn, {
          name: data.name,
          objective: data.objective,
          status: targetStatus,
          dailyBudgetCents: data.dailyBudgetCents,
          placements,
          headline,
          primaryText,
          destinationUrl,
          callToAction,
          mediaUrl: data.mediaUrl ?? null,
          targeting,
        });
      } catch (err) {
        return apiError(
          err instanceof Error
            ? err.message
            : "Meta Marketing API rejected this campaign.",
          502
        );
      }

      const ad = await prisma.adCampaign.create({
        data: {
          userId: user.id,
          name: data.name,
          platform: "META_ADS",
          objective: data.objective,
          billingMode: "OWN_ACCOUNT",
          status: targetStatus,
          syncStatus: "LIVE",
          adAccountId: conn.adAccountId,
          metaCampaignId: created.metaCampaignId,
          metaAdSetId: created.metaAdSetId,
          metaCreativeId: created.metaCreativeId,
          metaAdId: created.metaAdId,
          pageId: conn.pageId,
          instagramActorId: conn.instagramActorId,
          placementsJson: JSON.stringify(placements),
          headline,
          primaryText,
          destinationUrl,
          callToAction,
          mediaUrl: data.mediaUrl ?? null,
          targetingJson: JSON.stringify(targeting),
          dailyBudgetCents: data.dailyBudgetCents,
          startDate: targetStatus === "ACTIVE" ? new Date() : null,
          lastSyncedAt: new Date(),
        },
      });

      return apiOk({ ad }, 201);
    }

    // Option 1: Prepaid Wallet running on platform master Meta Ad Account
    const master = getMasterAdConnection();
    if (!master) {
      return apiError(
        "Prepaid Ads Wallet execution is not enabled yet on this server (META_MASTER_AD_ACCOUNT_ID / META_MASTER_ACCESS_TOKEN missing).",
        503
      );
    }

    const fbIgRows = await prisma.integrationConnection.findMany({
      where: {
        userId: user.id,
        provider: { in: ["FACEBOOK", "INSTAGRAM"] },
        status: "CONNECTED",
      },
      select: { provider: true, providerAccountId: true },
    });
    const fbPageId = fbIgRows.find((r) => r.provider === "FACEBOOK")?.providerAccountId || null;
    const igActorId = fbIgRows.find((r) => r.provider === "INSTAGRAM")?.providerAccountId || null;
    const effectivePageId = fbPageId || master.pageId;
    const effectiveIgActorId = igActorId || master.instagramActorId;

    if (!effectivePageId) {
      return apiError(
        "Connect your Facebook Page in Integrations first to run ads on Instagram or Facebook.",
        400
      );
    }

    const wallet = await getOrCreateWallet(user.id, user.currency);
    const safetyBuffer = getWalletSafetyBufferCents(wallet.currency);
    const lifetimeCapCents = Math.round(data.lifetimeCapCents ?? 0);

    if (lifetimeCapCents < data.dailyBudgetCents) {
      return apiError(
        "Wallet lifetime spend cap must be greater than or equal to the daily budget.",
        400
      );
    }
    if (lifetimeCapCents <= safetyBuffer) {
      return apiError(
        `Wallet lifetime cap must exceed the safety buffer (${formatCurrency(
          safetyBuffer,
          wallet.currency,
          user.locale
        )}).`,
        400
      );
    }

    const feePercent = getPlatformFeePercent();
    const feeCents = computeFeeCents(lifetimeCapCents, feePercent);
    const reserveCents = lifetimeCapCents + feeCents;

    // 1. Create draft campaign row so ledger entries reference a real adCampaignId
    const draft = await prisma.adCampaign.create({
      data: {
        userId: user.id,
        name: data.name,
        platform: "META_ADS",
        objective: data.objective,
        billingMode: "PREPAID_WALLET",
        status: "DRAFT",
        syncStatus: "PENDING_RESERVE",
        adAccountId: master.adAccountId,
        pageId: effectivePageId,
        instagramActorId: effectiveIgActorId,
        placementsJson: JSON.stringify(placements),
        headline,
        primaryText,
        destinationUrl,
        callToAction,
        mediaUrl: data.mediaUrl ?? null,
        targetingJson: JSON.stringify(targeting),
        dailyBudgetCents: data.dailyBudgetCents,
        lifetimeCapCents,
        reservedCents: 0,
      },
    });

    // 2. Atomically reserve spend cap + optional platform fee from wallet balance
    const formattedReserve = formatCurrency(
      reserveCents,
      wallet.currency,
      user.locale
    );
    const reserveRes = await reserveWalletFundsForAd({
      userId: user.id,
      currency: wallet.currency,
      adCampaignId: draft.id,
      reserveCents,
      description: `Reserved ${formattedReserve} for "${data.name}"`,
    });

    if (!reserveRes.ok) {
      await prisma.adCampaign.deleteMany({
        where: { id: draft.id, userId: user.id },
      });
      return apiError(
        `Insufficient wallet balance. Required ${formattedReserve} (cap${
          feePercent > 0 ? ` + ${feePercent}% platform fee` : ""
        }). Add funds in your Ads Wallet first.`,
        402
      );
    }

    // 3. Create live Meta ad stack with a hard Meta campaign spend_cap
    let created;
    try {
      created = await createMetaAdStack(
        {
          ...master,
          pageId: effectivePageId,
          instagramActorId: effectiveIgActorId,
        },
        {
          name: data.name,
          objective: data.objective,
          status: targetStatus,
          dailyBudgetCents: data.dailyBudgetCents,
          spendCapCents: lifetimeCapCents,
          placements,
          headline,
          primaryText,
          destinationUrl,
          callToAction,
          mediaUrl: data.mediaUrl ?? null,
          targeting,
        }
      );
    } catch (err) {
      // Full atomic refund of reserved funds if Meta fails to launch the ad
      await releaseWalletReserve({
        userId: user.id,
        currency: wallet.currency,
        adCampaignId: draft.id,
        releaseCents: reserveCents,
        reason: `Refunded reserve after Meta launch failure for "${data.name}"`,
        idempotencyKey: `release:rollback:${draft.id}`,
      });
      await prisma.adCampaign.deleteMany({
        where: { id: draft.id, userId: user.id },
      });
      return apiError(
        err instanceof Error
          ? `${err.message} Reserved wallet funds were automatically refunded.`
          : "Meta Marketing API rejected this campaign. Reserved funds were refunded.",
        502
      );
    }

    const ad = await prisma.adCampaign.update({
      where: { id: draft.id },
      data: {
        status: targetStatus,
        syncStatus: "LIVE",
        reservedCents: reserveCents,
        metaCampaignId: created.metaCampaignId,
        metaAdSetId: created.metaAdSetId,
        metaCreativeId: created.metaCreativeId,
        metaAdId: created.metaAdId,
        startDate: targetStatus === "ACTIVE" ? new Date() : null,
        lastSyncedAt: new Date(),
      },
    });

    return apiOk({ ad, wallet: reserveRes.wallet }, 201);
  });
}
