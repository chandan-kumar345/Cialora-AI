import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "../src/lib/db";
import { SESSION_COOKIE_NAME } from "../src/lib/auth";
import { POST as registerRoute } from "../src/app/api/auth/register/route";
import { POST as launchRoute } from "../src/app/api/campaigns/launch/route";
import { GET as listRoute } from "../src/app/api/campaigns/route";
import { GET as detailRoute } from "../src/app/api/campaigns/[id]/route";
import { POST as actionsRoute } from "../src/app/api/campaigns/[id]/actions/route";
import { POST as aiCopyRoute } from "../src/app/api/campaigns/ai-copy/route";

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

describe("Campaign 4-Step Wizard Launch, Lifecycle & Isolation Tests", () => {
  const runId = crypto.randomBytes(4).toString("hex");
  const emailA = `camp-flow-a-${runId}@example.com`;
  const emailB = `camp-flow-b-${runId}@example.com`;
  let cookieA = "";
  let cookieB = "";
  let campaignId = "";
  let duplicatedId = "";

  after(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [emailA, emailB] } },
    });
    await prisma.$disconnect();
  });

  it("rejects unauthenticated requests to new campaign endpoints", async () => {
    const r1 = await launchRoute(
      makeReq("http://localhost:3000/api/campaigns/launch", {
        method: "POST",
        body: { name: "Nope", channel: "WHATSAPP", type: "MARKETING" },
      })
    );
    assert.equal(r1.status, 401);

    const r2 = await actionsRoute(
      makeReq("http://localhost:3000/api/campaigns/fake/actions", {
        method: "POST",
        body: { action: "pause" },
      }),
      { params: Promise.resolve({ id: "fake" }) }
    );
    assert.equal(r2.status, 401);

    const r3 = await aiCopyRoute(
      makeReq("http://localhost:3000/api/campaigns/ai-copy", {
        method: "POST",
        body: { channel: "WHATSAPP", type: "PROMOTIONAL", prompt: "Sale" },
      })
    );
    assert.equal(r3.status, 401);
  });

  it("registers isolated users A and B", async () => {
    const resA = await registerRoute(
      makeReq("http://localhost:3000/api/auth/register", {
        method: "POST",
        body: {
          fullName: "Maya Creator",
          workspaceName: "Maya Studio",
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

    const resB = await registerRoute(
      makeReq("http://localhost:3000/api/auth/register", {
        method: "POST",
        body: {
          fullName: "Lucas Other",
          workspaceName: "Lucas Co",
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
  });

  it("generates structured campaign copy via ai-copy endpoint", async () => {
    const res = await aiCopyRoute(
      makeReq("http://localhost:3000/api/campaigns/ai-copy", {
        method: "POST",
        cookie: cookieA,
        body: {
          name: "Festive Drop",
          channel: "WHATSAPP",
          type: "PROMOTIONAL",
          prompt: "Weekend festive collection launch",
        },
      })
    );
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.ok(typeof json.description === "string" && json.description.length > 10);
    assert.ok(typeof json.ctaLabel === "string" && json.ctaLabel.length > 0);
  });

  it("saves a draft WhatsApp campaign with linked BulkMessage and custom CSV audience", async () => {
    const res = await launchRoute(
      makeReq("http://localhost:3000/api/campaigns/launch", {
        method: "POST",
        cookie: cookieA,
        body: {
          mode: "DRAFT",
          name: `Festive VIP ${runId}`,
          channel: "WHATSAPP",
          type: "PROMOTIONAL",
          budgetCents: 150000,
          audienceFilter: "CUSTOM_LIST",
          customContactsText: "Aarav,+919876543210,Acme\nPriya,+919811112222,Studio",
          description: "*Festive Preview* for {{first_name}}",
          footerText: "Maya Studio",
          mediaType: "IMAGE",
          mediaUrl: "https://cdn.example.com/festive.jpg",
          actions: [
            {
              type: "VISIT_WEBSITE",
              label: "Shop now",
              url: "https://example.com/festive",
            },
          ],
          providerMode: "CLOUD_API",
        },
      })
    );
    assert.equal(res.status, 201);
    const json = await res.json();
    assert.equal(json.campaign.status, "DRAFT");
    assert.equal(json.broadcast.status, "DRAFT");
    assert.equal(json.broadcast.recipientCount, 2);
    assert.ok(json.campaign.actionsJson.includes("Shop now"));
    campaignId = json.campaign.id;

    // Hub list includes latestBroadcast summary
    const listRes = await listRoute(
      makeReq("http://localhost:3000/api/campaigns", { cookie: cookieA })
    );
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    const row = listJson.campaigns.find((c: { id: string }) => c.id === campaignId);
    assert.ok(row);
    assert.equal(row.latestBroadcast.recipientCount, 2);
  });

  it("blocks scheduling a messaging campaign when there are 0 valid recipients", async () => {
    const futureIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const res = await launchRoute(
      makeReq("http://localhost:3000/api/campaigns/launch", {
        method: "POST",
        cookie: cookieA,
        body: {
          mode: "SCHEDULE",
          name: "Empty Audience Test",
          channel: "SMS",
          type: "MARKETING",
          audienceFilter: "ALL_LEADS",
          description: "Hello!",
          scheduledAt: futureIso,
        },
      })
    );
    assert.equal(res.status, 400);
  });

  it("edits draft in-place to SCHEDULED and preserves decoded metadata on GET detail", async () => {
    const futureIso = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
    const res = await launchRoute(
      makeReq("http://localhost:3000/api/campaigns/launch", {
        method: "POST",
        cookie: cookieA,
        body: {
          campaignId,
          mode: "SCHEDULE",
          name: `Festive VIP Updated ${runId}`,
          channel: "WHATSAPP",
          type: "PROMOTIONAL",
          budgetCents: 200000,
          audienceFilter: "CUSTOM_LIST",
          customContactsText: "Aarav,+919876543210,Acme\nPriya,+919811112222,Studio",
          description: "*Updated Festive Preview* for {{first_name}}",
          footerText: "Maya Studio",
          mediaType: "IMAGE",
          mediaUrl: "https://cdn.example.com/festive-v2.jpg",
          scheduledAt: futureIso,
          providerMode: "AUTO",
        },
      })
    );
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.campaign.status, "SCHEDULED");
    assert.equal(json.broadcast.status, "SCHEDULED");

    const detailRes = await detailRoute(
      makeReq(`http://localhost:3000/api/campaigns/${campaignId}`, {
        cookie: cookieA,
      }),
      { params: Promise.resolve({ id: campaignId }) }
    );
    assert.equal(detailRes.status, 200);
    const detailJson = await detailRes.json();
    assert.equal(detailJson.campaign.name, `Festive VIP Updated ${runId}`);
    assert.equal(detailJson.campaign.bulkMessages.length, 1);
    assert.equal(detailJson.campaign.bulkMessages[0].audienceFilter, "CUSTOM_LIST");
    assert.equal(detailJson.campaign.bulkMessages[0].recipientCount, 2);
  });

  it("supports lifecycle actions: pause, duplicate, complete", async () => {
    const pauseRes = await actionsRoute(
      makeReq(`http://localhost:3000/api/campaigns/${campaignId}/actions`, {
        method: "POST",
        cookie: cookieA,
        body: { action: "pause" },
      }),
      { params: Promise.resolve({ id: campaignId }) }
    );
    assert.equal(pauseRes.status, 200);
    assert.equal((await pauseRes.json()).campaign.status, "PAUSED");

    const dupRes = await actionsRoute(
      makeReq(`http://localhost:3000/api/campaigns/${campaignId}/actions`, {
        method: "POST",
        cookie: cookieA,
        body: { action: "duplicate" },
      }),
      { params: Promise.resolve({ id: campaignId }) }
    );
    assert.equal(dupRes.status, 201);
    const dupJson = await dupRes.json();
    duplicatedId = dupJson.campaign.id;
    assert.equal(dupJson.campaign.status, "DRAFT");
    assert.ok(dupJson.campaign.name.includes("(Copy)"));

    const compRes = await actionsRoute(
      makeReq(`http://localhost:3000/api/campaigns/${campaignId}/actions`, {
        method: "POST",
        cookie: cookieA,
        body: { action: "complete" },
      }),
      { params: Promise.resolve({ id: campaignId }) }
    );
    assert.equal(compRes.status, 200);
    assert.equal((await compRes.json()).campaign.status, "COMPLETED");
  });

  it("creates linked SocialPost and track-only AdCampaign handoffs", async () => {
    const socRes = await launchRoute(
      makeReq("http://localhost:3000/api/campaigns/launch", {
        method: "POST",
        cookie: cookieA,
        body: {
          mode: "DRAFT",
          name: `IG Drop ${runId}`,
          channel: "INSTAGRAM",
          type: "AWARENESS",
          description: "New reel teaser caption!",
          createLinkedSocialPost: true,
        },
      })
    );
    assert.equal(socRes.status, 201);
    const socJson = await socRes.json();
    assert.equal(socJson.linkedSocialPost?.platform, "INSTAGRAM");
    assert.equal(socJson.linkedSocialPost?.status, "DRAFT");

    const adRes = await launchRoute(
      makeReq("http://localhost:3000/api/campaigns/launch", {
        method: "POST",
        cookie: cookieA,
        body: {
          mode: "DRAFT",
          name: `Meta Retarget ${runId}`,
          channel: "META_ADS",
          type: "MARKETING",
          budgetCents: 50000,
          description: "Retargeting ad text",
          createLinkedAd: true,
        },
      })
    );
    assert.equal(adRes.status, 201);
    const adJson = await adRes.json();
    assert.equal(adJson.linkedAd?.platform, "META_ADS");
    assert.equal(adJson.linkedAd?.status, "DRAFT");
  });

  it("enforces strict tenant isolation so User B cannot mutate or inspect User A campaigns", async () => {
    const hijackEdit = await launchRoute(
      makeReq("http://localhost:3000/api/campaigns/launch", {
        method: "POST",
        cookie: cookieB,
        body: {
          campaignId: duplicatedId,
          mode: "DRAFT",
          name: "Hijacked",
          channel: "WHATSAPP",
          type: "MARKETING",
        },
      })
    );
    assert.equal(hijackEdit.status, 404);

    const hijackAction = await actionsRoute(
      makeReq(`http://localhost:3000/api/campaigns/${campaignId}/actions`, {
        method: "POST",
        cookie: cookieB,
        body: { action: "pause" },
      }),
      { params: Promise.resolve({ id: campaignId }) }
    );
    assert.equal(hijackAction.status, 404);
  });
});
