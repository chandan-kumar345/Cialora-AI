import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { withProtectedRoute } from "@/lib/auth";
import { apiError, apiOk } from "@/lib/security";
import { adCampaignUpdateSchema } from "@/lib/validation";
import {
  deleteMetaCampaign,
  fetchMetaCampaignInsights,
  resolveConnectionForAd,
  updateMetaAdSetBudget,
  updateMetaCampaignStatus,
} from "@/lib/meta-ads";
import {
  getPlatformFeePercent,
  getWalletSafetyBufferCents,
  releaseWalletReserve,
  settleIncrementalAdSpend,
} from "@/lib/wallet";

export const runtime = "nodejs";

type RouteParams = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const existing = await prisma.adCampaign.findFirst({
      where: { id, userId: user.id },
    });
    if (!existing) return apiError("Ad campaign not found.", 404);

    const body = await request.json();
    const data = adCampaignUpdateSchema.parse(body);

    const isMetaLive =
      Boolean(existing.metaCampaignId) &&
      (existing.billingMode === "OWN_ACCOUNT" ||
        existing.billingMode === "PREPAID_WALLET");

    let nextReserved = existing.reservedCents;
    let nextBilled = existing.billedSpendCents;
    let nextSyncStatus = existing.syncStatus;
    let nextLastError = existing.lastError;
    let settledMetrics: {
      spendCents?: number;
      impressionsCount?: number;
      clicksCount?: number;
      conversionsCount?: number;
      revenueCents?: number;
    } = {};

    if (isMetaLive && existing.metaCampaignId) {
      const conn = await resolveConnectionForAd(existing);

      // Block resuming low-balance prepaid ads until reserve exceeds buffer
      if (
        data.status === "ACTIVE" &&
        existing.billingMode === "PREPAID_WALLET"
      ) {
        const safetyBuffer = getWalletSafetyBufferCents(user.currency);
        if (
          existing.syncStatus === "PAUSED_LOW_BALANCE" ||
          existing.reservedCents <= safetyBuffer
        ) {
          return apiError(
            "Remaining prepaid reserve on this campaign has reached the safety buffer. Top up your wallet and launch a new campaign to keep running ads.",
            402
          );
        }
      }

      if (data.status === "COMPLETED") {
        if (conn) {
          await updateMetaCampaignStatus(
            conn,
            existing.metaCampaignId,
            "PAUSED"
          ).catch(() => undefined);

          // Best-effort final insights pull & settlement before releasing unspent reserve
          const insights = await fetchMetaCampaignInsights(
            conn,
            existing.metaCampaignId,
            conn.currency || user.currency
          ).catch(() => null);

          if (insights) {
            settledMetrics = insights;
            if (existing.billingMode === "PREPAID_WALLET") {
              const settled = await settleIncrementalAdSpend({
                userId: user.id,
                currency: user.currency,
                adCampaignId: existing.id,
                adName: existing.name,
                previousBilledSpendCents: existing.billedSpendCents,
                newTotalSpendCents: insights.spendCents,
                adReservedCents: existing.reservedCents,
                lifetimeCapCents: existing.lifetimeCapCents,
                feePercent: getPlatformFeePercent(),
              });
              nextReserved = settled.newReservedCents;
              nextBilled = settled.newBilledSpendCents;
            }
          }
        }

        if (existing.billingMode === "PREPAID_WALLET" && nextReserved > 0) {
          await releaseWalletReserve({
            userId: user.id,
            currency: user.currency,
            adCampaignId: existing.id,
            releaseCents: nextReserved,
            reason: `Released unspent reserve after completing "${existing.name}"`,
            idempotencyKey: `release:complete:${existing.id}`,
          });
          nextReserved = 0;
        }
        nextSyncStatus = "COMPLETED";
        nextLastError = null;
      } else {
        // Sync ACTIVE / PAUSED status transitions to Meta
        if (
          data.status !== undefined &&
          data.status !== existing.status &&
          (data.status === "ACTIVE" || data.status === "PAUSED")
        ) {
          if (!conn) {
            return apiError(
              "Meta Ad Account credentials are missing or disconnected.",
              400
            );
          }
          try {
            await updateMetaCampaignStatus(
              conn,
              existing.metaCampaignId,
              data.status
            );
            nextSyncStatus = "LIVE";
            nextLastError = null;
          } catch (err) {
            return apiError(
              err instanceof Error
                ? err.message
                : "Failed to update campaign status on Meta.",
              502
            );
          }
        }

        // Sync daily budget updates to Meta Ad Set
        if (
          data.dailyBudgetCents !== undefined &&
          data.dailyBudgetCents !== existing.dailyBudgetCents &&
          existing.metaAdSetId
        ) {
          if (
            existing.billingMode === "PREPAID_WALLET" &&
            data.dailyBudgetCents > existing.lifetimeCapCents
          ) {
            return apiError(
              "Daily budget cannot exceed the campaign's reserved lifetime cap.",
              400
            );
          }
          if (!conn) {
            return apiError(
              "Meta Ad Account credentials are missing or disconnected.",
              400
            );
          }
          try {
            await updateMetaAdSetBudget(
              conn,
              existing.metaAdSetId,
              data.dailyBudgetCents
            );
          } catch (err) {
            return apiError(
              err instanceof Error
                ? err.message
                : "Failed to update daily budget on Meta.",
              502
            );
          }
        }
      }
    }

    const allowManualMetrics = existing.billingMode === "TRACK_ONLY";
    const ad = await prisma.adCampaign.update({
      where: { id: existing.id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(allowManualMetrics && data.platform !== undefined
          ? { platform: data.platform }
          : {}),
        ...(allowManualMetrics && data.objective !== undefined
          ? { objective: data.objective }
          : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.dailyBudgetCents !== undefined
          ? { dailyBudgetCents: data.dailyBudgetCents }
          : {}),
        ...(allowManualMetrics && data.spendCents !== undefined
          ? { spendCents: data.spendCents }
          : settledMetrics.spendCents !== undefined
            ? { spendCents: settledMetrics.spendCents }
            : {}),
        ...(allowManualMetrics && data.impressionsCount !== undefined
          ? { impressionsCount: data.impressionsCount }
          : settledMetrics.impressionsCount !== undefined
            ? { impressionsCount: settledMetrics.impressionsCount }
            : {}),
        ...(allowManualMetrics && data.clicksCount !== undefined
          ? { clicksCount: data.clicksCount }
          : settledMetrics.clicksCount !== undefined
            ? { clicksCount: settledMetrics.clicksCount }
            : {}),
        ...(allowManualMetrics && data.conversionsCount !== undefined
          ? { conversionsCount: data.conversionsCount }
          : settledMetrics.conversionsCount !== undefined
            ? { conversionsCount: settledMetrics.conversionsCount }
            : {}),
        ...(allowManualMetrics && data.revenueCents !== undefined
          ? { revenueCents: data.revenueCents }
          : settledMetrics.revenueCents !== undefined
            ? { revenueCents: settledMetrics.revenueCents }
            : {}),
        ...(isMetaLive
          ? {
              reservedCents: nextReserved,
              billedSpendCents: nextBilled,
              syncStatus: nextSyncStatus,
              lastError: nextLastError,
              lastSyncedAt: new Date(),
            }
          : {}),
      },
    });

    return apiOk({ ad });
  });
}

