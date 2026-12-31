import { NextRequest } from "next/server";
import { z } from "zod";
import {
  extractRequestMeta,
  withProtectedRoute,
  writeAuditLog,
} from "@/lib/auth";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { discoverWhatsAppNumbers, readMetaGraphError } from "@/lib/meta-oauth";
import { apiError, apiOk } from "@/lib/security";
import { syncAccountUpdateToDefaultIfNeeded } from "@/lib/whatsapp-cloud-accounts";

export const runtime = "nodejs";

const actionSchema = z
  .object({
    action: z.enum(["register", "subscribe", "register_and_subscribe"]),
    accountId: z.string().trim().min(1).max(64).optional(),
    phoneNumberId: z.string().trim().min(1).max(64).optional(),
    pin: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "PIN must be exactly 6 digits.")
      .optional(),
    wabaId: z
      .string()
      .trim()
      .regex(/^\d{1,32}$/, "WABA ID must be numeric.")
      .optional()
      .or(z.literal(""))
      .transform((v) => (v === "" ? undefined : v)),
  })
  .superRefine((data, ctx) => {
    if (
      (data.action === "register" || data.action === "register_and_subscribe") &&
      !data.pin
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["pin"],
        message: "Enter a 6-digit numeric two-step verification PIN.",
      });
    }
  });

type StoredWhatsAppConfig = {
  apiKey?: string;
  accessToken?: string;
  accountId?: string | null;
  wabaId?: string | null;
  registeredAt?: string | null;
  subscribedAt?: string | null;
  webhookOverrideUrl?: string | null;
  webhookOverriddenAt?: string | null;
  [key: string]: unknown;
};

function resolveWebhookCallbackUrl(request: NextRequest): string | null {
  const candidates: string[] = [];
  const configuredOrigin = process.env.APP_ORIGIN?.trim();
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host")?.trim();
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    (request.url.startsWith("https://") ? "https" : "http");
  if (host) candidates.push(`${proto}://${host}`);
  if (configuredOrigin) candidates.push(configuredOrigin);
  try {
    candidates.push(new URL(request.url).origin);
  } catch {
    // ignore malformed URL
  }
  for (const origin of candidates) {
    try {
      const parsed = new URL(origin);
      if (parsed.protocol !== "https:") continue;
      if (/^(localhost|127\.0\.0\.1)$/i.test(parsed.hostname)) continue;
      const url = `${parsed.origin}/api/webhooks/whatsapp`;
      if (url.length <= 200) return url;
    } catch {
      continue;
    }
  }
  return null;
}

function getGraphVersion(): string {
  const raw = process.env.META_GRAPH_VERSION?.trim() || "v27.0";
  return /^v\d+\.\d+$/.test(raw) ? raw : "v27.0";
}

function readStoredConfig(encryptedConfig: string | null): StoredWhatsAppConfig | null {
  if (!encryptedConfig) return null;
  try {
    const parsed = JSON.parse(decryptSecret(encryptedConfig)) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as StoredWhatsAppConfig)
      : null;
  } catch {
    return null;
  }
}

