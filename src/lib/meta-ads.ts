import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { formatCurrency, toMinorUnits } from "@/lib/format";
import {
  computeFeeCents,
  getOrCreateWallet,
  getPlatformFeePercent,
  getWalletSafetyBufferCents,
  isRazorpayConfigured,
  isStripeConfigured,
  releaseWalletReserve,
  reserveWalletFundsForAd,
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
  budgetType?: "DAILY" | "LIFETIME";
  lifetimeBudgetCents?: number;
  startTime?: string | null;
  endTime?: string | null;
  spendCapCents?: number; // Hard Meta campaign spend_cap (minor units) for prepaid wallet
  specialAdCategories?: string[];
  placements: Array<"INSTAGRAM" | "FACEBOOK">;
  headline: string;
  primaryText: string;
  description?: string | null;
  destinationUrl: string;
  destinationType?: "WEBSITE" | "WHATSAPP";
  callToAction: string;
  mediaUrl?: string | null;
  pixelId?: string | null;
  customEventType?: string | null;
  targeting: {
    countries: string[];
    ageMin: number;
    ageMax: number;
    genders?: number[];
    interests?: Array<{ id: string; name: string }>;
    instagramPositions?: string[];
    facebookPositions?: string[];
  };
}

export interface MetaAdAccountDetails {
  id: string;
  name: string;
  accountStatus: number;
  accountStatusLabel: string;
  disableReason: number;
  currency: string;
  timezoneName: string | null;
  amountSpentCents: number;
  spendCapCents: number;
  balanceCents: number;
  fundingSource: string | null;
  pixels: Array<{ id: string; name: string; lastFiredTime: string | null }>;
}

