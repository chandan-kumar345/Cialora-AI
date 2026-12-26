import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "../src/lib/db";
import { SESSION_COOKIE_NAME } from "../src/lib/auth";
import { encryptSecret } from "../src/lib/crypto";
import {
  detectEmailProvider,
  isSafeSmtpHost,
  parseEmailCredentials,
  sendEmailViaProvider,
  setSmtpSenderForTests,
} from "../src/lib/email-provider";
import { GET as providersRoute } from "../src/app/api/auth/providers/route";
import { GET as linkedinStartRoute } from "../src/app/api/auth/linkedin/route";
import { GET as linkedinCallbackRoute } from "../src/app/api/auth/linkedin/callback/route";
import { GET as linkedinIntStartRoute } from "../src/app/api/integrations/linkedin/oauth/start/route";
import { GET as googleAdsIntStartRoute } from "../src/app/api/integrations/google-ads/oauth/start/route";
import { GET as googleAdsAccountRoute } from "../src/app/api/ads/google/account/route";
import { POST as emailTestRoute } from "../src/app/api/integrations/email/test/route";
import { POST as registerRoute } from "../src/app/api/auth/register/route";

function makeReq(
  url: string,
  options: { method?: string; cookie?: string; body?: unknown } = {}
) {
  const headers: Record<string, string> = {
    host: "localhost:3000",
    origin: "http://localhost:3000",
  };
  if (options.cookie) {
    headers.cookie = options.cookie.includes("=")
      ? options.cookie
      : `${SESSION_COOKIE_NAME}=${options.cookie}`;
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

describe("LinkedIn OAuth, Google Ads OAuth & Multi-Provider Email Setup", () => {
  const runId = crypto.randomBytes(4).toString("hex");
  const email = `oauth-suite-${runId}@example.com`;
  const liEmail = `li-user-${runId}@example.com`;
  let cookie = "";
  let userId = "";

  const prevEnv = {
    LINKEDIN_CLIENT_ID: process.env.LINKEDIN_CLIENT_ID,
    LINKEDIN_CLIENT_SECRET: process.env.LINKEDIN_CLIENT_SECRET,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
  };
  const prevFetch = globalThis.fetch;

  after(async () => {
    setSmtpSenderForTests(undefined);
    globalThis.fetch = prevFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await prisma.user.deleteMany({ where: { email: { in: [email, liEmail] } } });
    await prisma.$disconnect();
  });

  it("handles LinkedIn login OAuth config check, redirect, state verification, and login creation", async () => {
    delete process.env.LINKEDIN_CLIENT_ID;
    delete process.env.LINKEDIN_CLIENT_SECRET;

    const pOff = await (await providersRoute()).json();
    assert.equal(pOff.linkedinEnabled, false);

    const startOff = await linkedinStartRoute(makeReq("http://localhost:3000/api/auth/linkedin"));
    assert.equal(startOff.status, 307);
    assert.ok(startOff.headers.get("location")?.includes("linkedin_not_configured"));

    process.env.LINKEDIN_CLIENT_ID = "li_test_id";
    process.env.LINKEDIN_CLIENT_SECRET = "li_test_secret";

    const pOn = await (await providersRoute()).json();
    assert.equal(pOn.linkedinEnabled, true);

    const startOn = await linkedinStartRoute(makeReq("http://localhost:3000/api/auth/linkedin"));
    assert.equal(startOn.status, 307);
    const loc = startOn.headers.get("location") || "";
    assert.ok(loc.startsWith("https://www.linkedin.com/oauth/v2/authorization"));
    assert.ok(loc.includes("openid+profile+email") || loc.includes("openid%20profile%20email"));
    const stateCookie = startOn.cookies.get("cielora_linkedin_oauth_state")?.value || "";
    assert.ok(stateCookie.length > 10);

    // Reject tampered state
    const badCb = await linkedinCallbackRoute(
      makeReq("http://localhost:3000/api/auth/linkedin/callback?code=abc&state=wrong", {
        cookie: `cielora_linkedin_oauth_state=${stateCookie}`,
      })
    );
    assert.ok(badCb.headers.get("location")?.includes("oauth_state"));

    // Valid callback creates user & session
    globalThis.fetch = async (url) => {
      const s = String(url);
      if (s.includes("accessToken")) {
        return new Response(JSON.stringify({ access_token: "li_tok_mock" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          sub: `li_sub_${runId}`,
          email: liEmail,
          email_verified: true,
          name: "Priya Nair",
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    };

    const goodCb = await linkedinCallbackRoute(
      makeReq(`http://localhost:3000/api/auth/linkedin/callback?code=ok&state=${stateCookie}`, {
        cookie: `cielora_linkedin_oauth_state=${stateCookie}`,
      })
    );
    assert.equal(goodCb.status, 307);
    assert.ok(goodCb.headers.get("location")?.endsWith("/dashboard"));
    assert.ok(goodCb.cookies.get(SESSION_COOKIE_NAME)?.value);

    const createdUser = await prisma.user.findUnique({ where: { email: liEmail } });
    assert.equal(createdUser?.linkedinId, `li_sub_${runId}`);
  });

  it("handles LinkedIn publishing OAuth & Google Ads OAuth start redirects and status API", async () => {
    // 401 checks
    assert.equal(
      (await googleAdsAccountRoute(makeReq("http://localhost:3000/api/ads/google/account"))).status,
      401
    );
    assert.equal(
      (
        await emailTestRoute(
          makeReq("http://localhost:3000/api/integrations/email/test", { method: "POST" })
        )
      ).status,
      401
    );

    const reg = await registerRoute(
      makeReq("http://localhost:3000/api/auth/register", {
        method: "POST",
        body: {
          fullName: "Suite Tester",
          workspaceName: "Cielora Suite",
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

    // LinkedIn integration OAuth requests w_member_social
    const liInt = await linkedinIntStartRoute(
      makeReq("http://localhost:3000/api/integrations/linkedin/oauth/start", { cookie })
    );
    assert.equal(liInt.status, 307);
    assert.ok(liInt.headers.get("location")?.includes("w_member_social"));

    // Google Ads OAuth requests adwords scope + offline access
    process.env.GOOGLE_CLIENT_ID = "g_test_id";
    process.env.GOOGLE_CLIENT_SECRET = "g_test_secret";
    const gStart = await googleAdsIntStartRoute(
      makeReq("http://localhost:3000/api/integrations/google-ads/oauth/start", { cookie })
    );
    assert.equal(gStart.status, 307);
    const gLoc = gStart.headers.get("location") || "";
    assert.ok(gLoc.includes("adwords"));
    assert.ok(gLoc.includes("access_type=offline"));

    const gAcct = await googleAdsAccountRoute(
      makeReq("http://localhost:3000/api/ads/google/account", { cookie })
    );
    assert.equal(gAcct.status, 200);
    const gJson = await gAcct.json();
    assert.equal(gJson.capabilities.connected, false);
    assert.equal(gJson.capabilities.envChecklist.oauthClientConfigured, true);
  });

  it("detects and dispatches emails via SendGrid, Resend, and Brevo + test endpoint", async () => {
    assert.equal(detectEmailProvider("re_abc123"), "RESEND");
    assert.equal(detectEmailProvider("xkeysib-abc123"), "BREVO");
    assert.equal(detectEmailProvider("SG.abc123"), "SENDGRID");

    const parsed = parseEmailCredentials(
      { apiKey: "re_test_key", fromEmail: "hello@brand.com", fromName: "Brand" },
      {}
    );
    assert.equal(parsed?.provider, "RESEND");

    const calledUrls: string[] = [];
    globalThis.fetch = async (url) => {
      calledUrls.push(String(url));
      if (String(url).includes("resend.com")) {
        return new Response(JSON.stringify({ id: "resend_msg_1" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (String(url).includes("brevo.com")) {
        return new Response(JSON.stringify({ messageId: "brevo_msg_1" }), {
          status: 201,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("", {
        status: 202,
        headers: { "x-message-id": "sg_msg_1" },
      });
    };

    const sg = await sendEmailViaProvider({
      creds: { provider: "SENDGRID", apiKey: "SG.mock", fromEmail: "hi@brand.com", fromName: "Brand" },
      toEmail: "to@example.com",
      subject: "Hi",
      text: "Hello",
    });
    assert.equal(sg.ok, true);
    assert.equal(sg.messageId, "sg_msg_1");

    const br = await sendEmailViaProvider({
      creds: { provider: "BREVO", apiKey: "xkeysib-mock", fromEmail: "hi@brand.com", fromName: "Brand" },
      toEmail: "to@example.com",
      subject: "Hi",
      text: "Hello",
    });
    assert.equal(br.ok, true);
    assert.equal(br.messageId, "brevo_msg_1");

    // Disconnected test email returns 400
    const noEmail = await emailTestRoute(
      makeReq("http://localhost:3000/api/integrations/email/test", {
        method: "POST",
        cookie,
        body: { toEmail: email },
      })
    );
    assert.equal(noEmail.status, 400);

    // Connect Resend under SENDGRID_SMTP and send test email
    await prisma.integrationConnection.create({
      data: {
        userId,
        provider: "SENDGRID_SMTP",
        displayName: "Resend Primary",
        providerAccountId: "hello@brand.com",
        status: "CONNECTED",
        encryptedConfig: encryptSecret(
          JSON.stringify({
            apiKey: "re_mock_secret",
            accountId: "hello@brand.com",
            fromEmail: "hello@brand.com",
            fromName: "Cielora Suite",
            providerType: "RESEND",
          })
        ),
      },
    });

    const okTest = await emailTestRoute(
      makeReq("http://localhost:3000/api/integrations/email/test", {
        method: "POST",
        cookie,
        body: { toEmail: "verify@example.com" },
      })
    );
    assert.equal(okTest.status, 200);
    const okJson = await okTest.json();
    assert.equal(okJson.provider, "RESEND");
    assert.equal(okJson.messageId, "resend_msg_1");
    assert.ok(calledUrls.some((u) => u.includes("api.resend.com")));
    assert.ok(calledUrls.some((u) => u.includes("api.brevo.com")));
    assert.ok(calledUrls.some((u) => u.includes("api.sendgrid.com")));
  });

  it("supports direct user SMTP email IDs (Gmail/Outlook/Zoho/Custom) and blocks SSRF hosts", async () => {
    assert.equal(isSafeSmtpHost("smtp.gmail.com"), true);
    assert.equal(isSafeSmtpHost("smtp.office365.com"), true);
    assert.equal(isSafeSmtpHost("localhost"), false);
    assert.equal(isSafeSmtpHost("127.0.0.1"), false);
    assert.equal(isSafeSmtpHost("192.168.1.1"), false);
    assert.equal(isSafeSmtpHost("169.254.169.254"), false);

    assert.equal(detectEmailProvider("abcd efgh ijkl mnop", null, "smtp.gmail.com"), "SMTP");

    const smtpCreds = parseEmailCredentials(
      {
        providerType: "SMTP",
        smtpHost: "smtp.gmail.com",
        smtpPort: 465,
        smtpSecure: true,
        smtpUser: "owner@gmail.com",
        fromEmail: "owner@gmail.com",
        fromName: "Owner Brand",
        apiKey: "app_password_16ch",
      },
      {}
    );
    assert.equal(smtpCreds?.provider, "SMTP");
    assert.equal(smtpCreds?.smtpHost, "smtp.gmail.com");
    assert.equal(smtpCreds?.fromEmail, "owner@gmail.com");

    const captured: Array<{ from?: unknown; to?: unknown; subject?: unknown; text?: unknown }> = [];
    setSmtpSenderForTests(async (_creds, mailOptions) => {
      captured.push({
        from: mailOptions.from,
        to: mailOptions.to,
        subject: mailOptions.subject,
        text: mailOptions.text,
      });
      return { messageId: "<smtp-msg-1@gmail.com>" };
    });

    await prisma.integrationConnection.upsert({
      where: { userId_provider: { userId, provider: "SENDGRID_SMTP" } },
      update: {
        displayName: "owner@gmail.com",
        providerAccountId: "owner@gmail.com",
        status: "CONNECTED",
        encryptedConfig: encryptSecret(
          JSON.stringify({
            providerType: "SMTP",
            smtpHost: "smtp.gmail.com",
            smtpPort: 465,
            smtpSecure: true,
            smtpUser: "owner@gmail.com",
            fromEmail: "owner@gmail.com",
            fromName: "Owner Brand",
            apiKey: "app_password_16ch",
          })
        ),
      },
      create: {
        userId,
        provider: "SENDGRID_SMTP",
        displayName: "owner@gmail.com",
        providerAccountId: "owner@gmail.com",
        status: "CONNECTED",
        encryptedConfig: encryptSecret(
          JSON.stringify({
            providerType: "SMTP",
            smtpHost: "smtp.gmail.com",
            smtpPort: 465,
            smtpSecure: true,
            smtpUser: "owner@gmail.com",
            fromEmail: "owner@gmail.com",
            fromName: "Owner Brand",
            apiKey: "app_password_16ch",
          })
        ),
      },
    });

    const directRes = await emailTestRoute(
      makeReq("http://localhost:3000/api/integrations/email/test", {
        method: "POST",
        cookie,
        body: {
          toEmail: "recipient@example.com",
          subject: "Hello from my Gmail",
          message: "Sending directly from my connected email ID!",
        },
      })
    );
    assert.equal(directRes.status, 200);
    const json = await directRes.json();
    assert.equal(json.provider, "SMTP");
    assert.equal(json.fromEmail, "owner@gmail.com");
    assert.equal(json.toEmail, "recipient@example.com");
    assert.equal(captured[0]?.subject, "Hello from my Gmail");
    assert.ok(String(captured[0]?.from).includes("owner@gmail.com"));
  });
});
