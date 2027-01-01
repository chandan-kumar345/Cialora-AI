import { prisma } from "@/lib/db";
import { listUserWhatsAppAccounts } from "@/lib/whatsapp-cloud-accounts";

export const WORKSPACE_DEFAULT_CHANNEL_KEY = "__DEFAULT__";
export const CLOUD_CHANNEL_PREFIX = "CLOUD:";
export const LINKED_CHANNEL_PREFIX = "LINKED_DEVICE:";

export const DEFAULT_AI_REPLY_SETTINGS_RECORD = {
  enabled: false,
  mode: "REVIEW",
  confidenceThreshold: 0.78,
  businessDescription: "",
  tone: "FRIENDLY",
  instructions: "",
  handoffKeywordsJson: '["human","agent","complaint","refund"]',
  handoffMessage: "I’m bringing a team member into this conversation.",
};

export type AiChannelType = "CLOUD_API" | "QR_DEVICE";

export interface WhatsAppAiChannelSummary {
  channelKey: string;
  channelType: AiChannelType;
  id: string;
  label: string;
  phoneLabel: string | null;
  isDefault: boolean;
  useWorkspaceDefault: boolean;
  enabled: boolean;
  mode: string;
  ruleCount: number;
  exampleCount: number;
}

export function makeCloudChannelKey(phoneNumberId: string): string {
  return `${CLOUD_CHANNEL_PREFIX}${phoneNumberId.trim()}`;
}

export function makeLinkedChannelKey(sessionId?: string | null): string {
  const clean = sessionId?.trim();
  return clean ? `${LINKED_CHANNEL_PREFIX}${clean}` : "LINKED_DEVICES";
}

export function channelKeyFromEventPhoneId(phoneNumberId: string | null | undefined): string {
  const raw = (phoneNumberId || "").trim();
  if (!raw) return WORKSPACE_DEFAULT_CHANNEL_KEY;
  if (raw === "LINKED_DEVICES" || raw.startsWith(LINKED_CHANNEL_PREFIX)) {
    return raw;
  }
  if (raw.startsWith(CLOUD_CHANNEL_PREFIX)) return raw;
  return makeCloudChannelKey(raw);
}

export function phoneIdFilterForChannelKey(channelKey: string): string | null {
  if (!channelKey || channelKey === WORKSPACE_DEFAULT_CHANNEL_KEY) return null;
  if (channelKey.startsWith(CLOUD_CHANNEL_PREFIX)) {
    return channelKey.slice(CLOUD_CHANNEL_PREFIX.length).trim() || null;
  }
  return channelKey;
}

export function inferChannelType(channelKey: string): AiChannelType {
  return channelKey.startsWith(CLOUD_CHANNEL_PREFIX) ? "CLOUD_API" : "QR_DEVICE";
}

export function normalizeChannelKeyParam(raw: string | null | undefined): string {
  const trimmed = (raw || "").trim();
  if (!trimmed || trimmed === WORKSPACE_DEFAULT_CHANNEL_KEY) {
    return WORKSPACE_DEFAULT_CHANNEL_KEY;
  }
  if (
    trimmed.startsWith(CLOUD_CHANNEL_PREFIX) ||
    trimmed.startsWith(LINKED_CHANNEL_PREFIX) ||
    trimmed === "LINKED_DEVICES"
  ) {
    return trimmed;
  }
  return WORKSPACE_DEFAULT_CHANNEL_KEY;
}

