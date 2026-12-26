import crypto from "node:crypto";
import { prisma } from "@/lib/db";
import { GAMIFICATION_CAMPAIGN_TYPE } from "@/lib/gamification-shared";
import {
  PLAN_CATALOG,
  PRO_TRIAL_DAYS,
  computeSubscriptionQuote,
  getPlanDefinition,
  normalizeBillingCycle,
  normalizePlanTier,
  normalizeSubscriptionCurrency,
  type BillingCycle,
  type FeatureKey,
  type PlanTier,
  type QuotaKey,
  type SubscriptionCurrency,
  type SubscriptionQuote,
} from "@/lib/subscription-plans";
import {
  isRazorpayConfigured,
  isRazorpayWebhookConfigured,
  isStripeConfigured,
} from "@/lib/wallet";

const DAY_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_ENTERPRISE_GRANT_EMAILS = [
  "chandanyaduvanshi190@gmail.com",
] as const;

export function isEnterpriseGrantedEmail(email: string | null | undefined): boolean {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized) return false;
  const fromEnv = (process.env.ENTERPRISE_GRANT_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const allowlist = new Set<string>([
    ...DEFAULT_ENTERPRISE_GRANT_EMAILS,
    ...fromEnv,
  ]);
  return allowlist.has(normalized);
}

export function generateSubscriptionInvoiceNumber(now = new Date()): string {
  const ym = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `SUB-${ym}-${rand}`;
}

export function startOfUtcMonth(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export function getSubscriptionCapabilities() {
  return {
    razorpayConfigured: isRazorpayConfigured(),
    razorpayKeyId: isRazorpayConfigured()
      ? process.env.RAZORPAY_KEY_ID!.trim()
      : null,
    razorpayWebhookConfigured: isRazorpayWebhookConfigured(),
    stripeConfigured: isStripeConfigured(),
  };
}

export async function getOrCreateSubscription(
  userId: string,
  preferredCurrency = "INR"
) {
  const existing = await prisma.workspaceSubscription.findUnique({
    where: { userId },
  });
  if (existing) return existing;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, planTier: true, currency: true },
  });
  const granted = isEnterpriseGrantedEmail(user?.email);
  const tier = granted ? "ENTERPRISE" : normalizePlanTier(user?.planTier);
  const currency = normalizeSubscriptionCurrency(
    user?.currency || preferredCurrency
  );
  const now = new Date();

  try {
    const created = await prisma.workspaceSubscription.create({
      data: {
        userId,
        planTier: tier,
        status: "ACTIVE",
        billingCycle: granted ? "YEARLY" : "MONTHLY",
        currency,
        currentPeriodStart: granted ? now : null,
        currentPeriodEnd: granted ? new Date(now.getTime() + 365 * DAY_MS) : null,
        provider: granted ? "OWNER_GRANT" : "NONE",
      },
    });
    if (granted && user && user.planTier !== "ENTERPRISE") {
      await prisma.user
        .update({ where: { id: userId }, data: { planTier: "ENTERPRISE" } })
        .catch(() => {});
    }
    return created;
  } catch {
    const retry = await prisma.workspaceSubscription.findUnique({
      where: { userId },
    });
    if (retry) return retry;
    throw new Error("Could not initialize workspace subscription.");
  }
}

