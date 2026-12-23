import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute, writeAuditLog } from "@/lib/auth";
import { validateWhatsAppMediaUrl } from "@/lib/bulk-messaging";
import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { discoverWhatsAppNumbers, readMetaGraphError } from "@/lib/meta-oauth";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";

const createTemplateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .transform((v) =>
      v
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 60)
    )
    .refine((v) => /^[a-z0-9_]{2,60}$/.test(v), {
      message: "Template name must contain letters or numbers.",
    }),
  language: z.string().trim().min(2).max(15).default("en_US"),
  category: z.enum(["MARKETING", "UTILITY"]),
  bodyText: z.string().trim().min(4).max(1024),
  footerText: z.string().trim().max(60).optional().nullable(),
  headerImageUrl: z.string().trim().max(1000).optional().nullable(),
  sampleValues: z.array(z.string().trim().min(1).max(120)).max(10).optional().default([]),
  links: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(25),
        url: z.string().trim().max(1000),
      })
    )
    .max(2)
    .optional()
    .default([]),
});

function getGraphVersion(): string {
  const raw = process.env.META_GRAPH_VERSION?.trim() || "v27.0";
  return /^v\d+\.\d+$/.test(raw) ? raw : "v27.0";
}

async function resolveWhatsAppCloudAuth(userId: string): Promise<{
  accessToken: string;
  phoneNumberId: string | null;
  wabaId: string | null;
  graphBase: string;
} | null> {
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
  const graphBase = `https://graph.facebook.com/${getGraphVersion()}`;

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

async function uploadTemplateHeaderHandle(input: {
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
      return { ok: false, error: `Meta upload session failed: ${detail || `HTTP ${sessionRes.status}`}` };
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
      return { ok: false, error: `Meta header upload failed: ${detail || `HTTP ${uploadRes.status}`}` };
    }
    return { ok: true, handle: uploadJson.h };
  } catch {
    return { ok: false, error: "Could not upload template header image to Meta." };
  }
}

export interface MetaTemplateSummary {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  bodyText: string;
  footerText: string | null;
  hasImageHeader: boolean;
  variableCount: number;
  buttons: Array<{ type: string; text: string; url?: string }>;
}

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const auth = await resolveWhatsAppCloudAuth(user.id);
    if (!auth) {
      return apiOk({ connected: false, wabaId: null, templates: [] });
    }
    if (!auth.wabaId) {
      return apiOk({
        connected: true,
        wabaId: null,
        templates: [],
        error: "WABA ID is missing. Click Set PIN & Subscribe under Integrations to detect your WABA ID.",
      });
    }

    try {
      const res = await fetch(
        `${auth.graphBase}/${encodeURIComponent(auth.wabaId)}/message_templates?fields=id,name,language,category,status,components&limit=100`,
        {
          headers: { Authorization: `Bearer ${auth.accessToken}` },
          cache: "no-store",
          signal: AbortSignal.timeout(15_000),
        }
      );
      if (!res.ok) {
        const detail = await readMetaGraphError(res, auth.accessToken);
        return apiOk({
          connected: true,
          wabaId: auth.wabaId,
          templates: [],
          error: detail || `Meta returned HTTP ${res.status}`,
        });
      }

      const json = (await res.json().catch(() => ({}))) as {
        data?: Array<{
          id?: string;
          name?: string;
          language?: string;
          category?: string;
          status?: string;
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
        return {
          id: String(tpl.id || tpl.name || ""),
          name: String(tpl.name || ""),
          language: String(tpl.language || "en_US"),
          category: String(tpl.category || "MARKETING"),
          status: String(tpl.status || "PENDING"),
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

      return apiOk({
        connected: true,
        wabaId: auth.wabaId,
        templates,
      });
    } catch {
      return apiOk({
        connected: true,
        wabaId: auth.wabaId,
        templates: [],
        error: "Could not reach Meta Graph API to fetch templates.",
      });
    }
  });
}

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const auth = await resolveWhatsAppCloudAuth(user.id);
    if (!auth) {
      return apiError("Connect WhatsApp Cloud API first under Integrations.", 409);
    }
    if (!auth.wabaId) {
      return apiError("WABA ID is missing. Click Set PIN & Subscribe under Integrations first.", 409);
    }

    const data = createTemplateSchema.parse(await request.json());

    const components: Array<Record<string, unknown>> = [];

    if (data.headerImageUrl) {
      const safeUrl = validateWhatsAppMediaUrl(data.headerImageUrl);
      if (!safeUrl) {
        return apiError("Header image URL must be a valid public HTTPS URL.", 400);
      }
      const handleRes = await uploadTemplateHeaderHandle({
        graphBase: auth.graphBase,
        accessToken: auth.accessToken,
        imageUrl: safeUrl,
      });
      if (!handleRes.ok) {
        return apiError(handleRes.error, 400);
      }
      components.push({
        type: "HEADER",
        format: "IMAGE",
        example: { header_handle: [handleRes.handle] },
      });
    }

    const varMatches = data.bodyText.match(/\{\{\d+\}\}/g) || [];
    const varNums = Array.from(
      new Set(varMatches.map((m) => Number(m.replace(/\D/g, ""))).filter((n) => n > 0))
    ).sort((a, b) => a - b);

    const bodyComp: Record<string, unknown> = {
      type: "BODY",
      text: data.bodyText,
    };
    if (varNums.length > 0) {
      bodyComp.example = {
        body_text: [
          varNums.map((n, idx) => data.sampleValues[idx] || `Sample${n}`),
        ],
      };
    }
    components.push(bodyComp);

    if (data.footerText?.trim()) {
      components.push({
        type: "FOOTER",
        text: data.footerText.trim(),
      });
    }

    const validButtons: Array<Record<string, string>> = [];
    for (const link of data.links) {
      const safeUrl = validateWhatsAppMediaUrl(link.url);
      if (!safeUrl) {
        return apiError(`Link "${link.label}" must be a valid HTTPS URL.`, 400);
      }
      validButtons.push({
        type: "URL",
        text: link.label.slice(0, 25),
        url: safeUrl,
      });
    }
    if (validButtons.length > 0) {
      components.push({
        type: "BUTTONS",
        buttons: validButtons,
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
            name: data.name,
            language: data.language,
            category: data.category,
            components,
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(15_000),
        }
      );

      if (!res.ok) {
        const detail = await readMetaGraphError(res, auth.accessToken);
        return apiError(
          detail || `Meta rejected template creation (HTTP ${res.status}).`,
          400
        );
      }

      const json = (await res.json().catch(() => ({}))) as {
        id?: string;
        status?: string;
        category?: string;
      };

      await writeAuditLog({
        userId: user.id,
        actorEmail: user.email,
        action: "WHATSAPP_TEMPLATE_CREATED",
        entityType: "WhatsAppTemplate",
        entityId: String(json.id || data.name),
        metadata: {
          name: data.name,
          category: data.category,
          status: json.status || "PENDING",
          hasImageHeader: Boolean(data.headerImageUrl),
          buttonCount: validButtons.length,
        },
      });

      return apiOk(
        {
          template: {
            id: String(json.id || data.name),
            name: data.name,
            language: data.language,
            category: json.category || data.category,
            status: json.status || "PENDING",
            bodyText: data.bodyText,
            footerText: data.footerText || null,
            hasImageHeader: Boolean(data.headerImageUrl),
            variableCount: varNums.length,
            buttons: validButtons.map((b) => ({
              type: b.type,
              text: b.text,
              url: b.url,
            })),
          },
        },
        201
      );
    } catch {
      return apiError("Could not reach Meta Graph API to create template.", 502);
    }
  });
}
