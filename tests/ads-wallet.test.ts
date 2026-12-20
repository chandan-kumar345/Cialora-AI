import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "../src/lib/db";
import { SESSION_COOKIE_NAME } from "../src/lib/auth";
import { setMetaAdsFetchForTests } from "../src/lib/meta-ads";
import {
  recordPendingTopUp,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  verifyStripeWebhookSignature,
} from "../src/lib/wallet";
import { POST as registerRoute } from "../src/app/api/auth/register/route";
import { GET as walletGetRoute } from "../src/app/api/wallet/route";
import { POST as razorpayVerifyRoute } from "../src/app/api/wallet/topup/razorpay/verify/route";
import { POST as razorpayWebhookRoute } from "../src/app/api/webhooks/razorpay/route";
import { POST as stripeWebhookRoute } from "../src/app/api/webhooks/stripe/route";
import {
  GET as adsListRoute,
  POST as adsCreateRoute,
} from "../src/app/api/ads/route";
import {
  DELETE as adsDeleteRoute,
  PATCH as adsPatchRoute,
} from "../src/app/api/ads/[id]/route";
import { POST as adsSyncRoute } from "../src/app/api/ads/sync/route";
import { POST as adsCronRoute } from "../src/app/api/ads/cron/route";
import { PUT as integrationPutRoute } from "../src/app/api/integrations/[provider]/route";

function makeReq(
  url: string,
  options: {
    method?: string;
    cookie?: string;
    body?: unknown;
    rawBody?: string;
    headers?: Record<string, string>;
  } = {}
) {
  const headers: Record<string, string> = {
    host: "localhost:3000",
    origin: "http://localhost:3000",
    ...(options.headers ?? {}),
  };
  if (options.cookie) {
    headers.cookie = `${SESSION_COOKIE_NAME}=${options.cookie}`;
  }
  if (options.body !== undefined && !headers["content-type"]) {
    headers["content-type"] = "application/json";
  }
  return new NextRequest(url, {
    method: options.method ?? "GET",
    headers,
    body:
      options.rawBody !== undefined
        ? options.rawBody
        : options.body !== undefined
          ? JSON.stringify(options.body)
          : undefined,
  });
}

