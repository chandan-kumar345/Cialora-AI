import crypto from "node:crypto";
import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { normalizeBulkPhone } from "@/lib/bulk-messaging";
import { sendLinkedWhatsAppMessage } from "@/lib/whatsapp-baileys";
import {
  isBridgeConfigured,
  isDaemonEnabled,
  makeCloudScopedJid,
  makeDeviceScopedJid,
  queueDaemonCommand,
  sendBridgeTextMessage,
  waitForDaemonCommand,
} from "@/lib/whatsapp-link";
import {
  GAMIFICATION_CAMPAIGN_TYPE,
  decodeSpinConfig,
  formatFamilyDetailsSummary,
  renderGamificationMessage,
  slugifySpinSlug,
  type SpinCampaignConfig,
  type SpinFamilyDetails,
  type SpinSlice,
} from "@/lib/gamification-shared";

export * from "@/lib/gamification-shared";

export function generateCouponCode(prefix: string): string {
  const clean =
    String(prefix || "WIN")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 8) || "WIN";
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    suffix += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return `${clean}-${suffix}`;
}

export function pickWeightedSlice(
  slices: SpinSlice[],
  usedCountsBySliceId: Record<string, number> = {},
  randomUnit?: number
): { index: number; slice: SpinSlice } {
  const eligible = slices
    .map((slice, index) => ({ slice, index }))
    .filter(({ slice }) => {
      if (slice.weight <= 0) return false;
      if (typeof slice.stockLimit === "number" && slice.stockLimit > 0) {
        return (usedCountsBySliceId[slice.id] || 0) < slice.stockLimit;
      }
      return true;
    });

  if (eligible.length === 0) {
    const fallbackIdx = Math.max(0, slices.findIndex((s) => s.isNoPrize));
    return { index: fallbackIdx, slice: slices[fallbackIdx] || slices[0] };
  }

  const totalWeight = eligible.reduce((sum, item) => sum + item.slice.weight, 0);
  const r =
    typeof randomUnit === "number" && randomUnit >= 0 && randomUnit < 1
      ? randomUnit * totalWeight
      : (crypto.randomInt(0, 1_000_000) / 1_000_000) * totalWeight;

  let cumulative = 0;
  for (const item of eligible) {
    cumulative += item.slice.weight;
    if (r < cumulative) return item;
  }
  return eligible[eligible.length - 1];
}

