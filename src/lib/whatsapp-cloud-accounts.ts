import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";

export interface PublicWhatsAppAccount {
  id: string;
  phoneNumberId: string;
  wabaId: string | null;
  displayName: string;
  configPreview: string | null;
  isDefault: boolean;
  status: string;
  registeredAt: string | null;
  subscribedAt: string | null;
  webhookOverrideUrl: string | null;
  lastSyncedAt: string | null;
}

type StoredWaConfig = {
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

function parseConfig(encryptedConfig: string | null): StoredWaConfig {
  if (!encryptedConfig) return {};
  try {
    const parsed = JSON.parse(decryptSecret(encryptedConfig)) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as StoredWaConfig)
      : {};
  } catch {
    return {};
  }
}

function toPublicAccount(row: {
  id: string;
  phoneNumberId: string;
  wabaId: string | null;
  displayName: string;
  configPreview: string | null;
  isDefault: boolean;
  status: string;
  registeredAt: Date | null;
  subscribedAt: Date | null;
  webhookOverrideUrl: string | null;
  lastSyncedAt: Date | null;
}): PublicWhatsAppAccount {
  return {
    id: row.id,
    phoneNumberId: row.phoneNumberId,
    wabaId: row.wabaId,
    displayName: row.displayName,
    configPreview: row.configPreview,
    isDefault: row.isDefault,
    status: row.status,
    registeredAt: row.registeredAt ? row.registeredAt.toISOString() : null,
    subscribedAt: row.subscribedAt ? row.subscribedAt.toISOString() : null,
    webhookOverrideUrl: row.webhookOverrideUrl,
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
  };
}

/**
 * Mirrors a chosen WhatsAppCloudAccount into the legacy IntegrationConnection row
 * (`provider = "WHATSAPP_CLOUD"`) so all existing features (Campaigns, Loyalty OTP,
 * Gamification, Bulk Messaging, Meta Templates, Settings) stay 100% compatible.
 */
async function syncDefaultToIntegrationConnection(
  userId: string,
  account: {
    phoneNumberId: string;
    displayName: string;
    encryptedConfig: string;
    configPreview: string | null;
    status: string;
    lastSyncedAt: Date | null;
  }
) {
  await prisma.integrationConnection.upsert({
    where: {
      userId_provider: { userId, provider: "WHATSAPP_CLOUD" },
    },
    update: {
      providerAccountId: account.phoneNumberId,
      displayName: account.displayName,
      encryptedConfig: account.encryptedConfig,
      configPreview: account.configPreview,
      status: account.status,
      lastSyncedAt: account.lastSyncedAt ?? new Date(),
    },
    create: {
      userId,
      provider: "WHATSAPP_CLOUD",
      providerAccountId: account.phoneNumberId,
      displayName: account.displayName,
      encryptedConfig: account.encryptedConfig,
      configPreview: account.configPreview,
      status: account.status,
      lastSyncedAt: account.lastSyncedAt ?? new Date(),
    },
  });
}

/**
 * Lists all connected WhatsApp Cloud API accounts for a workspace.
 * Automatically backfills an existing single `WHATSAPP_CLOUD` IntegrationConnection row
 * into `WhatsAppCloudAccount` so existing workspaces keep their number seamlessly.
 */
export async function listUserWhatsAppAccounts(
  userId: string
): Promise<PublicWhatsAppAccount[]> {
  let rows = await prisma.whatsAppCloudAccount.findMany({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });

  if (rows.length === 0) {
    const legacy = await prisma.integrationConnection.findUnique({
      where: {
        userId_provider: { userId, provider: "WHATSAPP_CLOUD" },
      },
      select: {
        status: true,
        providerAccountId: true,
        displayName: true,
        encryptedConfig: true,
        configPreview: true,
        lastSyncedAt: true,
      },
    });
    if (legacy && legacy.status === "CONNECTED" && legacy.encryptedConfig) {
      const cfg = parseConfig(legacy.encryptedConfig);
      const phoneId = (legacy.providerAccountId || cfg.accountId || "").trim();
      if (phoneId) {
        const claimed = await prisma.whatsAppCloudAccount.findUnique({
          where: { phoneNumberId: phoneId },
          select: { id: true, userId: true },
        });
        if (!claimed) {
          const created = await prisma.whatsAppCloudAccount.create({
            data: {
              userId,
              phoneNumberId: phoneId,
              wabaId: typeof cfg.wabaId === "string" ? cfg.wabaId : null,
              displayName: legacy.displayName || "WhatsApp Cloud API",
              encryptedConfig: legacy.encryptedConfig,
              configPreview: legacy.configPreview,
              isDefault: true,
              status: "CONNECTED",
              registeredAt:
                typeof cfg.registeredAt === "string" ? new Date(cfg.registeredAt) : null,
              subscribedAt:
                typeof cfg.subscribedAt === "string" ? new Date(cfg.subscribedAt) : null,
              webhookOverrideUrl:
                typeof cfg.webhookOverrideUrl === "string"
                  ? cfg.webhookOverrideUrl
                  : null,
              lastSyncedAt: legacy.lastSyncedAt ?? new Date(),
            },
          });
          rows = [created];
        }
      }
    }
  }

  return rows.map(toPublicAccount);
}