export async function syncExpiredSubscription(userId: string) {
  const [sub, ownerRecord] = await Promise.all([
    getOrCreateSubscription(userId),
    prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, planTier: true },
    }),
  ]);
  const now = new Date();

  if (isEnterpriseGrantedEmail(ownerRecord?.email)) {
    const needsUpgrade =
      sub.planTier !== "ENTERPRISE" ||
      sub.status !== "ACTIVE" ||
      sub.cancelAtPeriodEnd ||
      (sub.currentPeriodEnd !== null && sub.currentPeriodEnd <= now);

    if (!needsUpgrade) {
      if (ownerRecord && ownerRecord.planTier !== "ENTERPRISE") {
        await prisma.user
          .update({ where: { id: userId }, data: { planTier: "ENTERPRISE" } })
          .catch(() => {});
      }
      return sub;
    }

    const oneYearLater = new Date(now.getTime() + 365 * DAY_MS);
    return prisma.$transaction(async (tx) => {
      const next = await tx.workspaceSubscription.update({
        where: { userId },
        data: {
          planTier: "ENTERPRISE",
          status: "ACTIVE",
          billingCycle: "YEARLY",
          currentPeriodStart: now,
          currentPeriodEnd: oneYearLater,
          trialEndsAt: null,
          cancelAtPeriodEnd: false,
          canceledAt: null,
          provider: "OWNER_GRANT",
          providerRef: "enterprise_allowlist",
        },
      });
      await tx.user.update({
        where: { id: userId },
        data: { planTier: "ENTERPRISE" },
      });
      await tx.auditLog.create({
        data: {
          userId,
          actorEmail: ownerRecord?.email ?? null,
          action: "SUBSCRIPTION_OWNER_ENTERPRISE_SYNC",
          entityType: "WorkspaceSubscription",
          entityId: next.id,
          metadataJson: JSON.stringify({
            planTier: "ENTERPRISE",
            periodEnd: oneYearLater.toISOString(),
          }),
        },
      });
      return next;
    });
  }

  const trialExpired =
    sub.status === "TRIALING" && sub.trialEndsAt !== null && sub.trialEndsAt <= now;
  const periodExpiredAfterCancel =
    sub.cancelAtPeriodEnd &&
    sub.planTier !== "STARTER" &&
    sub.currentPeriodEnd !== null &&
    sub.currentPeriodEnd <= now;
  const paidExpired =
    sub.status === "ACTIVE" &&
    sub.planTier !== "STARTER" &&
    sub.provider !== "NONE" &&
    sub.currentPeriodEnd !== null &&
    sub.currentPeriodEnd <= now;

  if (!trialExpired && !periodExpiredAfterCancel && !paidExpired) {
    return sub;
  }

  const previousTier = sub.planTier;
  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.workspaceSubscription.update({
      where: { userId },
      data: {
        planTier: "STARTER",
        status: trialExpired || periodExpiredAfterCancel ? "CANCELED" : "PAST_DUE",
        cancelAtPeriodEnd: false,
        canceledAt: trialExpired || periodExpiredAfterCancel ? now : sub.canceledAt,
      },
    });
    await tx.user.update({
      where: { id: userId },
      data: { planTier: "STARTER" },
    });
    await tx.notification.create({
      data: {
        userId,
        title: trialExpired
          ? "Pro trial ended"
          : "Subscription expired — moved to Starter",
        message: trialExpired
          ? "Your 14-day Pro trial has ended. Upgrade anytime to restore Pro automation & AI features."
          : `Your ${previousTier} plan period ended. Renew on the Subscription page to unlock full limits again.`,
        category: "BILLING",
        actionUrl: "/subscription",
      },
    });
    await tx.auditLog.create({
      data: {
        userId,
        action: trialExpired ? "SUBSCRIPTION_TRIAL_EXPIRED" : "SUBSCRIPTION_EXPIRED",
        entityType: "WorkspaceSubscription",
        entityId: sub.id,
        metadataJson: JSON.stringify({ previousTier, nextTier: "STARTER" }),
      },
    });
    return next;
  });

  return updated;
}

export async function getWorkspaceUsageSnapshot(
  userId: string
): Promise<Record<QuotaKey, number>> {
  const monthStart = startOfUtcMonth();
  const [
    campaignsPerMonth,
    leadsMax,
    socialPostsPerMonth,
    broadcastsPerMonth,
    gamificationGamesMax,
    loyaltyProgramsMax,
    automationWorkflowsMax,
    whatsappQrDevicesMax,
  ] = await Promise.all([
    prisma.campaign.count({
      where: { userId, createdAt: { gte: monthStart } },
    }),
    prisma.lead.count({ where: { userId } }),
    prisma.socialPost.count({
      where: { userId, createdAt: { gte: monthStart } },
    }),
    prisma.bulkMessage.count({
      where: { userId, createdAt: { gte: monthStart } },
    }),
    prisma.campaign.count({
      where: { userId, type: GAMIFICATION_CAMPAIGN_TYPE },
    }),
    prisma.loyaltyProgram.count({ where: { userId } }),
    prisma.automationWorkflow.count({ where: { userId } }),
    prisma.whatsAppLinkSession.count({
      where: { userId, status: "CONNECTED", revokedAt: null },
    }),
  ]);

  return {
    campaignsPerMonth,
    leadsMax,
    socialPostsPerMonth,
    broadcastsPerMonth,
    gamificationGamesMax,
    loyaltyProgramsMax,
    automationWorkflowsMax,
    whatsappQrDevicesMax,
  };
}

