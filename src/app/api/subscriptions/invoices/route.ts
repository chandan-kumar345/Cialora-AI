import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { apiOk } from "@/lib/security";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const invoices = await prisma.subscriptionPayment.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 100,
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
    return apiOk({ invoices });
  });
}
