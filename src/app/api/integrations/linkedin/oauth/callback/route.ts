import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  extractRequestMeta,
  getAuthContext,
  writeAuditLog,
} from "@/lib/auth";
import { encryptSecret, maskSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";

export const runtime = "nodejs";

function resolvePublicOrigin(request: NextRequest): string {
  const fwdProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const fwdHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (fwdProto && fwdHost) return `${fwdProto}://${fwdHost}`;
  const envOrigin = process.env.APP_ORIGIN?.trim();
  if (envOrigin) return envOrigin.replace(/\/+$/, "");
  return new URL(request.url).origin;
}

function verifyState(
  raw: string,
  expectedUserId: string
): boolean {
  const [payload, sig] = raw.split(".");
  if (!payload || !sig) return false;
  const secret =
    process.env.SESSION_SECRET ||
    process.env.ENCRYPTION_KEY ||
    process.env.LINKEDIN_CLIENT_SECRET ||
    "cielora-linkedin-oauth";
  const expectedSig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      userId?: string;
      ts?: number;
    };
    if (parsed.userId !== expectedUserId) return false;
    if (!parsed.ts || Date.now() - parsed.ts > 15 * 60_000) return false;
    return true;
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext(request);
  if (!ctx) {
    return NextResponse.redirect(new URL("/login?next=/integrations", request.url));
  }

  const clientId = process.env.LINKEDIN_CLIENT_ID?.trim();
  const clientSecret = process.env.LINKEDIN_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return NextResponse.redirect(
      new URL("/integrations?linkedin_error=not_configured", request.url)
    );
  }

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const saved = request.cookies.get("cielora_li_int_state")?.value;

  if (!code || !state || !saved || state !== saved || !verifyState(state, ctx.user.id)) {
    return NextResponse.redirect(
      new URL("/integrations?linkedin_error=invalid_state", request.url)
    );
  }

  try {
    const origin = resolvePublicOrigin(request);
    const redirectUri = `${origin}/api/integrations/linkedin/oauth/callback`;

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
      return NextResponse.redirect(
        new URL("/integrations?linkedin_error=token_failed", request.url)
      );
    }

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      expires_in?: number;
      refresh_token?: string;
    };
    if (!tokenData.access_token) {
      return NextResponse.redirect(
        new URL("/integrations?linkedin_error=token_missing", request.url)
      );
    }

    let authorUrn: string | null = null;
    let displayName = "LinkedIn Account";
    const profileRes = await fetch("https://api.linkedin.com/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (profileRes.ok) {
      const p = (await profileRes.json()) as { sub?: string; name?: string };
      if (p.sub) authorUrn = `urn:li:person:${p.sub}`;
      if (p.name?.trim()) displayName = p.name.trim();
    }

    const encryptedConfig = encryptSecret(
      JSON.stringify({
        apiKey: tokenData.access_token,
        accountId: authorUrn,
        refreshToken: tokenData.refresh_token ?? null,
        expiresAt: tokenData.expires_in
          ? new Date(Date.now() + tokenData.expires_in * 1000).toISOString()
          : null,
        oauthConnected: true,
      })
    );

    await prisma.integrationConnection.upsert({
      where: { userId_provider: { userId: ctx.user.id, provider: "LINKEDIN" } },
      update: {
        displayName,
        providerAccountId: authorUrn,
        status: "CONNECTED",
        encryptedConfig,
        configPreview: maskSecret(tokenData.access_token),
        lastSyncedAt: new Date(),
      },
      create: {
        userId: ctx.user.id,
        provider: "LINKEDIN",
        displayName,
        providerAccountId: authorUrn,
        status: "CONNECTED",
        encryptedConfig,
        configPreview: maskSecret(tokenData.access_token),
        lastSyncedAt: new Date(),
      },
    });

    const meta = extractRequestMeta(request);
    await writeAuditLog({
      userId: ctx.user.id,
      actorEmail: ctx.user.email,
      action: "INTEGRATION_LINKEDIN_OAUTH_CONNECTED",
      entityType: "IntegrationConnection",
      entityId: "LINKEDIN",
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const res = NextResponse.redirect(new URL("/integrations?linkedin=connected", request.url));
    res.cookies.delete("cielora_li_int_state");
    return res;
  } catch (err) {
    console.error("[LINKEDIN_INTEGRATION_OAUTH_ERROR]", err);
    return NextResponse.redirect(
      new URL("/integrations?linkedin_error=failed", request.url)
    );
  }
}