export async function getSubscriptionOverview(userId: string) {
  const sub = await syncExpiredSubscription(userId);
  const [usage, payments, user] = await Promise.all([
    getWorkspaceUsageSnapshot(userId),
    prisma.subscriptionPayment.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 30,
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
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { planTier: true, currency: true },
    }),
  ]);

  const effectiveTier = normalizePlanTier(sub.planTier);
  // Keep User.planTier synced if drift occurred
  if (user && user.planTier !== effectiveTier) {
    await prisma.user
      .update({ where: { id: userId }, data: { planTier: effectiveTier } })
      .catch(() => {});
  }

  const planDef = getPlanDefinition(effectiveTier);
  const quotas = (Object.keys(usage) as QuotaKey[]).map((key) => {
    const used = usage[key];
    const limit = planDef.limits[key];
    const pct =
      limit === null ? 0 : limit <= 0 ? 100 : Math.min(100, Math.round((used / limit) * 100));
    return {
      key,
      used,
      limit,
      percentUsed: pct,
      isWarning: limit !== null && pct >= 80 && pct < 100,
      isExceeded: limit !== null && used >= limit,
    };
  });

  const now = new Date();
  const trialDaysLeft =
    sub.status === "TRIALING" && sub.trialEndsAt && sub.trialEndsAt > now
      ? Math.max(1, Math.ceil((sub.trialEndsAt.getTime() - now.getTime()) / DAY_MS))
      : 0;

  return {
    subscription: {
      id: sub.id,
      planTier: effectiveTier,
      status: sub.status,
      billingCycle: normalizeBillingCycle(sub.billingCycle),
      currency: normalizeSubscriptionCurrency(sub.currency),
      currentPeriodStart: sub.currentPeriodStart?.toISOString() ?? null,
      currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
      trialEndsAt: sub.trialEndsAt?.toISOString() ?? null,
      trialDaysLeft,
      trialEligible: !sub.trialUsedAt && effectiveTier === "STARTER",
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
      canceledAt: sub.canceledAt?.toISOString() ?? null,
      provider: sub.provider,
    },
    effectivePlan: planDef,
    plans: [PLAN_CATALOG.STARTER, PLAN_CATALOG.PRO, PLAN_CATALOG.ENTERPRISE],
    usage,
    quotas,
    payments: payments.map((p) => ({
      ...p,
      paidAt: p.paidAt?.toISOString() ?? null,
      periodStart: p.periodStart?.toISOString() ?? null,
      periodEnd: p.periodEnd?.toISOString() ?? null,
      createdAt: p.createdAt.toISOString(),
    })),
    capabilities: getSubscriptionCapabilities(),
  };
}

export async function checkEntitlement(
  userId: string,
  feature: FeatureKey
): Promise<{
  allowed: boolean;
  currentTier: PlanTier;
  requiredTier: PlanTier | null;
}> {
  const sub = await syncExpiredSubscription(userId);
  const currentTier = normalizePlanTier(sub.planTier);
  const allowed = PLAN_CATALOG[currentTier].features[feature];
  if (allowed) return { allowed: true, currentTier, requiredTier: null };

  const requiredTier: PlanTier = PLAN_CATALOG.PRO.features[feature]
    ? "PRO"
    : "ENTERPRISE";
  return { allowed: false, currentTier, requiredTier };
}

export async function checkQuota(
  userId: string,
  quotaKey: QuotaKey
): Promise<{
  allowed: boolean;
  currentTier: PlanTier;
  used: number;
  limit: number | null;
}> {
  const [sub, usage] = await Promise.all([
    syncExpiredSubscription(userId),
    getWorkspaceUsageSnapshot(userId),
  ]);
  const currentTier = normalizePlanTier(sub.planTier);
  const limit = PLAN_CATALOG[currentTier].limits[quotaKey];
  const used = usage[quotaKey];
  return {
    allowed: limit === null || used < limit,
    currentTier,
    used,
    limit,
  };
}

