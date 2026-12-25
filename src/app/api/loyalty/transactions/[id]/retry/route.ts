import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { retryCashbackNotification } from "@/lib/loyalty";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";
type RouteParams = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const result = await retryCashbackNotification(user.id, id);
    if (!result.ok) {
      return apiError(result.error, result.status);
    }
    return apiOk(result);
  });
}
