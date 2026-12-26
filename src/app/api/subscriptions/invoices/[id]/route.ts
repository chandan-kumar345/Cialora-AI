import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";

type RouteParams = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const invoice = await prisma.subscriptionPayment.findFirst({
      where: { id, userId: user.id },
      select: {
        id: true,
        invoiceNumber: true,
        planTier: true,
        billingCycle: true,
        currency: true,
        subtotalMinor: true,
        discountMinor: true,
        taxMinor: true,
        totalMinor: true,
        promoCode: true,
        status: true,
        provider: true,
        externalOrderId: true,
        externalPaymentId: true,
        paidAt: true,
        periodStart: true,
        periodEnd: true,
        failureReason: true,
        createdAt: true,
      },
    });

    if (!invoice) {
      return apiError("Subscription invoice not found.", 404);
    }

    return apiOk({
      invoice,
      customer: {
        fullName: user.fullName,
        workspaceName: user.workspaceName,
        email: user.email,
        country: user.country,
      },
    });
  });
}