export async function recordPendingSubscriptionPayment(input: {
  userId: string;
  quote: SubscriptionQuote;
  provider: "RAZORPAY" | "STRIPE";
  externalOrderId: string;
}) {
  const sub = await getOrCreateSubscription(input.userId, input.quote.currency);
  const idempotencyKey = `sub_order:${input.provider.toLowerCase()}:${input.externalOrderId}`;
  const existing = await prisma.subscriptionPayment.findUnique({
    where: { idempotencyKey },
  });
  if (existing) return existing;

  return prisma.subscriptionPayment.create({
    data: {
      userId: input.userId,
      subscriptionId: sub.id,
      invoiceNumber: generateSubscriptionInvoiceNumber(),
      planTier: input.quote.planTier,
      billingCycle: input.quote.billingCycle,
      currency: input.quote.currency,
      subtotalMinor: input.quote.subtotalMinor,
      discountMinor: input.quote.discountMinor,
      taxMinor: input.quote.taxMinor,
      totalMinor: input.quote.totalMinor,
      promoCode: input.quote.promoCode,
      status: "PENDING",
      provider: input.provider,
      externalOrderId: input.externalOrderId,
      idempotencyKey,
    },
  });
}

export async function activatePaidSubscription(input: {
  userId: string;
  externalOrderId: string;
  externalPaymentId?: string | null;
  provider: "RAZORPAY" | "STRIPE";
  verifiedVia: "CHECKOUT_SIGNATURE" | "WEBHOOK";
  paidAmountMinor?: number;
}) {
  const payment = await prisma.subscriptionPayment.findFirst({
    where: {
      userId: input.userId,
      provider: input.provider,
      externalOrderId: input.externalOrderId,
    },
    orderBy: { createdAt: "desc" },
  });

  if (!payment) {
    throw new Error("Matching subscription payment order not found.");
  }

  if (
    typeof input.paidAmountMinor === "number" &&
    input.paidAmountMinor > 0 &&
    Math.round(input.paidAmountMinor) !== payment.totalMinor
  ) {
    throw new Error("Paid amount does not match server-calculated subscription total.");
  }

  const now = new Date();
  const periodDays = payment.billingCycle === "YEARLY" ? 365 : 30;

  return prisma.$transaction(async (tx) => {
    const freshPayment = await tx.subscriptionPayment.findUniqueOrThrow({
      where: { id: payment.id },
    });

    if (freshPayment.status === "PAID") {
      const sub = await tx.workspaceSubscription.findUnique({
        where: { userId: input.userId },
      });
      return { duplicate: true, payment: freshPayment, subscription: sub };
    }

    const currentSub = await tx.workspaceSubscription.findUnique({
      where: { userId: input.userId },
    });

    // If renewing the exact same active paid plan, extend from currentPeriodEnd
    const extendExisting =
      currentSub &&
      currentSub.status === "ACTIVE" &&
      currentSub.planTier === freshPayment.planTier &&
      currentSub.currentPeriodEnd &&
      currentSub.currentPeriodEnd > now;

    const periodStart = extendExisting ? currentSub.currentPeriodEnd! : now;
    const periodEnd = new Date(periodStart.getTime() + periodDays * DAY_MS);

    const subscription = await tx.workspaceSubscription.upsert({
      where: { userId: input.userId },
      update: {
        planTier: freshPayment.planTier,
        status: "ACTIVE",
        billingCycle: freshPayment.billingCycle,
        currency: freshPayment.currency,
        currentPeriodStart: extendExisting ? currentSub.currentPeriodStart : now,
        currentPeriodEnd: periodEnd,
        trialEndsAt: null,
        cancelAtPeriodEnd: false,
        canceledAt: null,
        provider: input.provider,
        providerRef: input.externalOrderId,
        lastPaymentId: input.externalPaymentId ?? freshPayment.id,
      },
      create: {
        userId: input.userId,
        planTier: freshPayment.planTier,
        status: "ACTIVE",
        billingCycle: freshPayment.billingCycle,
        currency: freshPayment.currency,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        provider: input.provider,
        providerRef: input.externalOrderId,
        lastPaymentId: input.externalPaymentId ?? freshPayment.id,
      },
    });

    const paidPayment = await tx.subscriptionPayment.update({
      where: { id: freshPayment.id },
      data: {
        subscriptionId: subscription.id,
        status: "PAID",
        externalPaymentId: input.externalPaymentId ?? freshPayment.externalPaymentId,
        paidAt: now,
        periodStart,
        periodEnd,
        failureReason: null,
        metadataJson: JSON.stringify({
          verifiedVia: input.verifiedVia,
          externalPaymentId: input.externalPaymentId ?? null,
        }),
      },
    });

    await tx.user.update({
      where: { id: input.userId },
      data: { planTier: freshPayment.planTier },
    });

    await tx.notification.create({
      data: {
        userId: input.userId,
        title: `${freshPayment.planTier} plan activated`,
        message: `Invoice ${freshPayment.invoiceNumber} paid via ${input.provider}. Active until ${periodEnd.toISOString().slice(0, 10)}.`,
        category: "BILLING",
        actionUrl: "/subscription",
      },
    });

    await tx.auditLog.create({
      data: {
        userId: input.userId,
        action: "SUBSCRIPTION_ACTIVATED",
        entityType: "WorkspaceSubscription",
        entityId: subscription.id,
        metadataJson: JSON.stringify({
          planTier: freshPayment.planTier,
          billingCycle: freshPayment.billingCycle,
          invoiceNumber: freshPayment.invoiceNumber,
          provider: input.provider,
          verifiedVia: input.verifiedVia,
        }),
      },
    });

    return { duplicate: false, payment: paidPayment, subscription };
  });
}

