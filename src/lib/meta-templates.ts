import { validateWhatsAppMediaUrl } from "@/lib/bulk-messaging";
import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { discoverWhatsAppNumbers, readMetaGraphError } from "@/lib/meta-oauth";

export interface WhatsAppCloudAuth {
  accessToken: string;
  phoneNumberId: string | null;
  wabaId: string | null;
  graphBase: string;
}

export interface MetaTemplateSummary {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  rejectedReason: string | null;
  bodyText: string;
  footerText: string | null;
  hasImageHeader: boolean;
  variableCount: number;
  buttons: Array<{ type: string; text: string; url?: string }>;
}

export function getMetaGraphVersion(): string {
  const raw = process.env.META_GRAPH_VERSION?.trim() || "v27.0";
  return /^v\d+\.\d+$/.test(raw) ? raw : "v27.0";
}

export function slugifyMetaTemplateName(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  if (cleaned.length >= 2) return cleaned;
  return `campaign_${Date.now().toString(36)}`.slice(0, 60);
}

/**
 * Converts friendly merge tags (like {{first_name}}, {{company}}) into Meta positional
 * placeholders ({{1}}, {{2}}, ...), returning both the converted body and sample values
 * plus the ordered list of source tags so sending can map real CRM fields automatically.
 */
export function convertCopyToMetaTemplateBody(rawBody: string): {
  bodyText: string;
  varTokens: string[];
  sampleValues: string[];
} {
  const cleaned = rawBody.trim().slice(0, 1024);
  const sampleMap: Record<string, string> = {
    first_name: "Aarav",
    name: "Aarav Mehta",
    company: "Cielora Studio",
    phone: "+919876543210",
    email: "aarav@example.com",
  };

  // If the text already uses positional {{1}} placeholders, keep them intact
  const existingPositional = cleaned.match(/\{\{\d+\}\}/g) || [];
  if (existingPositional.length > 0 && !/\{\{\s*[a-z_]+\s*\}\}/i.test(cleaned)) {
    const nums = Array.from(
      new Set(existingPositional.map((m) => Number(m.replace(/\D/g, ""))).filter((n) => n > 0))
    ).sort((a, b) => a - b);
    return {
      bodyText: cleaned,
      varTokens: nums.map((n) => `{{${n}}}`),
      sampleValues: nums.map((n) => (n === 1 ? "Aarav" : `Sample${n}`)),
    };
  }

  const varTokens: string[] = [];
  const sampleValues: string[] = [];
  const tokenIndex = new Map<string, number>();

  const bodyText = cleaned.replace(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g, (_m, keyRaw: string) => {
    const key = keyRaw.toLowerCase();
    const existing = tokenIndex.get(key);
    if (existing) return `{{${existing}}}`;
    const nextIdx = varTokens.length + 1;
    tokenIndex.set(key, nextIdx);
    varTokens.push(`{{${key}}}`);
    sampleValues.push(sampleMap[key] || `Sample${nextIdx}`);
    return `{{${nextIdx}}}`;
  });

  // Ensure Meta doesn't reject templates that start or end directly with a variable
  let safeBody = bodyText;
  if (/^\{\{\d+\}\}/.test(safeBody)) {
    safeBody = `Hi ${safeBody}`;
  }
  if (/\{\{\d+\}\}$/.test(safeBody)) {
    safeBody = `${safeBody}.`;
  }

  return { bodyText: safeBody.slice(0, 1024), varTokens, sampleValues };
}

