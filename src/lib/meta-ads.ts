import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { toMinorUnits } from "@/lib/format";
import {
  getPlatformFeePercent,
  getWalletSafetyBufferCents,
  isRazorpayConfigured,
  isStripeConfigured,
  settleIncrementalAdSpend,
} from "@/lib/wallet";
import type { MetaDiscoveredAdAccount } from "@/lib/meta-oauth";

export interface MetaAdConnection {
  adAccountId: string; // act_<digits>
  accessToken: string;
  pageId: string | null;
  instagramActorId: string | null;
  currency: string | null;
  source: "OWN_ACCOUNT" | "MASTER_ACCOUNT";
}

export interface MetaAdCreateInput {
  name: string;
  objective: "CONVERSIONS" | "TRAFFIC" | "LEAD_GENERATION" | "BRAND_AWARENESS";
  status: "ACTIVE" | "PAUSED";
  dailyBudgetCents: number;
  spendCapCents?: number; // Hard Meta campaign spend_cap (minor units) for prepaid wallet
  placements: Array<"INSTAGRAM" | "FACEBOOK">;
  headline: string;
  primaryText: string;
  destinationUrl: string;
  callToAction: string;
  mediaUrl?: string | null;
  targeting: {
    countries: string[];
    ageMin: number;
    ageMax: number;
  };
}

export interface MetaAdCreateResult {
  metaCampaignId: string;
  metaAdSetId: string;
  metaCreativeId: string;
  metaAdId: string;
}

export interface MetaInsightsResult {
  spendCents: number;
  impressionsCount: number;
  clicksCount: number;
  conversionsCount: number;
  revenueCents: number;
}

type FetchFn = typeof fetch;
let testFetchOverride: FetchFn | undefined;

export function setMetaAdsFetchForTests(fn: FetchFn | undefined) {
  testFetchOverride = fn;
}

function getFetch(): FetchFn {
  return testFetchOverride ?? fetch;
}

export function getGraphVersion(): string {
  const raw = process.env.META_GRAPH_VERSION?.trim() || "v27.0";
  return /^v\d+\.\d+$/.test(raw) ? raw : "v27.0";
}

export function getGraphBase(): string {
  return `https://graph.facebook.com/${getGraphVersion()}`;
}

export function normalizeAdAccountId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const digits = trimmed.replace(/^act_/i, "").replace(/[^0-9]/g, "");
  return digits ? `act_${digits}` : "";
}

export function getMasterAdConnection(): MetaAdConnection | null {
  const rawAccountId = process.env.META_MASTER_AD_ACCOUNT_ID?.trim() || "";
  const accessToken = process.env.META_MASTER_ACCESS_TOKEN?.trim() || "";
  const adAccountId = normalizeAdAccountId(rawAccountId);
  if (!adAccountId || !accessToken) return null;

  return {
    adAccountId,
    accessToken,
    pageId: process.env.META_MASTER_PAGE_ID?.trim() || null,
    instagramActorId: process.env.META_MASTER_IG_ACTOR_ID?.trim() || null,
    currency: process.env.META_MASTER_CURRENCY?.trim().toUpperCase() || null,
    source: "MASTER_ACCOUNT",
  };
}

export async function getCustomerAdConnection(
  userId: string
): Promise<MetaAdConnection | null> {
  const rows = await prisma.integrationConnection.findMany({
    where: {
      userId,
      provider: { in: ["META_MARKETING", "FACEBOOK", "INSTAGRAM"] },
      status: "CONNECTED",
    },
    select: {
      provider: true,
      providerAccountId: true,
      displayName: true,
      encryptedConfig: true,
    },
  });

  const marketing = rows.find((r) => r.provider === "META_MARKETING");
  const fb = rows.find((r) => r.provider === "FACEBOOK");
  const ig = rows.find((r) => r.provider === "INSTAGRAM");

  if (!marketing?.encryptedConfig) return null;

  try {
    const cfg = JSON.parse(decryptSecret(marketing.encryptedConfig)) as {
      apiKey?: string;
      accountId?: string | null;
      pageId?: string | null;
      instagramActorId?: string | null;
      currency?: string | null;
    };
    const adAccountId = normalizeAdAccountId(
      cfg.accountId || marketing.providerAccountId || ""
    );
    if (!adAccountId || !cfg.apiKey) return null;

    return {
      adAccountId,
      accessToken: cfg.apiKey,
      pageId: cfg.pageId || fb?.providerAccountId || null,
      instagramActorId: cfg.instagramActorId || ig?.providerAccountId || null,
      currency: cfg.currency ? cfg.currency.toUpperCase() : null,
      source: "OWN_ACCOUNT",
    };
  } catch {
    return null;
  }
}

