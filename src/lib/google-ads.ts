import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { toMinorUnits } from "@/lib/format";

export interface GoogleAdsConnection {
  customerId: string; // digits only, e.g. 1234567890
  developerToken: string;
  oauthAccessToken: string | null;
  refreshToken: string | null;
  tokenExpiresAt: string | null;
  loginCustomerId: string | null;
  accessibleCustomerIds: string[];
  oauthConnected: boolean;
  displayName: string;
}

export interface GoogleAdsCapabilities {
  connected: boolean;
  displayName: string | null;
  customerId: string | null;
  loginCustomerId: string | null;
  apiReady: boolean;
  oauthConnected: boolean;
  hasDeveloperToken: boolean;
  hasAccessToken: boolean;
  hasRefreshToken: boolean;
  accessibleCustomerIds: string[];
  envChecklist: {
    oauthClientConfigured: boolean;
    developerTokenEnvSet: boolean;
  };
}

export function normalizeGoogleCustomerId(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.replace(/[^0-9]/g, "").slice(0, 12);
}

export function formatGoogleCustomerId(digits: string | null | undefined): string {
  const clean = normalizeGoogleCustomerId(digits);
  if (clean.length !== 10) return clean;
  return `${clean.slice(0, 3)}-${clean.slice(3, 6)}-${clean.slice(6)}`;
}

export async function getGoogleAdsConnection(
  userId: string
): Promise<GoogleAdsConnection | null> {
  const row = await prisma.integrationConnection.findUnique({
    where: { userId_provider: { userId, provider: "GOOGLE_ADS" } },
    select: {
      providerAccountId: true,
      displayName: true,
      status: true,
      encryptedConfig: true,
    },
  });

  if (!row || row.status !== "CONNECTED" || !row.encryptedConfig) return null;

  try {
    const cfg = JSON.parse(decryptSecret(row.encryptedConfig)) as {
      apiKey?: string;
      oauthAccessToken?: string | null;
      refreshToken?: string | null;
      tokenExpiresAt?: string | null;
      accountId?: string | null;
      loginCustomerId?: string | null;
      accessibleCustomerIds?: string[];
      oauthConnected?: boolean;
    };
    const token = cfg.apiKey?.trim() || "";
    const customerId = normalizeGoogleCustomerId(
      cfg.accountId || row.providerAccountId || ""
    );
    if (!token) return null;

    // Support storing either developerToken directly (with optional GOOGLE_ADS_DEVELOPER_TOKEN env)
    // or an OAuth access token prefixed with ya29. when env developer token is configured.
    const envDevToken = process.env.GOOGLE_ADS_DEVELOPER_TOKEN?.trim() || "";
    const looksLikeOAuth = token.startsWith("ya29.");
    const developerToken = looksLikeOAuth ? envDevToken : token || envDevToken;
    const oauthAccessToken =
      cfg.oauthAccessToken?.trim() ||
      (looksLikeOAuth ? token : process.env.GOOGLE_ADS_ACCESS_TOKEN?.trim() || null);

    return {
      customerId,
      developerToken,
      oauthAccessToken,
      refreshToken: cfg.refreshToken?.trim() || null,
      tokenExpiresAt: cfg.tokenExpiresAt || null,
      loginCustomerId: normalizeGoogleCustomerId(cfg.loginCustomerId || "") || null,
      accessibleCustomerIds: Array.isArray(cfg.accessibleCustomerIds)
        ? cfg.accessibleCustomerIds
        : [],
      oauthConnected: Boolean(cfg.oauthConnected || cfg.refreshToken),
      displayName: row.displayName,
    };
  } catch {
    return null;
  }
}