export async function resolveWhatsAppCloudAuth(
  userId: string
): Promise<WhatsAppCloudAuth | null> {
  const conn = await prisma.integrationConnection.findUnique({
    where: { userId_provider: { userId, provider: "WHATSAPP_CLOUD" } },
    select: { status: true, providerAccountId: true, encryptedConfig: true },
  });
  if (!conn || conn.status !== "CONNECTED" || !conn.encryptedConfig) return null;

  let cfg: { apiKey?: string; accessToken?: string; accountId?: string; wabaId?: string } = {};
  try {
    cfg = JSON.parse(decryptSecret(conn.encryptedConfig)) as typeof cfg;
  } catch {
    return null;
  }
  const accessToken = (cfg.apiKey || cfg.accessToken || "").trim();
  if (!accessToken) return null;
  const phoneNumberId = (conn.providerAccountId || cfg.accountId || "").trim() || null;
  let wabaId = (typeof cfg.wabaId === "string" ? cfg.wabaId : "").trim() || null;
  const graphBase = `https://graph.facebook.com/${getMetaGraphVersion()}`;

  if (!wabaId) {
    const appId = process.env.META_APP_ID?.trim() || "";
    const appSecret = process.env.META_APP_SECRET?.trim() || "";
    if (appId && appSecret) {
      const discovered = await discoverWhatsAppNumbers({
        graphBase,
        appId,
        appSecret,
        accessToken,
        preferredPhoneNumberId: phoneNumberId || undefined,
      }).catch(() => ({ numbers: [] }));
      const matched =
        discovered.numbers.find((n) => n.phoneNumberId === phoneNumberId) ||
        discovered.numbers[0];
      if (matched?.wabaId) wabaId = matched.wabaId;
    }
  }

  return { accessToken, phoneNumberId, wabaId, graphBase };
}