export async function getMetaAdsCapabilities(userId: string, currency = "USD") {
  const [ownConn, fbIgRows] = await Promise.all([
    getCustomerAdConnection(userId),
    prisma.integrationConnection.findMany({
      where: {
        userId,
        provider: { in: ["FACEBOOK", "INSTAGRAM", "META_MARKETING"] },
        status: "CONNECTED",
      },
      select: { provider: true, displayName: true, providerAccountId: true },
    }),
  ]);
  const masterConn = getMasterAdConnection();
  const fb = fbIgRows.find((r) => r.provider === "FACEBOOK");
  const ig = fbIgRows.find((r) => r.provider === "INSTAGRAM");

  return {
    ownAccountConfigured: Boolean(ownConn),
    ownAccountId: ownConn?.adAccountId ?? null,
    ownAccountPageReady: Boolean(ownConn?.pageId || fb?.providerAccountId),
    facebookConnected: Boolean(fb),
    facebookName: fb?.displayName ?? null,
    instagramConnected: Boolean(ig),
    instagramName: ig?.displayName ?? null,
    prepaidMasterReady: Boolean(masterConn && (masterConn.pageId || fb?.providerAccountId)),
    prepaidMasterAccountId: masterConn ? masterConn.adAccountId : null,
    razorpayConfigured: isRazorpayConfigured(),
    stripeConfigured: isStripeConfigured(),
    platformFeePercent: getPlatformFeePercent(),
    safetyBufferCents: getWalletSafetyBufferCents(currency),
  };
}

export function mapObjectiveToMeta(
  objective: MetaAdCreateInput["objective"]
): { metaObjective: string; optimizationGoal: string } {
  switch (objective) {
    case "CONVERSIONS":
      return { metaObjective: "OUTCOME_SALES", optimizationGoal: "OFFSITE_CONVERSIONS" };
    case "LEAD_GENERATION":
      return { metaObjective: "OUTCOME_LEADS", optimizationGoal: "LINK_CLICKS" };
    case "BRAND_AWARENESS":
      return { metaObjective: "OUTCOME_AWARENESS", optimizationGoal: "REACH" };
    case "TRAFFIC":
    default:
      return { metaObjective: "OUTCOME_TRAFFIC", optimizationGoal: "LINK_CLICKS" };
  }
}

export async function fetchMetaAdAccounts(
  userToken: string,
  graphBase = getGraphBase()
): Promise<MetaDiscoveredAdAccount[]> {
  const url = `${graphBase}/me/adaccounts?fields=id,account_id,name,currency,account_status,amount_spent,spend_cap&limit=50`;
  const res = await getFetch()(url, {
    headers: { Authorization: `Bearer ${userToken}` },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => ({}))) as {
    data?: Array<{
      id?: string;
      account_id?: string;
      name?: string;
      currency?: string;
      account_status?: number;
      amount_spent?: string;
      spend_cap?: string;
    }>;
  };

  const results: MetaDiscoveredAdAccount[] = [];
  for (const item of data.data ?? []) {
    const normalized = normalizeAdAccountId(item.id || item.account_id || "");
    if (!normalized) continue;
    results.push({
      id: normalized,
      accountId: normalized.replace(/^act_/, ""),
      name: item.name || `Ad Account ${normalized}`,
      currency: (item.currency || "USD").toUpperCase(),
      accountStatus: Number(item.account_status ?? 1),
      amountSpent: item.amount_spent ?? null,
      spendCap: item.spend_cap ?? null,
      accessToken: userToken,
    });
  }
  return results;
}