function mockMetaJson(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Meta Ads (Prepaid Wallet + Own Account + Track Only) & Wallet Ledger Tests", () => {
  const runId = crypto.randomBytes(4).toString("hex");
  const emailA = `ads-a-${runId}@example.com`;
  const emailB = `ads-b-${runId}@example.com`;
  let userIdA = "";
  let cookieA = "";
  let cookieB = "";

  const prevEnv: Record<string, string | undefined> = {};
  const managedKeys = [
    "RAZORPAY_KEY_ID",
    "RAZORPAY_KEY_SECRET",
    "RAZORPAY_WEBHOOK_SECRET",
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "META_MASTER_AD_ACCOUNT_ID",
    "META_MASTER_ACCESS_TOKEN",
    "META_MASTER_PAGE_ID",
    "META_MASTER_CURRENCY",
    "PLATFORM_AD_FEE_PERCENT",
    "WALLET_SAFETY_BUFFER_CENTS",
    "CRON_SECRET",
  ];

  const rzpKeySecret = "rzp_test_secret_12345";
  const rzpWebhookSecret = "rzp_wh_secret_998877";
  const stripeWebhookSecret = "whsec_test_stripe_776655";
  const cronSecret = "cron_secret_test_value_123456";

  before(() => {
    for (const k of managedKeys) prevEnv[k] = process.env[k];
    process.env.RAZORPAY_KEY_ID = "rzp_test_key_123";
    process.env.RAZORPAY_KEY_SECRET = rzpKeySecret;
    process.env.RAZORPAY_WEBHOOK_SECRET = rzpWebhookSecret;
    process.env.STRIPE_SECRET_KEY = "sk_test_123";
    process.env.STRIPE_WEBHOOK_SECRET = stripeWebhookSecret;
    process.env.META_MASTER_AD_ACCOUNT_ID = "act_999888777";
    process.env.META_MASTER_ACCESS_TOKEN = "EAAB_master_test_token";
    process.env.META_MASTER_PAGE_ID = "1122334455";
    process.env.META_MASTER_CURRENCY = "USD";
    process.env.PLATFORM_AD_FEE_PERCENT = "10";
    process.env.WALLET_SAFETY_BUFFER_CENTS = "200";
    process.env.CRON_SECRET = cronSecret;
  });

  after(async () => {
    setMetaAdsFetchForTests(undefined);
    for (const k of managedKeys) {
      if (prevEnv[k] === undefined) delete process.env[k];
      else process.env[k] = prevEnv[k];
    }
    await prisma.user.deleteMany({
      where: { email: { in: [emailA, emailB] } },
    });
    await prisma.$disconnect();
  });

  it("enforces authentication on wallet, ads, sync, and cron routes", async () => {
    assert.equal(
      (await walletGetRoute(makeReq("http://localhost:3000/api/wallet"))).status,
      401
    );
    assert.equal(
      (await adsListRoute(makeReq("http://localhost:3000/api/ads"))).status,
      401
    );
    assert.equal(
      (
        await adsSyncRoute(
          makeReq("http://localhost:3000/api/ads/sync", { method: "POST" })
        )
      ).status,
      401
    );
    assert.equal(
      (
        await adsCronRoute(
          makeReq("http://localhost:3000/api/ads/cron", { method: "POST" })
        )
      ).status,
      401
    );
    assert.equal(
      (
        await adsCronRoute(
          makeReq("http://localhost:3000/api/ads/cron", {
            method: "POST",
            headers: { authorization: "Bearer wrong_secret_value_000" },
          })
        )
      ).status,
      401
    );
  });

  it("verifies Razorpay and Stripe HMAC signatures and rejects stale/tampered payloads", () => {
    const orderId = "order_sig_test";
    const paymentId = "pay_sig_test";
    const validRzpSig = crypto
      .createHmac("sha256", rzpKeySecret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    assert.equal(
      verifyRazorpayPaymentSignature(orderId, paymentId, validRzpSig),
      true
    );
    assert.equal(
      verifyRazorpayPaymentSignature(orderId, paymentId, "0".repeat(64)),
      false
    );

    const rawBody = JSON.stringify({ event: "payment.captured" });
    const validWhSig = crypto
      .createHmac("sha256", rzpWebhookSecret)
      .update(rawBody)
      .digest("hex");
    assert.equal(verifyRazorpayWebhookSignature(rawBody, validWhSig), true);
    assert.equal(verifyRazorpayWebhookSignature(rawBody + " ", validWhSig), false);

    const nowTs = Math.floor(Date.now() / 1000);
    const stripeBody = JSON.stringify({ type: "checkout.session.completed" });
    const stripeSig = crypto
      .createHmac("sha256", stripeWebhookSecret)
      .update(`${nowTs}.${stripeBody}`)
      .digest("hex");
    assert.equal(
      verifyStripeWebhookSignature(stripeBody, `t=${nowTs},v1=${stripeSig}`),
      true
    );
    const oldTs = nowTs - 600;
    const staleSig = crypto
      .createHmac("sha256", stripeWebhookSecret)
      .update(`${oldTs}.${stripeBody}`)
      .digest("hex");
    assert.equal(
      verifyStripeWebhookSignature(stripeBody, `t=${oldTs},v1=${staleSig}`),
      false
    );
  });

  it("registers isolated users and credits wallet strictly via verified idempotent gateways", async () => {
    const resA = await registerRoute(
      makeReq("http://localhost:3000/api/auth/register", {
        method: "POST",
        body: {
          fullName: "Alice Ads",
          workspaceName: "Alice Studio",
          email: emailA,
          password: "UserA!Strong#2026",
          country: "US",
          currency: "USD",
          locale: "en-US",
          timezone: "UTC",
        },
      })
    );
    assert.equal(resA.status, 201);
    cookieA = resA.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";
    userIdA = (await resA.json()).user.id;

    const resB = await registerRoute(
      makeReq("http://localhost:3000/api/auth/register", {
        method: "POST",
        body: {
          fullName: "Bob Ads",
          workspaceName: "Bob Studio",
          email: emailB,
          password: "UserB!Strong#2026",
          country: "US",
          currency: "USD",
          locale: "en-US",
          timezone: "UTC",
        },
      })
    );
    assert.equal(resB.status, 201);
    cookieB = resB.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";

    // Record server-side pending Razorpay order for $20.00 (2000 cents)
    const orderId = `order_${runId}_1`;
    await recordPendingTopUp({
      userId: userIdA,
      currency: "USD",
      amountCents: 2000,
      provider: "RAZORPAY",
      externalRef: orderId,
      description: "Wallet top-up of $20.00",
    });

    // Razorpay checkout verify credits once using server-recorded pending amount
    const paymentId = `pay_${runId}_1`;
    const rzpSig = crypto
      .createHmac("sha256", rzpKeySecret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    const verifyRes = await razorpayVerifyRoute(
      makeReq("http://localhost:3000/api/wallet/topup/razorpay/verify", {
        method: "POST",
        cookie: cookieA,
        body: {
          razorpayOrderId: orderId,
          razorpayPaymentId: paymentId,
          razorpaySignature: rzpSig,
        },
      })
    );
    assert.equal(verifyRes.status, 200);
    const verifyJson = await verifyRes.json();
    assert.equal(verifyJson.wallet.balanceCents, 2000);
    assert.equal(verifyJson.duplicate, false);

    // Replaying Razorpay webhook for same order is strictly idempotent
    const rzpWhBody = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: paymentId,
            order_id: orderId,
            amount: 2000,
            currency: "USD",
            notes: { userId: userIdA },
          },
        },
      },
    });
    const rzpWhSig = crypto
      .createHmac("sha256", rzpWebhookSecret)
      .update(rzpWhBody)
      .digest("hex");
    const whRes = await razorpayWebhookRoute(
      makeReq("http://localhost:3000/api/webhooks/razorpay", {
        method: "POST",
        rawBody: rzpWhBody,
        headers: {
          "content-type": "application/json",
          "x-razorpay-signature": rzpWhSig,
        },
      })
    );
    assert.equal(whRes.status, 200);
    assert.equal((await whRes.json()).duplicate, true);

    // Stripe webhook credits $10.00 (1000 cents) once and rejects stale replay
    const stripeSessionId = `cs_test_${runId}`;
    const stripePayload = JSON.stringify({
      type: "checkout.session.completed",
      data: {
        object: {
          id: stripeSessionId,
          payment_status: "paid",
          amount_total: 1000,
          currency: "usd",
          client_reference_id: userIdA,
          metadata: { userId: userIdA, amountCents: "1000", currency: "USD" },
        },
      },
    });
    const ts = Math.floor(Date.now() / 1000);
    const sSig = crypto
      .createHmac("sha256", stripeWebhookSecret)
      .update(`${ts}.${stripePayload}`)
      .digest("hex");

    const stripeOk = await stripeWebhookRoute(
      makeReq("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        rawBody: stripePayload,
        headers: {
          "content-type": "application/json",
          "stripe-signature": `t=${ts},v1=${sSig}`,
        },
      })
    );
    assert.equal(stripeOk.status, 200);
    assert.equal((await stripeOk.json()).duplicate, false);

    // Total balance for User A = 2000 + 1000 = 3000 cents ($30.00); User B remains $0.00
    const walletA = await (
      await walletGetRoute(
        makeReq("http://localhost:3000/api/wallet", { cookie: cookieA })
      )
    ).json();
    assert.equal(walletA.wallet.balanceCents, 3000);
    assert.equal(walletA.wallet.totalToppedUpCents, 3000);

    const walletB = await (
      await walletGetRoute(
        makeReq("http://localhost:3000/api/wallet", { cookie: cookieB })
      )
    ).json();
    assert.equal(walletB.wallet.balanceCents, 0);
    assert.equal(walletB.transactions.length, 0);
  });

  it("handles PREPAID_WALLET overdraft block, rollback on Meta error, live launch, incremental spend settlement, auto-pause, and reserve release", async () => {
    // 1. Overdraft blocked (lifetimeCap 3000 + 10% fee = 3300 > 3000 balance)
    const overdraftRes = await adsCreateRoute(
      makeReq("http://localhost:3000/api/ads", {
        method: "POST",
        cookie: cookieA,
        body: {
          name: "Too Expensive",
          platform: "META_ADS",
          objective: "TRAFFIC",
          billingMode: "PREPAID_WALLET",
          status: "ACTIVE",
          dailyBudgetCents: 1000,
          lifetimeCapCents: 3000,
          headline: "Test",
          primaryText: "Copy",
          destinationUrl: "https://example.com",
        },
      })
    );
    assert.equal(overdraftRes.status, 402);

    // 2. Meta failure automatically refunds 100% of reserve
    setMetaAdsFetchForTests(async () =>
      mockMetaJson({ error: { message: "Meta test rejection" } }, 400)
    );
    const failLaunchRes = await adsCreateRoute(
      makeReq("http://localhost:3000/api/ads", {
        method: "POST",
        cookie: cookieA,
        body: {
          name: "Rollback Campaign",
          platform: "META_ADS",
          objective: "TRAFFIC",
          billingMode: "PREPAID_WALLET",
          status: "ACTIVE",
          dailyBudgetCents: 500,
          lifetimeCapCents: 1000,
          headline: "Rollback Test",
          primaryText: "Should refund",
          destinationUrl: "https://example.com",
        },
      })
    );
    assert.equal(failLaunchRes.status, 502);
    const walletAfterRollback = await (
      await walletGetRoute(
        makeReq("http://localhost:3000/api/wallet", { cookie: cookieA })
      )
    ).json();
    assert.equal(walletAfterRollback.wallet.balanceCents, 3000);
    assert.equal(walletAfterRollback.wallet.reservedCents, 0);

    // 3. Successful PREPAID_WALLET launch (cap $10.00 + 10% fee = $11.00 reserved)
    const capturedBodies: string[] = [];
    let insightsSpendMajor = "4.00";
    setMetaAdsFetchForTests(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/campaigns")) {
        capturedBodies.push(String(init?.body ?? ""));
        return mockMetaJson({ id: `cmp_${runId}_prepaid` });
      }
      if (url.endsWith("/adsets")) return mockMetaJson({ id: `set_${runId}_1` });
      if (url.endsWith("/adcreatives")) return mockMetaJson({ id: `crv_${runId}_1` });
      if (url.endsWith("/ads")) return mockMetaJson({ id: `ad_${runId}_1` });
      if (url.includes("/insights")) {
        return mockMetaJson({
          data: [
            {
              spend: insightsSpendMajor,
              impressions: "1200",
              clicks: "45",
              actions: [{ action_type: "purchase", value: "2" }],
              action_values: [{ action_type: "purchase", value: "20.00" }],
            },
          ],
        });
      }
      return mockMetaJson({ success: true });
    });

    const prepaidRes = await adsCreateRoute(
      makeReq("http://localhost:3000/api/ads", {
        method: "POST",
        cookie: cookieA,
        body: {
          name: "Prepaid IG Launch",
          platform: "META_ADS",
          objective: "TRAFFIC",
          billingMode: "PREPAID_WALLET",
          status: "ACTIVE",
          dailyBudgetCents: 500,
          lifetimeCapCents: 1000,
          placements: ["INSTAGRAM", "FACEBOOK"],
          headline: "Shop Now",
          primaryText: "New drop live",
          destinationUrl: "https://example.com/drop",
          callToAction: "SHOP_NOW",
          targeting: { countries: ["US"], ageMin: 21, ageMax: 45 },
        },
      })
    );
    assert.equal(prepaidRes.status, 201);
    const prepaidAd = (await prepaidRes.json()).ad;
    assert.equal(prepaidAd.billingMode, "PREPAID_WALLET");
    assert.equal(prepaidAd.syncStatus, "LIVE");
    assert.equal(prepaidAd.reservedCents, 1100);
    assert.ok(capturedBodies[0].includes("spend_cap=1000"));

    // 4. First sync settles $4.00 spend + $0.40 fee = $4.40 (440 cents)
    const sync1 = await (
      await adsSyncRoute(
        makeReq("http://localhost:3000/api/ads/sync", {
          method: "POST",
          cookie: cookieA,
        })
      )
    ).json();
    assert.equal(sync1.synced, 1);
    assert.equal(sync1.debitedTotalCents, 440);
    assert.equal(sync1.pausedLowBalance, 0);

    // 5. Second sync jumps spend to $8.50 -> triggers auto-pause (within $2.00 safety buffer of $10.00 cap)
    insightsSpendMajor = "8.50";
    const sync2 = await (
      await adsSyncRoute(
        makeReq("http://localhost:3000/api/ads/sync", {
          method: "POST",
          cookie: cookieA,
        })
      )
    ).json();
    assert.equal(sync2.pausedLowBalance, 1);

    const adAfterPause = await prisma.adCampaign.findUniqueOrThrow({
      where: { id: prepaidAd.id },
    });
    assert.equal(adAfterPause.status, "PAUSED");
    assert.equal(adAfterPause.syncStatus, "PAUSED_LOW_BALANCE");
    assert.equal(adAfterPause.billedSpendCents, 850);
    // Reserve started at 1100, deducted 440 + (450+45=495) = 935 -> 165 left
    assert.equal(adAfterPause.reservedCents, 165);

    // 6. Resuming a low-balance prepaid ad is blocked with 402
    const resumeBlocked = await adsPatchRoute(
      makeReq(`http://localhost:3000/api/ads/${prepaidAd.id}`, {
        method: "PATCH",
        cookie: cookieA,
        body: { status: "ACTIVE" },
      }),
      { params: Promise.resolve({ id: prepaidAd.id }) }
    );
    assert.equal(resumeBlocked.status, 402);

    // 7. Marking COMPLETED releases remaining 165 cents reserve back to balance
    const completeRes = await adsPatchRoute(
      makeReq(`http://localhost:3000/api/ads/${prepaidAd.id}`, {
        method: "PATCH",
        cookie: cookieA,
        body: { status: "COMPLETED" },
      }),
      { params: Promise.resolve({ id: prepaidAd.id }) }
    );
    assert.equal(completeRes.status, 200);
    const walletFinal = await (
      await walletGetRoute(
        makeReq("http://localhost:3000/api/wallet", { cookie: cookieA })
      )
    ).json();
    // 3000 - 1100 (reserved) + 165 (released) = 2065
    assert.equal(walletFinal.wallet.balanceCents, 2065);
    assert.equal(walletFinal.wallet.reservedCents, 0);
    assert.equal(walletFinal.wallet.totalSpentCents, 935);
  });

  it("supports OWN_ACCOUNT and TRACK_ONLY with strict User A/B isolation", async () => {
    // Connect User A's Facebook Page + own Meta Ad Account
    await integrationPutRoute(
      makeReq("http://localhost:3000/api/integrations/FACEBOOK", {
        method: "PUT",
        cookie: cookieA,
        body: {
          displayName: "Alice Page",
          apiKey: "EAAB_fb_page_token_1234",
          accountId: "44556677",
        },
      }),
      { params: Promise.resolve({ provider: "FACEBOOK" }) }
    );
    await integrationPutRoute(
      makeReq("http://localhost:3000/api/integrations/META_MARKETING", {
        method: "PUT",
        cookie: cookieA,
        body: {
          displayName: "Alice Own Ad Account",
          apiKey: "EAAB_own_ads_token_1234",
          accountId: "77889900",
        },
      }),
      { params: Promise.resolve({ provider: "META_MARKETING" }) }
    );

    const ownRes = await adsCreateRoute(
      makeReq("http://localhost:3000/api/ads", {
        method: "POST",
        cookie: cookieA,
        body: {
          name: "Own Account Campaign",
          platform: "META_ADS",
          objective: "CONVERSIONS",
          billingMode: "OWN_ACCOUNT",
          status: "ACTIVE",
          dailyBudgetCents: 1500,
          headline: "Direct Billing",
          primaryText: "Runs on my ad account",
          destinationUrl: "https://example.com/own",
        },
      })
    );
    assert.equal(ownRes.status, 201);
    const ownAd = (await ownRes.json()).ad;
    assert.equal(ownAd.billingMode, "OWN_ACCOUNT");
    assert.equal(ownAd.adAccountId, "act_77889900");
    assert.equal(ownAd.syncStatus, "LIVE");

    // TRACK_ONLY still works without Meta fields
    const trackRes = await adsCreateRoute(
      makeReq("http://localhost:3000/api/ads", {
        method: "POST",
        cookie: cookieA,
        body: {
          name: "Google Local Tracker",
          platform: "GOOGLE_ADS",
          objective: "TRAFFIC",
          dailyBudgetCents: 2500,
        },
      })
    );
    assert.equal(trackRes.status, 201);
    const trackAd = (await trackRes.json()).ad;
    assert.equal(trackAd.billingMode, "TRACK_ONLY");
    assert.equal(trackAd.syncStatus, "LOCAL");

    // Cross-user isolation: User B sees zero ads and gets 404 on PATCH / DELETE
    const listB = await (
      await adsListRoute(makeReq("http://localhost:3000/api/ads", { cookie: cookieB }))
    ).json();
    assert.equal(listB.ads.length, 0);

    assert.equal(
      (
        await adsPatchRoute(
          makeReq(`http://localhost:3000/api/ads/${ownAd.id}`, {
            method: "PATCH",
            cookie: cookieB,
            body: { status: "PAUSED" },
          }),
          { params: Promise.resolve({ id: ownAd.id }) }
        )
      ).status,
      404
    );

    assert.equal(
      (
        await adsDeleteRoute(
          makeReq(`http://localhost:3000/api/ads/${ownAd.id}`, {
            method: "DELETE",
            cookie: cookieB,
          }),
          { params: Promise.resolve({ id: ownAd.id }) }
        )
      ).status,
      404
    );

    // Authorized cron route executes cleanly
    const cronRes = await adsCronRoute(
      makeReq("http://localhost:3000/api/ads/cron", {
        method: "POST",
        headers: { authorization: `Bearer ${cronSecret}` },
      })
    );
    assert.equal(cronRes.status, 200);
    assert.ok((await cronRes.json()).synced >= 1);
  });
});
