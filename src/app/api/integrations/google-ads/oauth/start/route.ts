import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";

export const runtime = "nodejs";

function resolvePublicOrigin(request: NextRequest): string {
  const fwdProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const fwdHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (fwdProto && fwdHost) return `${fwdProto}://${fwdHost}`;
  const envOrigin = process.env.APP_ORIGIN?.trim();
  if (envOrigin) return envOrigin.replace(/\/+$/, "");
  return new URL(request.url).origin;
}

function signState(userId: string, nonce: string): string {
  const secret =
    process.env.SESSION_SECRET ||
    process.env.ENCRYPTION_KEY ||
    process.env.GOOGLE_CLIENT_SECRET ||
    "cielora-google-ads-oauth";
  const payload = Buffer.from(JSON.stringify({ userId, nonce, ts: Date.now() })).toString(
    "base64url"
  );
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext(request);
  if (!ctx) {
    return NextResponse.redirect(new URL("/login?next=/integrations", request.url));
  }

  const clientId =
    process.env.GOOGLE_ADS_CLIENT_ID?.trim() || process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret =
    process.env.GOOGLE_ADS_CLIENT_SECRET?.trim() || process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return NextResponse.redirect(
      new URL("/integrations?google_ads_error=not_configured", request.url)
    );
  }

  const origin = resolvePublicOrigin(request);
  const redirectUri = `${origin}/api/integrations/google-ads/oauth/callback`;
  const nonce = crypto.randomBytes(16).toString("hex");
  const state = signState(ctx.user.id, nonce);

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "https://www.googleapis.com/auth/adwords");
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("prompt", "consent");
  authUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set({
    name: "cielora_gads_oauth_state",
    value: state,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return response;
}
