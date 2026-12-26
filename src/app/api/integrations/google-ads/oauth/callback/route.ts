import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  extractRequestMeta,
  getAuthContext,
  writeAuditLog,
} from "@/lib/auth";
import { encryptSecret, maskSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import {
  formatGoogleCustomerId,
  listAccessibleGoogleAdsCustomers,
  normalizeGoogleCustomerId,
} from "@/lib/google-ads";

export const runtime = "nodejs";

function resolvePublicOrigin(request: NextRequest): string {
  const fwdProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const fwdHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (fwdProto && fwdHost) return `${fwdProto}://${fwdHost}`;
  const envOrigin = process.env.APP_ORIGIN?.trim();
  if (envOrigin) return envOrigin.replace(/\/+$/, "");
  return new URL(request.url).origin;
}

function verifyState(raw: string, expectedUserId: string): boolean {
  const [payload, sig] = raw.split(".");
  if (!payload || !sig) return false;
  const secret =
    process.env.SESSION_SECRET ||
    process.env.ENCRYPTION_KEY ||
    process.env.GOOGLE_CLIENT_SECRET ||
    "cielora-google-ads-oauth";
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

  const clientId =
    process.env.GOOGLE_ADS_CLIENT_ID?.trim() || process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret =
    process.env.GOOGLE_ADS_CLIENT_SECRET?.trim() || process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return NextResponse.redirect(
      new URL("/integrations?google_ads_error=not_configured", request.url)
    );
  }

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const saved = request.cookies.get("cielora_gads_oauth_state")?.value;

  if (!code || !state || !saved || state !== saved || !verifyState(state, ctx.user.id)) {
    return NextResponse.redirect(
      new URL("/integrations?google_ads_error=invalid_state", request.url)
    );
  }

  try {
    const origin = resolvePublicOrigin(request);
    const redirectUri = `${origin}/api/integrations/google-ads/oauth/callback`;

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });

    if (!tokenRes.ok) {
      return NextResponse.redirect(
        new URL("/integrations?google_ads_error=token_failed", request.url)
      );
    }

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!tokenData.access_token) {
      return NextResponse.redirect(
        new URL("/integrations?google_ads_error=token_missing", request.url)
      );
    }

    const developerToken = process.env.GOOGLE_ADS_DEVELOPER_TOKEN?.trim() || "";
    const customers = developerToken
      ? await listAccessibleGoogleAdsCustomers({
          accessToken: tokenData.access_token,
          developerToken,
        }).catch(() => [])
      : [];

    const firstCustomer = customers[0] ? normalizeGoogleCustomerId(customers[0]) : "";
    const displayName = firstCustomer
      ? `Google Ads (${formatGoogleCustomerId(firstCustomer)})`
      : "Google Ads (OAuth Connected)";

    const existing = await prisma.integrationConnection.findUnique({
      where: { userId_provider: { userId: ctx.user.id, provider: "GOOGLE_ADS" } },
      select: { providerAccountId: true },
    });
    const resolvedCustomerId =
      firstCustomer || normalizeGoogleCustomerId(existing?.providerAccountId || "");

    const encryptedConfig = encryptSecret(
      JSON.stringify({
        apiKey: developerToken || tokenData.access_token,
        oauthAccessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token ?? null,
        tokenExpiresAt: tokenData.expires_in
          ? new Date(Date.now() + tokenData.expires_in * 1000).toISOString()
          : null,
        accountId: resolvedCustomerId || null,
        accessibleCustomerIds: customers,
        oauthConnected: true,
      })
    );

    await prisma.integrationConnection.upsert({
      where: { userId_provider: { userId: ctx.user.id, provider: "GOOGLE_ADS" } },
      update: {
        displayName,
        providerAccountId: resolvedCustomerId || null,
        status: "CONNECTED",
        encryptedConfig,
        configPreview: maskSecret(developerToken || tokenData.access_token),
        lastSyncedAt: new Date(),
      },
      create: {
        userId: ctx.user.id,
        provider: "GOOGLE_ADS",
        displayName,
        providerAccountId: resolvedCustomerId || null,
        status: "CONNECTED",
        encryptedConfig,
        configPreview: maskSecret(developerToken || tokenData.access_token),
        lastSyncedAt: new Date(),
      },
    });

    const meta = extractRequestMeta(request);
    await writeAuditLog({
      userId: ctx.user.id,
      actorEmail: ctx.user.email,
      action: "INTEGRATION_GOOGLE_ADS_OAUTH_CONNECTED",
      entityType: "IntegrationConnection",
      entityId: "GOOGLE_ADS",
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const res = NextResponse.redirect(
      new URL("/integrations?google_ads=connected", request.url)
    );
    res.cookies.delete("cielora_gads_oauth_state");
    return res;
  } catch (err) {
    console.error("[GOOGLE_ADS_OAUTH_ERROR]", err);
    return NextResponse.redirect(
      new URL("/integrations?google_ads_error=failed", request.url)
    );
  }
}