export interface MetaInterestOption {
  id: string;
  name: string;
  audienceSizeLowerBound: number | null;
  audienceSizeUpperBound: number | null;
  topic: string | null;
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

export function mapAccountStatusLabel(code: number): string {
  switch (code) {
    case 1:
      return "ACTIVE";
    case 2:
      return "DISABLED";
    case 3:
      return "UNSETTLED";
    case 7:
      return "PENDING_RISK_REVIEW";
    case 8:
      return "PENDING_SETTLEMENT";
    case 9:
      return "IN_GRACE_PERIOD";
    case 100:
      return "PENDING_CLOSURE";
    case 101:
      return "CLOSED";
    default:
      return `STATUS_${code}`;
  }
}

export async function fetchMetaAdAccountDetails(
  conn: MetaAdConnection
): Promise<MetaAdAccountDetails> {
  const base = getGraphBase();
  const [acctRes, pixelsRes] = await Promise.all([
    getFetch()(
      `${base}/${conn.adAccountId}?fields=id,name,account_status,disable_reason,currency,timezone_name,amount_spent,spend_cap,balance,funding_source_details`,
      {
        headers: { Authorization: `Bearer ${conn.accessToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }
    ),
    getFetch()(
      `${base}/${conn.adAccountId}/adspixels?fields=id,name,last_fired_time&limit=20`,
      {
        headers: { Authorization: `Bearer ${conn.accessToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(12_000),
      }
    ).catch(() => null),
  ]);

  const acct = (await acctRes.json().catch(() => ({}))) as {
    id?: string;
    name?: string;
    account_status?: number;
    disable_reason?: number;
    currency?: string;
    timezone_name?: string;
    amount_spent?: string;
    spend_cap?: string;
    balance?: string;
    funding_source_details?: { display_string?: string };
    error?: { message?: string };
  };

  if (!acctRes.ok || acct.error) {
    throw new Error(
      acct.error?.message || `Could not read Meta Ad Account (${acctRes.status}).`
    );
  }

  let pixels: MetaAdAccountDetails["pixels"] = [];
  if (pixelsRes && pixelsRes.ok) {
    const pxData = (await pixelsRes.json().catch(() => ({}))) as {
      data?: Array<{ id?: string; name?: string; last_fired_time?: string }>;
    };
    pixels = (pxData.data ?? [])
      .filter((p) => p.id)
      .map((p) => ({
        id: String(p.id),
        name: String(p.name || `Pixel ${p.id}`),
        lastFiredTime: p.last_fired_time ?? null,
      }));
  }

  const statusNum = Number(acct.account_status ?? 1);
  return {
    id: normalizeAdAccountId(acct.id || conn.adAccountId),
    name: acct.name || conn.adAccountId,
    accountStatus: statusNum,
    accountStatusLabel: mapAccountStatusLabel(statusNum),
    disableReason: Number(acct.disable_reason ?? 0),
    currency: (acct.currency || conn.currency || "USD").toUpperCase(),
    timezoneName: acct.timezone_name ?? null,
    amountSpentCents: Math.max(0, Number(acct.amount_spent ?? 0) || 0),
    spendCapCents: Math.max(0, Number(acct.spend_cap ?? 0) || 0),
    balanceCents: Math.max(0, Number(acct.balance ?? 0) || 0),
    fundingSource: acct.funding_source_details?.display_string ?? null,
    pixels,
  };
}

export async function searchMetaAdInterests(
  conn: MetaAdConnection,
  query: string
): Promise<MetaInterestOption[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `${getGraphBase()}/search?type=adinterest&q=${encodeURIComponent(q)}&limit=10`;
  const res = await getFetch()(url, {
    headers: { Authorization: `Bearer ${conn.accessToken}` },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) return [];
  const json = (await res.json().catch(() => ({}))) as {
    data?: Array<{
      id?: string;
      name?: string;
      audience_size_lower_bound?: number;
      audience_size_upper_bound?: number;
      topic?: string;
    }>;
  };
  return (json.data ?? [])
    .filter((i) => i.id && i.name)
    .map((i) => ({
      id: String(i.id),
      name: String(i.name),
      audienceSizeLowerBound:
        typeof i.audience_size_lower_bound === "number"
          ? i.audience_size_lower_bound
          : null,
      audienceSizeUpperBound:
        typeof i.audience_size_upper_bound === "number"
          ? i.audience_size_upper_bound
          : null,
      topic: i.topic ?? null,
    }));
}

export function mapObjectiveToMeta(
  objective: MetaAdCreateInput["objective"],
  opts?: { pixelId?: string | null; destinationType?: "WEBSITE" | "WHATSAPP" }
): { metaObjective: string; optimizationGoal: string } {
  if (opts?.destinationType === "WHATSAPP") {
    return {
      metaObjective: objective === "LEAD_GENERATION" ? "OUTCOME_LEADS" : "OUTCOME_ENGAGEMENT",
      optimizationGoal: "CONVERSATIONS",
    };
  }
  switch (objective) {
    case "CONVERSIONS":
      return {
        metaObjective: "OUTCOME_SALES",
        optimizationGoal: opts?.pixelId ? "OFFSITE_CONVERSIONS" : "LINK_CLICKS",
      };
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
  const effectiveDestinationType: "WEBSITE" | "WHATSAPP" =
    input.destinationType === "WHATSAPP" || input.callToAction === "WHATSAPP_MESSAGE"
      ? "WHATSAPP"
      : "WEBSITE";
  const { metaObjective, optimizationGoal } = mapObjectiveToMeta(input.objective, {
    pixelId: input.pixelId,
    destinationType: effectiveDestinationType,
  });
  const effectiveStatus = input.status === "ACTIVE" ? "ACTIVE" : "PAUSED";
  const publisherPlatforms = input.placements.map((p) =>
    p === "INSTAGRAM" ? "instagram" : "facebook"
  );
  const specialCategories = (input.specialAdCategories ?? []).filter((c) => c !== "NONE");

  // 1. Campaign (with optional hard spend_cap for Prepaid Wallet protection)
  const campaignFields: Record<string, string> = {
    name: input.name,
    objective: metaObjective,
    status: effectiveStatus,
    special_ad_categories: JSON.stringify(specialCategories),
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
    if (input.targeting.genders && input.targeting.genders.length > 0) {
      targeting.genders = input.targeting.genders;
    }
    if (input.targeting.interests && input.targeting.interests.length > 0) {
      targeting.flexible_spec = [
        {
          interests: input.targeting.interests.map((it) => ({
            id: it.id,
            name: it.name,
          })),
        },
      ];
    }
    if (
      input.placements.includes("INSTAGRAM") &&
      input.targeting.instagramPositions &&
      input.targeting.instagramPositions.length > 0
    ) {
      targeting.instagram_positions = input.targeting.instagramPositions;
    }
    if (
      input.placements.includes("FACEBOOK") &&
      input.targeting.facebookPositions &&
      input.targeting.facebookPositions.length > 0
    ) {
      targeting.facebook_positions = input.targeting.facebookPositions;
    }

    const adSetFields: Record<string, string> = {
      name: `${input.name} — Ad Set`,
      campaign_id: campaign.id,
      billing_event: "IMPRESSIONS",
      optimization_goal: optimizationGoal,
      bid_strategy: "LOWEST_COST_WITHOUT_CAP",
      targeting: JSON.stringify(targeting),
      status: effectiveStatus,
    };

    if (
      input.budgetType === "LIFETIME" &&
      input.lifetimeBudgetCents &&
      input.lifetimeBudgetCents >= 100
    ) {
      adSetFields.lifetime_budget = String(Math.round(input.lifetimeBudgetCents));
      if (input.endTime) {
        adSetFields.end_time = input.endTime;
      }
    } else {
      adSetFields.daily_budget = String(Math.max(100, Math.round(input.dailyBudgetCents)));
      if (input.endTime) {
        adSetFields.end_time = input.endTime;
      }
    }
    if (input.startTime) {
      adSetFields.start_time = input.startTime;
    }
    if (effectiveDestinationType === "WHATSAPP") {
      adSetFields.destination_type = "WHATSAPP";
      adSetFields.promoted_object = JSON.stringify({ page_id: conn.pageId });
    } else if (input.objective === "CONVERSIONS" && input.pixelId) {
      adSetFields.promoted_object = JSON.stringify({
        pixel_id: input.pixelId,
        custom_event_type: input.customEventType || "PURCHASE",
      });
    }

    const adSet = await metaPostForm<{ id: string }>(
      `${base}/${conn.adAccountId}/adsets`,
      conn.accessToken,
      adSetFields
    );
    if (!adSet.id) {
      throw new Error("Meta did not return an ad set ID.");
    }

    // 3. Ad Creative
    const linkData: Record<string, unknown> = {
      link: input.destinationUrl,
      message: input.primaryText,
      name: input.headline,
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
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

export interface LiveMetaAdLaunchParams {
  userId: string;
  currency: string;
  locale: string;
  country: string;
  campaignId?: string | null;
  existingAdId?: string | null;
  name: string;
  objective: "CONVERSIONS" | "TRAFFIC" | "LEAD_GENERATION" | "BRAND_AWARENESS";
  billingMode: "OWN_ACCOUNT" | "PREPAID_WALLET";
  status: "ACTIVE" | "PAUSED";
  budgetType?: "DAILY" | "LIFETIME";
  dailyBudgetCents: number;
  lifetimeBudgetCents?: number;
  lifetimeCapCents?: number;
  startTime?: string | null;
  endTime?: string | null;
  specialAdCategories?: string[];
  pixelId?: string | null;
  customEventType?: string | null;
  placements?: Array<"INSTAGRAM" | "FACEBOOK">;
  headline: string;
  primaryText: string;
  description?: string | null;
  destinationUrl: string;
  destinationType?: "WEBSITE" | "WHATSAPP";
  callToAction?: string;
  mediaUrl?: string | null;
  targeting?: MetaAdCreateInput["targeting"];
}

export type LiveMetaAdLaunchResult =
  | {
      ok: true;
      ad: Awaited<ReturnType<typeof prisma.adCampaign.create>>;
      wallet?: Awaited<ReturnType<typeof getOrCreateWallet>>;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

export async function launchLiveMetaAdForUser(
  params: LiveMetaAdLaunchParams
): Promise<LiveMetaAdLaunchResult> {
  const headline = params.headline.trim();
  const primaryText = params.primaryText.trim();
  const destinationUrl = params.destinationUrl.trim();
  const callToAction = params.callToAction ?? "LEARN_MORE";
  const placements =
    params.placements && params.placements.length > 0
      ? params.placements
      : (["INSTAGRAM", "FACEBOOK"] as Array<"INSTAGRAM" | "FACEBOOK">);
  const defaultCountry = /^[A-Z]{2}$/i.test(params.country || "")
    ? params.country.toUpperCase()
    : "US";
  const targeting = params.targeting ?? {
    countries: [defaultCountry],
    ageMin: 18,
    ageMax: 65,
  };

  if (targeting.ageMin > targeting.ageMax) {
    return {
      ok: false,
      status: 400,
      error: "Minimum age cannot exceed maximum age.",
    };
  }
  if (!headline || !primaryText || !destinationUrl) {
    return {
      ok: false,
      status: 400,
      error:
        "Headline, primary ad text, and destination URL are required to launch a live Meta ad.",
    };
  }
  const isLifetimeBudget = params.budgetType === "LIFETIME";
  const lifetimeBudgetCents = Math.round(params.lifetimeBudgetCents ?? 0);
  const dailyBudgetCents = isLifetimeBudget ? 0 : Math.round(params.dailyBudgetCents);
  const effectiveBudgetFloor = isLifetimeBudget ? lifetimeBudgetCents : dailyBudgetCents;

  if (isLifetimeBudget) {
    if (lifetimeBudgetCents < 100) {
      return {
        ok: false,
        status: 400,
        error:
          "Lifetime budget must be at least 100 minor units (e.g. $1.00 or ₹1.00) to launch on Meta.",
      };
    }
    if (!params.endTime) {
      return {
        ok: false,
        status: 400,
        error: "An end date & time is required for Lifetime Budget campaigns on Meta.",
      };
    }
  } else if (dailyBudgetCents < 100) {
    return {
      ok: false,
      status: 400,
      error:
        "Daily budget must be at least 100 minor units (e.g. $1.00 or ₹1.00) to launch on Meta.",
    };
  }

  const parsedStartDate = params.startTime
    ? new Date(params.startTime)
    : params.status === "ACTIVE"
      ? new Date()
      : null;
  const parsedEndDate = params.endTime ? new Date(params.endTime) : null;

  const targetStatus: "ACTIVE" | "PAUSED" =
    params.status === "PAUSED" ? "PAUSED" : "ACTIVE";

  // Option 2: Customer's own Meta Ad Account
  if (params.billingMode === "OWN_ACCOUNT") {
    const conn = await getCustomerAdConnection(params.userId);
    if (!conn) {
      return {
        ok: false,
        status: 400,
        error:
          "Connect your own Meta Ad Account in Integrations first (via Facebook OAuth with Ads permission or manual META_MARKETING credentials).",
      };
    }
    if (!conn.pageId) {
      return {
        ok: false,
        status: 400,
        error:
          "Connect a Facebook Page before launching Instagram or Facebook ads.",
      };
    }

    let created;
    try {
      created = await createMetaAdStack(conn, {
        name: params.name,
        objective: params.objective,
        status: targetStatus,
        dailyBudgetCents,
        budgetType: params.budgetType ?? "DAILY",
        lifetimeBudgetCents: isLifetimeBudget ? lifetimeBudgetCents : undefined,
        startTime: params.startTime ?? null,
        endTime: params.endTime ?? null,
        specialAdCategories: params.specialAdCategories,
        placements,
        headline,
        primaryText,
        description: params.description ?? null,
        destinationUrl,
        destinationType: params.destinationType,
        callToAction,
        mediaUrl: params.mediaUrl ?? null,
        pixelId: params.pixelId ?? null,
        customEventType: params.customEventType ?? null,
        targeting,
      });
    } catch (err) {
      return {
        ok: false,
        status: 502,
        error:
          err instanceof Error
            ? err.message
            : "Meta Marketing API rejected this campaign.",
      };
    }

    const adPayload = {
      ...(params.campaignId ? { campaignId: params.campaignId } : {}),
      name: params.name,
      platform: "META_ADS",
      objective: params.objective,
      billingMode: "OWN_ACCOUNT",
      status: targetStatus,
      syncStatus: "LIVE",
      adAccountId: conn.adAccountId,
      metaCampaignId: created.metaCampaignId,
      metaAdSetId: created.metaAdSetId,
      metaCreativeId: created.metaCreativeId,
      metaAdId: created.metaAdId,
      pageId: conn.pageId,
      instagramActorId: conn.instagramActorId,
      placementsJson: JSON.stringify(placements),
      headline,
      primaryText,
      destinationUrl,
      callToAction,
      mediaUrl: params.mediaUrl ?? null,
      targetingJson: JSON.stringify(targeting),
      dailyBudgetCents,
      lastError: null,
      startDate: parsedStartDate,
      endDate: parsedEndDate,
      lastSyncedAt: new Date(),
    };

    const ad = params.existingAdId
      ? await prisma.adCampaign.update({
          where: { id: params.existingAdId },
          data: adPayload,
        })
      : await prisma.adCampaign.create({
          data: { userId: params.userId, ...adPayload },
        });

    return { ok: true, ad };
  }

  // Option 1: Prepaid Wallet running on platform master Meta Ad Account
  const master = getMasterAdConnection();
  if (!master) {
    return {
      ok: false,
      status: 503,
      error:
        "Prepaid Ads Wallet execution is not enabled yet on this server (META_MASTER_AD_ACCOUNT_ID / META_MASTER_ACCESS_TOKEN missing).",
    };
  }

  const fbIgRows = await prisma.integrationConnection.findMany({
    where: {
      userId: params.userId,
      provider: { in: ["FACEBOOK", "INSTAGRAM"] },
      status: "CONNECTED",
    },
    select: { provider: true, providerAccountId: true },
  });
  const fbPageId =
    fbIgRows.find((r) => r.provider === "FACEBOOK")?.providerAccountId || null;
  const igActorId =
    fbIgRows.find((r) => r.provider === "INSTAGRAM")?.providerAccountId || null;
  const effectivePageId = fbPageId || master.pageId;
  const effectiveIgActorId = igActorId || master.instagramActorId;

  if (!effectivePageId) {
    return {
      ok: false,
      status: 400,
      error:
        "Connect your Facebook Page in Integrations first to run ads on Instagram or Facebook.",
    };
  }

  const wallet = await getOrCreateWallet(params.userId, params.currency);
  const safetyBuffer = getWalletSafetyBufferCents(wallet.currency);
  const lifetimeCapCents = Math.round(params.lifetimeCapCents ?? 0);

  if (lifetimeCapCents < effectiveBudgetFloor) {
    return {
      ok: false,
      status: 400,
      error: isLifetimeBudget
        ? "Wallet lifetime spend cap must be greater than or equal to the lifetime budget."
        : "Wallet lifetime spend cap must be greater than or equal to the daily budget.",
    };
  }
  if (lifetimeCapCents <= safetyBuffer) {
    return {
      ok: false,
      status: 400,
      error: `Wallet lifetime cap must exceed the safety buffer (${formatCurrency(
        safetyBuffer,
        wallet.currency,
        params.locale
      )}).`,
    };
  }

  const feePercent = getPlatformFeePercent();
  const feeCents = computeFeeCents(lifetimeCapCents, feePercent);
  const reserveCents = lifetimeCapCents + feeCents;

  const reusedExisting = Boolean(params.existingAdId);
  const draftPayload = {
    ...(params.campaignId ? { campaignId: params.campaignId } : {}),
    name: params.name,
    platform: "META_ADS",
    objective: params.objective,
    billingMode: "PREPAID_WALLET",
    status: "DRAFT",
    syncStatus: "PENDING_RESERVE",
    adAccountId: master.adAccountId,
    pageId: effectivePageId,
    instagramActorId: effectiveIgActorId,
    placementsJson: JSON.stringify(placements),
    headline,
    primaryText,
    destinationUrl,
    callToAction,
    mediaUrl: params.mediaUrl ?? null,
    targetingJson: JSON.stringify(targeting),
    dailyBudgetCents,
    lifetimeCapCents,
    reservedCents: 0,
    startDate: parsedStartDate,
    endDate: parsedEndDate,
    lastError: null,
  };

  const draft = reusedExisting
    ? await prisma.adCampaign.update({
        where: { id: params.existingAdId! },
        data: draftPayload,
      })
    : await prisma.adCampaign.create({
        data: { userId: params.userId, ...draftPayload },
      });

  const formattedReserve = formatCurrency(
    reserveCents,
    wallet.currency,
    params.locale
  );
  const reserveRes = await reserveWalletFundsForAd({
    userId: params.userId,
    currency: wallet.currency,
    adCampaignId: draft.id,
    reserveCents,
    description: `Reserved ${formattedReserve} for "${params.name}"`,
  });

  if (!reserveRes.ok) {
    if (reusedExisting) {
      await prisma.adCampaign.update({
        where: { id: draft.id },
        data: {
          syncStatus: "ERROR",
          lastError: `Insufficient wallet balance (${formattedReserve} required).`,
        },
      });
    } else {
      await prisma.adCampaign.deleteMany({
        where: { id: draft.id, userId: params.userId },
      });
    }
    return {
      ok: false,
      status: 402,
      error: `Insufficient wallet balance. Required ${formattedReserve} (cap${
        feePercent > 0 ? ` + ${feePercent}% platform fee` : ""
      }). Add funds in your Ads Wallet first.`,
    };
  }

  let created;
  try {
    created = await createMetaAdStack(
      {
        ...master,
        pageId: effectivePageId,
        instagramActorId: effectiveIgActorId,
      },
      {
        name: params.name,
        objective: params.objective,
        status: targetStatus,
        dailyBudgetCents,
        budgetType: params.budgetType ?? "DAILY",
        lifetimeBudgetCents: isLifetimeBudget ? lifetimeBudgetCents : undefined,
        startTime: params.startTime ?? null,
        endTime: params.endTime ?? null,
        spendCapCents: lifetimeCapCents,
        specialAdCategories: params.specialAdCategories,
        placements,
        headline,
        primaryText,
        description: params.description ?? null,
        destinationUrl,
        destinationType: params.destinationType,
        callToAction,
        mediaUrl: params.mediaUrl ?? null,
        pixelId: params.pixelId ?? null,
        customEventType: params.customEventType ?? null,
        targeting,
      }
    );
  } catch (err) {
    await releaseWalletReserve({
      userId: params.userId,
      currency: wallet.currency,
      adCampaignId: draft.id,
      releaseCents: reserveCents,
      reason: `Refunded reserve after Meta launch failure for "${params.name}"`,
      idempotencyKey: `release:rollback:${draft.id}:${Date.now()}`,
    });
    const errMsg =
      err instanceof Error
        ? `${err.message} Reserved wallet funds were automatically refunded.`
        : "Meta Marketing API rejected this campaign. Reserved funds were refunded.";
    if (reusedExisting) {
      await prisma.adCampaign.update({
        where: { id: draft.id },
        data: { syncStatus: "ERROR", lastError: errMsg.slice(0, 280) },
      });
    } else {
      await prisma.adCampaign.deleteMany({
        where: { id: draft.id, userId: params.userId },
      });
    }
    return { ok: false, status: 502, error: errMsg };
  }

  const ad = await prisma.adCampaign.update({
    where: { id: draft.id },
    data: {
      status: targetStatus,
      syncStatus: "LIVE",
      reservedCents: reserveCents,
      metaCampaignId: created.metaCampaignId,
      metaAdSetId: created.metaAdSetId,
      metaCreativeId: created.metaCreativeId,
      metaAdId: created.metaAdId,
      startDate: parsedStartDate,
      endDate: parsedEndDate,
      lastError: null,
      lastSyncedAt: new Date(),
    },
  });

  return { ok: true, ad, wallet: reserveRes.wallet };
}
