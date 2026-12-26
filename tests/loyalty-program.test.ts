import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "../src/lib/db";
import { SESSION_COOKIE_NAME } from "../src/lib/auth";
import {
  computeCashbackForOrder,
  computeDynamicPresets,
  expandPhoneVariants,
  handleLoyaltyWhatsAppWebhookStatus,
  normalizeLoyaltyPhone,
  roundCashback,
} from "../src/lib/loyalty";
import { subscribeLoyaltyUpdated } from "../src/lib/loyalty-events";
import type { LoyaltyUpdatedPayload } from "../src/lib/loyalty-shared";
import { POST as registerRoute } from "../src/app/api/auth/register/route";
import { GET as loyaltyGetRoute, POST as loyaltyPostRoute } from "../src/app/api/loyalty/route";
import {
  DELETE as loyaltyDeleteRoute,
  GET as loyaltyDetailRoute,
  PATCH as loyaltyPatchRoute,
} from "../src/app/api/loyalty/[id]/route";
import { GET as customerGetRoute } from "../src/app/api/loyalty/customer/route";
import { GET as customerLookupRoute } from "../src/app/api/loyalty/customer/lookup/route";
import { POST as quickPostRoute } from "../src/app/api/loyalty/quick/route";
import {
  GAMIFICATION_CAMPAIGN_TYPE,
  GAMIFICATION_SPIN_ACTION,
  encodeSpinConfig,
  DEFAULT_WHEEL_SLICES,
} from "../src/lib/gamification-shared";
import { POST as otpSendRoute } from "../src/app/api/loyalty/otp/send/route";
import { POST as otpVerifyRoute } from "../src/app/api/loyalty/otp/verify/route";
import { POST as settleOrderRoute } from "../src/app/api/loyalty/orders/settle/route";
import { POST as retryTxRoute } from "../src/app/api/loyalty/transactions/[id]/retry/route";

