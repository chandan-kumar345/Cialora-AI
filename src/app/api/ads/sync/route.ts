import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { syncAdsAndWalletSpend } from "@/lib/meta-ads";
import { apiOk } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const summary = await syncAdsAndWalletSpend(user.id);
    return apiOk(summary);
  });
}
