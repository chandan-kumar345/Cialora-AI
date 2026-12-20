import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { fetchMetaAdAccounts } from "@/lib/meta-ads";
import {
  META_OAUTH_SESSION_TTL_MS,
  META_OAUTH_STATE_COOKIE,
  getMetaOAuthConfig,
  verifyMetaOAuthState,
  type MetaDiscoveredPage,
} from "@/lib/meta-oauth";

export const runtime = "nodejs";

function redirectWithError(origin: string, code: string) {
  const res = NextResponse.redirect(
    new URL(`/integrations?meta_error=${encodeURIComponent(code)}`, origin)
  );
  res.cookies.set({
    name: META_OAUTH_STATE_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}

export async function GET(request: NextRequest) {
  const config = getMetaOAuthConfig(request.url);
  const fallbackOrigin = config?.origin || new URL(request.url).origin;

  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.redirect(
      new URL("/login?next=/integrations", fallbackOrigin)
    );
  }
  if (!config) {
    return redirectWithError(fallbackOrigin, "meta_not_configured");
  }

  const sp = request.nextUrl.searchParams;
  if (sp.get("error")) {
    return redirectWithError(
      fallbackOrigin,
      sp.get("error_reason") || sp.get("error") || "oauth_denied"
    );
  }

  const code = sp.get("code")?.trim();
  const state = sp.get("state");
  const cookieState = request.cookies.get(META_OAUTH_STATE_COOKIE)?.value;

  if (!code || !verifyMetaOAuthState(state, cookieState, auth.user.id)) {
    return redirectWithError(fallbackOrigin, "invalid_oauth_state");
  }

  try {
    // 1. Exchange authorization code for short-lived User Access Token
    const tokenUrl = new URL(`${config.graphBase}/oauth/access_token`);
    tokenUrl.searchParams.set("client_id", config.appId);
    tokenUrl.searchParams.set("client_secret", config.appSecret);
    tokenUrl.searchParams.set("redirect_uri", config.redirectUri);
    tokenUrl.searchParams.set("code", code);

    const tokenRes = await fetch(tokenUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const tokenBody = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      error?: { message?: string };
    };
    if (!tokenRes.ok || !tokenBody.access_token) {
      return redirectWithError(fallbackOrigin, "token_exchange_failed");
    }

    // 2. Exchange short-lived user token for 60-day long-lived user token
    //    (so /me/accounts returns long-lived Page Access Tokens that don't expire in 1h)
    let userToken = tokenBody.access_token;
    const longLivedUrl = new URL(`${config.graphBase}/oauth/access_token`);
    longLivedUrl.searchParams.set("grant_type", "fb_exchange_token");
    longLivedUrl.searchParams.set("client_id", config.appId);
    longLivedUrl.searchParams.set("client_secret", config.appSecret);
    longLivedUrl.searchParams.set("fb_exchange_token", userToken);

    const longRes = await fetch(longLivedUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    if (longRes?.ok) {
      const longBody = (await longRes.json().catch(() => ({}))) as {
        access_token?: string;
      };
      if (longBody.access_token) {
        userToken = longBody.access_token;
      }
    }

    // 3. Fetch managed Facebook Pages + linked Instagram Business Accounts
    const pages: MetaDiscoveredPage[] = [];
    let nextUrl: string | null =
      `${config.graphBase}/me/accounts?fields=id,name,category,access_token,instagram_business_account{id,username,name,profile_picture_url}&limit=100`;
    let guard = 0;

    while (nextUrl && guard < 10) {
      guard += 1;
      const pageRes = await fetch(nextUrl, {
        headers: { Authorization: `Bearer ${userToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (!pageRes.ok) {
        return redirectWithError(fallbackOrigin, "pages_fetch_failed");
      }
      const pageData = (await pageRes.json().catch(() => ({}))) as {
        data?: Array<{
          id?: string;
          name?: string;
          category?: string;
          access_token?: string;
          instagram_business_account?: {
            id?: string;
            username?: string;
            name?: string;
            profile_picture_url?: string;
          };
        }>;
        paging?: { next?: string };
      };

      for (const item of pageData.data ?? []) {
        if (!item.id || !item.access_token) continue;
        const ig = item.instagram_business_account;
        pages.push({
          id: item.id,
          name: item.name || `Page ${item.id}`,
          category: item.category ?? null,
          accessToken: item.access_token,
          instagram: ig?.id
            ? {
                id: ig.id,
                username: ig.username ?? null,
                name: ig.name ?? null,
                profilePictureUrl: ig.profile_picture_url ?? null,
              }
            : null,
        });
      }

      nextUrl =
        typeof pageData.paging?.next === "string" &&
        pageData.paging.next.startsWith("https://graph.facebook.com/")
          ? pageData.paging.next
          : null;
    }

    // 4. Gracefully discover Meta Ad Accounts (never breaks organic IG/FB login if denied/empty)
    const adAccounts = await fetchMetaAdAccounts(
      userToken,
      config.graphBase
    ).catch(() => []);

    if (pages.length === 0 && adAccounts.length === 0) {
      return redirectWithError(fallbackOrigin, "no_facebook_pages_found");
    }

    // Replace any older pending OAuth session for this user
    await prisma.metaOAuthSession.deleteMany({
      where: { userId: auth.user.id },
    });

    await prisma.metaOAuthSession.create({
      data: {
        userId: auth.user.id,
        encryptedPayload: encryptSecret(JSON.stringify({ pages, adAccounts })),
        expiresAt: new Date(Date.now() + META_OAUTH_SESSION_TTL_MS),
      },
    });

    const response = NextResponse.redirect(
      new URL("/integrations?meta_oauth=select", fallbackOrigin)
    );
    response.cookies.set({
      name: META_OAUTH_STATE_COOKIE,
      value: "",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch {
    return redirectWithError(fallbackOrigin, "meta_unreachable");
  }
}
