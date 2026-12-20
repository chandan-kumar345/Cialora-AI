import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { formatCurrency } from "@/lib/format";
import { apiError, apiOk } from "@/lib/security";
import {
  creditWalletTopUp,
  isStripeWebhookConfigured,
  verifyStripeWebhookSignature,
} from "@/lib/wallet";

export const runtime = "nodejs";

interface StripeWebhookPayload {
  type?: string;
  data?: {
    object?: {
      id?: string;
      payment_status?: string;
      amount_total?: number;
      currency?: string;
      client_reference_id?: string;
      metadata?: Record<string, string>;
    };
  };
}

export async function POST(request: NextRequest) {
  if (!isStripeWebhookConfigured()) {
    return apiError("Stripe webhook secret is not configured.", 503);
  }

  const rawBody = await request.text();
  const sigHeader = request.headers.get("stripe-signature");

  if (!verifyStripeWebhookSignature(rawBody, sigHeader)) {
    return apiError("Invalid Stripe webhook signature.", 401);
  }

  let event: StripeWebhookPayload;
  try {
    event = JSON.parse(rawBody) as StripeWebhookPayload;
  } catch {
    return apiError("Malformed JSON payload.", 400);
  }

  if (event.type !== "checkout.session.completed") {
    return apiOk({ ignored: true, type: event.type ?? "" });
  }

  const session = event.data?.object;
  const sessionId = (session?.id || "").trim();
  if (!sessionId || session?.payment_status !== "paid") {
    return apiOk({ ignored: true, reason: "not_paid" });
  }

  const pending = await prisma.walletTransaction.findFirst({
    where: {
      provider: "STRIPE",
      externalRef: sessionId,
      type: "TOP_UP",
    },
    orderBy: { createdAt: "desc" },
  });

  const userId =
    pending?.userId ||
    session.metadata?.userId?.trim() ||
    session.client_reference_id?.trim() ||
    "";
  if (!userId) {
    return apiOk({ ignored: true, reason: "unmatched_session" });
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, currency: true, locale: true },
  });
  if (!user) {
    return apiOk({ ignored: true, reason: "user_not_found" });
  }

  const amountCents = Math.round(
    Number(session.amount_total ?? session.metadata?.amountCents ?? pending?.amountCents ?? 0)
  );
  const currency = (
    session.currency ||
    session.metadata?.currency ||
    pending?.currency ||
    user.currency
  ).toUpperCase();

  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    return apiError("Invalid amount in Stripe webhook.", 400);
  }

  if (pending && pending.currency.toUpperCase() !== currency) {
    return apiError("Currency mismatch for Stripe top-up session.", 400);
  }

  const formatted = formatCurrency(amountCents, currency, user.locale);
  const result = await creditWalletTopUp({
    userId: user.id,
    currency,
    amountCents,
    provider: "STRIPE",
    externalRef: sessionId,
    idempotencyKey: `stripe:${sessionId}`,
    description: `Added ${formatted} to ads wallet`,
    metadata: {
      eventType: event.type,
      verifiedVia: "WEBHOOK",
    },
  });

  return apiOk({
    ok: true,
    duplicate: result.duplicate,
    transactionId: result.transaction.id,
  });
}
