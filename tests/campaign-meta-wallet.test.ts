import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "../src/lib/db";
import { SESSION_COOKIE_NAME } from "../src/lib/auth";
import { encryptSecret } from "../src/lib/crypto";
import { creditWalletTopUp, getWhatsAppMessageRateCents } from "../src/lib/wallet";
import { POST as registerRoute } from "../src/app/api/auth/register/route";
import { POST as launchRoute } from "../src/app/api/campaigns/launch/route";
import { POST as syncMetaRoute } from "../src/app/api/campaigns/[id]/sync-meta/route";
import { POST as sendCampaignRoute } from "../src/app/api/campaigns/[id]/send/route";
import { POST as leadsCreateRoute } from "../src/app/api/leads/route";
import { GET as walletGetRoute } from "../src/app/api/wallet/route";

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

describe("Meta Template Approval Flow, Send Channels & Wallet Billing Tests", () => {
  const runId = crypto.randomBytes(4).toString("hex");
  const emailA = `meta-wallet-a-${runId}@example.com`;
  const emailB = `meta-wallet-b-${runId}@example.com`;
  let cookieA = "";
  let cookieB = "";
  let userIdA = "";
  let campaignId = "";

  after(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [emailA, emailB] } },
    });
    await prisma.$disconnect();
  });

  it("registers users and connects WhatsApp Cloud API credentials for User A", async () => {
    const resA = await registerRoute(
      makeReq("http://localhost:3000/api/auth/register", {
        method: "POST",
        body: {
          fullName: "Chandan Owner",
          workspaceName: "Apna POS",
          email: emailA,
          password: "UserA!Strong#2026",
          country: "IN",
          currency: "INR",
          locale: "en-IN",
          timezone: "Asia/Kolkata",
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
          fullName: "Other User",
          workspaceName: "Other Co",
          email: emailB,
          password: "UserB!Strong#2026",
          country: "US",
          currency: "USD",
          locale: "en-US",
          timezone: "America/New_York",
        },
      })
    );
    assert.equal(resB.status, 201);
    cookieB = resB.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";

    await prisma.integrationConnection.create({
      data: {
        userId: userIdA,
        provider: "WHATSAPP_CLOUD",
        providerAccountId: "1234567890",
        displayName: "Apna POS Official",
        status: "CONNECTED",
        encryptedConfig: encryptSecret(
          JSON.stringify({
            apiKey: "EAAB_test_token_12345",
            accountId: "1234567890",
            wabaId: "999888777",
          })
        ),
      },
    });

    // Seed two CRM leads (one tagged vip) for CRM/Groups send checks
    await leadsCreateRoute(
      makeReq("http://localhost:3000/api/leads", {
        method: "POST",
        cookie: cookieA,
        body: {
          fullName: "Aarav VIP",
          phone: "+919876543210",
          stage: "NEW",
          tags: "vip,pos",
        },
      })
    );
    await leadsCreateRoute(
      makeReq("http://localhost:3000/api/leads", {
        method: "POST",
        cookie: cookieA,
        body: {
          fullName: "Priya Store",
          phone: "+919811112222",
          stage: "QUALIFIED",
          tags: "retail",
        },
      })
    );
  });

  it("submits WhatsApp campaign directly to Meta WITHOUT asking audience (PENDING)", async () => {
    const prevFetch = globalThis.fetch;
    let submittedPayload: Record<string, unknown> = {};
    try {
      globalThis.fetch = async (url, init) => {
        if (String(url).includes("/message_templates")) {
          submittedPayload = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
          return new Response(
            JSON.stringify({ id: "tpl_meta_001", status: "PENDING", category: "MARKETING" }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        return new Response("{}", { status: 404 });
      };

      const res = await launchRoute(
        makeReq("http://localhost:3000/api/campaigns/launch", {
          method: "POST",
          cookie: cookieA,
          body: {
            mode: "SUBMIT_META",
            name: "Apna POS Trial Offer",
            channel: "WHATSAPP",
            type: "PROMOTIONAL",
            description: "Hi {{first_name}}, try Apna POS free for 7 days!",
            footerText: "Apna POS",
            mediaType: "NONE",
            messageCategory: "MARKETING",
            templateLanguage: "en_US",
          },
        })
      );
      assert.equal(res.status, 201);
      const json = await res.json();
      assert.equal(json.metaSubmission.ok, true);
      assert.equal(json.metaSubmission.status, "PENDING");
      assert.equal(submittedPayload.name, "apna_pos_trial_offer");
      campaignId = json.campaign.id;
    } finally {
      globalThis.fetch = prevFetch;
    }
  });

  it("blocks Cloud API send while Meta template is PENDING (409)", async () => {
    const res = await sendCampaignRoute(
      makeReq(`http://localhost:3000/api/campaigns/${campaignId}/send`, {
        method: "POST",
        cookie: cookieA,
        body: {
          channelMode: "CLOUD_API",
          recipientSource: "NUMBERS",
          numbersText: "+919876543210",
          sendMode: "SEND_NOW",
        },
      }),
      { params: Promise.resolve({ id: campaignId }) }
    );
    assert.equal(res.status, 409);
  });

  it("syncs Meta approval status from REJECTED to APPROVED", async () => {
    const prevFetch = globalThis.fetch;
    try {
      globalThis.fetch = async () =>
        new Response(
          JSON.stringify({
            data: [
              {
                id: "tpl_meta_001",
                name: "apna_pos_trial_offer",
                language: "en_US",
                category: "MARKETING",
                status: "REJECTED",
                rejected_reason: "PROMOTIONAL_CONTENT_POLICY",
                components: [{ type: "BODY", text: "Hi {{1}}, try Apna POS!" }],
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );

      const rejRes = await syncMetaRoute(
        makeReq(`http://localhost:3000/api/campaigns/${campaignId}/sync-meta`, {
          method: "POST",
          cookie: cookieA,
        }),
        { params: Promise.resolve({ id: campaignId }) }
      );
      assert.equal(rejRes.status, 200);
      const rejJson = await rejRes.json();
      assert.equal(rejJson.metaTemplate.status, "REJECTED");
      assert.equal(rejJson.metaTemplate.rejectionReason, "PROMOTIONAL_CONTENT_POLICY");

      globalThis.fetch = async () =>
        new Response(
          JSON.stringify({
            data: [
              {
                id: "tpl_meta_001",
                name: "apna_pos_trial_offer",
                language: "en_US",
                category: "MARKETING",
                status: "APPROVED",
                rejected_reason: "NONE",
                components: [{ type: "BODY", text: "Hi {{1}}, try Apna POS!" }],
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );

      const appRes = await syncMetaRoute(
        makeReq(`http://localhost:3000/api/campaigns/${campaignId}/sync-meta`, {
          method: "POST",
          cookie: cookieA,
        }),
        { params: Promise.resolve({ id: campaignId }) }
      );
      assert.equal(appRes.status, 200);
      assert.equal((await appRes.json()).metaTemplate.status, "APPROVED");
    } finally {
      globalThis.fetch = prevFetch;
    }
  });

  it("blocks send when wallet balance is insufficient (402)", async () => {
    const res = await sendCampaignRoute(
      makeReq(`http://localhost:3000/api/campaigns/${campaignId}/send`, {
        method: "POST",
        cookie: cookieA,
        body: {
          channelMode: "CLOUD_API",
          recipientSource: "NUMBERS",
          numbersText: "+919876543210\n+919811112222",
          sendMode: "SEND_NOW",
        },
      }),
      { params: Promise.resolve({ id: campaignId }) }
    );
    assert.equal(res.status, 402);
    const json = await res.json();
    assert.equal(json.code, "INSUFFICIENT_WALLET");
  });

  it("charges wallet ONLY for delivered messages (failed sends are not billed)", async () => {
    const rate = getWhatsAppMessageRateCents("INR", "MARKETING"); // 90 paise default
    await creditWalletTopUp({
      userId: userIdA,
      currency: "INR",
      amountCents: 1000, // ₹10.00
      provider: "RAZORPAY",
      externalRef: `pay_test_${runId}`,
      idempotencyKey: `topup_test_${runId}`,
      description: "Test wallet deposit",
    });

    const prevFetch = globalThis.fetch;
    let callNum = 0;
    try {
      globalThis.fetch = async (url) => {
        if (String(url).includes("/messages")) {
          callNum += 1;
          if (callNum === 1) {
            return new Response(JSON.stringify({ messages: [{ id: "wamid.ok1" }] }), {
              status: 200,
              headers: { "content-type": "application/json" },
            });
          }
          return new Response(
            JSON.stringify({ error: { message: "Recipient undeliverable" } }),
            { status: 400, headers: { "content-type": "application/json" } }
          );
        }
        return new Response("{}", { status: 404 });
      };

      const sendRes = await sendCampaignRoute(
        makeReq(`http://localhost:3000/api/campaigns/${campaignId}/send`, {
          method: "POST",
          cookie: cookieA,
          body: {
            channelMode: "CLOUD_API",
            recipientSource: "NUMBERS",
            numbersText: "Aarav,+919876543210\nBad,+919811112222",
            sendMode: "SEND_NOW",
          },
        }),
        { params: Promise.resolve({ id: campaignId }) }
      );
      assert.equal(sendRes.status, 201);
      const json = await sendRes.json();
      assert.equal(json.dispatch.deliveredCount, 1);
      assert.equal(json.dispatch.failedCount, 1);
      assert.equal(json.dispatch.billedCents, rate);
      assert.equal(json.walletBalanceCents, 1000 - rate);

      const walRes = await walletGetRoute(
        makeReq("http://localhost:3000/api/wallet", { cookie: cookieA })
      );
      const walJson = await walRes.json();
      const chargeTx = walJson.transactions.find(
        (t: { type: string }) => t.type === "CAMPAIGN_MESSAGE_CHARGE"
      );
      assert.ok(chargeTx);
      assert.equal(chargeTx.amountCents, -rate);
    } finally {
      globalThis.fetch = prevFetch;
    }
  });

  it("supports scheduling sends to CRM TAG GROUPS and enforces tenant isolation", async () => {
    const futureIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const grpRes = await sendCampaignRoute(
      makeReq(`http://localhost:3000/api/campaigns/${campaignId}/send`, {
        method: "POST",
        cookie: cookieA,
        body: {
          channelMode: "CLOUD_API",
          recipientSource: "GROUPS",
          groupFilter: "TAG_FILTER",
          tags: ["vip"],
          sendMode: "SCHEDULE",
          scheduledAt: futureIso,
        },
      }),
      { params: Promise.resolve({ id: campaignId }) }
    );
    assert.equal(grpRes.status, 201);
    assert.equal((await grpRes.json()).sendRun.recipientCount, 1);

    const hijackSync = await syncMetaRoute(
      makeReq(`http://localhost:3000/api/campaigns/${campaignId}/sync-meta`, {
        method: "POST",
        cookie: cookieB,
      }),
      { params: Promise.resolve({ id: campaignId }) }
    );
    assert.equal(hijackSync.status, 404);

    const hijackSend = await sendCampaignRoute(
      makeReq(`http://localhost:3000/api/campaigns/${campaignId}/send`, {
        method: "POST",
        cookie: cookieB,
        body: {
          channelMode: "CLOUD_API",
          recipientSource: "NUMBERS",
          numbersText: "+14155550199",
          sendMode: "SEND_NOW",
        },
      }),
      { params: Promise.resolve({ id: campaignId }) }
    );
    assert.equal(hijackSend.status, 404);
  });
});
