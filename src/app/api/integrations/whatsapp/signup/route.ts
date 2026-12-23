import { NextRequest } from "next/server";
import { z } from "zod";
import { extractRequestMeta, withProtectedRoute, writeAuditLog } from "@/lib/auth";
import { encryptSecret, maskSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import {
  META_OAUTH_SESSION_TTL_MS,
  discoverWhatsAppNumbers,
  readMetaGraphError,
} from "@/lib/meta-oauth";
import { apiError, apiOk } from "@/lib/security";

const id = z.string().regex(/^\d{1,32}$/);
const signup = z.object({
  code: z.string().min(1).max(8192),
  wabaId: id.optional(),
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
    const {
      code,
      wabaId: requestedWabaId,
      phoneNumberId: requestedPhoneNumberId,
    } = signup.parse(await request.json());
    const graph = "https://graph.facebook.com/" + config.version;
    let token: string;
    let wabaId = requestedWabaId || "";
    let phoneNumberId = requestedPhoneNumberId;
    let displayLabel = "WhatsApp Cloud API";
    try {
      const exchange = await fetch(graph + "/oauth/access_token", {
        method: "POST",
        body: new URLSearchParams({
          client_id: config.appId,
          client_secret: process.env.META_APP_SECRET!,
          code,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      if (!exchange.ok) {
        const detail = await readMetaGraphError(exchange, process.env.META_APP_SECRET);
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

      // Resolve WABA + phone number directly from postMessage IDs when present,
      // or automatically via /debug_token + /me/businesses if the popup dropped postMessage.
      const discovered = await discoverWhatsAppNumbers({
        graphBase: graph,
        appId: config.appId,
        appSecret: process.env.META_APP_SECRET!,
        accessToken: token,
        preferredWabaId: requestedWabaId,
        preferredPhoneNumberId: requestedPhoneNumberId,
      });

      if (discovered.numbers.length === 0) {
        return apiError(
          `Could not find a WhatsApp Business phone number on this login${
            discovered.errorDetail ? ` (${discovered.errorDetail})` : ""
          }. Ensure your Meta App has whatsapp_business_management & whatsapp_business_messaging access.`,
          400
        );
      }

      if (discovered.numbers.length > 1) {
        await prisma.metaOAuthSession.deleteMany({ where: { userId: user.id } });
        const session = await prisma.metaOAuthSession.create({
          data: {
            userId: user.id,
            encryptedPayload: encryptSecret(
              JSON.stringify({
                pages: [],
                adAccounts: [],
                whatsappNumbers: discovered.numbers,
              })
            ),
            expiresAt: new Date(Date.now() + META_OAUTH_SESSION_TTL_MS),
          },
          select: { id: true },
        });
        return apiOk({ needsSelection: true, sessionId: session.id });
      }

      const selected = discovered.numbers[0];
      wabaId = selected.wabaId;
      phoneNumberId = selected.phoneNumberId;
      displayLabel = selected.displayLabel;

      const subscribe = await fetch(graph + "/" + wabaId + "/subscribed_apps", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      if (!subscribe.ok) {
        const detail = await readMetaGraphError(subscribe, token);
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
    const connectedAt = new Date();
    const data = {
      providerAccountId: phoneNumberId,
      encryptedConfig: encryptSecret(
        JSON.stringify({
          apiKey: token,
          accountId: phoneNumberId,
          wabaId,
          subscribedAt: connectedAt.toISOString(),
          solutionId: config.solutionId,
        })
      ),
      configPreview: maskSecret(token),
      lastSyncedAt: connectedAt,
      status: "CONNECTED",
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
    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: "INTEGRATION_CONNECTED",
      entityType: "IntegrationConnection",
      entityId: provider,
      ...extractRequestMeta(request),
    });
    return apiOk({ connected: true });
  });
}