export async function markSubscriptionPaymentFailed(
  externalOrderId: string,
  reason: string
) {
  await prisma.subscriptionPayment.updateMany({
    where: { externalOrderId, status: "PENDING" },
    data: {
      status: "FAILED",
      failureReason: reason.slice(0, 240),
    },
  });
}

export async function startProTrial(userId: string) {
  const existing = await getOrCreateSubscription(userId);
  if (existing.trialUsedAt) {
    return {
      ok: false as const,
      error: "This workspace has already used its 14-day Pro trial.",
      status: 409,
    };
  }
  if (existing.planTier !== "STARTER" && existing.status === "ACTIVE") {
    return {
      ok: false as const,
      error: "Your workspace is already on an active paid plan.",
      status: 409,
    };
  }

  const now = new Date();
  const trialEndsAt = new Date(now.getTime() + PRO_TRIAL_DAYS * DAY_MS);

  const result = await prisma.$transaction(async (tx) => {
    const claimed = await tx.workspaceSubscription.updateMany({
      where: { id: existing.id, trialUsedAt: null },
      data: {
        planTier: "PRO",
        status: "TRIALING",
        billingCycle: "MONTHLY",
        currentPeriodStart: now,
        currentPeriodEnd: trialEndsAt,
        trialEndsAt,
        trialUsedAt: now,
        cancelAtPeriodEnd: false,
        canceledAt: null,
        provider: "TRIAL",
      },
    });
    if (claimed.count !== 1) return null;

    const updated = await tx.workspaceSubscription.findUniqueOrThrow({
      where: { id: existing.id },
    });
    await tx.user.update({
      where: { id: userId },
      data: { planTier: "PRO" },
    });
    await tx.notification.create({
      data: {
        userId,
        title: "14-day Pro trial started",
        message: `Enjoy full Pro AI, automation, and WhatsApp Cloud API features until ${trialEndsAt.toISOString().slice(0, 10)}.`,
        category: "BILLING",
        actionUrl: "/subscription",
      },
    });
    await tx.auditLog.create({
      data: {
        userId,
        action: "SUBSCRIPTION_TRIAL_STARTED",
        entityType: "WorkspaceSubscription",
        entityId: updated.id,
        metadataJson: JSON.stringify({ trialEndsAt: trialEndsAt.toISOString() }),
      },
    });
    return updated;
  });

  if (!result) {
    return {
      ok: false as const,
      error: "This workspace has already used its 14-day Pro trial.",
      status: 409,
    };
  }

  return { ok: true as const, subscription: result };
}

