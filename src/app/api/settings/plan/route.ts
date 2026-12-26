import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import {
  extractRequestMeta,
  withProtectedRoute,
  writeAuditLog,
} from "@/lib/auth";
import { apiError, apiOk } from "@/lib/security";
import { cancelSubscription } from "@/lib/subscriptions";
import { planUpdateSchema } from "@/lib/validation";

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const body = await request.json();
    const data = planUpdateSchema.parse(body);

    // Prevent free bypass to paid tiers; paid upgrades require verified checkout or 14-day Pro trial
    if (data.planTier !== "STARTER" && data.planTier !== user.planTier) {
      return apiError(
        `Upgrading to ${data.planTier} requires completing checkout or starting a Pro trial on the Subscription page.`,
        402,
        { upgradeUrl: "/subscription" }
      );
    }

    if (data.planTier === "STARTER" && user.planTier !== "STARTER") {
      await cancelSubscription(user.id, true);
    }

    const updated = await prisma.user.findUniqueOrThrow({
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
    });

    const meta = extractRequestMeta(request);
    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: "PLAN_UPDATED",
      entityType: "User",
      entityId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { planTier: updated.planTier },
    });

    return apiOk({ user: updated });
  });
}