/**
 * Adds or updates a WhatsApp Cloud API phone number for a workspace without overwriting
 * other connected numbers. Enforces cross-workspace uniqueness on `phoneNumberId`.
 */
export async function upsertWhatsAppCloudAccount(input: {
  userId: string;
  phoneNumberId: string;
  wabaId?: string | null;
  displayName: string;
  encryptedConfig: string;
  configPreview: string | null;
  registeredAt?: Date | null;
  subscribedAt?: Date | null;
  webhookOverrideUrl?: string | null;
  makeDefault?: boolean;
}): Promise<{ ok: true; account: PublicWhatsAppAccount } | { ok: false; error: string; status: number }> {
  const phoneNumberId = input.phoneNumberId.trim();
  if (!phoneNumberId) {
    return { ok: false, error: "Phone Number ID is required.", status: 400 };
  }

  const [claimedInAccounts, claimedInLegacy] = await Promise.all([
    prisma.whatsAppCloudAccount.findUnique({
      where: { phoneNumberId },
      select: { id: true, userId: true, isDefault: true, registeredAt: true, subscribedAt: true, webhookOverrideUrl: true },
    }),
    prisma.integrationConnection.findFirst({
      where: {
        provider: "WHATSAPP_CLOUD",
        providerAccountId: phoneNumberId,
        NOT: { userId: input.userId },
      },
      select: { id: true },
    }),
  ]);

  if ((claimedInAccounts && claimedInAccounts.userId !== input.userId) || claimedInLegacy) {
    return {
      ok: false,
      error: "This WhatsApp phone number is already connected to another workspace.",
      status: 409,
    };
  }

  // Ensure any existing legacy primary connection is backfilled before adding a 2nd number
  const existingForUser = await listUserWhatsAppAccounts(input.userId);
  const shouldBeDefault = Boolean(
    input.makeDefault ||
      existingForUser.length === 0 ||
      claimedInAccounts?.isDefault
  );

  const now = new Date();
  if (shouldBeDefault) {
    await prisma.whatsAppCloudAccount.updateMany({
      where: { userId: input.userId, NOT: { phoneNumberId } },
      data: { isDefault: false },
    });
  }

  const saved = await prisma.whatsAppCloudAccount.upsert({
    where: { phoneNumberId },
    update: {
      wabaId: input.wabaId ?? undefined,
      displayName: input.displayName,
      encryptedConfig: input.encryptedConfig,
      configPreview: input.configPreview,
      isDefault: shouldBeDefault,
      status: "CONNECTED",
      ...(input.registeredAt !== undefined ? { registeredAt: input.registeredAt } : {}),
      ...(input.subscribedAt !== undefined ? { subscribedAt: input.subscribedAt } : {}),
      ...(input.webhookOverrideUrl !== undefined
        ? { webhookOverrideUrl: input.webhookOverrideUrl }
        : {}),
      lastSyncedAt: now,
    },
    create: {
      userId: input.userId,
      phoneNumberId,
      wabaId: input.wabaId ?? null,
      displayName: input.displayName,
      encryptedConfig: input.encryptedConfig,
      configPreview: input.configPreview,
      isDefault: shouldBeDefault,
      status: "CONNECTED",
      registeredAt: input.registeredAt ?? null,
      subscribedAt: input.subscribedAt ?? null,
      webhookOverrideUrl: input.webhookOverrideUrl ?? null,
      lastSyncedAt: now,
    },
  });

  if (shouldBeDefault) {
    await syncDefaultToIntegrationConnection(input.userId, saved);
  }

  return { ok: true, account: toPublicAccount(saved) };
}

export async function setDefaultWhatsAppCloudAccount(
  userId: string,
  accountId: string
): Promise<PublicWhatsAppAccount | null> {
  const target = await prisma.whatsAppCloudAccount.findFirst({
    where: { id: accountId, userId },
  });
  if (!target) return null;

  await prisma.whatsAppCloudAccount.updateMany({
    where: { userId },
    data: { isDefault: false },
  });
  const updated = await prisma.whatsAppCloudAccount.update({
    where: { id: target.id },
    data: { isDefault: true, status: "CONNECTED" },
  });
  await syncDefaultToIntegrationConnection(userId, updated);
  return toPublicAccount(updated);
}