async function metaPostForm<T extends Record<string, unknown>>(
  url: string,
  accessToken: string,
  fields: Record<string, string>
): Promise<T> {
  const body = new URLSearchParams(fields);
  const res = await getFetch()(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as T & {
    error?: { message?: string; error_user_msg?: string; code?: number };
  };
  if (!res.ok || json.error) {
    const detail =
      json.error?.error_user_msg ||
      json.error?.message ||
      `Meta Marketing API error (${res.status})`;
    throw new Error(detail);
  }
  return json;
}

export async function updateMetaCampaignStatus(
  conn: MetaAdConnection,
  metaCampaignId: string,
  status: "ACTIVE" | "PAUSED" | "ARCHIVED"
): Promise<void> {
  await metaPostForm(`${getGraphBase()}/${metaCampaignId}`, conn.accessToken, {
    status,
  });
}

export async function updateMetaAdSetBudget(
  conn: MetaAdConnection,
  metaAdSetId: string,
  dailyBudgetCents: number
): Promise<void> {
  await metaPostForm(`${getGraphBase()}/${metaAdSetId}`, conn.accessToken, {
    daily_budget: String(Math.max(100, Math.round(dailyBudgetCents))),
  });
}

export async function deleteMetaCampaign(
  conn: MetaAdConnection,
  metaCampaignId: string
): Promise<void> {
  const res = await getFetch()(`${getGraphBase()}/${metaCampaignId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${conn.accessToken}` },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    // Fallback to PAUSED so spend halts safely even if Meta denies DELETE
    await updateMetaCampaignStatus(conn, metaCampaignId, "PAUSED").catch(
      () => undefined
    );
  }
}

export async function createMetaAdStack(
  conn: MetaAdConnection,
  input: MetaAdCreateInput
): Promise<MetaAdCreateResult> {
  if (!conn.pageId) {
    throw new Error(
      "A connected Facebook Page is required to create Instagram/Facebook ads."
    );
  }

  const base = getGraphBase();
  const { metaObjective, optimizationGoal } = mapObjectiveToMeta(input.objective);
  const effectiveStatus = input.status === "ACTIVE" ? "ACTIVE" : "PAUSED";
  const publisherPlatforms = input.placements.map((p) =>
    p === "INSTAGRAM" ? "instagram" : "facebook"
  );

  // 1. Campaign (with optional hard spend_cap for Prepaid Wallet protection)
  const campaignFields: Record<string, string> = {
    name: input.name,
    objective: metaObjective,
    status: effectiveStatus,
    special_ad_categories: JSON.stringify([]),
  };
  if (input.spendCapCents && input.spendCapCents > 0) {
    campaignFields.spend_cap = String(Math.round(input.spendCapCents));
  }

  const campaign = await metaPostForm<{ id: string }>(
    `${base}/${conn.adAccountId}/campaigns`,
    conn.accessToken,
    campaignFields
  );
  if (!campaign.id) {
    throw new Error("Meta did not return a campaign ID.");
  }

  try {
    // 2. Ad Set
    const targeting: Record<string, unknown> = {
      geo_locations: { countries: input.targeting.countries },
      age_min: input.targeting.ageMin,
      age_max: input.targeting.ageMax,
      publisher_platforms: publisherPlatforms,
    };

    const adSet = await metaPostForm<{ id: string }>(
      `${base}/${conn.adAccountId}/adsets`,
      conn.accessToken,
      {
        name: `${input.name} — Ad Set`,
        campaign_id: campaign.id,
        daily_budget: String(Math.max(100, Math.round(input.dailyBudgetCents))),
        billing_event: "IMPRESSIONS",
        optimization_goal: optimizationGoal,
        bid_strategy: "LOWEST_COST_WITHOUT_CAP",
        targeting: JSON.stringify(targeting),
        status: effectiveStatus,
      }
    );
    if (!adSet.id) {
      throw new Error("Meta did not return an ad set ID.");
    }

    // 3. Ad Creative
    const linkData: Record<string, unknown> = {
      link: input.destinationUrl,
      message: input.primaryText,
      name: input.headline,
      call_to_action: {
        type:
          input.callToAction === "WHATSAPP_MESSAGE"
            ? "SEND_WHATSAPP_MESSAGE"
            : input.callToAction,
        value: { link: input.destinationUrl },
      },
    };
    if (input.mediaUrl && input.mediaUrl.startsWith("https://")) {
      linkData.picture = input.mediaUrl;
    }

    const objectStorySpec: Record<string, unknown> = {
      page_id: conn.pageId,
      link_data: linkData,
    };
    if (conn.instagramActorId && input.placements.includes("INSTAGRAM")) {
      objectStorySpec.instagram_user_id = conn.instagramActorId;
    }

    const creative = await metaPostForm<{ id: string }>(
      `${base}/${conn.adAccountId}/adcreatives`,
      conn.accessToken,
      {
        name: `${input.name} — Creative`,
        object_story_spec: JSON.stringify(objectStorySpec),
      }
    );
    if (!creative.id) {
      throw new Error("Meta did not return an ad creative ID.");
    }

    // 4. Ad
    const ad = await metaPostForm<{ id: string }>(
      `${base}/${conn.adAccountId}/ads`,
      conn.accessToken,
      {
        name: `${input.name} — Ad`,
        adset_id: adSet.id,
        creative: JSON.stringify({ creative_id: creative.id }),
        status: effectiveStatus,
      }
    );
    if (!ad.id) {
      throw new Error("Meta did not return an ad ID.");
    }

    return {
      metaCampaignId: campaign.id,
      metaAdSetId: adSet.id,
      metaCreativeId: creative.id,
      metaAdId: ad.id,
    };
  } catch (err) {
    // Roll back partial Meta campaign so nothing half-created can spend money
    await deleteMetaCampaign(conn, campaign.id).catch(() => undefined);
    throw err;
  }
}

