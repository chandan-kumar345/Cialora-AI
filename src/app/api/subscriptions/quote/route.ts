import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute } from "@/lib/auth";
import { apiOk } from "@/lib/security";
import {
  BILLING_CYCLES,
  PLAN_TIERS,
  SUBSCRIPTION_CURRENCIES,
  computeSubscriptionQuote,
} from "@/lib/subscription-plans";

export const runtime = "nodejs";

const quoteSchema = z.object({
  planTier: z.enum(PLAN_TIERS),
  billingCycle: z.enum(BILLING_CYCLES).default("MONTHLY"),
  currency: z.enum(SUBSCRIPTION_CURRENCIES).default("INR"),
  promoCode: z.string().trim().max(40).optional().nullable(),
});

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async () => {
    const data = quoteSchema.parse(await request.json());
    const quote = computeSubscriptionQuote({
      planTier: data.planTier,
      billingCycle: data.billingCycle,
      currency: data.currency,
      promoCode: data.promoCode ?? null,
    });
    return apiOk({ quote });
  });
}