export async function DELETE(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const existing = await prisma.adCampaign.findFirst({
      where: { id, userId: user.id },
    });
    if (!existing) return apiError("Ad campaign not found.", 404);

    if (
      existing.metaCampaignId &&
      (existing.billingMode === "OWN_ACCOUNT" ||
        existing.billingMode === "PREPAID_WALLET")
    ) {
      const conn = await resolveConnectionForAd(existing);
      if (conn) {
        // Pull final insights before deleting/pausing so prepaid spend settles accurately
        let finalReserve = existing.reservedCents;
        if (existing.billingMode === "PREPAID_WALLET" && finalReserve > 0) {
          const insights = await fetchMetaCampaignInsights(
            conn,
            existing.metaCampaignId,
            conn.currency || user.currency
          ).catch(() => null);
          if (insights) {
            const settled = await settleIncrementalAdSpend({
              userId: user.id,
              currency: user.currency,
              adCampaignId: existing.id,
              adName: existing.name,
              previousBilledSpendCents: existing.billedSpendCents,
              newTotalSpendCents: insights.spendCents,
              adReservedCents: finalReserve,
              lifetimeCapCents: existing.lifetimeCapCents,
              feePercent: getPlatformFeePercent(),
            });
            finalReserve = settled.newReservedCents;
          }
        }

        await deleteMetaCampaign(conn, existing.metaCampaignId).catch(
          () => undefined
        );

        if (existing.billingMode === "PREPAID_WALLET" && finalReserve > 0) {
          await releaseWalletReserve({
            userId: user.id,
            currency: user.currency,
            adCampaignId: existing.id,
            releaseCents: finalReserve,
            reason: `Released unspent reserve after deleting "${existing.name}"`,
            idempotencyKey: `release:delete:${existing.id}`,
          });
        }
      } else if (
        existing.billingMode === "PREPAID_WALLET" &&
        existing.reservedCents > 0
      ) {
        await releaseWalletReserve({
          userId: user.id,
          currency: user.currency,
          adCampaignId: existing.id,
          releaseCents: existing.reservedCents,
          reason: `Released reserve after deleting "${existing.name}"`,
          idempotencyKey: `release:delete:${existing.id}`,
        });
      }
    }

    const res = await prisma.adCampaign.deleteMany({
      where: { id: existing.id, userId: user.id },
    });
    if (res.count === 0) return apiError("Ad campaign not found.", 404);
    return apiOk({ ok: true });
  });
}
