import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { syncGoogleAdsInsightsForUser } from "@/lib/google-ads";
import { syncAdsAndWalletSpend } from "@/lib/meta-ads";
import { apiOk } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const [metaSummary, googleSummary] = await Promise.all([
      syncAdsAndWalletSpend(user.id),
      syncGoogleAdsInsightsForUser(user.id, user.currency),
    ]);
    return apiOk({
      checked: metaSummary.checked + googleSummary.checked,
      synced: metaSummary.synced + googleSummary.synced,
      pausedLowBalance: metaSummary.pausedLowBalance,
      failed: metaSummary.failed + googleSummary.failed,
      debitedTotalCents: metaSummary.debitedTotalCents,
      meta: metaSummary,
      google: googleSummary,
    });
  });
}
