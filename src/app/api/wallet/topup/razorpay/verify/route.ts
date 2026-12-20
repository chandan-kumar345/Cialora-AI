import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatCurrency } from "@/lib/format";
import { apiError, apiOk } from "@/lib/security";
import { razorpayVerifySchema } from "@/lib/validation";
import {
  creditWalletTopUp,
  isRazorpayConfigured,
  verifyRazorpayPaymentSignature,
} from "@/lib/wallet";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    if (!isRazorpayConfigured()) {
      return apiError("Razorpay is not configured on this server.", 503);
    }

    const body = await request.json();
    const data = razorpayVerifySchema.parse(body);

    const valid = verifyRazorpayPaymentSignature(
      data.razorpayOrderId,
      data.razorpayPaymentId,
      data.razorpaySignature
    );
    if (!valid) {
      return apiError("Invalid Razorpay payment signature.", 400);
    }

    // Never trust a client-supplied amount: look up the server-recorded pending order for this user
    const pending = await prisma.walletTransaction.findFirst({
      where: {
        userId: user.id,
        provider: "RAZORPAY",
        externalRef: data.razorpayOrderId,
        type: "TOP_UP",
      },
      orderBy: { createdAt: "desc" },
    });

    if (!pending) {
      return apiError(
        "Matching wallet top-up order was not found for this workspace.",
        404
      );
    }

    const formatted = formatCurrency(
      pending.amountCents,
      pending.currency,
      user.locale
    );
    const result = await creditWalletTopUp({
      userId: user.id,
      currency: pending.currency,
      amountCents: pending.amountCents,
      provider: "RAZORPAY",
      externalRef: data.razorpayOrderId,
      idempotencyKey: `razorpay:${data.razorpayOrderId}`,
      description: `Added ${formatted} to ads wallet`,
      metadata: {
        paymentId: data.razorpayPaymentId,
        verifiedVia: "CHECKOUT_SIGNATURE",
      },
    });

    return apiOk({
      wallet: result.wallet,
      transaction: result.transaction,
      duplicate: result.duplicate,
    });
  });
}