export async function listAccessibleGoogleAdsCustomers(input: {
  accessToken: string;
  developerToken: string;
}): Promise<string[]> {
  const apiVersion = process.env.GOOGLE_ADS_API_VERSION?.trim() || "v18";
  const res = await fetch(
    `https://googleads.googleapis.com/${apiVersion}/customers:listAccessibleCustomers`,
    {
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
        "developer-token": input.developerToken,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    }
  );
  if (!res.ok) return [];
  const data = (await res.json().catch(() => ({}))) as {
    resourceNames?: string[];
  };
  return (data.resourceNames ?? [])
    .map((r) => normalizeGoogleCustomerId(r.replace(/^customers\//i, "")))
    .filter(Boolean);
}

export async function getGoogleAdsCapabilities(
  userId: string
): Promise<GoogleAdsCapabilities> {
  const envChecklist = {
    oauthClientConfigured: Boolean(
      (process.env.GOOGLE_ADS_CLIENT_ID?.trim() || process.env.GOOGLE_CLIENT_ID?.trim()) &&
        (process.env.GOOGLE_ADS_CLIENT_SECRET?.trim() ||
          process.env.GOOGLE_CLIENT_SECRET?.trim())
    ),
    developerTokenEnvSet: Boolean(process.env.GOOGLE_ADS_DEVELOPER_TOKEN?.trim()),
  };
  const conn = await getGoogleAdsConnection(userId);
  if (!conn) {
    return {
      connected: false,
      displayName: null,
      customerId: null,
      loginCustomerId: null,
      apiReady: false,
      oauthConnected: false,
      hasDeveloperToken: envChecklist.developerTokenEnvSet,
      hasAccessToken: false,
      hasRefreshToken: false,
      accessibleCustomerIds: [],
      envChecklist,
    };
  }
  return {
    connected: true,
    displayName: conn.displayName,
    customerId: conn.customerId ? formatGoogleCustomerId(conn.customerId) : null,
    loginCustomerId: conn.loginCustomerId
      ? formatGoogleCustomerId(conn.loginCustomerId)
      : null,
    apiReady: Boolean(conn.customerId && conn.developerToken && conn.oauthAccessToken),
    oauthConnected: conn.oauthConnected,
    hasDeveloperToken: Boolean(conn.developerToken),
    hasAccessToken: Boolean(conn.oauthAccessToken),
    hasRefreshToken: Boolean(conn.refreshToken),
    accessibleCustomerIds: conn.accessibleCustomerIds.map(formatGoogleCustomerId),
    envChecklist,
  };
}

export function buildCampaignUtmUrl(input: {
  destinationUrl: string;
  platform: string;
  campaignName: string;
  medium?: string;
  content?: string;
}): string {
  const raw = input.destinationUrl.trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return "";
  try {
    const url = new URL(raw);
    const sourceMap: Record<string, string> = {
      GOOGLE_ADS: "google",
      META_ADS: "meta",
      INSTAGRAM: "instagram",
      FACEBOOK: "facebook",
      LINKEDIN: "linkedin",
    };
    const slug = input.campaignName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 60);

    if (!url.searchParams.has("utm_source")) {
      url.searchParams.set(
        "utm_source",
        sourceMap[input.platform] || input.platform.toLowerCase()
      );
    }
    if (!url.searchParams.has("utm_medium")) {
      url.searchParams.set(
        "utm_medium",
        input.medium ||
          (input.platform === "GOOGLE_ADS" || input.platform === "META_ADS"
            ? "cpc"
            : "social")
      );
    }
    if (!url.searchParams.has("utm_campaign") && slug) {
      url.searchParams.set("utm_campaign", slug);
    }
    if (input.content && !url.searchParams.has("utm_content")) {
      url.searchParams.set(
        "utm_content",
        input.content
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .slice(0, 40)
      );
    }
    return url.toString();
  } catch {
    return raw;
  }
}

export async function syncGoogleAdsInsightsForUser(
  userId: string,
  currency: string
): Promise<{
  checked: number;
  synced: number;
  failed: number;
  skippedNoApiAuth: number;
  message?: string;
}> {
  const ads = await prisma.adCampaign.findMany({
    where: {
      userId,
      platform: "GOOGLE_ADS",
      metaCampaignId: { not: null }, // stores external Google Ads campaign ID when linked
      status: { in: ["ACTIVE", "PAUSED"] },
    },
  });

  if (ads.length === 0) {
    return { checked: 0, synced: 0, failed: 0, skippedNoApiAuth: 0 };
  }

  const conn = await getGoogleAdsConnection(userId);
  if (!conn || !conn.customerId || !conn.developerToken || !conn.oauthAccessToken) {
    return {
      checked: ads.length,
      synced: 0,
      failed: 0,
      skippedNoApiAuth: ads.length,
      message:
        "Google Ads live metrics sync requires a Customer ID, Developer Token, and OAuth access token (ya29...). Track-only metrics continue to work locally.",
    };
  }

  const apiVersion = process.env.GOOGLE_ADS_API_VERSION?.trim() || "v18";
  const headers: Record<string, string> = {
    Authorization: `Bearer ${conn.oauthAccessToken}`,
    "developer-token": conn.developerToken,
    "Content-Type": "application/json",
  };
  if (conn.loginCustomerId) {
    headers["login-customer-id"] = conn.loginCustomerId;
  }

  let synced = 0;
  let failed = 0;

  for (const ad of ads) {
    const extId = ad.metaCampaignId?.replace(/[^0-9]/g, "") || "";
    if (!extId) continue;
    try {
      const query = `SELECT campaign.id, campaign.name, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value FROM campaign WHERE campaign.id = ${extId}`;
      const res = await fetch(
        `https://googleads.googleapis.com/${apiVersion}/customers/${conn.customerId}/googleAds:searchStream`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ query }),
          cache: "no-store",
          signal: AbortSignal.timeout(15_000),
        }
      );

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        const errMsg =
          (errBody as { error?: { message?: string } })?.error?.message ||
          `Google Ads API returned HTTP ${res.status}.`;
        await prisma.adCampaign.update({
          where: { id: ad.id },
          data: {
            syncStatus: "ERROR",
            lastError: errMsg.slice(0, 280),
            lastSyncedAt: new Date(),
          },
        });
        failed += 1;
        continue;
      }

      const chunks = (await res.json().catch(() => [])) as Array<{
        results?: Array<{
          metrics?: {
            costMicros?: string | number;
            impressions?: string | number;
            clicks?: string | number;
            conversions?: number;
            conversionsValue?: number;
          };
        }>;
      }>;
      const metrics = chunks?.[0]?.results?.[0]?.metrics;
      if (metrics) {
        const spendMajor = Number(metrics.costMicros ?? 0) / 1_000_000;
        const revenueMajor = Number(metrics.conversionsValue ?? 0);
        await prisma.adCampaign.update({
          where: { id: ad.id },
          data: {
            spendCents: Number.isFinite(spendMajor)
              ? toMinorUnits(spendMajor, currency)
              : ad.spendCents,
            impressionsCount: Math.round(Number(metrics.impressions ?? 0)),
            clicksCount: Math.round(Number(metrics.clicks ?? 0)),
            conversionsCount: Math.round(Number(metrics.conversions ?? 0)),
            revenueCents: Number.isFinite(revenueMajor)
              ? toMinorUnits(revenueMajor, currency)
              : ad.revenueCents,
            syncStatus: "LIVE",
            lastError: null,
            lastSyncedAt: new Date(),
          },
        });
      } else {
        await prisma.adCampaign.update({
          where: { id: ad.id },
          data: { syncStatus: "LIVE", lastError: null, lastSyncedAt: new Date() },
        });
      }
      synced += 1;
    } catch (err) {
      failed += 1;
      await prisma.adCampaign.update({
        where: { id: ad.id },
        data: {
          syncStatus: "ERROR",
          lastError:
            err instanceof Error
              ? err.message.slice(0, 280)
              : "Could not reach Google Ads API.",
          lastSyncedAt: new Date(),
        },
      });
    }
  }

  return { checked: ads.length, synced, failed, skippedNoApiAuth: 0 };
}