export async function listUserWhatsAppChannels(
  userId: string
): Promise<WhatsAppAiChannelSummary[]> {
  const [cloudAccounts, qrSessions, defaultSettings, overrides, ruleCounts, exampleCounts] =
    await Promise.all([
      listUserWhatsAppAccounts(userId),
      prisma.whatsAppLinkSession.findMany({
        where: {
          userId,
          status: "CONNECTED",
          revokedAt: null,
        },
        orderBy: [{ connectedAt: "desc" }, { createdAt: "desc" }],
        select: {
          id: true,
          deviceName: true,
          phoneLabel: true,
        },
      }),
      prisma.aiReplySettings.findUnique({
        where: { userId },
        select: { enabled: true, mode: true },
      }),
      prisma.aiReplyChannelConfig.findMany({
        where: { userId },
        select: {
          channelKey: true,
          useWorkspaceDefault: true,
          enabled: true,
          mode: true,
        },
      }),
      prisma.aiReplyRule.groupBy({
        by: ["channelKey"],
        where: { userId, channelKey: { not: null } },
        _count: { _all: true },
      }),
      prisma.aiReplyExample.groupBy({
        by: ["channelKey"],
        where: { userId, channelKey: { not: null } },
        _count: { _all: true },
      }),
    ]);

  const overrideMap = new Map(overrides.map((o) => [o.channelKey, o]));
  const ruleMap = new Map<string, number>();
  for (const row of ruleCounts) {
    if (row.channelKey) ruleMap.set(row.channelKey, row._count._all);
  }
  const exMap = new Map<string, number>();
  for (const row of exampleCounts) {
    if (row.channelKey) exMap.set(row.channelKey, row._count._all);
  }

  const defEnabled = Boolean(defaultSettings?.enabled);
  const defMode = defaultSettings?.mode || "REVIEW";

  const cloudItems: WhatsAppAiChannelSummary[] = cloudAccounts.map((acc) => {
    const channelKey = makeCloudChannelKey(acc.phoneNumberId);
    const ov = overrideMap.get(channelKey);
    const useDefault = ov ? ov.useWorkspaceDefault : true;
    return {
      channelKey,
      channelType: "CLOUD_API",
      id: acc.id,
      label: acc.displayName || "WhatsApp Cloud API",
      phoneLabel: acc.phoneNumberId,
      isDefault: acc.isDefault,
      useWorkspaceDefault: useDefault,
      enabled: useDefault ? defEnabled : Boolean(ov?.enabled),
      mode: useDefault ? defMode : ov?.mode || "REVIEW",
      ruleCount: ruleMap.get(channelKey) ?? 0,
      exampleCount: exMap.get(channelKey) ?? 0,
    };
  });

  const qrItems: WhatsAppAiChannelSummary[] = qrSessions.map((sess) => {
    const channelKey = makeLinkedChannelKey(sess.id);
    const ov = overrideMap.get(channelKey);
    const useDefault = ov ? ov.useWorkspaceDefault : true;
    return {
      channelKey,
      channelType: "QR_DEVICE",
      id: sess.id,
      label: sess.deviceName || "Linked WhatsApp",
      phoneLabel: sess.phoneLabel || null,
      isDefault: false,
      useWorkspaceDefault: useDefault,
      enabled: useDefault ? defEnabled : Boolean(ov?.enabled),
      mode: useDefault ? defMode : ov?.mode || "REVIEW",
      ruleCount: ruleMap.get(channelKey) ?? 0,
      exampleCount: exMap.get(channelKey) ?? 0,
    };
  });

  return [...cloudItems, ...qrItems];
}

/**
 * Deterministic resolver used by Cloud API webhooks, QR bridge/Baileys replies,
 * and the Live Simulator preview.
 * - Settings: custom channel override if `!useWorkspaceDefault`, else Workspace Default.
 * - Rules: active rules matching `channelKey` first, then shared global (`channelKey: null`),
 *   each sorted by ascending `priority`.
 * - Examples: active examples matching `channelKey` first, then shared global, capped at 12.
 */
export async function resolveAiReplyContext(userId: string, rawChannelKey: string) {
  const channelKey = normalizeChannelKeyParam(rawChannelKey);
  const isSpecific = channelKey !== WORKSPACE_DEFAULT_CHANNEL_KEY;

  const [defaultSettings, override, allActiveRules, allActiveExamples] = await Promise.all([
    prisma.aiReplySettings.findUnique({ where: { userId } }),
    isSpecific
      ? prisma.aiReplyChannelConfig.findUnique({
          where: { userId_channelKey: { userId, channelKey } },
        })
      : Promise.resolve(null),
    prisma.aiReplyRule.findMany({
      where: {
        userId,
        isActive: true,
        ...(isSpecific
          ? { OR: [{ channelKey }, { channelKey: null }] }
          : { channelKey: null }),
      },
      orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
    }),
    prisma.aiReplyExample.findMany({
      where: {
        userId,
        isActive: true,
        ...(isSpecific
          ? { OR: [{ channelKey }, { channelKey: null }] }
          : { channelKey: null }),
      },
      orderBy: { createdAt: "desc" },
      take: 24,
    }),
  ]);

  const useCustom = Boolean(isSpecific && override && !override.useWorkspaceDefault);
  const settings = useCustom
    ? override!
    : (defaultSettings ?? DEFAULT_AI_REPLY_SETTINGS_RECORD);

  // Channel-specific FAQ rules take precedence over shared global rules
  const rules = isSpecific
    ? [
        ...allActiveRules.filter((r) => r.channelKey === channelKey),
        ...allActiveRules.filter((r) => !r.channelKey),
      ]
    : allActiveRules;

  // Channel-specific training examples placed first, capped to 12 for LLM prompt efficiency
  const examples = (
    isSpecific
      ? [
          ...allActiveExamples.filter((ex) => ex.channelKey === channelKey),
          ...allActiveExamples.filter((ex) => !ex.channelKey),
        ]
      : allActiveExamples
  ).slice(0, 12);

  return {
    channelKey,
    source: useCustom ? ("CUSTOM" as const) : ("DEFAULT" as const),
    useWorkspaceDefault: !useCustom,
    settings,
    rules,
    examples,
  };
}

export function buildChannelLabelMap(
  channels: WhatsAppAiChannelSummary[]
): Map<string, string> {
  const map = new Map<string, string>();
  for (const ch of channels) {
    const tag = ch.channelType === "CLOUD_API" ? "Cloud API" : "QR";
    map.set(ch.channelKey, `${tag} · ${ch.label}`);
  }
  return map;
}
