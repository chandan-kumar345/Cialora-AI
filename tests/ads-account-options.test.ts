import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "../src/lib/db";
import { SESSION_COOKIE_NAME } from "../src/lib/auth";
import { encryptSecret } from "../src/lib/crypto";
import { createMetaAdStack, setMetaAdsFetchForTests } from "../src/lib/meta-ads";
import { POST as registerRoute } from "../src/app/api/auth/register/route";
import { GET as accountGetRoute } from "../src/app/api/ads/account/route";
import { GET as interestsGetRoute } from "../src/app/api/ads/interests/route";
import { POST as adAiCopyRoute } from "../src/app/api/ads/ai-copy/route";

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

describe("Meta Ads Account Health, Interests, AI Copy & Targeting Stack", () => {
  const runId = crypto.randomBytes(4).toString("hex");
  const email = `ads-opts-${runId}@example.com`;
  let cookie = "";
  let userId = "";

  after(async () => {
    setMetaAdsFetchForTests(undefined);
    await prisma.user.deleteMany({ where: { email } });
    await prisma.$disconnect();
  });

  it("enforces 401 auth on new ads routes", async () => {
    assert.equal(
      (await accountGetRoute(makeReq("http://localhost:3000/api/ads/account"))).status,
      401
    );
    assert.equal(
      (await interestsGetRoute(makeReq("http://localhost:3000/api/ads/interests?q=shoes"))).status,
      401
    );
    assert.equal(
      (
        await adAiCopyRoute(
          makeReq("http://localhost:3000/api/ads/ai-copy", {
            method: "POST",
            body: { prompt: "Promo ad" },
          })
        )
      ).status,
      401
    );
  });

  it("fetches Meta Ad Account health, pixels, and interest search", async () => {
    const reg = await registerRoute(
      makeReq("http://localhost:3000/api/auth/register", {
        method: "POST",
        body: {
          fullName: "Ad Tester",
          workspaceName: "Sooftcode",
          email,
          password: "UserA!Strong#2026",
          country: "IN",
          currency: "INR",
          locale: "en-IN",
          timezone: "Asia/Kolkata",
        },
      })
    );
    cookie = reg.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";
    userId = (await reg.json()).user.id;

    await prisma.integrationConnection.create({
      data: {
        userId,
        provider: "META_MARKETING",
        providerAccountId: "act_1071529692426398",
        displayName: "Sooftcode Ads",
        status: "CONNECTED",
        encryptedConfig: encryptSecret(
          JSON.stringify({
            apiKey: "EAAB_token_mock",
            accountId: "act_1071529692426398",
            pageId: "12345678",
            currency: "INR",
          })
        ),
      },
    });

    setMetaAdsFetchForTests(async (url) => {
      const s = String(url);
      if (s.includes("/adspixels")) {
        return new Response(
          JSON.stringify({ data: [{ id: "px_99", name: "Main Pixel", last_fired_time: null }] }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (s.includes("/search?type=adinterest")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: "6003139266461",
                name: "Small business",
                audience_size_lower_bound: 1000000,
                audience_size_upper_bound: 5000000,
                topic: "Business",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          id: "act_1071529692426398",
          name: "Sooftcode INR",
          account_status: 1,
          disable_reason: 0,
          currency: "INR",
          timezone_name: "Asia/Kolkata",
          amount_spent: "25000",
          spend_cap: "0",
          balance: "5000",
          funding_source_details: { display_string: "VISA *4242" },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    });

    const acctRes = await accountGetRoute(
      makeReq("http://localhost:3000/api/ads/account", { cookie })
    );
    assert.equal(acctRes.status, 200);
    const acctJson = await acctRes.json();
    assert.equal(acctJson.account.accountStatusLabel, "ACTIVE");
    assert.equal(acctJson.account.fundingSource, "VISA *4242");
    assert.equal(acctJson.account.pixels.length, 1);

    const intRes = await interestsGetRoute(
      makeReq("http://localhost:3000/api/ads/interests?q=small", { cookie })
    );
    assert.equal(intRes.status, 200);
    const intJson = await intRes.json();
    assert.equal(intJson.interests[0].name, "Small business");
  });

  it("sends gender, interests, pixel, positions & lifetime budget to Meta API", async () => {
    const capturedBodies: string[] = [];
    setMetaAdsFetchForTests(async (url, init) => {
      capturedBodies.push(`${String(url)} :: ${String(init?.body ?? "")}`);
      return new Response(JSON.stringify({ id: `meta_${capturedBodies.length}` }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const res = await createMetaAdStack(
      {
        adAccountId: "act_1071529692426398",
        accessToken: "EAAB_mock",
        pageId: "12345678",
        instagramActorId: "87654321",
        currency: "INR",
        source: "OWN_ACCOUNT",
      },
      {
        name: "Lifetime Sale",
        objective: "CONVERSIONS",
        status: "PAUSED",
        dailyBudgetCents: 0,
        budgetType: "LIFETIME",
        lifetimeBudgetCents: 500000,
        endTime: new Date(Date.now() + 7 * 86400_000).toISOString(),
        specialAdCategories: ["HOUSING"],
        placements: ["INSTAGRAM", "FACEBOOK"],
        headline: "Shop Festive",
        primaryText: "Big festive drop!",
        description: "Limited stock",
        destinationUrl: "https://example.com/sale",
        callToAction: "SHOP_NOW",
        pixelId: "px_99",
        customEventType: "PURCHASE",
        targeting: {
          countries: ["IN"],
          ageMin: 22,
          ageMax: 45,
          genders: [2],
          interests: [{ id: "6003139266461", name: "Small business" }],
          instagramPositions: ["stream", "reels"],
        },
      }
    );

    assert.equal(res.metaCampaignId, "meta_1");
    assert.ok(capturedBodies[0].includes("HOUSING"));
    assert.ok(capturedBodies[1].includes("lifetime_budget=500000"));
    assert.ok(capturedBodies[1].includes("OFFSITE_CONVERSIONS"));
    assert.ok(capturedBodies[1].includes("px_99"));
    assert.ok(capturedBodies[1].includes("genders"));
    assert.ok(capturedBodies[1].includes("6003139266461"));
    assert.ok(capturedBodies[1].includes("reels"));
  });

  it("handles ad AI copy endpoint (503 when unset, structured output when mocked)", async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    const prevFetch = globalThis.fetch;
    try {
      delete process.env.GEMINI_API_KEY;
      const missing = await adAiCopyRoute(
        makeReq("http://localhost:3000/api/ads/ai-copy", {
          method: "POST",
          cookie,
          body: { prompt: "Apna POS trial ad" },
        })
      );
      assert.equal(missing.status, 503);

      process.env.GEMINI_API_KEY = "mock_key";
      globalThis.fetch = async () =>
        new Response(
          JSON.stringify({
            output_text: JSON.stringify({
              headline: "Try Apna POS Today",
              primaryText: "Manage billing & stock faster for your retail store.",
              description: "Built for growing shops",
              recommendedCta: "SIGN_UP",
            }),
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );

      const ok = await adAiCopyRoute(
        makeReq("http://localhost:3000/api/ads/ai-copy", {
          method: "POST",
          cookie,
          body: { prompt: "Apna POS trial ad", objective: "LEAD_GENERATION" },
        })
      );
      assert.equal(ok.status, 200);
      const json = await ok.json();
      assert.equal(json.headline, "Try Apna POS Today");
      assert.equal(json.recommendedCta, "SIGN_UP");
    } finally {
      globalThis.fetch = prevFetch;
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
    }
  });
});
