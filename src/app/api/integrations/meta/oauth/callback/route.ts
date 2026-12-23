import { NextRequest, NextResponse } from "next/server";
import {
  extractRequestMeta,
  getAuthContext,
  shouldSetSecureCookie,
  writeAuditLog,
} from "@/lib/auth";
import { encryptSecret, maskSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { fetchMetaAdAccounts } from "@/lib/meta-ads";
import {
  META_OAUTH_SESSION_TTL_MS,
  META_OAUTH_STATE_COOKIE,
  discoverWhatsAppNumbers,
  getMetaOAuthConfig,
  readMetaGraphError,
  verifyMetaOAuthStateWithFlow,
  type MetaDiscoveredPage,
} from "@/lib/meta-oauth";

export const runtime = "nodejs";

function clearStateCookie(res: NextResponse, request: NextRequest) {
  res.cookies.set({
    name: META_OAUTH_STATE_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: shouldSetSecureCookie(request),
    path: "/",
    maxAge: 0,
  });
  return res;
}

function redirectWithError(
  origin: string,
  code: string,
  request: NextRequest,
  flow: "social" | "whatsapp" = "social",
  detail?: string
) {
  const url = new URL("/integrations", origin);
  url.searchParams.set(flow === "whatsapp" ? "wa_error" : "meta_error", code);
  if (detail) {
    url.searchParams.set("detail", detail.slice(0, 180));
  }
  return clearStateCookie(NextResponse.redirect(url), request);
}

export async function GET(request: NextRequest) {
  const config = getMetaOAuthConfig(request.url, request.headers);
  const fallbackOrigin = config?.origin || new URL(request.url).origin;

  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.redirect(
      new URL("/login?next=/integrations", fallbackOrigin)
    );
  }
  if (!config) {
    return redirectWithError(fallbackOrigin, "meta_not_configured", request);
  }

  const sp = request.nextUrl.searchParams;
  const state = sp.get("state");
  const cookieState = request.cookies.get(META_OAUTH_STATE_COOKIE)?.value;
  const hintedFlow = state?.startsWith("whatsapp.") ? "whatsapp" : "social";

  if (sp.get("error")) {
    return redirectWithError(
      fallbackOrigin,
      sp.get("error_reason") || sp.get("error") || "oauth_denied",
      request,
      hintedFlow,
      sp.get("error_description") || undefined
    );
  }

  const code = sp.get("code")?.trim();
  const verification = verifyMetaOAuthStateWithFlow(
    state,
    cookieState,
    auth.user.id
  );
  if (!code || !verification.valid) {
    return redirectWithError(
      fallbackOrigin,
      "invalid_oauth_state",
      request,
      hintedFlow
    );
  }

  const flow = verification.flow;

  try {
    // 1. Exchange authorization code for User Access Token
    const tokenUrl = new URL(`${config.graphBase}/oauth/access_token`);
    tokenUrl.searchParams.set("client_id", config.appId);
    tokenUrl.searchParams.set("client_secret", config.appSecret);
    tokenUrl.searchParams.set("redirect_uri", config.redirectUri);
    tokenUrl.searchParams.set("code", code);

    const tokenRes = await fetch(tokenUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!tokenRes.ok) {
      const detail = await readMetaGraphError(tokenRes, config.appSecret);
      return redirectWithError(
        fallbackOrigin,
        "token_exchange_failed",
        request,
        flow,
        detail
      );
    }
    const tokenBody = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
    };
    if (!tokenBody.access_token) {
      return redirectWithError(fallbackOrigin, "token_exchange_failed", request, flow);
    }

    // =========================================================================
    // WHATSAPP CLOUD API REDIRECT CALLBACK FLOW
    // =========================================================================
    if (flow === "whatsapp") {
      const accessToken = tokenBody.access_token;
      const discovered = await discoverWhatsAppNumbers({
        graphBase: config.graphBase,
        appId: config.appId,
        appSecret: config.appSecret,
        accessToken,
      });

      if (discovered.numbers.length === 0) {
        return redirectWithError(
          fallbackOrigin,
          "no_whatsapp_account_found",
          request,
          "whatsapp",
          discovered.errorDetail
        );
      }

      if (discovered.numbers.length === 1) {
        const chosen = discovered.numbers[0];
        const claimedByOther = await prisma.integrationConnection.findFirst({
          where: {
            provider: "WHATSAPP_CLOUD",
            providerAccountId: chosen.phoneNumberId,
            NOT: { userId: auth.user.id },
          },
          select: { id: true },
        });
        if (claimedByOther) {
          return redirectWithError(
            fallbackOrigin,
            "number_claimed_by_other_workspace",
            request,
            "whatsapp"
          );
        }

        const subscribe = await fetch(
          `${config.graphBase}/${chosen.wabaId}/subscribed_apps`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${accessToken}` },
            cache: "no-store",
            signal: AbortSignal.timeout(15_000),
          }
        );
        if (!subscribe.ok) {
          const detail = await readMetaGraphError(subscribe, accessToken);
          return redirectWithError(
            fallbackOrigin,
            "webhook_subscribe_failed",
            request,
            "whatsapp",
            detail
          );
        }

        const connectedAt = new Date();
        const data = {
          providerAccountId: chosen.phoneNumberId,
          encryptedConfig: encryptSecret(
            JSON.stringify({
              apiKey: accessToken,
              accountId: chosen.phoneNumberId,
              wabaId: chosen.wabaId,
              subscribedAt: connectedAt.toISOString(),
              ...(config.solutionId ? { solutionId: config.solutionId } : {}),
              source: "META_OAUTH_REDIRECT",
            })
          ),
          configPreview: maskSecret(accessToken),
          lastSyncedAt: connectedAt,
          status: "CONNECTED",
        };
        await prisma.integrationConnection.upsert({
          where: {
            userId_provider: {
              userId: auth.user.id,
              provider: "WHATSAPP_CLOUD",
            },
          },
          update: { ...data, displayName: chosen.displayLabel },
          create: {
            userId: auth.user.id,
            provider: "WHATSAPP_CLOUD",
            displayName: chosen.displayLabel,
            ...data,
          },
        });
        await writeAuditLog({
          userId: auth.user.id,
          actorEmail: auth.user.email,
          action: "INTEGRATION_CONNECTED",
          entityType: "IntegrationConnection",
          entityId: "WHATSAPP_CLOUD",
          metadata: { source: "META_OAUTH_REDIRECT", wabaId: chosen.wabaId },
          ...extractRequestMeta(request),
        });

        return clearStateCookie(
          NextResponse.redirect(
            new URL("/integrations?wa_oauth=connected", fallbackOrigin)
          ),
          request
        );
      }

      // Multiple WhatsApp phone numbers found — open account selector
      await prisma.metaOAuthSession.deleteMany({
        where: { userId: auth.user.id },
      });
      await prisma.metaOAuthSession.create({
        data: {
          userId: auth.user.id,
          encryptedPayload: encryptSecret(
            JSON.stringify({
              pages: [],
              adAccounts: [],
              whatsappNumbers: discovered.numbers,
            })
          ),
          expiresAt: new Date(Date.now() + META_OAUTH_SESSION_TTL_MS),
        },
      });
      return clearStateCookie(
        NextResponse.redirect(
          new URL("/integrations?wa_oauth=select", fallbackOrigin)
        ),
        request
      );
    }

    // =========================================================================
    // SOCIAL (FACEBOOK PAGE + INSTAGRAM BUSINESS + META ADS) FLOW
    // =========================================================================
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
        return redirectWithError(fallbackOrigin, "pages_fetch_failed", request);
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
      return redirectWithError(fallbackOrigin, "no_facebook_pages_found", request);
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

    return clearStateCookie(
      NextResponse.redirect(
        new URL("/integrations?meta_oauth=select", fallbackOrigin)
      ),
      request
    );
  } catch {
    return redirectWithError(fallbackOrigin, "meta_unreachable", request, flow);
  }
}
