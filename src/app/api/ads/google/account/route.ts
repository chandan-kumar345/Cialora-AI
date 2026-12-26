import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { getGoogleAdsCapabilities } from "@/lib/google-ads";
import { apiOk } from "@/lib/security";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const capabilities = await getGoogleAdsCapabilities(user.id);
    return apiOk({ capabilities });
  });
}
