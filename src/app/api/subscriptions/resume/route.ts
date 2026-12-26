import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { apiError, apiOk } from "@/lib/security";
import { getSubscriptionOverview, resumeSubscription } from "@/lib/subscriptions";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const res = await resumeSubscription(user.id);
    if (!res.ok) {
      return apiError(res.error, res.status);
    }
    const overview = await getSubscriptionOverview(user.id);
    return apiOk({ ok: true, overview });
  });
}