export async function uploadTemplateHeaderHandle(input: {
  graphBase: string;
  accessToken: string;
  imageUrl: string;
}): Promise<{ ok: true; handle: string } | { ok: false; error: string }> {
  const appId = process.env.META_APP_ID?.trim();
  if (!appId) {
    return {
      ok: false,
      error: "META_APP_ID is missing on the server — cannot upload image header handle to Meta.",
    };
  }
  try {
    const imgRes = await fetch(input.imageUrl, { signal: AbortSignal.timeout(12_000) });
    if (!imgRes.ok) {
      return { ok: false, error: `Could not download header image (HTTP ${imgRes.status}).` };
    }
    const contentType = imgRes.headers.get("content-type")?.split(";")[0]?.trim() || "image/jpeg";
    if (!/^image\/(jpeg|jpg|png)$/i.test(contentType)) {
      return {
        ok: false,
        error: "Meta template image headers require JPEG or PNG images.",
      };
    }
    const bytes = await imgRes.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > 5 * 1024 * 1024) {
      return { ok: false, error: "Header image must be under 5 MB." };
    }

    const sessionRes = await fetch(
      `${input.graphBase}/${encodeURIComponent(appId)}/uploads?file_length=${bytes.byteLength}&file_type=${encodeURIComponent(contentType)}`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${input.accessToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(12_000),
      }
    );
    const sessionJson = (await sessionRes.json().catch(() => ({}))) as { id?: string };
    if (!sessionRes.ok || !sessionJson.id) {
      const detail = await readMetaGraphError(sessionRes, input.accessToken);
      return {
        ok: false,
        error: `Meta upload session failed: ${detail || `HTTP ${sessionRes.status}`}`,
      };
    }

    const uploadRes = await fetch(`${input.graphBase}/${sessionJson.id}`, {
      method: "POST",
      headers: {
        Authorization: `OAuth ${input.accessToken}`,
        file_offset: "0",
      },
      body: bytes,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const uploadJson = (await uploadRes.json().catch(() => ({}))) as { h?: string };
    if (!uploadRes.ok || !uploadJson.h) {
      const detail = await readMetaGraphError(uploadRes, input.accessToken);
      return {
        ok: false,
        error: `Meta header upload failed: ${detail || `HTTP ${uploadRes.status}`}`,
      };
    }
    return { ok: true, handle: uploadJson.h };
  } catch {
    return { ok: false, error: "Could not upload template header image to Meta." };
  }
}

export async function fetchMetaMessageTemplates(
  auth: WhatsAppCloudAuth,
  nameFilter?: string
): Promise<
  | { ok: true; templates: MetaTemplateSummary[] }
  | { ok: false; error: string }
> {
  if (!auth.wabaId) {
    return {
      ok: false,
      error: "WABA ID is missing. Click Set PIN & Subscribe under Integrations to detect your WABA ID.",
    };
  }
  const qs = new URLSearchParams({
    fields: "id,name,language,category,status,rejected_reason,components",
    limit: "100",
  });
  if (nameFilter?.trim()) {
    qs.set("name", nameFilter.trim());
  }

  try {
    const res = await fetch(
      `${auth.graphBase}/${encodeURIComponent(auth.wabaId)}/message_templates?${qs.toString()}`,
      {
        headers: { Authorization: `Bearer ${auth.accessToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }
    );
    if (!res.ok) {
      const detail = await readMetaGraphError(res, auth.accessToken);
      return { ok: false, error: detail || `Meta returned HTTP ${res.status}` };
    }

    const json = (await res.json().catch(() => ({}))) as {
      data?: Array<{
        id?: string;
        name?: string;
        language?: string;
        category?: string;
        status?: string;
        rejected_reason?: string;
        components?: Array<{
          type?: string;
          format?: string;
          text?: string;
          buttons?: Array<{ type?: string; text?: string; url?: string }>;
        }>;
      }>;
    };

    const templates: MetaTemplateSummary[] = (json.data || []).map((tpl) => {
      const comps = tpl.components || [];
      const header = comps.find((c) => c.type === "HEADER");
      const body = comps.find((c) => c.type === "BODY");
      const footer = comps.find((c) => c.type === "FOOTER");
      const btns = comps.find((c) => c.type === "BUTTONS");
      const bodyText = body?.text || "";
      const matches = bodyText.match(/\{\{\d+\}\}/g) || [];
      const uniqueNums = new Set(matches.map((m) => m.replace(/\D/g, "")));
      const reason =
        typeof tpl.rejected_reason === "string" &&
        tpl.rejected_reason.trim() &&
        tpl.rejected_reason.toUpperCase() !== "NONE"
          ? tpl.rejected_reason.trim()
          : null;
      return {
        id: String(tpl.id || tpl.name || ""),
        name: String(tpl.name || ""),
        language: String(tpl.language || "en_US"),
        category: String(tpl.category || "MARKETING").toUpperCase(),
        status: String(tpl.status || "PENDING").toUpperCase(),
        rejectedReason: reason,
        bodyText,
        footerText: footer?.text || null,
        hasImageHeader: header?.format === "IMAGE",
        variableCount: uniqueNums.size,
        buttons: (btns?.buttons || []).map((b) => ({
          type: String(b.type || ""),
          text: String(b.text || ""),
          ...(b.url ? { url: String(b.url) } : {}),
        })),
      };
    });

    return { ok: true, templates };
  } catch {
    return { ok: false, error: "Could not reach Meta Graph API to fetch templates." };
  }
}

export async function submitMetaMessageTemplate(
  auth: WhatsAppCloudAuth,
  input: {
    name: string;
    language: string;
    category: "MARKETING" | "UTILITY";
    bodyText: string;
    footerText?: string | null;
    headerImageUrl?: string | null;
    sampleValues?: string[];
    buttons?: Array<
      | { type: "VISIT_WEBSITE"; label: string; url: string }
      | { type: "CALL_PHONE"; label: string; url: string }
      | { type: "QUICK_REPLY"; label: string }
    >;
  }
): Promise<
  | { ok: true; template: MetaTemplateSummary }
  | { ok: false; error: string; status?: number }
> {
  if (!auth.wabaId) {
    return {
      ok: false,
      status: 409,
      error: "WABA ID is missing. Click Set PIN & Subscribe under Integrations first.",
    };
  }

  const components: Array<Record<string, unknown>> = [];

  if (input.headerImageUrl) {
    const safeUrl = validateWhatsAppMediaUrl(input.headerImageUrl);
    if (!safeUrl) {
      return {
        ok: false,
        status: 400,
        error: "Header image URL must be a valid public HTTPS URL.",
      };
    }
    const handleRes = await uploadTemplateHeaderHandle({
      graphBase: auth.graphBase,
      accessToken: auth.accessToken,
      imageUrl: safeUrl,
    });
    if (!handleRes.ok) {
      return { ok: false, status: 400, error: handleRes.error };
    }
    components.push({
      type: "HEADER",
      format: "IMAGE",
      example: { header_handle: [handleRes.handle] },
    });
  }

  const varMatches = input.bodyText.match(/\{\{\d+\}\}/g) || [];
  const varNums = Array.from(
    new Set(varMatches.map((m) => Number(m.replace(/\D/g, ""))).filter((n) => n > 0))
  ).sort((a, b) => a - b);

  const bodyComp: Record<string, unknown> = {
    type: "BODY",
    text: input.bodyText,
  };
  if (varNums.length > 0) {
    bodyComp.example = {
      body_text: [
        varNums.map((n, idx) => input.sampleValues?.[idx] || `Sample${n}`),
      ],
    };
  }
  components.push(bodyComp);

  if (input.footerText?.trim()) {
    components.push({
      type: "FOOTER",
      text: input.footerText.trim().slice(0, 60),
    });
  }

  const metaButtons: Array<Record<string, string>> = [];
  for (const btn of input.buttons ?? []) {
    if (btn.type === "VISIT_WEBSITE") {
      const safeUrl = validateWhatsAppMediaUrl(btn.url);
      if (!safeUrl) {
        return {
          ok: false,
          status: 400,
          error: `Website button "${btn.label}" must use a valid HTTPS URL.`,
        };
      }
      metaButtons.push({
        type: "URL",
        text: btn.label.slice(0, 25),
        url: safeUrl,
      });
    } else if (btn.type === "CALL_PHONE") {
      const cleanedPhone = btn.url.replace(/[\s()-]/g, "");
      if (!/^\+?[1-9]\d{6,14}$/.test(cleanedPhone)) {
        return {
          ok: false,
          status: 400,
          error: `Call button "${btn.label}" needs a valid E.164 phone number (e.g. +919876543210).`,
        };
      }
      metaButtons.push({
        type: "PHONE_NUMBER",
        text: btn.label.slice(0, 25),
        phone_number: cleanedPhone.startsWith("+") ? cleanedPhone : `+${cleanedPhone}`,
      });
    } else if (btn.type === "QUICK_REPLY") {
      metaButtons.push({
        type: "QUICK_REPLY",
        text: btn.label.slice(0, 25),
      });
    }
  }
  if (metaButtons.length > 0) {
    components.push({
      type: "BUTTONS",
      buttons: metaButtons.slice(0, 3),
    });
  }

  try {
    const res = await fetch(
      `${auth.graphBase}/${encodeURIComponent(auth.wabaId)}/message_templates`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${auth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: input.name,
          language: input.language,
          category: input.category,
          components,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }
    );

    if (!res.ok) {
      const detail = await readMetaGraphError(res, auth.accessToken);
      return {
        ok: false,
        status: 400,
        error: detail || `Meta rejected template submission (HTTP ${res.status}).`,
      };
    }

    const json = (await res.json().catch(() => ({}))) as {
      id?: string;
      status?: string;
      category?: string;
      rejected_reason?: string;
    };

    const status = String(json.status || "PENDING").toUpperCase();
    const rejectedReason =
      typeof json.rejected_reason === "string" &&
      json.rejected_reason.trim() &&
      json.rejected_reason.toUpperCase() !== "NONE"
        ? json.rejected_reason.trim()
        : null;

    return {
      ok: true,
      template: {
        id: String(json.id || input.name),
        name: input.name,
        language: input.language,
        category: String(json.category || input.category).toUpperCase(),
        status,
        rejectedReason,
        bodyText: input.bodyText,
        footerText: input.footerText || null,
        hasImageHeader: Boolean(input.headerImageUrl),
        variableCount: varNums.length,
        buttons: metaButtons.map((b) => ({
          type: b.type,
          text: b.text,
          ...(b.url ? { url: b.url } : {}),
        })),
      },
    };
  } catch {
    return {
      ok: false,
      status: 502,
      error: "Could not reach Meta Graph API to submit template.",
    };
  }
}
