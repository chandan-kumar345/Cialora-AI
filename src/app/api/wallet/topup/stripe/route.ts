import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { formatCurrency } from "@/lib/format";
import { apiError, apiOk } from "@/lib/security";
import { walletTopUpSchema } from "@/lib/validation";
import {
  createStripeCheckoutSession,
  getOrCreateWallet,
  isStripeConfigured,
  recordPendingTopUp,
} from "@/lib/wallet";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    if (!isStripeConfigured()) {
      return apiError(
        "Stripe is not configured on this server yet (STRIPE_SECRET_KEY missing).",
        503
      );
    }

    const body = (await request.json()) as { amountCents?: unknown; returnPath?: unknown };
    const data = walletTopUpSchema.parse(body);
    const returnPath =
      typeof body?.returnPath === "string" &&
      body.returnPath.startsWith("/") &&
      !body.returnPath.startsWith("//")
        ? body.returnPath
        : "/wallet";
    const wallet = await getOrCreateWallet(user.id, user.currency);

    const origin =
      process.env.APP_ORIGIN?.trim().replace(/\/$/, "") ||
      new URL(request.url).origin;
    const idempotencyKey = `stripe_init_${user.id}_${crypto.randomUUID()}`;

    let session: { id: string; url: string };
    try {
      session = await createStripeCheckoutSession({
        amountCents: data.amountCents,
        currency: wallet.currency,
        userId: user.id,
        email: user.email,
        origin,
        idempotencyKey,
        returnPath,
      });
    } catch (err) {
      return apiError(
        err instanceof Error
          ? err.message
          : "Unable to create Stripe checkout session.",
        502
      );
    }

    const formatted = formatCurrency(
      data.amountCents,
      wallet.currency,
      user.locale
    );
    await recordPendingTopUp({
      userId: user.id,
      currency: wallet.currency,
      amountCents: data.amountCents,
      provider: "STRIPE",
      externalRef: session.id,
      description: `Wallet top-up of ${formatted}`,
    });

    return apiOk({ sessionId: session.id, url: session.url }, 201);
  });
}
