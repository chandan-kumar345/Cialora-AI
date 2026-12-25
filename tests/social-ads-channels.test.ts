import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "../src/lib/db";
import { SESSION_COOKIE_NAME } from "../src/lib/auth";
import { setMetaAdsFetchForTests } from "../src/lib/meta-ads";
import { buildCampaignUtmUrl } from "../src/lib/google-ads";
import { POST as registerRoute } from "../src/app/api/auth/register/route";
import { PUT as integrationPutRoute } from "../src/app/api/integrations/[provider]/route";
import { GET as capabilitiesRoute } from "../src/app/api/messaging/capabilities/route";
import { POST as launchRoute } from "../src/app/api/campaigns/launch/route";
import { GET as detailRoute } from "../src/app/api/campaigns/[id]/route";
import { POST as eventsRoute } from "../src/app/api/campaigns/[id]/events/route";
import { POST as adsSyncRoute } from "../src/app/api/ads/sync/route";
import { GET as listRoute } from "../src/app/api/campaigns/route";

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

describe("Social Content (IG/FB/LinkedIn) & Paid Ads (Meta/Google) End-to-End Tests", () => {
  const runId = crypto.randomBytes(4).toString("hex");
  const emailA = `soc-ads-a-${runId}@example.com`;
  const emailB = `soc-ads-b-${runId}@example.com`;
  let cookieA = "";
  let cookieB = "";
  let userIdA = "";

  after(async () => {
    setMetaAdsFetchForTests(undefined);
    await prisma.user.deleteMany({
      where: { email: { in: [emailA, emailB] } },
    });
    await prisma.$disconnect();
  });

  it("registers users A and B and exposes honest social & ads capabilities", async () => {
    const resA = await registerRoute(
      makeReq("http://localhost:3000/api/auth/register", {
        method: "POST",
        body: {
          fullName: "Anya Growth",
          workspaceName: "Anya Brands",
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
          fullName: "Ben Rival",
          workspaceName: "Ben Co",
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

    const capRes = await capabilitiesRoute(
      makeReq("http://localhost:3000/api/messaging/capabilities", { cookie: cookieA })
    );
    assert.equal(capRes.status, 200);
    const cap = await capRes.json();
    assert.equal(cap.social.instagram.connected, false);
    assert.equal(cap.social.facebook.connected, false);
    assert.equal(cap.social.linkedin.connected, false);
    assert.equal(cap.ads.googleAds.connected, false);
  });

  it("honestly warns when publishing Instagram without connection and updates in-place on edit without duplicating SocialPost", async () => {
    const createRes = await launchRoute(
      makeReq("http://localhost:3000/api/campaigns/launch", {
        method: "POST",
        cookie: cookieA,
        body: {
          mode: "SEND_NOW",
          name: `IG Drop ${runId}`,
          channel: "INSTAGRAM",
          type: "AWARENESS",
          description: "Check out our festive collection!",
          mediaType: "IMAGE",
          mediaUrl: "https://cdn.example.com/ig-drop.jpg",
          createLinkedSocialPost: true,
          socialConfig: {
            postType: "POST",
            mediaType: "IMAGE",
            hashtags: ["#festive", "#jewellery"],
            hashtagPlacement: "FIRST_COMMENT",
            firstComment: "Which piece do you love?",
          },
        },
      })
    );
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    // Without IG connection, campaign must NOT falsely become ACTIVE
    assert.equal(created.campaign.status, "DRAFT");
    assert.ok(created.warning);
    const campId = created.campaign.id;

    // Now edit & schedule for the future — must UPDATE existing SocialPost, not duplicate it
    const futureIso = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    const editRes = await launchRoute(
      makeReq("http://localhost:3000/api/campaigns/launch", {
        method: "POST",
        cookie: cookieA,
        body: {
          campaignId: campId,
          mode: "SCHEDULE",
          name: `IG Drop Scheduled ${runId}`,
          channel: "INSTAGRAM",
          type: "AWARENESS",
          description: "Updated festive caption!",
          mediaType: "IMAGE",
          mediaUrl: "https://cdn.example.com/ig-drop-v2.jpg",
          scheduledAt: futureIso,
          createLinkedSocialPost: true,
          socialConfig: {
            postType: "STORY",
            mediaType: "IMAGE",
            hashtags: ["#festive"],
          },
        },
      })
    );
    assert.equal(editRes.status, 200);
    const edited = await editRes.json();
    assert.equal(edited.campaign.status, "SCHEDULED");
    assert.equal(edited.linkedSocialPost.status, "SCHEDULED");

    const count = await prisma.socialPost.count({
      where: { userId: userIdA, campaignId: campId },
    });
    assert.equal(count, 1);

    const detail = await (
      await detailRoute(
        makeReq(`http://localhost:3000/api/campaigns/${campId}`, { cookie: cookieA }),
        { params: Promise.resolve({ id: campId }) }
      )
    ).json();
    assert.equal(detail.campaign.linkedSocialPost.postType, "STORY");
  });

  it("connects LinkedIn and publishes a real B2B article post end-to-end via Campaign launch", async () => {
    const putLi = await integrationPutRoute(
      makeReq("http://localhost:3000/api/integrations/LINKEDIN", {
        method: "PUT",
        cookie: cookieA,
        body: {
          displayName: "Anya Founder",
          apiKey: "AQV_linkedin_test_token_123456",
        },
      }),
      { params: Promise.resolve({ provider: "LINKEDIN" }) }
    );
    assert.equal(putLi.status, 200);

    const prevFetch = globalThis.fetch;
    try {
      let calledUgc = false;
      let capturedAuthor = "";
      globalThis.fetch = async (url, init) => {
        const u = String(url);
        if (u.includes("/v2/userinfo")) {
          return new Response(JSON.stringify({ sub: "member_xyz_99" }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        if (u.includes("/v2/ugcPosts")) {
          calledUgc = true;
          const payload = JSON.parse(String(init?.body ?? "{}")) as {
            author?: string;
            specificContent?: {
              "com.linkedin.ugc.ShareContent"?: { shareMediaCategory?: string };
            };
          };
          capturedAuthor = payload.author ?? "";
          assert.equal(
            payload.specificContent?.["com.linkedin.ugc.ShareContent"]?.shareMediaCategory,
            "ARTICLE"
          );
          return new Response(JSON.stringify({ id: "urn:li:share:987654321" }), {
            status: 201,
            headers: {
              "content-type": "application/json",
              "x-restli-id": "urn:li:share:987654321",
            },
          });
        }
        return new Response("{}", { status: 404 });
      };

      const res = await launchRoute(
        makeReq("http://localhost:3000/api/campaigns/launch", {
          method: "POST",
          cookie: cookieA,
          body: {
            mode: "SEND_NOW",
            name: `B2B Thought Leadership ${runId}`,
            channel: "LINKEDIN",
            type: "MARKETING",
            description: "3 lessons from scaling omnichannel retail in 2026.",
            createLinkedSocialPost: true,
            socialConfig: {
              postType: "POST",
              mediaType: "NONE",
              hashtags: ["#B2B", "#SaaS"],
              linkUrl: "https://example.com/lessons-2026",
            },
          },
        })
      );
      assert.equal(res.status, 201);
      const data = await res.json();
      assert.equal(calledUgc, true);
      assert.equal(capturedAuthor, "urn:li:person:member_xyz_99");
      assert.equal(data.campaign.status, "ACTIVE");
      assert.equal(data.linkedSocialPost.status, "PUBLISHED");
      assert.equal(data.socialDispatch.published, 1);
    } finally {
      globalThis.fetch = prevFetch;
    }
  });

  it("launches live Meta Ads (OWN_ACCOUNT) and tracks Google Ads ROI + UTM sync without duplication", async () => {
    // 1. Connect Facebook Page + Own Meta Ad Account
    await integrationPutRoute(
      makeReq("http://localhost:3000/api/integrations/FACEBOOK", {
        method: "PUT",
        cookie: cookieA,
        body: {
          displayName: "Anya Page",
          apiKey: "EAAB_fb_token_123456",
          accountId: "123456789",
        },
      }),
      { params: Promise.resolve({ provider: "FACEBOOK" }) }
    );
    await integrationPutRoute(
      makeReq("http://localhost:3000/api/integrations/META_MARKETING", {
        method: "PUT",
        cookie: cookieA,
        body: {
          displayName: "Anya Ad Account",
          apiKey: "EAAB_ads_token_123456",
          accountId: "act_55667788",
        },
      }),
      { params: Promise.resolve({ provider: "META_MARKETING" }) }
    );

    setMetaAdsFetchForTests(async (input) => {
      const url = String(input);
      if (url.endsWith("/campaigns")) return new Response(JSON.stringify({ id: `cmp_${runId}` }), { status: 200 });
      if (url.endsWith("/adsets")) return new Response(JSON.stringify({ id: `set_${runId}` }), { status: 200 });
      if (url.endsWith("/adcreatives")) return new Response(JSON.stringify({ id: `crv_${runId}` }), { status: 200 });
      if (url.endsWith("/ads")) return new Response(JSON.stringify({ id: `ad_${runId}` }), { status: 200 });
      if (url.includes("/insights")) {
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    });

    const metaRes = await launchRoute(
      makeReq("http://localhost:3000/api/campaigns/launch", {
        method: "POST",
        cookie: cookieA,
        body: {
          mode: "SEND_NOW",
          name: `Meta Festive Push ${runId}`,
          channel: "META_ADS",
          type: "PROMOTIONAL",
          description: "Limited time festive collection live now.",
          createLinkedAd: true,
          adConfig: {
            billingMode: "OWN_ACCOUNT",
            objective: "TRAFFIC",
            dailyBudgetCents: 50000,
            placements: ["INSTAGRAM", "FACEBOOK"],
            headline: "Shop Festive Drop",
            destinationUrl: "https://example.com/festive",
            callToAction: "SHOP_NOW",
            targeting: { countries: ["IN"], ageMin: 21, ageMax: 45 },
          },
        },
      })
    );
    assert.equal(metaRes.status, 201);
    const metaJson = await metaRes.json();
    assert.equal(metaJson.campaign.status, "ACTIVE");
    assert.equal(metaJson.linkedAd.syncStatus, "LIVE");
    assert.equal(metaJson.linkedAd.metaCampaignId, `cmp_${runId}`);

    // 2. Google Ads Track-Only campaign + edit without duplicating + events ROI sync
    const utm = buildCampaignUtmUrl({
      destinationUrl: "https://example.com/search",
      platform: "GOOGLE_ADS",
      campaignName: "Festive Search",
    });
    assert.ok(utm.includes("utm_source=google"));
    assert.ok(utm.includes("utm_medium=cpc"));
    assert.ok(utm.includes("utm_campaign=festive_search"));

    const gRes = await launchRoute(
      makeReq("http://localhost:3000/api/campaigns/launch", {
        method: "POST",
        cookie: cookieA,
        body: {
          mode: "SEND_NOW",
          name: `Google Search ${runId}`,
          channel: "GOOGLE_ADS",
          type: "MARKETING",
          description: "High intent diamond ring buyers.",
          createLinkedAd: true,
          adConfig: {
            billingMode: "TRACK_ONLY",
            objective: "CONVERSIONS",
            dailyBudgetCents: 80000,
            headline: "Buy Diamond Rings Online",
            destinationUrl: "https://example.com/search",
            targeting: {
              countries: ["IN"],
              ageMin: 18,
              ageMax: 65,
              googleCampaignFormat: "SEARCH",
              keywords: "diamond rings, wedding rings",
            },
          },
        },
      })
    );
    assert.equal(gRes.status, 201);
    const gJson = await gRes.json();
    const gCampId = gJson.campaign.id;
    assert.equal(gJson.linkedAd.platform, "GOOGLE_ADS");

    // Edit Google Ads campaign — must NOT duplicate AdCampaign
    const gEdit = await launchRoute(
      makeReq("http://localhost:3000/api/campaigns/launch", {
        method: "POST",
        cookie: cookieA,
        body: {
          campaignId: gCampId,
          mode: "SEND_NOW",
          name: `Google Search Updated ${runId}`,
          channel: "GOOGLE_ADS",
          type: "MARKETING",
          description: "Updated search copy.",
          createLinkedAd: true,
          adConfig: {
            billingMode: "TRACK_ONLY",
            objective: "CONVERSIONS",
            dailyBudgetCents: 90000,
            headline: "Certified Diamond Rings",
            destinationUrl: "https://example.com/search",
          },
        },
      })
    );
    assert.equal(gEdit.status, 200);
    assert.equal(
      await prisma.adCampaign.count({ where: { userId: userIdA, campaignId: gCampId } }),
      1
    );

    // Log manual ROI telemetry — mirrors to linked TRACK_ONLY AdCampaign
    const evRes = await eventsRoute(
      makeReq(`http://localhost:3000/api/campaigns/${gCampId}/events`, {
        method: "POST",
        cookie: cookieA,
        body: {
          spendCents: 25000,
          impressionsCount: 4000,
          clickCount: 160,
          leadCount: 8,
          revenueCents: 125000,
        },
      }),
      { params: Promise.resolve({ id: gCampId }) }
    );
    assert.equal(evRes.status, 201);

    const gAdRow = await prisma.adCampaign.findFirstOrThrow({
      where: { userId: userIdA, campaignId: gCampId },
    });
    assert.equal(gAdRow.spendCents, 25000);
    assert.equal(gAdRow.impressionsCount, 4000);
    assert.equal(gAdRow.clicksCount, 160);
    assert.equal(gAdRow.conversionsCount, 8);
    assert.equal(gAdRow.revenueCents, 125000);

    // /api/ads/sync handles Meta + Google cleanly
    const syncRes = await adsSyncRoute(
      makeReq("http://localhost:3000/api/ads/sync", { method: "POST", cookie: cookieA })
    );
    assert.equal(syncRes.status, 200);
    const syncData = await syncRes.json();
    assert.equal(syncData.meta.synced, 1);

    // User B sees 0 campaigns (strict tenant isolation)
    const listB = await (
      await listRoute(makeReq("http://localhost:3000/api/campaigns", { cookie: cookieB }))
    ).json();
    assert.equal(listB.campaigns.length, 0);
  });
});
