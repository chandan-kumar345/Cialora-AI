import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { formatCurrency } from "@/lib/format";
import { apiError, apiOk } from "@/lib/security";
import { walletTopUpSchema } from "@/lib/validation";
import {
  createRazorpayOrder,
  getOrCreateWallet,
  isRazorpayConfigured,
  recordPendingTopUp,
} from "@/lib/wallet";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    if (!isRazorpayConfigured()) {
      return apiError(
        "Razorpay is not configured on this server yet (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET missing).",
        503
      );
    }

    const body = await request.json();
    const data = walletTopUpSchema.parse(body);
    const wallet = await getOrCreateWallet(user.id, user.currency);

    const receipt = `w_${user.id.slice(0, 12)}_${Date.now()}`;
    let order: { id: string; amount: number; currency: string };
    try {
      order = await createRazorpayOrder({
        amountCents: data.amountCents,
        currency: wallet.currency,
        receipt,
        notes: {
          userId: user.id,
          purpose: "ADS_WALLET_TOPUP",
        },
      });
    } catch (err) {
      return apiError(
        err instanceof Error
          ? err.message
          : "Unable to initialize Razorpay checkout.",
        502
      );
    }

    const formatted = formatCurrency(order.amount, order.currency, user.locale);
    await recordPendingTopUp({
      userId: user.id,
      currency: order.currency,
      amountCents: order.amount,
      provider: "RAZORPAY",
      externalRef: order.id,
      description: `Wallet top-up of ${formatted}`,
    });

    return apiOk(
      {
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        keyId: process.env.RAZORPAY_KEY_ID!.trim(),
      },
      201
    );
  });
}