export async function deleteWhatsAppCloudAccount(
  userId: string,
  accountId: string
): Promise<{ deleted: boolean; remaining: PublicWhatsAppAccount[] }> {
  const target = await prisma.whatsAppCloudAccount.findFirst({
    where: { id: accountId, userId },
  });
  if (!target) {
    return { deleted: false, remaining: await listUserWhatsAppAccounts(userId) };
  }

  await prisma.whatsAppCloudAccount.delete({ where: { id: target.id } });

  const remaining = await prisma.whatsAppCloudAccount.findMany({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });

  if (remaining.length === 0) {
    await prisma.integrationConnection.deleteMany({
      where: { userId, provider: "WHATSAPP_CLOUD" },
    });
    return { deleted: true, remaining: [] };
  }

  if (target.isDefault || !remaining.some((r) => r.isDefault)) {
    const promoted = await prisma.whatsAppCloudAccount.update({
      where: { id: remaining[0].id },
      data: { isDefault: true },
    });
    remaining[0] = promoted;
    await syncDefaultToIntegrationConnection(userId, promoted);
  }

  return { deleted: true, remaining: remaining.map(toPublicAccount) };
}

export async function syncAccountUpdateToDefaultIfNeeded(
  userId: string,
  accountId: string,
  data: {
    wabaId?: string | null;
    encryptedConfig: string;
    registeredAt?: Date | null;
    subscribedAt?: Date | null;
    webhookOverrideUrl?: string | null;
    lastSyncedAt: Date;
  }
) {
  const updated = await prisma.whatsAppCloudAccount.update({
    where: { id: accountId },
    data: {
      ...(data.wabaId !== undefined ? { wabaId: data.wabaId } : {}),
      encryptedConfig: data.encryptedConfig,
      ...(data.registeredAt !== undefined ? { registeredAt: data.registeredAt } : {}),
      ...(data.subscribedAt !== undefined ? { subscribedAt: data.subscribedAt } : {}),
      ...(data.webhookOverrideUrl !== undefined
        ? { webhookOverrideUrl: data.webhookOverrideUrl }
        : {}),
      lastSyncedAt: data.lastSyncedAt,
    },
  });
  if (updated.isDefault) {
    await syncDefaultToIntegrationConnection(userId, updated);
  }
  return updated;
}

/**
 * Resolves the owning workspace for an inbound Meta webhook event by `phoneNumberId`,
 * checking both primary `IntegrationConnection` and secondary `WhatsAppCloudAccount` rows.
 */
export async function resolveWhatsAppCloudOwnerByPhoneId(
  phoneNumberId: string
): Promise<{ userId: string } | null> {
  const fromMulti = await prisma.whatsAppCloudAccount.findFirst({
    where: { phoneNumberId, status: "CONNECTED" },
    select: { userId: true },
  });
  if (fromMulti) return fromMulti;

  return prisma.integrationConnection.findFirst({
    where: {
      provider: "WHATSAPP_CLOUD",
      providerAccountId: phoneNumberId,
      status: "CONNECTED",
    },
    select: { userId: true },
  });
}

/**
 * Resolves the encrypted access token for a specific connected `phoneNumberId`
 * (supports primary and secondary WhatsApp Cloud API numbers).
 */
export async function getWhatsAppCloudCredentialsForPhone(
  userId: string,
  phoneNumberId: string
): Promise<{ accessToken: string } | null> {
  const multi = await prisma.whatsAppCloudAccount.findFirst({
    where: { userId, phoneNumberId, status: "CONNECTED" },
    select: { encryptedConfig: true },
  });
  const encrypted =
    multi?.encryptedConfig ??
    (
      await prisma.integrationConnection.findFirst({
        where: {
          userId,
          provider: "WHATSAPP_CLOUD",
          providerAccountId: phoneNumberId,
          status: "CONNECTED",
        },
        select: { encryptedConfig: true },
      })
    )?.encryptedConfig;

  if (!encrypted) return null;
  const cfg = parseConfig(encrypted);
  const token = (cfg.apiKey || cfg.accessToken || "").trim();
  if (!token) return null;
  if (cfg.accountId && cfg.accountId !== phoneNumberId) return null;
  return { accessToken: token };
}

export function buildEncryptedWhatsAppConfig(input: {
  accessToken: string;
  phoneNumberId: string;
  wabaId?: string | null;
  registeredAt?: string | null;
  subscribedAt?: string | null;
  webhookOverrideUrl?: string | null;
  source?: string;
}): string {
  return encryptSecret(
    JSON.stringify({
      apiKey: input.accessToken,
      accountId: input.phoneNumberId,
      wabaId: input.wabaId ?? null,
      registeredAt: input.registeredAt ?? null,
      subscribedAt: input.subscribedAt ?? null,
      webhookOverrideUrl: input.webhookOverrideUrl ?? null,
      ...(input.source ? { source: input.source } : {}),
    })
  );
}
