import { NextRequest } from "next/server";
import { z } from "zod";
import { extractRequestMeta, withProtectedRoute, writeAuditLog } from "@/lib/auth";
import { encryptSecret, maskSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";

const id = z.string().regex(/^\d{1,32}$/);
const signup = z.object({
  code: z.string().min(1).max(8192),
  wabaId: id,
  phoneNumberId: id.optional(),
});

function configuration() {
  const publicConfig = z.object({
    appId: id,
    configId: id,
    solutionId: id.optional(),
    version: z.string().regex(/^v\d+\.\d+$/),
  }).safeParse({
    appId: process.env.META_APP_ID,
    configId: process.env.META_LOGIN_CONFIG_ID,
    solutionId: process.env.META_PARTNER_SOLUTION_ID?.trim() || undefined,
    version: process.env.META_GRAPH_VERSION || "v27.0",
  });
  return publicConfig.success && process.env.META_APP_SECRET?.trim()
    ? publicConfig.data
    : null;
}

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async () => {
    const config = configuration();
    return config
      ? apiOk(config)
      : apiError(
          "Set META_APP_ID, META_APP_SECRET, and META_LOGIN_CONFIG_ID in the server environment. META_PARTNER_SOLUTION_ID is optional for independent Tech Providers.",
          503
        );
  });
}

async function readMetaError(response: Response, secretToRedact?: string): Promise<string> {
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

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    if (!request.headers.get("content-type")?.startsWith("application/json")) {
      return apiError("Expected JSON.", 415);
    }
    const config = configuration();
    if (!config) {
      return apiError(
        "Meta signup configuration is incomplete. Set META_APP_ID, META_APP_SECRET, and META_LOGIN_CONFIG_ID on the server.",
        503
      );
    }
    const { code, wabaId, phoneNumberId: requestedPhoneNumberId } = signup.parse(await request.json());
    const graph = "https://graph.facebook.com/" + config.version;
    let token: string;
    let phoneNumberId = requestedPhoneNumberId;
    let displayLabel = "WhatsApp Cloud API";
    try {
      const exchange = await fetch(graph + "/oauth/access_token", {
        method: "POST",
        body: new URLSearchParams({ client_id: config.appId, client_secret: process.env.META_APP_SECRET!, code }),
        cache: "no-store", signal: AbortSignal.timeout(15000),
      });
      if (!exchange.ok) {
        const detail = await readMetaError(exchange, process.env.META_APP_SECRET);
        return apiError(
          `Meta declined the signup code${detail ? ` (${detail})` : ""}. Restart Facebook signup.`,
          400
        );
      }
      const result = await exchange.json();
      if (typeof result.access_token !== "string" || !result.access_token) {
        return apiError("Meta did not return an access token.", 502);
      }
      token = result.access_token;
      const numbers = new URL(graph + "/" + wabaId + "/phone_numbers");
      numbers.searchParams.set("fields", "id,display_phone_number,verified_name");
      numbers.searchParams.set("limit", "100");
      const seen = new Set<string>();
      for (;;) {
        const response = await fetch(numbers, {
          headers: { Authorization: "Bearer " + token }, cache: "no-store", signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) {
          const detail = await readMetaError(response, token);
          return apiError(
            `Meta could not verify access to this WhatsApp account${detail ? ` (${detail})` : ""}.`,
            400
          );
        }
        const page = await response.json();
        if (Array.isArray(page.data)) {
          const candidates = page.data as Array<{ id: string; display_phone_number?: string; verified_name?: string }>;
          const selected = phoneNumberId
            ? candidates.find((phone) => phone.id === phoneNumberId)
            : candidates.length === 1 ? candidates[0] : undefined;
          if (selected) {
            phoneNumberId = selected.id;
            const phoneLabel = [selected.verified_name, selected.display_phone_number]
              .filter(Boolean)
              .join(" · ");
            if (phoneLabel) displayLabel = phoneLabel.slice(0, 100);
            break;
          }
          if (!phoneNumberId && candidates.length > 1) {
            return apiError("Select a WhatsApp phone number in Meta signup and try again.", 400);
          }
        }
        const after = page.paging?.cursors?.after;
        if (!page.paging?.next || typeof after !== "string" || seen.has(after)) {
          return apiError("The selected phone number could not be verified for this WhatsApp account.", 400);
        }
        seen.add(after);
        numbers.searchParams.set("after", after);
      }
      if (!phoneNumberId) return apiError("The WhatsApp phone number could not be resolved.", 400);

      const subscribe = await fetch(graph + "/" + wabaId + "/subscribed_apps", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      if (!subscribe.ok) {
        const detail = await readMetaError(subscribe, token);
        return apiError(
          `Meta could not subscribe this WhatsApp account to webhooks${detail ? ` (${detail})` : ""}. Check the app’s webhook setup and permissions, then retry.`,
          502
        );
      }
    } catch {
      return apiError("Unable to reach Meta. Restart signup and try again.", 502);
    }
    const provider = "WHATSAPP_CLOUD";
    const claimedByOther = await prisma.integrationConnection.findFirst({
      where: {
        provider,
        providerAccountId: phoneNumberId,
        NOT: { userId: user.id },
      },
      select: { id: true },
    });
    if (claimedByOther) {
      return apiError(
        "This WhatsApp phone number is already connected to another workspace.",
        409
      );
    }
    const data = {
      providerAccountId: phoneNumberId,
      encryptedConfig: encryptSecret(JSON.stringify({ apiKey: token, accountId: phoneNumberId, wabaId, solutionId: config.solutionId })),
      configPreview: maskSecret(token), lastSyncedAt: new Date(), status: "CONNECTED",
    };
    try {
      await prisma.integrationConnection.upsert({
        where: { userId_provider: { userId: user.id, provider } },
        update: { ...data, displayName: displayLabel },
        create: { userId: user.id, provider, displayName: displayLabel, ...data },
      });
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "P2002"
      ) {
        return apiError(
          "This WhatsApp phone number is already connected to another workspace.",
          409
        );
      }
      throw error;
    }
    await writeAuditLog({ userId: user.id, actorEmail: user.email, action: "INTEGRATION_CONNECTED",
      entityType: "IntegrationConnection", entityId: provider, ...extractRequestMeta(request) });
    return apiOk({ connected: true });
  });
}
