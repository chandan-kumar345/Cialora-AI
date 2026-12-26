import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { apiOk } from "@/lib/security";
import { getSubscriptionOverview } from "@/lib/subscriptions";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const overview = await getSubscriptionOverview(user.id);
    return apiOk(overview);
  });
}