function readEncryptedJson(encryptedConfig: string | null): Record<string, unknown> {
  if (!encryptedConfig) return {};
  try {
    const parsed = JSON.parse(decryptSecret(encryptedConfig)) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function hasChatDelegates(): boolean {
  const delegates = prisma as unknown as Record<string, unknown>;
  return (
    typeof delegates.whatsAppChat === "object" &&
    delegates.whatsAppChat !== null &&
    typeof delegates.whatsAppChatMessage === "object" &&
    delegates.whatsAppChatMessage !== null
  );
}

async function persistChatOut(input: {
  userId: string;
  remoteJid: string;
  contactPhone: string;
  contactName: string;
  messageId: string;
  text: string;
}): Promise<void> {
  if (!hasChatDelegates()) return;
  const now = new Date();
  const waMessageKey = `${input.userId}:${input.messageId}`;
  try {
    const chat = await prisma.whatsAppChat.upsert({
      where: {
        userId_remoteJid: { userId: input.userId, remoteJid: input.remoteJid },
      },
      update: {
        lastMessageText: input.text.slice(0, 280),
        lastMessageAt: now,
        lastDirection: "OUTBOUND",
      },
      create: {
        userId: input.userId,
        remoteJid: input.remoteJid,
        contactPhone: input.contactPhone,
        contactName: input.contactName,
        lastMessageText: input.text.slice(0, 280),
        lastMessageAt: now,
        lastDirection: "OUTBOUND",
        unreadCount: 0,
      },
      select: { id: true },
    });
    const exists = await prisma.whatsAppChatMessage.findUnique({
      where: { waMessageKey },
      select: { id: true },
    });
    if (!exists) {
      await prisma.whatsAppChatMessage.create({
        data: {
          userId: input.userId,
          chatId: chat.id,
          remoteJid: input.remoteJid,
          waMessageKey,
          direction: "OUTBOUND",
          sender: "HUMAN",
          text: input.text.slice(0, 4000),
          timestamp: now,
          status: "SENT",
        },
      });
    }
  } catch {
    // Non-fatal
  }
}

export async function sendGamificationWhatsAppReward(input: {
  userId: string;
  phone: string;
  name: string;
  rewardLabel: string;
  couponCode: string;
  birthday?: string | null;
  anniversary?: string | null;
  config: SpinCampaignConfig;
}): Promise<{
  status: "SENT" | "FAILED" | "NOT_CONFIGURED";
  provider: string | null;
  messageId: string | null;
  error: string | null;
}> {
  const normalizedPhone = normalizeBulkPhone(input.phone);
  if (!normalizedPhone) {
    return {
      status: "FAILED",
      provider: null,
      messageId: null,
      error: "Invalid phone number.",
    };
  }

  const renderedText = renderGamificationMessage(input.config.rewardMessageTemplate, {
    name: input.name,
    reward: input.rewardLabel,
    coupon: input.couponCode,
    business: input.config.businessName,
    validity: input.config.expiresDays,
    birthday: input.birthday,
    anniversary: input.anniversary,
  });

  const [waConn, qrList] = await Promise.all([
    prisma.integrationConnection.findFirst({
      where: { userId: input.userId, provider: "WHATSAPP_CLOUD", status: "CONNECTED" },
      select: { providerAccountId: true, encryptedConfig: true },
    }),
    prisma.whatsAppLinkSession.findMany({
      where: { userId: input.userId, status: "CONNECTED", revokedAt: null },
      orderBy: [{ connectedAt: "desc" }, { createdAt: "desc" }],
      select: { id: true, deviceName: true },
    }),
  ]);

  const waCfg = readEncryptedJson(waConn?.encryptedConfig ?? null);
  const waPhoneId =
    waConn?.providerAccountId ||
    (typeof waCfg.accountId === "string" ? waCfg.accountId : null);
  const waToken = typeof waCfg.apiKey === "string" ? waCfg.apiKey.trim() : null;
  const hasCloud = Boolean(waPhoneId && waToken);

  const pickQr = () => {
    if (input.config.deviceSessionId) {
      return qrList.find((q) => q.id === input.config.deviceSessionId) || null;
    }
    return qrList[0] || null;
  };

  const useCloud =
    input.config.providerMode === "CLOUD_API" ||
    (input.config.providerMode === "AUTO" && hasCloud);
  const useQr =
    input.config.providerMode === "QR_DEVICE" ||
    (input.config.providerMode === "AUTO" && !hasCloud && qrList.length > 0);

  if (useCloud) {
    if (!hasCloud) {
      return {
        status: "NOT_CONFIGURED",
        provider: "CLOUD_API",
        messageId: null,
        error: "WhatsApp Cloud API is not connected.",
      };
    }
    const version = process.env.META_GRAPH_VERSION?.trim() || "v27.0";
    const to = normalizedPhone.replace(/\D/g, "");
    const firstName = (input.name.trim().split(/\s+/)[0] || "Friend").slice(0, 60);
    const payload = input.config.templateName
      ? {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "template",
          template: {
            name: input.config.templateName,
            language: { code: input.config.templateLanguage || "en_US" },
            components: [
              {
                type: "body",
                parameters: [
                  { type: "text", text: firstName },
                  { type: "text", text: input.rewardLabel.slice(0, 80) },
                  { type: "text", text: input.couponCode },
                  { type: "text", text: String(input.config.expiresDays) },
                ],
              },
            ],
          },
        }
      : {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "text",
          text: { body: renderedText.slice(0, 4096), preview_url: false },
        };

    try {
      const res = await fetch(
        `https://graph.facebook.com/${version}/${encodeURIComponent(waPhoneId!)}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${waToken!}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          cache: "no-store",
          signal: AbortSignal.timeout(12_000),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string; code?: number };
      };
      if (!res.ok) {
        const hint =
          json.error?.code === 131047
            ? " (24h window closed — select an approved Meta template)"
            : "";
        return {
          status: "FAILED",
          provider: "CLOUD_API",
          messageId: null,
          error: `${json.error?.message || `Meta HTTP ${res.status}`}${hint}`.slice(0, 180),
        };
      }
      const messageId =
        json.messages?.[0]?.id || `spin_cloud:${crypto.randomUUID().slice(0, 12)}`;
      await persistChatOut({
        userId: input.userId,
        remoteJid: makeCloudScopedJid(waPhoneId!, normalizedPhone),
        contactPhone: normalizedPhone,
        contactName: input.name,
        messageId,
        text: renderedText,
      });
      return {
        status: "SENT",
        provider: "CLOUD_API",
        messageId,
        error: null,
      };
    } catch {
      return {
        status: "FAILED",
        provider: "CLOUD_API",
        messageId: null,
        error: "Could not reach Meta Cloud API.",
      };
    }
  }

  if (useQr) {
    const qr = pickQr();
    if (!qr) {
      return {
        status: "NOT_CONFIGURED",
        provider: "QR_DEVICE",
        messageId: null,
        error: "No connected WhatsApp QR device available.",
      };
    }
    const rawJid = `${normalizedPhone.replace(/\D/g, "")}@s.whatsapp.net`;
    const scopedJid = makeDeviceScopedJid(qr.id, rawJid);
    const clientMsgId = `spin:${crypto.randomUUID().slice(0, 14)}`;
    try {
      const ok = isBridgeConfigured()
        ? await sendBridgeTextMessage(input.userId, scopedJid, renderedText, qr.id)
        : isDaemonEnabled()
          ? (
              await waitForDaemonCommand(
                await queueDaemonCommand({
                  userId: input.userId,
                  sessionId: qr.id,
                  type: "SEND_TEXT",
                  payload: {
                    recipientJid: scopedJid,
                    text: renderedText,
                    clientMsgId,
                  },
                  ttlMs: 25_000,
                }),
                15_000
              )
            ).status === "DONE"
          : await sendLinkedWhatsAppMessage(input.userId, scopedJid, renderedText, qr.id);

      if (!ok) {
        return {
          status: "FAILED",
          provider: `QR:${qr.deviceName || "Linked"}`,
          messageId: null,
          error: "Linked WhatsApp device could not confirm send.",
        };
      }
      await persistChatOut({
        userId: input.userId,
        remoteJid: scopedJid,
        contactPhone: normalizedPhone,
        contactName: input.name,
        messageId: clientMsgId,
        text: renderedText,
      });
      return {
        status: "SENT",
        provider: `QR:${qr.deviceName || "Linked"}`,
        messageId: clientMsgId,
        error: null,
      };
    } catch (err) {
      return {
        status: "FAILED",
        provider: `QR:${qr.deviceName || "Linked"}`,
        messageId: null,
        error: err instanceof Error ? err.message.slice(0, 180) : "QR send failed.",
      };
    }
  }

  return {
    status: "NOT_CONFIGURED",
    provider: null,
    messageId: null,
    error: "No WhatsApp sender connected (Cloud API or QR Device).",
  };
}

export async function upsertGamificationLead(input: {
  userId: string;
  campaignId: string;
  slug: string;
  name: string;
  phone: string;
  email?: string | null;
  birthday?: string | null;
  anniversary?: string | null;
  familyDetails?: SpinFamilyDetails | null;
  rewardLabel: string;
  couponCode: string;
}): Promise<boolean> {
  const digits = input.phone.replace(/\D/g, "");
  const tail = digits.length >= 10 ? digits.slice(-10) : digits;
  const familyText = formatFamilyDetailsSummary(input.familyDetails);
  const noteLines = [
    `Spin & Win (${input.slug}) · Reward: ${input.rewardLabel} · Coupon: ${input.couponCode}`,
    input.email ? `Email: ${input.email}` : "",
    input.birthday ? `Birthday: ${input.birthday}` : "",
    input.anniversary ? `Anniversary: ${input.anniversary}` : "",
    familyText ? `Family: ${familyText}` : "",
  ].filter(Boolean);
  const noteEntry = noteLines.join(" | ");

  const existing = await prisma.lead.findFirst({
    where: {
      userId: input.userId,
      OR: [
        { phone: input.phone },
        ...(tail.length >= 10 ? [{ phone: { endsWith: tail } }] : []),
      ],
    },
  });

  if (existing) {
    const tagSet = new Set(
      (existing.tags || "")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
    );
    tagSet.add("gamification");
    tagSet.add("spin-win");
    tagSet.add(input.slug.slice(0, 32));
    await prisma.lead.update({
      where: { id: existing.id },
      data: {
        fullName: input.name.slice(0, 120),
        ...(input.email && !existing.email ? { email: input.email.slice(0, 160) } : {}),
        tags: Array.from(tagSet).join(",").slice(0, 240),
        notes: [existing.notes, noteEntry].filter(Boolean).join("\n").slice(0, 2000),
      },
    });
    return false;
  }

  await prisma.lead.create({
    data: {
      userId: input.userId,
      campaignId: input.campaignId,
      fullName: input.name.slice(0, 120),
      phone: input.phone,
      ...(input.email ? { email: input.email.slice(0, 160) } : {}),
      sourceChannel: "WHATSAPP",
      stage: "NEW",
      estimatedValueCents: 0,
      tags: `gamification,spin-win,${input.slug.slice(0, 32)}`,
      notes: noteEntry.slice(0, 2000),
    },
  });

  const now = new Date();
  await Promise.all([
    prisma.automationWorkflow
      .updateMany({
        where: { userId: input.userId, isActive: true, triggerType: "LEAD_CREATED" },
        data: { executionCount: { increment: 1 }, lastExecutedAt: now },
      })
      .catch(() => undefined),
    prisma.notification
      .create({
        data: {
          userId: input.userId,
          title: "New Spin & Win Lead!",
          message: `${input.name} (${input.phone}) won "${input.rewardLabel}" (${input.couponCode}).`,
          category: "LEAD",
          actionUrl: "/gamification",
        },
      })
      .catch(() => undefined),
  ]);

  return true;
}

export async function getPublicSpinCampaignBySlug(slug: string) {
  const clean = slugifySpinSlug(slug);
  if (!clean) return null;
  const campaign = await prisma.campaign.findFirst({
    where: { type: GAMIFICATION_CAMPAIGN_TYPE, footerText: clean },
    select: {
      id: true,
      userId: true,
      name: true,
      status: true,
      actionsJson: true,
    },
  });
  if (!campaign) return null;
  const config = decodeSpinConfig(campaign.actionsJson, clean);
  return { campaign, config };
}
