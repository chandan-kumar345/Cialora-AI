import { NextRequest, NextResponse } from "next/server";
import { generateOpaqueToken } from "@/lib/crypto";

function resolvePublicOrigin(request: NextRequest): string {
  const fwdProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const fwdHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (fwdProto && fwdHost) {
    return `${fwdProto}://${fwdHost}`;
  }
  const envOrigin = process.env.APP_ORIGIN?.trim();
  if (envOrigin) return envOrigin.replace(/\/+$/, "");
  return new URL(request.url).origin;
}

export async function GET(request: NextRequest) {
  const clientId = process.env.LINKEDIN_CLIENT_ID?.trim();
  const clientSecret = process.env.LINKEDIN_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(
      new URL("/login?error=linkedin_not_configured", request.url)
    );
  }

  const origin = resolvePublicOrigin(request);
  const redirectUri = `${origin}/api/auth/linkedin/callback`;
  const state = generateOpaqueToken(24);

  const authUrl = new URL("https://www.linkedin.com/oauth/v2/authorization");
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("scope", "openid profile email");
  authUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set({
    name: "cielora_linkedin_oauth_state",
    value: state,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });

  return response;
}