function makeReq(
  url: string,
  options: { method?: string; cookie?: string; body?: unknown } = {}
) {
  const headers: Record<string, string> = {
    host: "localhost:3000",
    origin: "http://localhost:3000",
  };
  if (options.cookie) {
    headers.cookie = `${SESSION_COOKIE_NAME}=${options.cookie}`;
  }
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
  }
  return new NextRequest(url, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

describe("Loyalty Cashback Program, OTP Redemption, Idempotency & Realtime", () => {
  const runId = crypto.randomBytes(4).toString("hex");
  const emailA = `loyalty-a-${runId}@example.com`;
  const emailB = `loyalty-b-${runId}@example.com`;
  let cookieA = "";
  let cookieB = "";
  let userIdA = "";
  let programIdA = "";

  after(async () => {
    await prisma.user.deleteMany({ where: { email: { in: [emailA, emailB] } } });
    await prisma.$disconnect();
  });

  it("normalizes phones, expands variants, rounds cashback, and computes presets", () => {
    assert.equal(normalizeLoyaltyPhone("9876543210", "91"), "919876543210");
    assert.equal(normalizeLoyaltyPhone("+91 98765 43210", "91"), "919876543210");
    assert.equal(normalizeLoyaltyPhone("09876543210", "91"), "919876543210");
    const variants = expandPhoneVariants("+91 98765 43210", "91");
    assert.ok(variants.includes("9876543210"));
    assert.ok(variants.includes("919876543210"));
    assert.ok(variants.includes("+919876543210"));
    assert.equal(roundCashback(12.345), 12.35);
    assert.deepEqual(computeDynamicPresets(240), [50, 100, 200, 240]);
    assert.deepEqual(computeDynamicPresets(80), [50, 80]);

    assert.equal(
      computeCashbackForOrder(
        {
          isActive: true,
          rewardType: "PERCENT",
          cashbackValue: 10,
          minOrderAmount: 200,
          maxCashbackCap: 100,
          validFrom: null,
          validUntil: null,
          orderTypes: ["DINE_IN", "TAKEAWAY"],
        },
        1500,
        "DINE_IN"
      ),
      100
    );
    assert.equal(
      computeCashbackForOrder(
        {
          isActive: true,
          rewardType: "FIXED",
          cashbackValue: 50,
          minOrderAmount: 300,
          maxCashbackCap: null,
          validFrom: null,
          validUntil: null,
          orderTypes: ["DINE_IN"],
        },
        500,
        "DELIVERY"
      ),
      0
    );
  });

  it("enforces 401 auth on loyalty endpoints", async () => {
    assert.equal(
      (await loyaltyGetRoute(makeReq("http://localhost:3000/api/loyalty"))).status,
      401
    );
    assert.equal(
      (
        await customerGetRoute(
          makeReq("http://localhost:3000/api/loyalty/customer?phone=9876543210")
        )
      ).status,
      401
    );
    assert.equal(
      (
        await settleOrderRoute(
          makeReq("http://localhost:3000/api/loyalty/orders/settle", {
            method: "POST",
            body: { orderRef: "X1", customerPhone: "9876543210", orderAmount: 500 },
          })
        )
      ).status,
      401
    );
  });

  it("registers isolated tenants A and B and creates a cashback program", async () => {
    const [regA, regB] = await Promise.all([
      registerRoute(
        makeReq("http://localhost:3000/api/auth/register", {
          method: "POST",
          body: {
            fullName: "Merchant A",
            workspaceName: "Cafe Alpha",
            email: emailA,
            password: "UserA!Strong#2026",
            country: "IN",
            currency: "INR",
            locale: "en-IN",
            timezone: "Asia/Kolkata",
          },
        })
      ),
      registerRoute(
        makeReq("http://localhost:3000/api/auth/register", {
          method: "POST",
          body: {
            fullName: "Merchant B",
            workspaceName: "Cafe Beta",
            email: emailB,
            password: "UserB!Strong#2026",
            country: "IN",
            currency: "INR",
            locale: "en-IN",
            timezone: "Asia/Kolkata",
          },
        })
      ),
    ]);
    cookieA = regA.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";
    cookieB = regB.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";
    userIdA = (await regA.json()).user.id;

    const createRes = await loyaltyPostRoute(
      makeReq("http://localhost:3000/api/loyalty", {
        method: "POST",
        cookie: cookieA,
        body: {
          name: "Cafe Cashback 10%",
          rewardType: "PERCENT",
          cashbackValue: 10,
          minOrderAmount: 200,
          maxCashbackCap: 250,
          orderTypes: ["DINE_IN", "TAKEAWAY", "DELIVERY"],
          whatsappEnabled: true,
          metaHeaderSource: "BUSINESS_WHATSAPP",
        },
      })
    );
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    programIdA = created.program.id;
    assert.equal(created.program.name, "Cafe Cashback 10%");
  });

  it("earns cashback idempotently, consolidates phone variants, and emits loyalty:updated", async () => {
    const events: LoyaltyUpdatedPayload[] = [];
    const unsub = subscribeLoyaltyUpdated(userIdA, (payload) => events.push(payload));

    try {
      const orderRef = `ORD-${runId}-1`;
      const [r1, r2] = await Promise.all([
        settleOrderRoute(
          makeReq("http://localhost:3000/api/loyalty/orders/settle", {
            method: "POST",
            cookie: cookieA,
            body: {
              orderRef,
              customerPhone: "9876543210",
              customerName: "Riya Sharma",
              orderAmount: 1000,
              orderType: "DINE_IN",
            },
          })
        ),
        settleOrderRoute(
          makeReq("http://localhost:3000/api/loyalty/orders/settle", {
            method: "POST",
            cookie: cookieA,
            body: {
              orderRef,
              customerPhone: "+91 98765 43210",
              customerName: "Riya Sharma",
              orderAmount: 1000,
              orderType: "DINE_IN",
            },
          })
        ),
      ]);

      assert.equal(r1.status, 200);
      assert.equal(r2.status, 200);

      const lookup = await customerGetRoute(
        makeReq("http://localhost:3000/api/loyalty/customer?phone=09876543210", {
          cookie: cookieA,
        })
      );
      assert.equal(lookup.status, 200);
      const cust = (await lookup.json()).customer;
      assert.equal(cust.normalizedPhone, "919876543210");
      assert.equal(cust.cashbackBalance, 100);
      assert.equal(cust.totalVisits, 1);

      assert.ok(events.length >= 1);
      const evt = events[0];
      assert.equal(evt.customerPhone, "+919876543210");
      assert.equal(evt.customerName, "Riya Sharma");
      assert.equal(evt.cashbackBalance, 100);
      assert.equal(evt.programName, "Cafe Cashback 10%");
      assert.equal(evt.isProgramActive, true);
      assert.equal(evt.hasActiveCashback, true);
      assert.ok(evt.timestamp);
    } finally {
      unsub();
    }
  });

  it("handles 4-digit OTP send, wrong code rejection, verify, and two-phase redeem+earn settlement", async () => {
    const sendRes = await otpSendRoute(
      makeReq("http://localhost:3000/api/loyalty/otp/send", {
        method: "POST",
        cookie: cookieA,
        body: {
          phone: "+91 98765 43210",
          amount: 40,
          programId: programIdA,
        },
      })
    );
    assert.equal(sendRes.status, 200);
    const sendJson = await sendRes.json();
    assert.ok(sendJson.stageId);
    assert.match(sendJson.devOtpPreview, /^\d{4}$/);

    // 60s resend cooldown enforced
    const cooldownRes = await otpSendRoute(
      makeReq("http://localhost:3000/api/loyalty/otp/send", {
        method: "POST",
        cookie: cookieA,
        body: { phone: "9876543210", amount: 40 },
      })
    );
    assert.equal(cooldownRes.status, 429);

    // Wrong OTP rejected
    const badVerify = await otpVerifyRoute(
      makeReq("http://localhost:3000/api/loyalty/otp/verify", {
        method: "POST",
        cookie: cookieA,
        body: { phone: "9876543210", stageId: sendJson.stageId, otp: "0000" === sendJson.devOtpPreview ? "1111" : "0000" },
      })
    );
    assert.equal(badVerify.status, 400);

    // Valid OTP accepted
    const goodVerify = await otpVerifyRoute(
      makeReq("http://localhost:3000/api/loyalty/otp/verify", {
        method: "POST",
        cookie: cookieA,
        body: { phone: "9876543210", stageId: sendJson.stageId, otp: sendJson.devOtpPreview },
      })
    );
    assert.equal(goodVerify.status, 200);
    const verifyJson = await goodVerify.json();
    assert.equal(verifyJson.verified, true);
    assert.equal(verifyJson.discountAmount, 40);

    // Two-phase settle: redeem 40 from 100 -> 60 left, then earn 10% of net (500-40=460) = 46 -> 106 final
    const settleRes = await settleOrderRoute(
      makeReq("http://localhost:3000/api/loyalty/orders/settle", {
        method: "POST",
        cookie: cookieA,
        body: {
          orderRef: `ORD-${runId}-2`,
          customerPhone: "9876543210",
          orderAmount: 500,
          orderType: "TAKEAWAY",
          loyaltyDiscountAmount: 40,
          loyaltyStageId: verifyJson.stageId,
          requireVerifiedOtp: true,
        },
      })
    );
    assert.equal(settleRes.status, 200);
    const settleJson = await settleRes.json();
    assert.equal(settleJson.redeemedAmount, 40);
    assert.equal(settleJson.earnedAmount, 46);
    assert.equal(settleJson.customer.cashbackBalance, 106);

    // Reusing consumed OTP fails
    const reuseRes = await otpVerifyRoute(
      makeReq("http://localhost:3000/api/loyalty/otp/verify", {
        method: "POST",
        cookie: cookieA,
        body: { phone: "9876543210", stageId: sendJson.stageId, otp: sendJson.devOtpPreview },
      })
    );
    assert.equal(reuseRes.status, 409);

    // Webhook status updates + retry
    await prisma.loyaltyTransaction.update({
      where: { id: settleJson.earnedTransactionId },
      data: { whatsappMessageId: `wamid.${runId}`, whatsappStatus: "SENT" },
    });
    const hooked = await handleLoyaltyWhatsAppWebhookStatus(`wamid.${runId}`, "DELIVERED");
    assert.equal(hooked, true);
    const txAfter = await prisma.loyaltyTransaction.findUnique({
      where: { id: settleJson.earnedTransactionId },
    });
    assert.equal(txAfter?.whatsappStatus, "DELIVERED");

    const retryRes = await retryTxRoute(
      makeReq(`http://localhost:3000/api/loyalty/transactions/${settleJson.earnedTransactionId}/retry`, {
        method: "POST",
        cookie: cookieA,
      }),
      { params: Promise.resolve({ id: settleJson.earnedTransactionId }) }
    );
    assert.equal(retryRes.status, 200);
  });

  it("enforces strict tenant isolation between Merchant A and Merchant B", async () => {
    const detailB = await loyaltyDetailRoute(
      makeReq(`http://localhost:3000/api/loyalty/${programIdA}`, { cookie: cookieB }),
      { params: Promise.resolve({ id: programIdA }) }
    );
    assert.equal(detailB.status, 404);

    const patchB = await loyaltyPatchRoute(
      makeReq(`http://localhost:3000/api/loyalty/${programIdA}`, {
        method: "PATCH",
        cookie: cookieB,
        body: { isActive: false },
      }),
      { params: Promise.resolve({ id: programIdA }) }
    );
    assert.equal(patchB.status, 404);

    const deleteB = await loyaltyDeleteRoute(
      makeReq(`http://localhost:3000/api/loyalty/${programIdA}`, {
        method: "DELETE",
        cookie: cookieB,
      }),
      { params: Promise.resolve({ id: programIdA }) }
    );
    assert.equal(deleteB.status, 404);

    const custB = await customerGetRoute(
      makeReq("http://localhost:3000/api/loyalty/customer?phone=9876543210", {
        cookie: cookieB,
      })
    );
    assert.equal((await custB.json()).customer.cashbackBalance, 0);
  });

  it("auto-fetches customer name and gamification coupons via /api/loyalty/customer/lookup and redeems with OTP", async () => {
    // 401 when unauthenticated
    const unauth = await customerLookupRoute(
      makeReq("http://localhost:3000/api/loyalty/customer/lookup?phone=9123456789")
    );
    assert.equal(unauth.status, 401);

    const spinPhone = "+919123456789";
    const couponCode = `WIN10-${runId.slice(-4).toUpperCase()}`;
    const entryId = `spin_${runId}`;
    const camp = await prisma.campaign.create({
      data: {
        userId: userIdA,
        name: "Test Spin Wheel",
        channel: "WHATSAPP",
        type: GAMIFICATION_CAMPAIGN_TYPE,
        status: "ACTIVE",
        footerText: `test-wheel-${runId}`,
        actionsJson: encodeSpinConfig({
          slug: `test-wheel-${runId}`,
          isActive: true,
          gameType: "SPIN_WHEEL",
          jellyGoalScore: 12,
          jellyDurationSec: 15,
          businessName: "Cafe Test",
          headline: "Spin & Win",
          subtitle: "Win prizes",
          buttonLabel: "SPIN",
          oneTimePerPhone: false,
          cooldownHours: 24,
          expiresDays: 10,
          startsAt: null,
          endsAt: null,
          maxTotalSpins: null,
          termsText: "",
          soundEnabled: true,
          autoSendWhatsApp: false,
          ctaLabel: null,
          ctaUrl: null,
          formFields: {
            showBirthday: true,
            showAnniversary: true,
            showFamilyDetails: true,
            showEmail: false,
          },
          rewardMessageTemplate: "Hi {{first_name}} {{coupon}}",
          templateName: null,
          templateLanguage: "en_US",
          templateCategory: "UTILITY",
          providerMode: "AUTO",
          deviceSessionId: null,
          slices: DEFAULT_WHEEL_SLICES,
        }),
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: userIdA,
        action: GAMIFICATION_SPIN_ACTION,
        entityType: "Campaign",
        entityId: camp.id,
        metadataJson: JSON.stringify({
          entryId,
          slug: `test-wheel-${runId}`,
          name: "Aarav Verma",
          phone: spinPhone,
          birthday: null,
          anniversary: null,
          familyDetails: null,
          rewardSliceId: "s1",
          rewardLabel: "10% OFF",
          couponCode,
          isNoPrize: false,
          waStatus: "NOT_CONFIGURED",
          waProvider: null,
          waMessageId: null,
          waError: null,
          spunAt: new Date().toISOString(),
        }),
      },
    });

    // Lookup with raw 10-digit number -> must auto-fetch name AND won coupon even without CustomerLoyalty row!
    const lookupRes = await customerLookupRoute(
      makeReq("http://localhost:3000/api/loyalty/customer/lookup?phone=9123456789", {
        cookie: cookieA,
      })
    );
    assert.equal(lookupRes.status, 200);
    const lookupJson = await lookupRes.json();
    assert.equal(lookupJson.found, true);
    assert.equal(lookupJson.customerName, "Aarav Verma");
    assert.equal(lookupJson.activeCouponCount, 1);
    assert.equal(lookupJson.coupons[0].couponCode, couponCode);
    assert.equal(lookupJson.coupons[0].rewardLabel, "10% OFF");

    // Tenant B must NOT see Merchant A's customer name or coupon
    const lookupB = await customerLookupRoute(
      makeReq("http://localhost:3000/api/loyalty/customer/lookup?phone=9123456789", {
        cookie: cookieB,
      })
    );
    const jsonB = await lookupB.json();
    assert.equal(jsonB.activeCouponCount, 0);
    assert.equal(jsonB.customerName, "");

    // Send OTP for coupon-only redemption (cashbackAmount = 0)
    const sendOtpRes = await quickPostRoute(
      makeReq("http://localhost:3000/api/loyalty/quick", {
        method: "POST",
        cookie: cookieA,
        body: {
          action: "send_otp",
          phone: "9123456789",
          customerName: "Aarav Verma",
          billAmount: 0,
          cashbackAmount: 0,
          couponEntryIds: [entryId],
        },
      })
    );
    assert.equal(sendOtpRes.status, 200);
    const sendOtpJson = await sendOtpRes.json();
    assert.match(sendOtpJson.devOtpPreview, /^\d{4}$/);
    assert.equal(sendOtpJson.otpPhoneNumberId, "1284061438133660");
    assert.equal(sendOtpJson.otpWabaId, "2525727467906581");

    // Verify OTP & redeem coupon
    const verifyRes = await quickPostRoute(
      makeReq("http://localhost:3000/api/loyalty/quick", {
        method: "POST",
        cookie: cookieA,
        body: {
          action: "verify_and_redeem",
          phone: "9123456789",
          stageId: sendOtpJson.stageId,
          otp: sendOtpJson.devOtpPreview,
          customerName: "Aarav Verma",
          billAmount: 0,
          cashbackAmount: 0,
          couponEntryIds: [entryId],
          orderType: "DINE_IN",
        },
      })
    );
    assert.equal(verifyRes.status, 200);
    const verifyJson = await verifyRes.json();
    assert.equal(verifyJson.redeemedCoupons.length, 1);
    assert.equal(verifyJson.redeemedCoupons[0].couponCode, couponCode);

    // OTP replay blocked
    const replayRes = await quickPostRoute(
      makeReq("http://localhost:3000/api/loyalty/quick", {
        method: "POST",
        cookie: cookieA,
        body: {
          action: "verify_and_redeem",
          phone: "9123456789",
          stageId: sendOtpJson.stageId,
          otp: sendOtpJson.devOtpPreview,
          billAmount: 0,
          cashbackAmount: 0,
          couponEntryIds: [entryId],
          orderType: "DINE_IN",
        },
      })
    );
    assert.equal(replayRes.status, 409);

    // Lookup again confirms coupon is now REDEEMED (activeCouponCount = 0)
    const afterLookup = await customerLookupRoute(
      makeReq("http://localhost:3000/api/loyalty/customer/lookup?phone=9123456789", {
        cookie: cookieA,
      })
    );
    const afterJson = await afterLookup.json();
    assert.equal(afterJson.activeCouponCount, 0);
    assert.equal(afterJson.coupons[0].redemptionStatus, "REDEEMED");
  });
});
