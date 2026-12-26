import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { formatCurrency } from "@/lib/format";
import { apiError, apiOk } from "@/lib/security";
import {
  activatePaidSubscription,
  markSubscriptionPaymentFailed,
} from "@/lib/subscriptions";
import {
  creditWalletTopUp,
  isRazorpayWebhookConfigured,
  verifyRazorpayWebhookSignature,
} from "@/lib/wallet";

export const runtime = "nodejs";

interface RazorpayWebhookPayload {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        notes?: Record<string, string>;
      };
    };
    order?: {
      entity?: {
        id?: string;
        amount?: number;
        amount_paid?: number;
        currency?: string;
        notes?: Record<string, string>;
      };
    };
  };
}

export async function POST(request: NextRequest) {
  if (!isRazorpayWebhookConfigured()) {
    return apiError("Razorpay webhook secret is not configured.", 503);
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature");

  if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
    return apiError("Invalid Razorpay webhook signature.", 401);
  }

  let parsed: RazorpayWebhookPayload;
  try {
    parsed = JSON.parse(rawBody) as RazorpayWebhookPayload;
  } catch {
    return apiError("Malformed JSON payload.", 400);
  }

  const event = parsed.event ?? "";
  if (
    event !== "payment.captured" &&
    event !== "order.paid" &&
    event !== "payment.failed"
  ) {
    return apiOk({ ignored: true, event });
  }

  const payment = parsed.payload?.payment?.entity;
  const order = parsed.payload?.order?.entity;
  const orderId = (payment?.order_id || order?.id || "").trim();
  const paymentId = (payment?.id || "").trim();

  if (!orderId) {
    return apiOk({ ignored: true, reason: "missing_order_id" });
  }

  const purpose =
    payment?.notes?.purpose?.trim() || order?.notes?.purpose?.trim() || "";
  const pendingSub = await prisma.subscriptionPayment.findFirst({
    where: {
      provider: "RAZORPAY",
      externalOrderId: orderId,
    },
    orderBy: { createdAt: "desc" },
  });

  if (purpose === "SUBSCRIPTION" || pendingSub) {
    if (event === "payment.failed") {
      await markSubscriptionPaymentFailed(
        orderId,
        payment?.status || "Payment failed at Razorpay"
      );
      return apiOk({ ok: true, kind: "SUBSCRIPTION", failed: true });
    }
    const subUserId =
      pendingSub?.userId ||
      payment?.notes?.userId?.trim() ||
      order?.notes?.userId?.trim() ||
      "";
    if (!subUserId) {
      return apiOk({ ignored: true, reason: "unmatched_subscription_order" });
    }
    const rawSubAmt = Number(
      event === "order.paid"
        ? (order?.amount_paid ?? order?.amount ?? payment?.amount ?? pendingSub?.totalMinor ?? 0)
        : (payment?.amount ?? pendingSub?.totalMinor ?? 0)
    );
    try {
      const subRes = await activatePaidSubscription({
        userId: subUserId,
        externalOrderId: orderId,
        externalPaymentId: paymentId || null,
        provider: "RAZORPAY",
        verifiedVia: "WEBHOOK",
        paidAmountMinor: rawSubAmt > 0 ? Math.round(rawSubAmt) : undefined,
      });
      return apiOk({
        ok: true,
        kind: "SUBSCRIPTION",
        duplicate: subRes.duplicate,
        paymentId: subRes.payment.id,
      });
    } catch (err) {
      return apiError(
        err instanceof Error ? err.message : "Subscription webhook error.",
        400
      );
    }
  }

  if (event === "payment.failed") {
    return apiOk({ ignored: true, event });
  }

  const pending = await prisma.walletTransaction.findFirst({
    where: {
      provider: "RAZORPAY",
      externalRef: orderId,
      type: "TOP_UP",
      status: "PENDING",
    },
    orderBy: { createdAt: "desc" },
  });

  const userId =
    pending?.userId ||
    payment?.notes?.userId?.trim() ||
    order?.notes?.userId?.trim() ||
    "";
  if (!userId) {
    return apiOk({ ignored: true, reason: "unmatched_order" });
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, currency: true, locale: true },
  });
  if (!user) {
    return apiOk({ ignored: true, reason: "user_not_found" });
  }

  const rawAmount = Number(
    event === "order.paid"
      ? (order?.amount_paid ?? order?.amount ?? payment?.amount ?? pending?.amountCents ?? 0)
      : (payment?.amount ?? pending?.amountCents ?? 0)
  );
  const amountCents = Math.round(rawAmount);
  const currency = (
    payment?.currency ||
    order?.currency ||
    pending?.currency ||
    user.currency
  ).toUpperCase();

  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    return apiError("Invalid top-up amount in webhook payload.", 400);
  }

  if (pending && pending.currency.toUpperCase() !== currency) {
    return apiError("Currency mismatch for pending top-up order.", 400);
  }

  const formatted = formatCurrency(amountCents, currency, user.locale);
  const result = await creditWalletTopUp({
    userId: user.id,
    currency,
    amountCents,
    provider: "RAZORPAY",
    externalRef: orderId,
    idempotencyKey: `razorpay:${orderId}`,
    description: `Added ${formatted} to ads wallet`,
    metadata: {
      event,
      ...(paymentId ? { paymentId } : {}),
      verifiedVia: "WEBHOOK",
    },
  });

  return apiOk({
    ok: true,
    duplicate: result.duplicate,
    transactionId: result.transaction.id,
  });
}
