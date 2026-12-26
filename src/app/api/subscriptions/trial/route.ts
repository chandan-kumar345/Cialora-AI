import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";
import { getSubscriptionOverview, startProTrial } from "@/lib/subscriptions";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const res = await startProTrial(user.id);
    if (!res.ok) {
      return apiError(res.error, res.status);
    }
    const [updatedUser, overview] = await Promise.all([
      prisma.user.findUnique({
        where: { id: user.id },
        select: {
          id: true,
          email: true,
          fullName: true,
          workspaceName: true,
          country: true,
          currency: true,
          locale: true,
          timezone: true,
          language: true,
          planTier: true,
          createdAt: true,
        },
      }),
      getSubscriptionOverview(user.id),
    ]);

    return apiOk({
      ok: true,
      user: updatedUser,
      overview,
    });
  });
}
