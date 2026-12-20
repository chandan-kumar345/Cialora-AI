import crypto from "node:crypto";

export const META_OAUTH_STATE_COOKIE = "cielora_meta_oauth_state";
export const META_OAUTH_SESSION_TTL_MS = 15 * 60 * 1000;
export const META_OAUTH_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "instagram_basic",
  "instagram_content_publish",
].join(",");

export const META_ADS_OAUTH_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "instagram_basic",
  "instagram_content_publish",
  "ads_management",
  "ads_read",
].join(",");

export interface MetaDiscoveredAdAccount {
  id: string; // normalized act_123456
  accountId: string; // numeric 123456
  name: string;
  currency: string;
  accountStatus: number;
  amountSpent: string | null;
  spendCap: string | null;
  accessToken: string;
}

export interface MetaSafeAdAccountView {
  id: string;
  accountId: string;
  name: string;
  currency: string;
  accountStatus: number;
  amountSpent: string | null;
  spendCap: string | null;
}

export interface MetaDiscoveredInstagram {
  id: string;
  username: string | null;
  name: string | null;
  profilePictureUrl: string | null;
}

export interface MetaDiscoveredPage {
  id: string;
  name: string;
  category: string | null;
  accessToken: string;
  instagram: MetaDiscoveredInstagram | null;
}

export interface MetaSafePageView {
  id: string;
  name: string;
  category: string | null;
  instagram: MetaDiscoveredInstagram | null;
}

export function getMetaOAuthConfig(requestUrl?: string) {
  const appId = process.env.META_APP_ID?.trim() || "";
  const appSecret = process.env.META_APP_SECRET?.trim() || "";
  const versionRaw = process.env.META_GRAPH_VERSION?.trim() || "v27.0";
  const version = /^v\d+\.\d+$/.test(versionRaw) ? versionRaw : "v27.0";

  let origin = process.env.APP_ORIGIN?.trim().replace(/\/$/, "") || "";
  if (!origin && requestUrl) {
    try {
      origin = new URL(requestUrl).origin;
    } catch {
      origin = "";
    }
  }

  if (!appId || !appSecret || !origin) {
    return null;
  }

  return {
    appId,
    appSecret,
    version,
    origin,
    redirectUri: `${origin}/api/integrations/meta/oauth/callback`,
    graphBase: `https://graph.facebook.com/${version}`,
  };
}

function getStateSecret(): string {
  return (
    process.env.ENCRYPTION_SECRET?.trim() ||
    process.env.META_APP_SECRET?.trim() ||
    "cielora-dev-meta-state-fallback"
  );
}

export function signMetaOAuthState(userId: string): {
  state: string;
  cookieValue: string;
} {
  const nonce = crypto.randomBytes(24).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getStateSecret())
    .update(`meta-oauth:${userId}:${nonce}`, "utf8")
    .digest("base64url");
  const token = `${nonce}.${sig}`;
  return { state: token, cookieValue: token };
}

export function verifyMetaOAuthState(
  queryState: string | null,
  cookieState: string | undefined,
  userId: string
): boolean {
  if (!queryState || !cookieState || queryState !== cookieState) {
    return false;
  }
  const parts = queryState.split(".");
  if (parts.length !== 2) return false;
  const [nonce, sig] = parts;
  if (!nonce || !sig) return false;

  const expected = crypto
    .createHmac("sha256", getStateSecret())
    .update(`meta-oauth:${userId}:${nonce}`, "utf8")
    .digest("base64url");

  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(sig, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function toSafePageView(page: MetaDiscoveredPage): MetaSafePageView {
  return {
    id: page.id,
    name: page.name,
    category: page.category,
    instagram: page.instagram,
  };
}

export function toSafeAdAccountView(
  account: MetaDiscoveredAdAccount
): MetaSafeAdAccountView {
  return {
    id: account.id,
    accountId: account.accountId,
    name: account.name,
    currency: account.currency,
    accountStatus: account.accountStatus,
    amountSpent: account.amountSpent,
    spendCap: account.spendCap,
  };
}
