import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";
import { cancelSubscription, getSubscriptionOverview } from "@/lib/subscriptions";

export const runtime = "nodejs";

const cancelSchema = z.object({
  immediate: z.boolean().optional().default(false),
});

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const raw = await request.json().catch(() => ({}));
    const data = cancelSchema.parse(raw);

    const res = await cancelSubscription(user.id, data.immediate);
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
      downgradedNow: res.downgradedNow,
      user: updatedUser,
      overview,
    });
  });
}
