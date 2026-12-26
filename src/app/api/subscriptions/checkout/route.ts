import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute } from "@/lib/auth";
import { apiError, apiOk } from "@/lib/security";
import {
  BILLING_CYCLES,
  SUBSCRIPTION_CURRENCIES,
  computeSubscriptionQuote,
} from "@/lib/subscription-plans";
import {
  createSubscriptionStripeSession,
  recordPendingSubscriptionPayment,
} from "@/lib/subscriptions";
import {
  createRazorpayOrder,
  isRazorpayConfigured,
  isStripeConfigured,
} from "@/lib/wallet";

export const runtime = "nodejs";

const checkoutSchema = z.object({
  planTier: z.enum(["PRO", "ENTERPRISE"]),
  billingCycle: z.enum(BILLING_CYCLES).default("MONTHLY"),
  currency: z.enum(SUBSCRIPTION_CURRENCIES).default("INR"),
  provider: z.enum(["RAZORPAY", "STRIPE"]).default("RAZORPAY"),
  promoCode: z.string().trim().max(40).optional().nullable(),
});

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const data = checkoutSchema.parse(await request.json());
    const quote = computeSubscriptionQuote({
      planTier: data.planTier,
      billingCycle: data.billingCycle,
      currency: data.currency,
      promoCode: data.promoCode ?? null,
    });

    if (quote.totalMinor <= 0) {
      return apiError("Invalid subscription total calculated.", 400);
    }

    if (data.provider === "STRIPE") {
      if (!isStripeConfigured()) {
        return apiError(
          "Stripe is not configured on this server yet (STRIPE_SECRET_KEY missing). Use Razorpay or add STRIPE_SECRET_KEY.",
          503
        );
      }

      const origin =
        request.headers.get("origin") ||
        process.env.NEXT_PUBLIC_APP_URL ||
        "http://localhost:3000";
      const idemKey = `sub_stripe_${user.id}_${crypto.randomUUID()}`;
      try {
        const session = await createSubscriptionStripeSession({
          quote,
          userId: user.id,
          email: user.email,
          origin,
          idempotencyKey: idemKey,
        });
        await recordPendingSubscriptionPayment({
          userId: user.id,
          quote,
          provider: "STRIPE",
          externalOrderId: session.id,
        });
        return apiOk({ provider: "STRIPE", url: session.url, quote }, 201);
      } catch (err) {
        return apiError(
          err instanceof Error ? err.message : "Could not start Stripe checkout.",
          502
        );
      }
    }

    if (!isRazorpayConfigured()) {
      return apiError(
        "Razorpay is not configured on this server yet (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET missing).",
        503
      );
    }

    const receipt = `sub_${user.id.slice(0, 10)}_${Date.now()}`;
    let order: { id: string; amount: number; currency: string };
    try {
      order = await createRazorpayOrder({
        amountCents: quote.totalMinor,
        currency: quote.currency,
        receipt,
        notes: {
          purpose: "SUBSCRIPTION",
          userId: user.id,
          planTier: quote.planTier,
          billingCycle: quote.billingCycle,
          ...(quote.promoCode ? { promoCode: quote.promoCode } : {}),
        },
      });
    } catch (err) {
      return apiError(
        err instanceof Error ? err.message : "Unable to initialize Razorpay order.",
        502
      );
    }

    const payment = await recordPendingSubscriptionPayment({
      userId: user.id,
      quote,
      provider: "RAZORPAY",
      externalOrderId: order.id,
    });

    return apiOk(
      {
        provider: "RAZORPAY",
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        keyId: process.env.RAZORPAY_KEY_ID!.trim(),
        invoiceNumber: payment.invoiceNumber,
        quote,
      },
      201
    );
  });
}
