import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import {
  META_ADS_OAUTH_SCOPES,
  META_OAUTH_SCOPES,
  META_OAUTH_STATE_COOKIE,
  getMetaOAuthConfig,
  signMetaOAuthState,
} from "@/lib/meta-oauth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.redirect(new URL("/login?next=/integrations", request.url));
  }

  const config = getMetaOAuthConfig(request.url);
  if (!config) {
    return NextResponse.redirect(
      new URL("/integrations?meta_error=meta_not_configured", request.url)
    );
  }

  const includeAds = request.nextUrl.searchParams.get("include_ads") === "1";
  const { state, cookieValue } = signMetaOAuthState(auth.user.id);
  const authUrl = new URL(
    `https://www.facebook.com/${config.version}/dialog/oauth`
  );
  authUrl.searchParams.set("client_id", config.appId);
  authUrl.searchParams.set("redirect_uri", config.redirectUri);
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set(
    "scope",
    includeAds ? META_ADS_OAUTH_SCOPES : META_OAUTH_SCOPES
  );
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("auth_type", "rerequest");

  const response = NextResponse.redirect(authUrl);
  response.cookies.set({
    name: META_OAUTH_STATE_COOKIE,
    value: cookieValue,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return response;
}
