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

export type MetaOAuthFlow = "social" | "whatsapp";

export interface MetaDiscoveredWhatsAppNumber {
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  displayLabel: string;
  accessToken: string;
}

export interface MetaSafeWhatsAppNumberView {
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  displayLabel: string;
}

function isLocalhostOrigin(urlStr: string): boolean {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

export function getMetaOAuthConfig(requestUrl?: string, headers?: Headers) {
  const appId = process.env.META_APP_ID?.trim() || "";
  const appSecret = process.env.META_APP_SECRET?.trim() || "";
  const loginConfigId = process.env.META_LOGIN_CONFIG_ID?.trim() || "";
  const solutionId = process.env.META_PARTNER_SOLUTION_ID?.trim() || "";
  const versionRaw = process.env.META_GRAPH_VERSION?.trim() || "v27.0";
  const version = /^v\d+\.\d+$/.test(versionRaw) ? versionRaw : "v27.0";

  let requestOrigin = "";
  if (headers) {
    const fwdHost = headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const fwdProto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const host = fwdHost || headers.get("host")?.trim() || "";
    if (host) {
      const proto = fwdProto || (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
      requestOrigin = `${proto}://${host}`.replace(/\/$/, "");
    }
  }
  if (!requestOrigin && requestUrl) {
    try {
      requestOrigin = new URL(requestUrl).origin.replace(/\/$/, "");
    } catch {
      requestOrigin = "";
    }
  }

  const configuredOrigin = process.env.APP_ORIGIN?.trim().replace(/\/$/, "") || "";
  // Prefer the actual request origin when APP_ORIGIN is missing or mismatches localhost vs remote,
  // so OAuth cookies and redirect_uri always stay on the same origin.
  let origin = configuredOrigin || requestOrigin;
  if (
    requestOrigin &&
    (!configuredOrigin ||
      isLocalhostOrigin(configuredOrigin) !== isLocalhostOrigin(requestOrigin) ||
      configuredOrigin !== requestOrigin)
  ) {
    origin = requestOrigin;
  }

  if (!appId || !appSecret || !origin) {
    return null;
  }

  return {
    appId,
    appSecret,
    loginConfigId: /^\d{1,32}$/.test(loginConfigId) ? loginConfigId : "",
    solutionId: /^\d{1,32}$/.test(solutionId) ? solutionId : "",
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

export function signMetaOAuthState(
  userId: string,
  flow: MetaOAuthFlow = "social"
): {
  state: string;
  cookieValue: string;
} {
  const nonce = crypto.randomBytes(24).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getStateSecret())
    .update(`meta-oauth:${flow}:${userId}:${nonce}`, "utf8")
    .digest("base64url");
  const token = `${flow}.${nonce}.${sig}`;
  return { state: token, cookieValue: token };
}

export function verifyMetaOAuthStateWithFlow(
  queryState: string | null,
  cookieState: string | undefined,
  userId: string
): { valid: boolean; flow: MetaOAuthFlow } {
  if (!queryState || !cookieState || queryState !== cookieState) {
    return { valid: false, flow: "social" };
  }
  const parts = queryState.split(".");
  let flow: MetaOAuthFlow = "social";
  let nonce = "";
  let sig = "";
  let hmacInput = "";

  if (parts.length === 3 && (parts[0] === "social" || parts[0] === "whatsapp")) {
    flow = parts[0];
    nonce = parts[1];
    sig = parts[2];
    hmacInput = `meta-oauth:${flow}:${userId}:${nonce}`;
  } else if (parts.length === 2) {
    // Backward compatibility for legacy 2-part social state tokens
    nonce = parts[0];
    sig = parts[1];
    hmacInput = `meta-oauth:${userId}:${nonce}`;
  } else {
    return { valid: false, flow: "social" };
  }

  if (!nonce || !sig) return { valid: false, flow: "social" };

  const expected = crypto
    .createHmac("sha256", getStateSecret())
    .update(hmacInput, "utf8")
    .digest("base64url");

  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(sig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, flow: "social" };
  }
  return { valid: true, flow };
}

export function verifyMetaOAuthState(
  queryState: string | null,
  cookieState: string | undefined,
  userId: string
): boolean {
  return verifyMetaOAuthStateWithFlow(queryState, cookieState, userId).valid;
}

export async function readMetaGraphError(
  response: Response,
  secretToRedact?: string
): Promise<string> {
  try {
    const json = (await response.json()) as {
      error?: {
        message?: unknown;
        error_user_msg?: unknown;
        code?: unknown;
        error_subcode?: unknown;
      };
    };
    const msg =
      (typeof json?.error?.error_user_msg === "string" && json.error.error_user_msg.trim()) ||
      (typeof json?.error?.message === "string" && json.error.message.trim()) ||
      "";
    const codes = [
      json?.error?.code !== undefined ? `code ${json.error.code}` : "",
      json?.error?.error_subcode !== undefined ? `subcode ${json.error.error_subcode}` : "",
    ]
      .filter(Boolean)
      .join(", ");
    const text = [codes, msg].filter(Boolean).join(": ");
    if (!text) return "";
    return (secretToRedact ? text.replaceAll(secretToRedact, "[redacted]") : text)
      .replace(/\s+/g, " ")
      .slice(0, 220);
  } catch {
    return "";
  }
}

export async function discoverWhatsAppNumbers(input: {
  graphBase: string;
  appId: string;
  appSecret: string;
  accessToken: string;
  preferredWabaId?: string;
  preferredPhoneNumberId?: string;
}): Promise<{ numbers: MetaDiscoveredWhatsAppNumber[]; errorDetail?: string }> {
  const {
    graphBase,
    appId,
    appSecret,
    accessToken,
    preferredWabaId,
    preferredPhoneNumberId,
  } = input;

  const wabaIds = new Set<string>();
  let lastErrorDetail = "";

  if (preferredWabaId && /^\d{1,32}$/.test(preferredWabaId)) {
    wabaIds.add(preferredWabaId);
  } else {
    // 1. Primary: inspect granular_scopes via /debug_token for exact granted WABA target_ids
    try {
      const debugUrl = new URL(`${graphBase}/debug_token`);
      debugUrl.searchParams.set("input_token", accessToken);
      const dbgRes = await fetch(debugUrl, {
        headers: { Authorization: `Bearer ${appId}|${appSecret}` },
        cache: "no-store",
        signal: AbortSignal.timeout(12_000),
      });
      if (dbgRes.ok) {
        const dbgBody = (await dbgRes.json().catch(() => ({}))) as {
          data?: {
            granular_scopes?: Array<{ scope?: string; target_ids?: string[] }>;
          };
        };
        for (const gs of dbgBody.data?.granular_scopes ?? []) {
          if (
            (gs.scope === "whatsapp_business_management" ||
              gs.scope === "whatsapp_business_messaging") &&
            Array.isArray(gs.target_ids)
          ) {
            for (const tid of gs.target_ids) {
              if (typeof tid === "string" && /^\d{1,32}$/.test(tid)) {
                wabaIds.add(tid);
              }
            }
          }
        }
      } else {
        lastErrorDetail = await readMetaGraphError(dbgRes, appSecret);
      }
    } catch {
      // Fall through to /me/businesses discovery
    }

    // 2. Fallback: query businesses -> owned/client WhatsApp Business Accounts
    if (wabaIds.size === 0) {
      try {
        const bizUrl = new URL(`${graphBase}/me/businesses`);
        bizUrl.searchParams.set(
          "fields",
          "id,name,owned_whatsapp_business_accounts{id,name},client_whatsapp_business_accounts{id,name}"
        );
        bizUrl.searchParams.set("limit", "50");
        const bizRes = await fetch(bizUrl, {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: "no-store",
          signal: AbortSignal.timeout(12_000),
        });
        if (bizRes.ok) {
          const bizBody = (await bizRes.json().catch(() => ({}))) as {
            data?: Array<{
              owned_whatsapp_business_accounts?: { data?: Array<{ id?: string }> };
              client_whatsapp_business_accounts?: { data?: Array<{ id?: string }> };
            }>;
          };
          for (const biz of bizBody.data ?? []) {
            for (const acc of biz.owned_whatsapp_business_accounts?.data ?? []) {
              if (acc.id && /^\d{1,32}$/.test(acc.id)) wabaIds.add(acc.id);
            }
            for (const acc of biz.client_whatsapp_business_accounts?.data ?? []) {
              if (acc.id && /^\d{1,32}$/.test(acc.id)) wabaIds.add(acc.id);
            }
          }
        } else if (!lastErrorDetail) {
          lastErrorDetail = await readMetaGraphError(bizRes, accessToken);
        }
      } catch {
        // Ignore fallback error and return empty result with detail
      }
    }
  }

  const numbers: MetaDiscoveredWhatsAppNumber[] = [];
  const seenPhoneIds = new Set<string>();

  for (const wabaId of [...wabaIds].slice(0, 10)) {
    const numUrl = new URL(`${graphBase}/${wabaId}/phone_numbers`);
    numUrl.searchParams.set("fields", "id,display_phone_number,verified_name");
    numUrl.searchParams.set("limit", "100");
    const seenCursors = new Set<string>();

    for (let guard = 0; guard < 5; guard += 1) {
      let res: Response;
      try {
        res = await fetch(numUrl, {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: "no-store",
          signal: AbortSignal.timeout(12_000),
        });
      } catch {
        break;
      }
      if (!res.ok) {
        if (!lastErrorDetail) {
          lastErrorDetail = await readMetaGraphError(res, accessToken);
        }
        break;
      }
      const page = (await res.json().catch(() => ({}))) as {
        data?: Array<{
          id?: string;
          display_phone_number?: string;
          verified_name?: string;
        }>;
        paging?: { next?: string; cursors?: { after?: string } };
      };
      for (const phone of page.data ?? []) {
        if (!phone.id || !/^\d{1,32}$/.test(phone.id) || seenPhoneIds.has(phone.id)) {
          continue;
        }
        seenPhoneIds.add(phone.id);
        const label =
          [phone.verified_name, phone.display_phone_number]
            .filter(Boolean)
            .join(" · ")
            .slice(0, 100) || `WhatsApp (${phone.id})`;
        numbers.push({
          wabaId,
          phoneNumberId: phone.id,
          displayPhoneNumber: phone.display_phone_number ?? null,
          verifiedName: phone.verified_name ?? null,
          displayLabel: label,
          accessToken,
        });
      }

      const after = page.paging?.cursors?.after;
      if (!page.paging?.next || typeof after !== "string" || seenCursors.has(after)) {
        break;
      }
      seenCursors.add(after);
      numUrl.searchParams.set("after", after);
    }
  }

  if (preferredPhoneNumberId) {
    const matched = numbers.filter((n) => n.phoneNumberId === preferredPhoneNumberId);
    if (matched.length > 0) return { numbers: matched };
  }

  return {
    numbers,
    ...(lastErrorDetail ? { errorDetail: lastErrorDetail } : {}),
  };
}

export function toSafeWhatsAppNumberView(
  num: MetaDiscoveredWhatsAppNumber
): MetaSafeWhatsAppNumberView {
  return {
    wabaId: num.wabaId,
    phoneNumberId: num.phoneNumberId,
    displayPhoneNumber: num.displayPhoneNumber,
    verifiedName: num.verifiedName,
    displayLabel: num.displayLabel,
  };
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