export async function cancelSubscription(userId: string, immediate = false) {
  const sub = await syncExpiredSubscription(userId);
  if (sub.planTier === "STARTER") {
    return {
      ok: false as const,
      error: "Your workspace is already on the free Starter plan.",
      status: 400,
    };
  }

  const now = new Date();
  const shouldDowngradeNow =
    immediate || sub.status === "TRIALING" || !sub.currentPeriodEnd;

  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.workspaceSubscription.update({
      where: { userId },
      data: shouldDowngradeNow
        ? {
            planTier: "STARTER",
            status: "CANCELED",
            cancelAtPeriodEnd: false,
            canceledAt: now,
            currentPeriodEnd: now,
            trialEndsAt: null,
          }
        : {
            cancelAtPeriodEnd: true,
            canceledAt: now,
          },
    });

    if (shouldDowngradeNow) {
      await tx.user.update({
        where: { id: userId },
        data: { planTier: "STARTER" },
      });
    }

    await tx.notification.create({
      data: {
        userId,
        title: shouldDowngradeNow
          ? "Moved to Starter plan"
          : "Subscription set to cancel",
        message: shouldDowngradeNow
          ? "Your workspace is now on the free Starter plan."
          : `Your ${sub.planTier} access remains active until ${sub.currentPeriodEnd?.toISOString().slice(0, 10)}.`,
        category: "BILLING",
        actionUrl: "/subscription",
      },
    });

    await tx.auditLog.create({
      data: {
        userId,
        action: shouldDowngradeNow
          ? "SUBSCRIPTION_DOWNGRADED_STARTER"
          : "SUBSCRIPTION_CANCEL_SCHEDULED",
        entityType: "WorkspaceSubscription",
        entityId: sub.id,
        metadataJson: JSON.stringify({
          previousTier: sub.planTier,
          immediate: shouldDowngradeNow,
        }),
      },
    });

    return next;
  });

  return { ok: true as const, subscription: updated, downgradedNow: shouldDowngradeNow };
}

export async function resumeSubscription(userId: string) {
  const sub = await syncExpiredSubscription(userId);
  if (!sub.cancelAtPeriodEnd || sub.planTier === "STARTER") {
    return {
      ok: false as const,
      error: "No scheduled cancellation found to resume.",
      status: 400,
    };
  }

  const updated = await prisma.workspaceSubscription.update({
    where: { userId },
    data: { cancelAtPeriodEnd: false, canceledAt: null },
  });

  await prisma.auditLog.create({
    data: {
      userId,
      action: "SUBSCRIPTION_RESUMED",
      entityType: "WorkspaceSubscription",
      entityId: sub.id,
      metadataJson: JSON.stringify({ planTier: sub.planTier }),
    },
  });

  return { ok: true as const, subscription: updated };
}

export async function createSubscriptionStripeSession(input: {
  quote: SubscriptionQuote;
  userId: string;
  email: string;
  origin: string;
  idempotencyKey: string;
}): Promise<{ id: string; url: string }> {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    throw new Error("Stripe is not configured on this server.");
  }

  const plan = PLAN_CATALOG[input.quote.planTier];
  const params = new URLSearchParams();
  params.set("mode", "payment");
  params.set("customer_email", input.email);
  params.set("client_reference_id", input.userId);
  params.set(
    "success_url",
    `${input.origin}/subscription?checkout=success&provider=stripe`
  );
  params.set("cancel_url", `${input.origin}/subscription?checkout=cancelled`);
  params.set("line_items[0][quantity]", "1");
  params.set("line_items[0][price_data][currency]", input.quote.currency.toLowerCase());
  params.set("line_items[0][price_data][unit_amount]", String(input.quote.totalMinor));
  params.set(
    "line_items[0][price_data][product_data][name]",
    `Cielora AI ${plan.name} (${input.quote.billingCycle === "YEARLY" ? "Annual" : "Monthly"})`
  );
  params.set("metadata[purpose]", "SUBSCRIPTION");
  params.set("metadata[userId]", input.userId);
  params.set("metadata[planTier]", input.quote.planTier);
  params.set("metadata[billingCycle]", input.quote.billingCycle);

  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": input.idempotencyKey,
    },
    body: params.toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });

  const body = (await res.json().catch(() => ({}))) as {
    id?: string;
    url?: string;
    error?: { message?: string };
  };
  if (!res.ok || !body.id || !body.url) {
    throw new Error(body.error?.message || "Unable to create Stripe checkout session.");
  }
  return { id: body.id, url: body.url };
}

export function serializeSafeSubscriptionQuote(input: {
  planTier: string;
  billingCycle: string;
  currency: string;
  promoCode?: string | null;
}) {
  const tier: PlanTier = normalizePlanTier(input.planTier);
  const cycle: BillingCycle = normalizeBillingCycle(input.billingCycle);
  const currency: SubscriptionCurrency = normalizeSubscriptionCurrency(input.currency);
  return computeSubscriptionQuote({
    planTier: tier,
    billingCycle: cycle,
    currency,
    promoCode: input.promoCode,
  });
}
