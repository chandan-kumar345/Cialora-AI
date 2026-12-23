import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getMetaOAuthConfig,
  signMetaOAuthState,
  verifyMetaOAuthStateWithFlow,
} from "../src/lib/meta-oauth";

describe("Meta OAuth state, flow isolation & callback origin", () => {
  it("signs and verifies social and whatsapp flows and blocks flow tampering", () => {
    const wa = signMetaOAuthState("user_wa_1", "whatsapp");
    assert.equal(wa.state.startsWith("whatsapp."), true);

    const ok = verifyMetaOAuthStateWithFlow(wa.state, wa.cookieValue, "user_wa_1");
    assert.deepEqual(ok, { valid: true, flow: "whatsapp" });

    // Tampering flow prefix from whatsapp -> social must fail HMAC
    const tampered = wa.state.replace(/^whatsapp\./, "social.");
    assert.equal(
      verifyMetaOAuthStateWithFlow(tampered, tampered, "user_wa_1").valid,
      false
    );

    // Wrong user must fail HMAC
    assert.equal(
      verifyMetaOAuthStateWithFlow(wa.state, wa.cookieValue, "user_other").valid,
      false
    );
  });

  it("uses the active HTTPS request origin over a mismatched APP_ORIGIN", () => {
    const prevAppId = process.env.META_APP_ID;
    const prevSecret = process.env.META_APP_SECRET;
    const prevOrigin = process.env.APP_ORIGIN;
    try {
      process.env.META_APP_ID = "3643190475832679";
      process.env.META_APP_SECRET = "test-secret";
      process.env.APP_ORIGIN = "http://localhost:3000";

      const headers = new Headers({
        "x-forwarded-host": "cielora-ai.vercel.app",
        "x-forwarded-proto": "https",
      });
      const cfg = getMetaOAuthConfig(
        "https://cielora-ai.vercel.app/api/integrations/meta/oauth/start?flow=whatsapp",
        headers
      );
      assert.ok(cfg);
      assert.equal(cfg.origin, "https://cielora-ai.vercel.app");
      assert.equal(
        cfg.redirectUri,
        "https://cielora-ai.vercel.app/api/integrations/meta/oauth/callback"
      );
    } finally {
      if (prevAppId === undefined) delete process.env.META_APP_ID;
      else process.env.META_APP_ID = prevAppId;
      if (prevSecret === undefined) delete process.env.META_APP_SECRET;
      else process.env.META_APP_SECRET = prevSecret;
      if (prevOrigin === undefined) delete process.env.APP_ORIGIN;
      else process.env.APP_ORIGIN = prevOrigin;
    }
  });
});
