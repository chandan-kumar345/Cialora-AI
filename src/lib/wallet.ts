import crypto from "node:crypto";
import { prisma } from "@/lib/db";

export function getPlatformFeePercent(): number {
  const raw = Number(process.env.PLATFORM_AD_FEE_PERCENT ?? "0");
  if (!Number.isFinite(raw) || raw < 0) return 0;
  return Math.min(50, Math.round(raw * 100) / 100);
}

export function getWalletSafetyBufferCents(currency = "USD"): number {
  const raw = Number(process.env.WALLET_SAFETY_BUFFER_CENTS ?? "");
  if (Number.isFinite(raw) && raw >= 0) {
    return Math.round(raw);
  }
  const upper = currency.toUpperCase();
  if (upper === "INR") return 10000; // ₹100 safety buffer for Meta spend lag
  if (upper === "JPY") return 200; // ¥200
  return 200; // $2 / €2 / £2 default
}

export function computeFeeCents(amountCents: number, feePercent: number): number {
  if (amountCents <= 0 || feePercent <= 0) return 0;
  return Math.round((amountCents * feePercent) / 100);
}

export function getWhatsAppMessageRateCents(
  currency = "USD",
  category: "MARKETING" | "UTILITY" | string = "MARKETING"
): number {
  const isUtility = String(category).toUpperCase() === "UTILITY";
  const envKey = isUtility
    ? "WHATSAPP_UTILITY_RATE_CENTS"
    : "WHATSAPP_MARKETING_RATE_CENTS";
  const rawEnv = process.env[envKey]?.trim();
  if (rawEnv) {
    const envVal = Number(rawEnv);
    if (Number.isFinite(envVal) && envVal >= 0) {
      return Math.round(envVal);
    }
  }
  const upper = currency.toUpperCase();
  if (upper === "INR") {
    return isUtility ? 25 : 90; // ₹0.25 Utility / ₹0.90 Marketing per delivered msg
  }
  if (upper === "JPY") {
    return isUtility ? 1 : 3; // ¥1 Utility / ¥3 Marketing
  }
  return isUtility ? 1 : 2; // $0.01 Utility / $0.02 Marketing default minor units
}

export function getMessagingPricing(currency = "USD") {
  return {
    currency: currency.toUpperCase(),
    marketingRateCents: getWhatsAppMessageRateCents(currency, "MARKETING"),
    utilityRateCents: getWhatsAppMessageRateCents(currency, "UTILITY"),
    qrDeviceRateCents: 0,
  };
}

export function getWalletCapabilities(currency = "USD") {
  return {
    razorpayConfigured: isRazorpayConfigured(),
    razorpayKeyId: isRazorpayConfigured()
      ? process.env.RAZORPAY_KEY_ID!.trim()
      : null,
    stripeConfigured: isStripeConfigured(),
    platformFeePercent: getPlatformFeePercent(),
    safetyBufferCents: getWalletSafetyBufferCents(currency),
    messagingPricing: getMessagingPricing(currency),
  };
}

export function isRazorpayConfigured(): boolean {
  return Boolean(
    process.env.RAZORPAY_KEY_ID?.trim() &&
      process.env.RAZORPAY_KEY_SECRET?.trim()
  );
}

export function isRazorpayWebhookConfigured(): boolean {
  return Boolean(process.env.RAZORPAY_WEBHOOK_SECRET?.trim());
}

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

export function isStripeWebhookConfigured(): boolean {
  return Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim());
}