function sanitizeErrorText(text: string, secrets: Array<string | undefined>): string {
  let clean = text;
  for (const s of secrets) {
    if (s && s.length >= 4) clean = clean.replaceAll(s, "[redacted]");
  }
  return clean.replace(/\s+/g, " ").trim().slice(0, 240);
}

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const conn = await prisma.integrationConnection.findUnique({
      where: {
        userId_provider: { userId: user.id, provider: "WHATSAPP_CLOUD" },
      },
      select: {
        status: true,
        displayName: true,
        providerAccountId: true,
        encryptedConfig: true,
        lastSyncedAt: true,
      },
    });

    if (!conn || conn.status !== "CONNECTED") {
      return apiOk({ connected: false });
    }

    const cfg = readStoredConfig(conn.encryptedConfig);
    return apiOk({
      connected: true,
      displayName: conn.displayName,
      phoneNumberId: conn.providerAccountId || cfg?.accountId || null,
      wabaId: typeof cfg?.wabaId === "string" ? cfg.wabaId : null,
      registeredAt: typeof cfg?.registeredAt === "string" ? cfg.registeredAt : null,
      subscribedAt: typeof cfg?.subscribedAt === "string" ? cfg.subscribedAt : null,
      webhookOverrideUrl:
        typeof cfg?.webhookOverrideUrl === "string" ? cfg.webhookOverrideUrl : null,
      webhookOverriddenAt:
        typeof cfg?.webhookOverriddenAt === "string" ? cfg.webhookOverriddenAt : null,
      lastSyncedAt: conn.lastSyncedAt,
    });
  });
}

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    if (!request.headers.get("content-type")?.startsWith("application/json")) {
      return apiError("Expected JSON.", 415);
    }

    const parsed = actionSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || "Invalid request payload.";
      return apiError(msg, 400);
    }

    const { action, pin, wabaId: suppliedWabaId, accountId, phoneNumberId: targetPhoneId } = parsed.data;

    const multiConn = accountId
      ? await prisma.whatsAppCloudAccount.findFirst({
          where: { id: accountId, userId: user.id, status: "CONNECTED" },
        })
      : targetPhoneId
        ? await prisma.whatsAppCloudAccount.findFirst({
            where: { phoneNumberId: targetPhoneId, userId: user.id, status: "CONNECTED" },
          })
        : null;

    const conn = multiConn
      ? {
          id: multiConn.id,
          isMulti: true as const,
          status: multiConn.status,
          providerAccountId: multiConn.phoneNumberId,
          encryptedConfig: multiConn.encryptedConfig,
        }
      : await prisma.integrationConnection
          .findUnique({
            where: {
              userId_provider: { userId: user.id, provider: "WHATSAPP_CLOUD" },
            },
            select: {
              id: true,
              status: true,
              providerAccountId: true,
              encryptedConfig: true,
            },
          })
          .then((row) => (row ? { ...row, isMulti: false as const } : null));

    if (!conn || conn.status !== "CONNECTED") {
      return apiError("Connect WhatsApp Cloud API first before registering or subscribing.", 409);
    }

    const cfg = readStoredConfig(conn.encryptedConfig);
    const accessToken = (cfg?.apiKey || cfg?.accessToken || "").trim();
    const phoneNumberId = (conn.providerAccountId || cfg?.accountId || "").trim();
    let wabaId = (
      suppliedWabaId ||
      (typeof cfg?.wabaId === "string" ? cfg.wabaId : "")
    ).trim();

    if (!accessToken) {
      return apiError(
        "WhatsApp access token could not be read. Reconnect WhatsApp Cloud API.",
        409
      );
    }

    const doRegister = action === "register" || action === "register_and_subscribe";
    const doSubscribe = action === "subscribe" || action === "register_and_subscribe";
    const version = getGraphVersion();
    const graphBase = `https://graph.facebook.com/${version}`;
    const nowIso = new Date().toISOString();

    let registerResult: { ok: boolean; message: string } | undefined;
    let subscribeResult: { ok: boolean; message: string } | undefined;
    let overrideResult: { ok: boolean; message: string } | undefined;
    let newRegisteredAt = typeof cfg?.registeredAt === "string" ? cfg.registeredAt : null;
    let newSubscribedAt = typeof cfg?.subscribedAt === "string" ? cfg.subscribedAt : null;
    let newWebhookOverrideUrl =
      typeof cfg?.webhookOverrideUrl === "string" ? cfg.webhookOverrideUrl : null;
    let newWebhookOverriddenAt =
      typeof cfg?.webhookOverriddenAt === "string" ? cfg.webhookOverriddenAt : null;

    // 1. Register phone number with 6-digit two-step verification PIN
    if (doRegister) {
      if (!phoneNumberId || !/^\d{1,32}$/.test(phoneNumberId)) {
        return apiError(
          "A numeric WhatsApp Phone Number ID is missing. Reconnect WhatsApp Cloud API with your Phone Number ID.",
          400
        );
      }
      try {
        const regRes = await fetch(
          `${graphBase}/${encodeURIComponent(phoneNumberId)}/register`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              messaging_product: "whatsapp",
              pin,
            }),
            cache: "no-store",
            signal: AbortSignal.timeout(15_000),
          }
        );

        if (regRes.ok) {
          const regJson = (await regRes.json().catch(() => ({}))) as {
            success?: boolean;
          };
          if (regJson.success === false) {
            registerResult = {
              ok: false,
              message: "Meta did not confirm phone number registration.",
            };
          } else {
            newRegisteredAt = nowIso;
            registerResult = {
              ok: true,
              message: "Phone number registered with your 6-digit PIN on Meta Cloud API.",
            };
          }
        } else {
          const detail = sanitizeErrorText(
            await readMetaGraphError(regRes, accessToken),
            [accessToken, pin]
          );
          registerResult = {
            ok: false,
            message: `Meta rejected registration${detail ? ` (${detail})` : ` (HTTP ${regRes.status})`}.`,
          };
        }
      } catch {
        registerResult = {
          ok: false,
          message: "Could not reach Meta Cloud API to register the phone number.",
        };
      }
    }

    // 2. Subscribe WhatsApp Business Account (WABA) to app webhooks
    if (doSubscribe) {
      if (!wabaId || !/^\d{1,32}$/.test(wabaId)) {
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
          if (matched?.wabaId) {
            wabaId = matched.wabaId;
          }
        }
      }

      if (!wabaId || !/^\d{1,32}$/.test(wabaId)) {
        subscribeResult = {
          ok: false,
          message: "WABA ID is missing. Enter your numeric WhatsApp Business Account ID (WABA ID) and click Subscribe.",
        };
      } else {
        try {
          const subRes = await fetch(
            `${graphBase}/${encodeURIComponent(wabaId)}/subscribed_apps`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${accessToken}`,
              },
              cache: "no-store",
              signal: AbortSignal.timeout(15_000),
            }
          );

          if (subRes.ok) {
            const subJson = (await subRes.json().catch(() => ({}))) as {
              success?: boolean;
            };
            if (subJson.success === false) {
              subscribeResult = {
                ok: false,
                message: "Meta did not confirm webhook subscription.",
              };
            } else {
              newSubscribedAt = nowIso;
              subscribeResult = {
                ok: true,
                message: `WABA ${wabaId} subscribed to app webhooks successfully.`,
              };

              // Set a phone-number-level override so this number routes to Cielora AI
              // without overwriting another app's callback URL (e.g. Apna POS) on the same Meta App.
              const verifyToken = process.env.META_WEBHOOK_VERIFY_TOKEN?.trim() || "";
              const callbackUrl = resolveWebhookCallbackUrl(request);
              if (!verifyToken) {
                overrideResult = {
                  ok: false,
                  message:
                    "META_WEBHOOK_VERIFY_TOKEN is not set on this server, so the phone-number webhook override was skipped.",
                };
              } else if (!callbackUrl) {
                overrideResult = {
                  ok: false,
                  message:
                    "Public HTTPS callback URL is unavailable on this host, so the phone-number webhook override was skipped.",
                };
              } else if (!phoneNumberId || !/^\d{1,32}$/.test(phoneNumberId)) {
                overrideResult = {
                  ok: false,
                  message:
                    "Numeric Phone Number ID is missing, so the phone-number webhook override was skipped.",
                };
              } else {
                try {
                  const ovRes = await fetch(
                    `${graphBase}/${encodeURIComponent(phoneNumberId)}`,
                    {
                      method: "POST",
                      headers: {
                        Authorization: `Bearer ${accessToken}`,
                        "Content-Type": "application/json",
                      },
                      body: JSON.stringify({
                        webhook_configuration: {
                          override_callback_uri: callbackUrl,
                          verify_token: verifyToken,
                        },
                      }),
                      cache: "no-store",
                      signal: AbortSignal.timeout(15_000),
                    }
                  );

                  if (ovRes.ok) {
                    const ovJson = (await ovRes.json().catch(() => ({}))) as {
                      success?: boolean;
                    };
                    if (ovJson.success === false) {
                      overrideResult = {
                        ok: false,
                        message:
                          "Meta did not confirm the phone-number webhook override.",
                      };
                    } else {
                      newWebhookOverrideUrl = callbackUrl;
                      newWebhookOverriddenAt = nowIso;
                      overrideResult = {
                        ok: true,
                        message: `This number now routes messages directly to ${callbackUrl} without changing your Meta App's default callback URL.`,
                      };
                    }
                  } else {
                    const detail = sanitizeErrorText(
                      await readMetaGraphError(ovRes, accessToken),
                      [accessToken, pin, verifyToken]
                    );
                    overrideResult = {
                      ok: false,
                      message: `Could not route this number to ${callbackUrl}${
                        detail ? ` (${detail})` : ` (HTTP ${ovRes.status})`
                      }. If Vercel Authentication (SSO) is enabled on production, switch it to Preview-only and click Subscribe again.`,
                    };
                  }
                } catch {
                  overrideResult = {
                    ok: false,
                    message:
                      "Could not reach Meta Cloud API to set the phone-number webhook override.",
                  };
                }
              }
            }
          } else {
            const detail = sanitizeErrorText(
              await readMetaGraphError(subRes, accessToken),
              [accessToken, pin]
            );
            subscribeResult = {
              ok: false,
              message: `Meta rejected webhook subscription${detail ? ` (${detail})` : ` (HTTP ${subRes.status})`}.`,
            };
          }
        } catch {
          subscribeResult = {
            ok: false,
            message: "Could not reach Meta Cloud API to subscribe webhooks.",
          };
        }
      }
    }

    // Persist safe status timestamps and resolved WABA ID (NEVER store the plaintext PIN)
    const nextConfig: StoredWhatsAppConfig = {
      ...(cfg ?? {}),
      apiKey: accessToken,
      accountId: phoneNumberId || cfg?.accountId || null,
      wabaId: wabaId || null,
      registeredAt: newRegisteredAt,
      subscribedAt: newSubscribedAt,
      webhookOverrideUrl: newWebhookOverrideUrl,
      webhookOverriddenAt: newWebhookOverriddenAt,
    };

    const anySucceeded = Boolean(
      registerResult?.ok || subscribeResult?.ok || overrideResult?.ok
    );
    const allSucceeded =
      (!doRegister || Boolean(registerResult?.ok)) &&
      (!doSubscribe || Boolean(subscribeResult?.ok)) &&
      (!overrideResult || overrideResult.ok);

    if (anySucceeded) {
      const nextEncrypted = encryptSecret(JSON.stringify(nextConfig));
      const now = new Date();
      if (conn.isMulti) {
        await syncAccountUpdateToDefaultIfNeeded(user.id, conn.id, {
          wabaId: wabaId || null,
          encryptedConfig: nextEncrypted,
          registeredAt: newRegisteredAt ? new Date(newRegisteredAt) : null,
          subscribedAt: newSubscribedAt ? new Date(newSubscribedAt) : null,
          webhookOverrideUrl: newWebhookOverrideUrl,
          lastSyncedAt: now,
        });
      } else {
        await prisma.integrationConnection.update({
          where: { id: conn.id },
          data: {
            encryptedConfig: nextEncrypted,
            lastSyncedAt: now,
          },
        });
        if (phoneNumberId) {
          await prisma.whatsAppCloudAccount.updateMany({
            where: { userId: user.id, phoneNumberId },
            data: {
              wabaId: wabaId || null,
              encryptedConfig: nextEncrypted,
              registeredAt: newRegisteredAt ? new Date(newRegisteredAt) : null,
              subscribedAt: newSubscribedAt ? new Date(newSubscribedAt) : null,
              webhookOverrideUrl: newWebhookOverrideUrl,
              lastSyncedAt: now,
            },
          });
        }
      }

      const auditAction =
        registerResult?.ok && subscribeResult?.ok
          ? "WHATSAPP_REGISTERED_AND_SUBSCRIBED"
          : registerResult?.ok
            ? "WHATSAPP_NUMBER_REGISTERED"
            : "WHATSAPP_WABA_SUBSCRIBED";

      await writeAuditLog({
        userId: user.id,
        actorEmail: user.email,
        action: auditAction,
        entityType: "IntegrationConnection",
        entityId: "WHATSAPP_CLOUD",
        metadata: {
          phoneNumberId: phoneNumberId || null,
          wabaId: wabaId || null,
          webhookOverrideUrl: newWebhookOverrideUrl,
        },
        ...extractRequestMeta(request),
      });
    }

    return apiOk(
      {
        ok: allSucceeded,
        phoneNumberId: phoneNumberId || null,
        wabaId: wabaId || null,
        registeredAt: newRegisteredAt,
        subscribedAt: newSubscribedAt,
        webhookOverrideUrl: newWebhookOverrideUrl,
        webhookOverriddenAt: newWebhookOverriddenAt,
        details: {
          ...(registerResult ? { register: registerResult } : {}),
          ...(subscribeResult ? { subscribe: subscribeResult } : {}),
          ...(overrideResult ? { override: overrideResult } : {}),
        },
        ...(allSucceeded
          ? {}
          : {
              error: [
                registerResult && !registerResult.ok ? registerResult.message : "",
                subscribeResult && !subscribeResult.ok ? subscribeResult.message : "",
                overrideResult && !overrideResult.ok ? overrideResult.message : "",
              ]
                .filter(Boolean)
                .join(" "),
            }),
      },
      allSucceeded ? 200 : anySucceeded ? 207 : 400
    );
  });
}
