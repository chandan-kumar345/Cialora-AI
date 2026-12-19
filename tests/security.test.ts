import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  maskSecret,
  signChallengePayload,
  verifyChallengeSignature,
  verifyPassword,
} from "../src/lib/crypto";
import { encodeQrMatrix } from "../src/lib/qr-encoder";
import {
  formatCurrency,
  getTimeOfDayGreeting,
  toMinorUnits,
} from "../src/lib/format";
import {
  checkRateLimit,
  isSafeHttpUrl,
  isSafeRedirectPath,
  resetRateLimitsForTests,
  sanitizeCsvCell,
  validateCsrfOrigin,
} from "../src/lib/security";
import { campaignCreateSchema, socialPostCreateSchema } from "../src/lib/validation";
import {
  isDaemonEnabled,
  isQrLinkingSupported,
  isServerlessRuntime,
  verifyBridgeToken,
} from "../src/lib/whatsapp-link";

describe("Security & Global Formatting Unit Tests", () => {
  it("hashes and verifies passwords with scrypt and rejects invalid passwords/hashes", async () => {
    const hash = await hashPassword("Str0ng!Pass#2026");
    assert.ok(hash.startsWith("scrypt$"));
    assert.equal(await verifyPassword("Str0ng!Pass#2026", hash), true);
    assert.equal(await verifyPassword("WrongPassword1!", hash), false);
    assert.equal(await verifyPassword("Str0ng!Pass#2026", "malformed"), false);
  });

  it("encrypts and decrypts secrets with AES-256-GCM and detects tampering", () => {
    const secret = "whsec_live_super_secret_token_987654";
    const encrypted = encryptSecret(secret);
    assert.ok(encrypted.startsWith("v1:"));
    assert.equal(decryptSecret(encrypted), secret);
    assert.equal(maskSecret(secret), "••••••••7654");

    const parts = encrypted.split(":");
    parts[3] = parts[3].slice(0, -2) + "AA";
    assert.throws(() => decryptSecret(parts.join(":")));
  });

  it("neutralizes CSV formula injection payloads", () => {
    assert.equal(sanitizeCsvCell("=CMD('calc')"), `"'=CMD('calc')"`);
    assert.equal(sanitizeCsvCell("+1+2"), `"'+1+2"`);
    assert.equal(sanitizeCsvCell("-100"), `"'-100"`);
    assert.equal(sanitizeCsvCell("@SUM(A1:A2)"), `"'@SUM(A1:A2)"`);
    assert.equal(sanitizeCsvCell('Normal "User"'), `'"Normal ""User"""'`.slice(1, -1));
  });

  it("validates URLs and post-login redirect paths safely", () => {
    assert.equal(isSafeHttpUrl("https://app.cielora.ai/hook"), true);
    assert.equal(isSafeHttpUrl("http://localhost:3000/test"), true);
    assert.equal(isSafeHttpUrl("javascript:alert(1)"), false);
    assert.equal(isSafeHttpUrl("data:text/html,<script>"), false);

    assert.equal(isSafeRedirectPath("/dashboard"), true);
    assert.equal(isSafeRedirectPath("/leads?stage=NEW"), true);
    assert.equal(isSafeRedirectPath("//evil.example"), false);
    assert.equal(isSafeRedirectPath("https://evil.example"), false);
  });

  it("enforces CSRF origin and Sec-Fetch-Site validation on mutations", () => {
    const validReq = new NextRequest("http://localhost:3000/api/campaigns", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "sec-fetch-site": "same-origin",
      },
    });
    assert.equal(validateCsrfOrigin(validReq), true);

    const crossOriginReq = new NextRequest("http://localhost:3000/api/campaigns", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "https://attacker.example",
      },
    });
    assert.equal(validateCsrfOrigin(crossOriginReq), false);

    const crossSiteFetch = new NextRequest("http://localhost:3000/api/campaigns", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        "sec-fetch-site": "cross-site",
      },
    });
    assert.equal(validateCsrfOrigin(crossSiteFetch), false);

    const httpsTunnelReq = new NextRequest("http://localhost:3000/api/integrations/whatsapp/signup", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        "x-forwarded-host": "app-demo.example.com, proxy.internal",
        "x-forwarded-proto": "https, http",
        origin: "https://app-demo.example.com",
        "sec-fetch-site": "same-origin",
      },
    });
    assert.equal(validateCsrfOrigin(httpsTunnelReq), true);
  });

  it("enforces sliding-window rate limiting", () => {
    resetRateLimitsForTests();
    const key = "test:login:1.2.3.4";
    assert.equal(checkRateLimit(key, 2, 60_000).allowed, true);
    assert.equal(checkRateLimit(key, 2, 60_000).allowed, true);
    const blocked = checkRateLimit(key, 2, 60_000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSeconds >= 1);
  });

  it("formats global currencies including zero-decimal JPY and timezone greetings", () => {
    assert.equal(toMinorUnits(125.5, "USD"), 12550);
    assert.equal(toMinorUnits(5000, "JPY"), 5000);
    assert.match(formatCurrency(12550, "USD", "en-US"), /\$125\.50/);
    assert.match(formatCurrency(5000, "JPY", "ja-JP"), /5,000/);

    const morningUtc = new Date("2026-11-26T09:00:00.000Z");
    assert.equal(getTimeOfDayGreeting("UTC", morningUtc), "Good Morning");
    const eveningTokyo = new Date("2026-11-26T10:00:00.000Z"); // 19:00 JST
    assert.equal(getTimeOfDayGreeting("Asia/Tokyo", eveningTokyo), "Good Evening");
  });

  it("rejects unsafe campaign media and action URLs while allowing safe formats", () => {
    const svgReject = campaignCreateSchema.safeParse({
      name: "Unsafe SVG Test",
      channel: "WHATSAPP",
      type: "MARKETING",
      mediaType: "IMAGE",
      mediaUrl: "data:image/svg+xml;base64,PHN2Zz4=",
    });
    assert.equal(svgReject.success, false);

    const jsActionReject = campaignCreateSchema.safeParse({
      name: "Unsafe Action Test",
      channel: "WHATSAPP",
      type: "MARKETING",
      actions: [
        { type: "VISIT_WEBSITE", label: "Click", url: "javascript:alert(1)" },
      ],
    });
    assert.equal(jsActionReject.success, false);

    const validRaster = campaignCreateSchema.safeParse({
      name: "Festive Jewellery Offer",
      channel: "WHATSAPP",
      type: "MARKETING",
      mediaType: "IMAGE",
      mediaUrl: "data:image/png;base64,iVBORw0KGgo=",
      footerText: "Cielora Jewellery",
      actions: [
        { type: "VISIT_WEBSITE", label: "Shop collection", url: "https://cielora.ai" },
      ],
    });
    assert.equal(validRaster.success, true);
  });

  it("signs and verifies QR challenge payloads and rejects tampering", () => {
    const payload = "user_123:nonce_abc:1796765000";
    const sig = signChallengePayload(payload);
    assert.equal(verifyChallengeSignature(payload, sig), true);
    assert.equal(verifyChallengeSignature("user_999:nonce_abc:1796765000", sig), false);
    assert.equal(verifyChallengeSignature(payload, sig.slice(0, -1) + (sig.endsWith("0") ? "1" : "0")), false);
  });

  it("encodes valid ISO/IEC 18004 square QR matrices with 7x7 finder corners", () => {
    const whatsappUri =
      "https://wa.me/settings/linked_devices#2@RefTokenSample1234567890,NoiseKeyBase64Sample123456789012345678901234=,IdentityKeySample12345678901234567890123456=,AdvSecretSample12345678901234567890123456=,1";
    const matrix = encodeQrMatrix(whatsappUri);
    const n = matrix.length;
    assert.ok(n >= 21 && (n - 21) % 4 === 0);
    assert.ok(matrix.every((row) => row.length === n));
    // Top-left 7x7 finder outer border must be solid dark modules
    for (let i = 0; i < 7; i++) {
      assert.equal(matrix[0][i], true);
      assert.equal(matrix[6][i], true);
      assert.equal(matrix[i][0], true);
      assert.equal(matrix[i][6], true);
    }
    assert.throws(() => encodeQrMatrix("x".repeat(500)));
  });

  it("gates serverless WhatsApp QR linking unless an external bridge or daemon is configured", () => {
    const prevVercel = process.env.VERCEL;
    const prevLambda = process.env.AWS_LAMBDA_FUNCTION_NAME;
    const prevBridgeUrl = process.env.WHATSAPP_LINK_BRIDGE_URL;
    const prevBridgeToken = process.env.WHATSAPP_LINK_BRIDGE_TOKEN;
    const prevDaemon = process.env.WHATSAPP_LINK_DAEMON_ENABLED;
    const prevDbUrl = process.env.DATABASE_URL;
    try {
      delete process.env.AWS_LAMBDA_FUNCTION_NAME;
      delete process.env.WHATSAPP_LINK_BRIDGE_URL;
      delete process.env.WHATSAPP_LINK_BRIDGE_TOKEN;
      delete process.env.WHATSAPP_LINK_DAEMON_ENABLED;
      process.env.VERCEL = "1";
      assert.equal(isServerlessRuntime(), true);
      assert.equal(isQrLinkingSupported(), false);

      process.env.WHATSAPP_LINK_BRIDGE_URL = "https://bridge.example.com";
      process.env.WHATSAPP_LINK_BRIDGE_TOKEN = "secret-token";
      assert.equal(isQrLinkingSupported(), true);

      delete process.env.WHATSAPP_LINK_BRIDGE_URL;
      delete process.env.WHATSAPP_LINK_BRIDGE_TOKEN;
      process.env.WHATSAPP_LINK_DAEMON_ENABLED = "true";
      process.env.DATABASE_URL = "mongodb+srv://example.mongodb.net/cielora_ai";
      assert.equal(isDaemonEnabled(), true);
      assert.equal(isQrLinkingSupported(), true);
      delete process.env.WHATSAPP_LINK_DAEMON_ENABLED;

      delete process.env.VERCEL;
      delete process.env.WHATSAPP_LINK_BRIDGE_URL;
      delete process.env.WHATSAPP_LINK_BRIDGE_TOKEN;
      assert.equal(isServerlessRuntime(), false);
      assert.equal(isQrLinkingSupported(), true);
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevLambda === undefined) delete process.env.AWS_LAMBDA_FUNCTION_NAME;
      else process.env.AWS_LAMBDA_FUNCTION_NAME = prevLambda;
      if (prevBridgeUrl === undefined) delete process.env.WHATSAPP_LINK_BRIDGE_URL;
      else process.env.WHATSAPP_LINK_BRIDGE_URL = prevBridgeUrl;
      if (prevBridgeToken === undefined) delete process.env.WHATSAPP_LINK_BRIDGE_TOKEN;
      else process.env.WHATSAPP_LINK_BRIDGE_TOKEN = prevBridgeToken;
      if (prevDaemon === undefined) delete process.env.WHATSAPP_LINK_DAEMON_ENABLED;
      else process.env.WHATSAPP_LINK_DAEMON_ENABLED = prevDaemon;
      if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = prevDbUrl;
    }
  });

  it("verifies WhatsApp bridge bearer tokens in constant time", () => {
    const prevToken = process.env.WHATSAPP_LINK_BRIDGE_TOKEN;
    try {
      delete process.env.WHATSAPP_LINK_BRIDGE_TOKEN;
      assert.equal(verifyBridgeToken("Bearer anything"), false);

      process.env.WHATSAPP_LINK_BRIDGE_TOKEN = "bridge-secret-123456";
      assert.equal(verifyBridgeToken("Bearer bridge-secret-123456"), true);
      assert.equal(verifyBridgeToken("Bearer bridge-secret-000000"), false);
      assert.equal(verifyBridgeToken("Basic bridge-secret-123456"), false);
      assert.equal(verifyBridgeToken(null), false);
    } finally {
      if (prevToken === undefined) delete process.env.WHATSAPP_LINK_BRIDGE_TOKEN;
      else process.env.WHATSAPP_LINK_BRIDGE_TOKEN = prevToken;
    }
  });

  it("validates multi-platform social post scheduling payloads safely", () => {
    const valid = socialPostCreateSchema.safeParse({
      platform: "INSTAGRAM",
      platforms: ["INSTAGRAM", "FACEBOOK"],
      title: "Weekend Drop",
      content: "Launching our new collection this Friday.",
      mediaUrl: "https://cdn.example.com/drop.jpg",
      status: "SCHEDULED",
      scheduledAt: "2026-12-25T10:00:00.000Z",
    });
    assert.equal(valid.success, true);

    const emptyPlatforms = socialPostCreateSchema.safeParse({
      platform: "INSTAGRAM",
      platforms: [],
      title: "Invalid",
      content: "Empty platforms array should fail.",
    });
    assert.equal(emptyPlatforms.success, false);

    const unsafeMedia = socialPostCreateSchema.safeParse({
      platform: "FACEBOOK",
      title: "Unsafe",
      content: "Javascript media URL must fail.",
      mediaUrl: "javascript:alert(1)",
    });
    assert.equal(unsafeMedia.success, false);
  });
});
