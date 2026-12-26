import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { generateOpaqueToken, hashPassword } from "@/lib/crypto";
import {
  createUserSession,
  extractRequestMeta,
  setSessionCookie,
  writeAuditLog,
} from "@/lib/auth";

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

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const savedState = request.cookies.get("cielora_linkedin_oauth_state")?.value;

  if (!code || !state || !savedState) {
    return NextResponse.redirect(new URL("/login?error=oauth_failed", request.url));
  }

  const stateBuf = Buffer.from(state, "utf8");
  const savedBuf = Buffer.from(savedState, "utf8");
  if (
    stateBuf.length !== savedBuf.length ||
    !crypto.timingSafeEqual(stateBuf, savedBuf)
  ) {
    return NextResponse.redirect(new URL("/login?error=oauth_state", request.url));
  }

  try {
    const origin = resolvePublicOrigin(request);
    const redirectUri = `${origin}/api/auth/linkedin/callback`;

    const tokenRes = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });

    if (!tokenRes.ok) {
      return NextResponse.redirect(new URL("/login?error=oauth_token", request.url));
    }

    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      return NextResponse.redirect(new URL("/login?error=oauth_token", request.url));
    }

    const userInfoRes = await fetch("https://api.linkedin.com/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });

    if (!userInfoRes.ok) {
      return NextResponse.redirect(new URL("/login?error=oauth_profile", request.url));
    }

    const profile = (await userInfoRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      given_name?: string;
      family_name?: string;
    };

    if (!profile.sub || !profile.email || profile.email_verified === false) {
      return NextResponse.redirect(new URL("/login?error=oauth_unverified", request.url));
    }

    const email = profile.email.trim().toLowerCase();
    let user = await prisma.user.findFirst({
      where: {
        OR: [{ linkedinId: profile.sub }, { email }],
      },
    });

    if (!user) {
      const randomPassword = generateOpaqueToken(32);
      const passwordHash = await hashPassword(randomPassword);
      const fullName =
        profile.name?.trim() ||
        [profile.given_name, profile.family_name].filter(Boolean).join(" ").trim() ||
        email.split("@")[0];
      user = await prisma.user.create({
        data: {
          email,
          linkedinId: profile.sub,
          passwordHash,
          fullName,
          workspaceName: `${fullName}'s Workspace`,
          country: "US",
          currency: "USD",
          locale: "en-US",
          timezone: "UTC",
        },
      });
    } else if (!user.linkedinId) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: { linkedinId: profile.sub },
      });
    }

    const meta = extractRequestMeta(request);
    const { rawToken, expiresAt } = await createUserSession(user.id, {
      rememberMe: true,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: "OAUTH_LINKEDIN_LOGIN",
      entityType: "Session",
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const response = NextResponse.redirect(new URL("/dashboard", request.url));
    response.cookies.delete("cielora_linkedin_oauth_state");
    setSessionCookie(response, rawToken, expiresAt, request);
    return response;
  } catch (err) {
    console.error("[LINKEDIN_OAUTH_ERROR]", err);
    return NextResponse.redirect(new URL("/login?error=oauth_failed", request.url));
  }
}