function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  if (!aHex || !bHex || aHex.length !== bHex.length) return false;
  try {
    const a = Buffer.from(aHex, "hex");
    const b = Buffer.from(bHex, "hex");
    if (a.length === 0 || a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function verifyRazorpayPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string,
  secretOverride?: string
): boolean {
  const secret = (secretOverride ?? process.env.RAZORPAY_KEY_SECRET ?? "").trim();
  if (!secret || !orderId || !paymentId || !signature) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`, "utf8")
    .digest("hex");
  return timingSafeHexEqual(expected, signature.trim().toLowerCase());
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signature: string | null,
  secretOverride?: string
): boolean {
  const secret = (secretOverride ?? process.env.RAZORPAY_WEBHOOK_SECRET ?? "").trim();
  if (!secret || !signature) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");
  return timingSafeHexEqual(expected, signature.trim().toLowerCase());
}

export function verifyStripeWebhookSignature(
  rawBody: string,
  sigHeader: string | null,
  secretOverride?: string,
  toleranceSeconds = 300
): boolean {
  const secret = (secretOverride ?? process.env.STRIPE_WEBHOOK_SECRET ?? "").trim();
  if (!secret || !sigHeader) return false;

  const parts = sigHeader.split(",").map((p) => p.trim());
  const timestampPart = parts.find((p) => p.startsWith("t="));
  const signatures = parts
    .filter((p) => p.startsWith("v1="))
    .map((p) => p.slice(3).toLowerCase());

  if (!timestampPart || signatures.length === 0) return false;
  const timestamp = Number(timestampPart.slice(2));
  if (!Number.isFinite(timestamp) || timestamp <= 0) return false;

  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - timestamp);
  if (ageSeconds > toleranceSeconds) return false;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");

  return signatures.some((sig) => timingSafeHexEqual(expected, sig));
}

export async function createRazorpayOrder(input: {
  amountCents: number;
  currency: string;
  receipt: string;
  notes: Record<string, string>;
}): Promise<{ id: string; amount: number; currency: string }> {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    throw new Error("Razorpay is not configured on this server.");
  }

  const basicAuth = Buffer.from(`${keyId}:${keySecret}`, "utf8").toString("base64");
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${basicAuth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: Math.round(input.amountCents),
      currency: input.currency.toUpperCase(),
      receipt: input.receipt.slice(0, 40),
      notes: input.notes,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });

  const body = (await res.json().catch(() => ({}))) as {
    id?: string;
    amount?: number;
    currency?: string;
    error?: { description?: string };
  };
  if (!res.ok || !body.id) {
    throw new Error(
      body.error?.description || "Unable to create Razorpay payment order."
    );
  }
  return {
    id: body.id,
    amount: Number(body.amount ?? input.amountCents),
    currency: String(body.currency ?? input.currency).toUpperCase(),
  };
}

export async function createStripeCheckoutSession(input: {
  amountCents: number;
  currency: string;
  userId: string;
  email: string;
  origin: string;
  idempotencyKey: string;
  returnPath?: string;
}): Promise<{ id: string; url: string }> {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    throw new Error("Stripe is not configured on this server.");
  }
  const safePath =
    input.returnPath && input.returnPath.startsWith("/") && !input.returnPath.startsWith("//")
      ? input.returnPath
      : "/wallet";

  const params = new URLSearchParams();
  params.set("mode", "payment");
  params.set("customer_email", input.email);
  params.set("client_reference_id", input.userId);
  params.set("success_url", `${input.origin}${safePath}?topup=success&provider=stripe`);
  params.set("cancel_url", `${input.origin}${safePath}?topup=cancelled`);
  params.set("line_items[0][quantity]", "1");
  params.set("line_items[0][price_data][currency]", input.currency.toLowerCase());
  params.set("line_items[0][price_data][unit_amount]", String(Math.round(input.amountCents)));
  params.set("line_items[0][price_data][product_data][name]", "Cielora AI Wallet Top-Up");
  params.set(
    "line_items[0][price_data][product_data][description]",
    "Prepaid balance for WhatsApp Cloud API campaigns & paid ads"
  );
  params.set("metadata[userId]", input.userId);
  params.set("metadata[amountCents]", String(Math.round(input.amountCents)));
  params.set("metadata[currency]", input.currency.toUpperCase());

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

export async function getOrCreateWallet(userId: string, currency: string) {
  const existing = await prisma.walletAccount.findUnique({ where: { userId } });
  if (existing) return existing;
  try {
    return await prisma.walletAccount.create({
      data: {
        userId,
        currency: currency.toUpperCase(),
        balanceCents: 0,
        reservedCents: 0,
        totalToppedUpCents: 0,
        totalSpentCents: 0,
      },
    });
  } catch {
    // Handle concurrent creation race safely
    const retry = await prisma.walletAccount.findUnique({ where: { userId } });
    if (retry) return retry;
    throw new Error("Could not initialize wallet account.");
  }
}

export async function recordPendingTopUp(input: {
  userId: string;
  currency: string;
  amountCents: number;
  provider: "RAZORPAY" | "STRIPE";
  externalRef: string;
  description: string;
}) {
  const wallet = await getOrCreateWallet(input.userId, input.currency);
  const idempotencyKey = `pending:${input.provider.toLowerCase()}:${input.externalRef}`;
  const existing = await prisma.walletTransaction.findUnique({
    where: { idempotencyKey },
  });
  if (existing) return existing;

  return prisma.walletTransaction.create({
    data: {
      userId: input.userId,
      walletId: wallet.id,
      type: "TOP_UP",
      status: "PENDING",
      amountCents: Math.round(input.amountCents),
      currency: wallet.currency,
      balanceAfterCents: wallet.balanceCents,
      provider: input.provider,
      externalRef: input.externalRef,
      idempotencyKey,
      description: input.description,
    },
  });
}

export async function creditWalletTopUp(input: {
  userId: string;
  currency: string;
  amountCents: number;
  provider: "RAZORPAY" | "STRIPE";
  externalRef: string;
  idempotencyKey: string;
  description: string;
  metadata?: Record<string, unknown>;
}) {
  const creditAmount = Math.round(input.amountCents);
  if (creditAmount <= 0) {
    throw new Error("Top-up amount must be positive.");
  }

  await getOrCreateWallet(input.userId, input.currency);

  return prisma.$transaction(async (tx) => {
    const alreadyCredited = await tx.walletTransaction.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (alreadyCredited) {
      const wallet = await tx.walletAccount.findUniqueOrThrow({
        where: { userId: input.userId },
      });
      return { wallet, transaction: alreadyCredited, duplicate: true };
    }

    const updatedWallet = await tx.walletAccount.update({
      where: { userId: input.userId },
      data: {
        balanceCents: { increment: creditAmount },
        totalToppedUpCents: { increment: creditAmount },
      },
    });

    const transaction = await tx.walletTransaction.create({
      data: {
        userId: input.userId,
        walletId: updatedWallet.id,
        type: "TOP_UP",
        status: "COMPLETED",
        amountCents: creditAmount,
        currency: updatedWallet.currency,
        balanceAfterCents: updatedWallet.balanceCents,
        provider: input.provider,
        externalRef: input.externalRef,
        idempotencyKey: input.idempotencyKey,
        description: input.description,
        metadataJson: input.metadata ? JSON.stringify(input.metadata) : null,
      },
    });

    await tx.notification.create({
      data: {
        userId: input.userId,
        title: "Ads wallet credited",
        message: `${input.description} via ${input.provider}.`,
        category: "BILLING",
        actionUrl: "/ads",
      },
    });

    return { wallet: updatedWallet, transaction, duplicate: false };
  });
}

export async function reserveWalletFundsForAd(input: {
  userId: string;
  currency: string;
  adCampaignId: string;
  reserveCents: number;
  description: string;
  idempotencySuffix?: string;
}) {
  const reserve = Math.round(input.reserveCents);
  if (reserve <= 0) {
    throw new Error("Reserve amount must be greater than zero.");
  }

  await getOrCreateWallet(input.userId, input.currency);

  return prisma.$transaction(async (tx) => {
    const idempotencyKey = `reserve:${input.adCampaignId}:${input.idempotencySuffix ?? "init"}`;
    const existing = await tx.walletTransaction.findUnique({
      where: { idempotencyKey },
    });
    if (existing) {
      const wallet = await tx.walletAccount.findUniqueOrThrow({
        where: { userId: input.userId },
      });
      return { ok: true as const, wallet, transaction: existing };
    }

    // Conditional atomic update prevents concurrent overdrafts
    const claimed = await tx.walletAccount.updateMany({
      where: {
        userId: input.userId,
        balanceCents: { gte: reserve },
      },
      data: {
        balanceCents: { decrement: reserve },
        reservedCents: { increment: reserve },
      },
    });

    if (claimed.count !== 1) {
      return { ok: false as const };
    }

    const updatedWallet = await tx.walletAccount.findUniqueOrThrow({
      where: { userId: input.userId },
    });

    const transaction = await tx.walletTransaction.create({
      data: {
        userId: input.userId,
        walletId: updatedWallet.id,
        type: "RESERVE",
        status: "COMPLETED",
        amountCents: -reserve,
        currency: updatedWallet.currency,
        balanceAfterCents: updatedWallet.balanceCents,
        provider: "SYSTEM",
        adCampaignId: input.adCampaignId,
        idempotencyKey,
        description: input.description,
      },
    });

    return { ok: true as const, wallet: updatedWallet, transaction };
  });
}

export async function releaseWalletReserve(input: {
  userId: string;
  currency: string;
  adCampaignId: string;
  releaseCents: number;
  reason: string;
  idempotencyKey: string;
}) {
  const release = Math.max(0, Math.round(input.releaseCents));
  if (release === 0) return null;

  await getOrCreateWallet(input.userId, input.currency);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.walletTransaction.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) return existing;

    const current = await tx.walletAccount.findUniqueOrThrow({
      where: { userId: input.userId },
    });
    const safeRelease = Math.min(release, Math.max(0, Math.round(current.reservedCents)));

    const updatedWallet = await tx.walletAccount.update({
      where: { userId: input.userId },
      data: {
        balanceCents: { increment: safeRelease },
        reservedCents: { decrement: safeRelease },
      },
    });

    return tx.walletTransaction.create({
      data: {
        userId: input.userId,
        walletId: updatedWallet.id,
        type: "RELEASE",
        status: "COMPLETED",
        amountCents: safeRelease,
        currency: updatedWallet.currency,
        balanceAfterCents: updatedWallet.balanceCents,
        provider: "SYSTEM",
        adCampaignId: input.adCampaignId,
        idempotencyKey: input.idempotencyKey,
        description: input.reason,
      },
    });
  });
}

export async function settleIncrementalAdSpend(input: {
  userId: string;
  currency: string;
  adCampaignId: string;
  adName: string;
  previousBilledSpendCents: number;
  newTotalSpendCents: number;
  adReservedCents: number;
  lifetimeCapCents: number;
  feePercent: number;
}) {
  const prev = Math.max(0, Math.round(input.previousBilledSpendCents));
  const next = Math.max(prev, Math.round(input.newTotalSpendCents));
  const spendDelta = next - prev;
  const safetyBuffer = getWalletSafetyBufferCents(input.currency);

  if (spendDelta === 0) {
    const shouldPause =
      input.adReservedCents <= safetyBuffer ||
      (input.lifetimeCapCents > 0 && next >= input.lifetimeCapCents - safetyBuffer);
    return {
      debitedSpendCents: 0,
      debitedFeeCents: 0,
      newReservedCents: input.adReservedCents,
      newBilledSpendCents: prev,
      shouldPause,
    };
  }

  const feeCents = computeFeeCents(spendDelta, input.feePercent);
  const totalCharge = spendDelta + feeCents;
  await getOrCreateWallet(input.userId, input.currency);

  return prisma.$transaction(async (tx) => {
    const spendKey = `spend:${input.adCampaignId}:${next}`;
    const existing = await tx.walletTransaction.findUnique({
      where: { idempotencyKey: spendKey },
    });
    if (existing) {
      const shouldPause =
        input.adReservedCents <= safetyBuffer ||
        (input.lifetimeCapCents > 0 && next >= input.lifetimeCapCents - safetyBuffer);
      return {
        debitedSpendCents: 0,
        debitedFeeCents: 0,
        newReservedCents: input.adReservedCents,
        newBilledSpendCents: next,
        shouldPause,
      };
    }

    const wallet = await tx.walletAccount.findUniqueOrThrow({
      where: { userId: input.userId },
    });

    const fromReserve = Math.min(totalCharge, Math.max(0, Math.round(input.adReservedCents)));
    const overflow = totalCharge - fromReserve;
    const safeReserveDec = Math.min(fromReserve, Math.max(0, Math.round(wallet.reservedCents)));

    const updatedWallet = await tx.walletAccount.update({
      where: { userId: input.userId },
      data: {
        reservedCents: { decrement: safeReserveDec },
        balanceCents: { decrement: overflow },
        totalSpentCents: { increment: totalCharge },
      },
    });

    await tx.walletTransaction.create({
      data: {
        userId: input.userId,
        walletId: updatedWallet.id,
        type: "AD_SPEND",
        status: "COMPLETED",
        amountCents: -spendDelta,
        currency: updatedWallet.currency,
        balanceAfterCents: updatedWallet.balanceCents,
        provider: "SYSTEM",
        adCampaignId: input.adCampaignId,
        idempotencyKey: spendKey,
        description: `Meta ad spend settled for "${input.adName}"`,
      },
    });

    if (feeCents > 0) {
      await tx.walletTransaction.create({
        data: {
          userId: input.userId,
          walletId: updatedWallet.id,
          type: "PLATFORM_FEE",
          status: "COMPLETED",
          amountCents: -feeCents,
          currency: updatedWallet.currency,
          balanceAfterCents: updatedWallet.balanceCents,
          provider: "SYSTEM",
          adCampaignId: input.adCampaignId,
          idempotencyKey: `fee:${input.adCampaignId}:${next}`,
          description: `Platform fee (${input.feePercent}%) for "${input.adName}"`,
        },
      });
    }

    const newReservedCents = Math.max(0, Math.round(input.adReservedCents) - fromReserve);
    const shouldPause =
      newReservedCents <= safetyBuffer ||
      updatedWallet.balanceCents < 0 ||
      (input.lifetimeCapCents > 0 && next >= input.lifetimeCapCents - safetyBuffer);

    return {
      debitedSpendCents: spendDelta,
      debitedFeeCents: feeCents,
      newReservedCents,
      newBilledSpendCents: next,
      shouldPause,
    };
  });
}

export async function chargeWalletForCampaignMessages(input: {
  userId: string;
  currency: string;
  bulkMessageId: string;
  campaignId: string;
  campaignName: string;
  category: "MARKETING" | "UTILITY" | string;
  deliveredCount: number;
  unitRateCents: number;
  batchKey: string;
}): Promise<{ chargedCents: number; balanceAfterCents: number; duplicate: boolean }> {
  const count = Math.max(0, Math.floor(input.deliveredCount));
  const rate = Math.max(0, Math.round(input.unitRateCents));
  const totalCharge = count * rate;
  const wallet = await getOrCreateWallet(input.userId, input.currency);

  if (totalCharge <= 0) {
    return { chargedCents: 0, balanceAfterCents: wallet.balanceCents, duplicate: false };
  }

  const idempotencyKey = `campaign_msg_charge:${input.bulkMessageId}:${input.batchKey}`;
  return prisma.$transaction(async (tx) => {
    const existing = await tx.walletTransaction.findUnique({
      where: { idempotencyKey },
    });
    if (existing) {
      const current = await tx.walletAccount.findUniqueOrThrow({
        where: { userId: input.userId },
      });
      return {
        chargedCents: 0,
        balanceAfterCents: current.balanceCents,
        duplicate: true,
      };
    }

    const updatedWallet = await tx.walletAccount.update({
      where: { userId: input.userId },
      data: {
        balanceCents: { decrement: totalCharge },
        totalSpentCents: { increment: totalCharge },
      },
    });

    const catLabel =
      String(input.category).toUpperCase() === "UTILITY" ? "Utility" : "Marketing";

    await tx.walletTransaction.create({
      data: {
        userId: input.userId,
        walletId: updatedWallet.id,
        type: "CAMPAIGN_MESSAGE_CHARGE",
        status: "COMPLETED",
        amountCents: -totalCharge,
        currency: updatedWallet.currency,
        balanceAfterCents: updatedWallet.balanceCents,
        provider: "WHATSAPP_CLOUD",
        externalRef: input.bulkMessageId,
        idempotencyKey,
        description: `WhatsApp ${catLabel} — "${input.campaignName}" (${count} delivered)`,
        metadataJson: JSON.stringify({
          campaignId: input.campaignId,
          bulkMessageId: input.bulkMessageId,
          category: catLabel.toUpperCase(),
          deliveredCount: count,
          unitRateCents: rate,
        }),
      },
    });

    return {
      chargedCents: totalCharge,
      balanceAfterCents: updatedWallet.balanceCents,
      duplicate: false,
    };
  });
}