export async function fetchMetaCampaignInsights(
  conn: MetaAdConnection,
  metaCampaignId: string,
  currency: string
): Promise<MetaInsightsResult> {
  const url = `${getGraphBase()}/${metaCampaignId}/insights?date_preset=maximum&fields=spend,impressions,clicks,actions,action_values`;
  const res = await getFetch()(url, {
    headers: { Authorization: `Bearer ${conn.accessToken}` },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as {
    data?: Array<{
      spend?: string;
      impressions?: string;
      clicks?: string;
      actions?: Array<{ action_type?: string; value?: string }>;
      action_values?: Array<{ action_type?: string; value?: string }>;
    }>;
    error?: { message?: string };
  };
  if (!res.ok || body.error) {
    throw new Error(body.error?.message || `Insights sync failed (${res.status}).`);
  }

  const row = body.data?.[0];
  if (!row) {
    return {
      spendCents: 0,
      impressionsCount: 0,
      clicksCount: 0,
      conversionsCount: 0,
      revenueCents: 0,
    };
  }

  const spendMajor = Number(row.spend ?? "0");
  const impressions = Number(row.impressions ?? "0");
  const clicks = Number(row.clicks ?? "0");

  const conversionTypes = new Set(["purchase", "lead", "offsite_conversion.fb_pixel_purchase"]);
  let conversions = 0;
  for (const a of row.actions ?? []) {
    if (a.action_type && conversionTypes.has(a.action_type)) {
      conversions += Number(a.value ?? "0");
    }
  }

  let revenueMajor = 0;
  for (const av of row.action_values ?? []) {
    if (av.action_type && conversionTypes.has(av.action_type)) {
      revenueMajor += Number(av.value ?? "0");
    }
  }

  return {
    spendCents: Number.isFinite(spendMajor) ? toMinorUnits(spendMajor, currency) : 0,
    impressionsCount: Number.isFinite(impressions) ? Math.round(impressions) : 0,
    clicksCount: Number.isFinite(clicks) ? Math.round(clicks) : 0,
    conversionsCount: Number.isFinite(conversions) ? Math.round(conversions) : 0,
    revenueCents: Number.isFinite(revenueMajor) ? toMinorUnits(revenueMajor, currency) : 0,
  };
}

export async function resolveConnectionForAd(ad: {
  userId: string;
  billingMode: string;
  pageId: string | null;
  instagramActorId: string | null;
}): Promise<MetaAdConnection | null> {
  if (ad.billingMode === "PREPAID_WALLET") {
    const master = getMasterAdConnection();
    if (!master) return null;
    return {
      ...master,
      pageId: ad.pageId || master.pageId,
      instagramActorId: ad.instagramActorId || master.instagramActorId,
    };
  }
  if (ad.billingMode === "OWN_ACCOUNT") {
    return getCustomerAdConnection(ad.userId);
  }
  return null;
}

export async function syncAdsAndWalletSpend(targetUserId: string | null) {
  const ads = await prisma.adCampaign.findMany({
    where: {
      ...(targetUserId ? { userId: targetUserId } : {}),
      metaCampaignId: { not: null },
      billingMode: { in: ["OWN_ACCOUNT", "PREPAID_WALLET"] },
      status: { in: ["ACTIVE", "PAUSED"] },
    },
    include: {
      user: { select: { id: true, currency: true } },
    },
  });

  const feePercent = getPlatformFeePercent();
  let synced = 0;
  let pausedLowBalance = 0;
  let failed = 0;
  let debitedTotalCents = 0;

  for (const ad of ads) {
    if (!ad.metaCampaignId) continue;
    try {
      const conn = await resolveConnectionForAd(ad);
      if (!conn) {
        failed += 1;
        await prisma.adCampaign.update({
          where: { id: ad.id },
          data: {
            syncStatus: "ERROR",
            lastError: "Meta Ad Account credentials are missing or disconnected.",
            lastSyncedAt: new Date(),
          },
        });
        continue;
      }

      const insights = await fetchMetaCampaignInsights(
        conn,
        ad.metaCampaignId,
        conn.currency || ad.user.currency
      );

      let nextStatus = ad.status;
      let nextSyncStatus = "LIVE";
      let nextReserved = ad.reservedCents;
      let nextBilled = ad.billedSpendCents;
      let nextError: string | null = null;

      if (ad.billingMode === "PREPAID_WALLET") {
        const settled = await settleIncrementalAdSpend({
          userId: ad.userId,
          currency: ad.user.currency,
          adCampaignId: ad.id,
          adName: ad.name,
          previousBilledSpendCents: ad.billedSpendCents,
          newTotalSpendCents: insights.spendCents,
          adReservedCents: ad.reservedCents,
          lifetimeCapCents: ad.lifetimeCapCents,
          feePercent,
        });
        debitedTotalCents += settled.debitedSpendCents + settled.debitedFeeCents;
        nextReserved = settled.newReservedCents;
        nextBilled = settled.newBilledSpendCents;

        if (settled.shouldPause && ad.status === "ACTIVE") {
          await updateMetaCampaignStatus(conn, ad.metaCampaignId, "PAUSED").catch(
            () => undefined
          );
          nextStatus = "PAUSED";
          nextSyncStatus = "PAUSED_LOW_BALANCE";
          nextError =
            "Auto-paused because remaining prepaid balance reached the safety buffer.";
          pausedLowBalance += 1;

          await prisma.notification.create({
            data: {
              userId: ad.userId,
              title: "Ad paused — low wallet balance",
              message: `"${ad.name}" was auto-paused to prevent overspending. Add funds in Ads Manager to resume.`,
              category: "BILLING",
              actionUrl: "/ads",
            },
          });
        }
      }

      await prisma.adCampaign.update({
        where: { id: ad.id },
        data: {
          status: nextStatus,
          syncStatus: nextSyncStatus,
          reservedCents: nextReserved,
          billedSpendCents: nextBilled,
          spendCents: insights.spendCents,
          impressionsCount: insights.impressionsCount,
          clicksCount: insights.clicksCount,
          conversionsCount: insights.conversionsCount,
          revenueCents: insights.revenueCents,
          lastError: nextError,
          lastSyncedAt: new Date(),
        },
      });
      synced += 1;
    } catch (err) {
      failed += 1;
      await prisma.adCampaign.update({
        where: { id: ad.id },
        data: {
          syncStatus: "ERROR",
          lastError:
            err instanceof Error ? err.message.slice(0, 300) : "Sync error.",
          lastSyncedAt: new Date(),
        },
      });
    }
  }

  return {
    checked: ads.length,
    synced,
    pausedLowBalance,
    failed,
    debitedTotalCents,
  };
}
