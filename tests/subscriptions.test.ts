import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  PLAN_CATALOG,
  computeSubscriptionQuote,
  getPlanPriceMinor,
  getPromoDiscountPercent,
  normalizeBillingCycle,
  normalizePlanTier,
  normalizeSubscriptionCurrency,
} from "../src/lib/subscription-plans";
import {
  generateSubscriptionInvoiceNumber,
  isEnterpriseGrantedEmail,
} from "../src/lib/subscriptions";
import { verifyRazorpayPaymentSignature } from "../src/lib/wallet";

describe("Subscription plans, pricing quotes & verification helpers", () => {
  it("normalizes tiers, billing cycles, and supported currencies safely", () => {
    assert.equal(normalizePlanTier("pro"), "PRO");
    assert.equal(normalizePlanTier("ENTERPRISE"), "ENTERPRISE");
    assert.equal(normalizePlanTier("invalid"), "STARTER");

    assert.equal(normalizeBillingCycle("yearly"), "YEARLY");
    assert.equal(normalizeBillingCycle("anything"), "MONTHLY");

    assert.equal(normalizeSubscriptionCurrency("usd"), "USD");
    assert.equal(normalizeSubscriptionCurrency("eur"), "INR");
  });

  it("computes accurate INR quotes with promo discount and 18% GST", () => {
    const q = computeSubscriptionQuote({
      planTier: "PRO",
      billingCycle: "MONTHLY",
      currency: "INR",
      promoCode: "launch20",
    });
    assert.equal(q.subtotalMinor, 199900);
    assert.equal(q.promoCode, "LAUNCH20");
    assert.equal(q.promoApplied, true);
    assert.equal(q.discountMinor, Math.round(199900 * 0.2));
    const taxable = q.subtotalMinor - q.discountMinor;
    assert.equal(q.taxPercent, 18);
    assert.equal(q.taxMinor, Math.round(taxable * 0.18));
    assert.equal(q.totalMinor, taxable + q.taxMinor);
    assert.equal(q.periodDays, 30);
  });

  it("computes USD yearly quotes with zero GST and rejects unknown promos", () => {
    const q = computeSubscriptionQuote({
      planTier: "ENTERPRISE",
      billingCycle: "YEARLY",
      currency: "USD",
      promoCode: "FAKE999",
    });
    assert.equal(q.subtotalMinor, getPlanPriceMinor("ENTERPRISE", "YEARLY", "USD"));
    assert.equal(q.promoApplied, false);
    assert.equal(q.discountMinor, 0);
    assert.equal(q.taxPercent, 0);
    assert.equal(q.taxMinor, 0);
    assert.equal(q.totalMinor, q.subtotalMinor);
    assert.equal(q.periodDays, 365);
  });

  it("applies no promo or tax on free Starter tier", () => {
    const q = computeSubscriptionQuote({
      planTier: "STARTER",
      billingCycle: "MONTHLY",
      currency: "INR",
      promoCode: "LAUNCH20",
    });
    assert.equal(q.totalMinor, 0);
    assert.equal(q.promoApplied, false);
    assert.equal(q.taxMinor, 0);
  });

  it("exposes increasing limits and enterprise feature entitlements", () => {
    assert.equal(PLAN_CATALOG.STARTER.features.aiCopywriter, false);
    assert.equal(PLAN_CATALOG.PRO.features.aiCopywriter, true);
    assert.equal(PLAN_CATALOG.PRO.features.customWebhooks, false);
    assert.equal(PLAN_CATALOG.ENTERPRISE.features.customWebhooks, true);
    assert.equal(PLAN_CATALOG.ENTERPRISE.limits.campaignsPerMonth, null);
    assert.ok(getPromoDiscountPercent("CIELORA10").percent === 10);
    assert.match(generateSubscriptionInvoiceNumber(), /^SUB-\d{6}-[A-F0-9]{6}$/);
  });

  it("verifies Razorpay subscription HMAC-SHA256 signatures timing-safely", () => {
    const secret = "test_rzp_secret_123456";
    const orderId = "order_sub_001";
    const paymentId = "pay_sub_001";
    const validSig = crypto
      .createHmac("sha256", secret)
      .update(`${orderId}|${paymentId}`, "utf8")
      .digest("hex");

    assert.equal(
      verifyRazorpayPaymentSignature(orderId, paymentId, validSig, secret),
      true
    );
    assert.equal(
      verifyRazorpayPaymentSignature(orderId, paymentId, "0".repeat(validSig.length), secret),
      false
    );
  });

  it("matches exact lowercase enterprise owner grant emails only", () => {
    assert.equal(isEnterpriseGrantedEmail("chandanyaduvanshi190@gmail.com"), true);
    assert.equal(isEnterpriseGrantedEmail("  CHANDANYADUVANSHI190@GMAIL.COM "), true);
    assert.equal(isEnterpriseGrantedEmail("other@gmail.com"), false);
    assert.equal(isEnterpriseGrantedEmail("chandanyaduvanshi190@gmail.com.evil.com"), false);
    assert.equal(isEnterpriseGrantedEmail(null), false);
  });
});
