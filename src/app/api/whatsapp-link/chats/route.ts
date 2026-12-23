import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";
import {
  getWhatsAppCredentials,
  sendWhatsAppTextDetailed,
} from "@/lib/ai-reply-engine";
import { sendLinkedWhatsAppMessage } from "@/lib/whatsapp-baileys";
import {
  extractLinkedSessionId,
  isLinkedDevicePhoneId,
} from "@/lib/whatsapp-baileys-replies";
import {
  isBridgeConfigured,
  isDaemonEnabled,
  makeCloudScopedJid,
  makeDeviceScopedJid,
  parseScopedJid,
  queueDaemonCommand,
  sendBridgeTextMessage,
  waitForDaemonCommand,
} from "@/lib/whatsapp-link";

export const runtime = "nodejs";

const sendChatSchema = z.object({
  remoteJid: z.string().trim().min(5).max(240),
  text: z.string().trim().min(1).max(4000),
});

function formatPhoneFromJid(jid: string): string | null {
  if (!jid || jid.endsWith("@lid")) return null;
  const digits = jid.split("@")[0]?.split(":")[0]?.replace(/\D/g, "") ?? "";
  if (digits.length < 7 || digits.length > 15) return null;
  return `+${digits}`;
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

interface ConnectedDeviceBrief {
  id: string;
  label: string;
  type: "QR" | "CLOUD_API";
}

interface ChatSummaryDto {
  id: string;
  remoteJid: string;
  contactPhone: string | null;
  contactName: string | null;
  displayPhone: string | null;
  channel: "CLOUD_API" | "QR";
  deviceId: string | null;
  deviceLabel: string;
  lastMessageText: string;
  lastMessageAt: string;
  lastDirection: string;
  unreadCount: number;
}

interface ChatMessageDto {
  id: string;
  remoteJid: string;
  direction: string;
  sender: string;
  text: string;
  mediaType?: string;
  mediaMetaJson?: string | null;
  timestamp: string;
  status: string;
}

function resolveChatMeta(
  remoteJid: string,
  activeLinks: Array<{ id: string; deviceName: string | null; phoneLabel: string | null }>,
  cloudConn: { displayName: string; providerAccountId: string | null } | null
): {
  channel: "CLOUD_API" | "QR";
  deviceId: string | null;
  deviceLabel: string;
  displayPhone: string | null;
} {
  const parsed = parseScopedJid(remoteJid);
  if (parsed.kind === "cloud") {
    return {
      channel: "CLOUD_API",
      deviceId: "cloud",
      deviceLabel: cloudConn?.displayName || "Cloud API",
      displayPhone: formatPhoneFromJid(parsed.rawJid) || `+${parsed.waId}`,
    };
  }
  if (parsed.kind === "device") {
    const matched = activeLinks.find((s) => s.id === parsed.sessionId);
    return {
      channel: "QR",
      deviceId: parsed.sessionId,
      deviceLabel: matched?.deviceName || matched?.phoneLabel || "Linked Device",
      displayPhone: formatPhoneFromJid(parsed.rawJid),
    };
  }
  const first = activeLinks[0];
  return {
    channel: "QR",
    deviceId: first?.id ?? "legacy",
    deviceLabel: first?.deviceName || first?.phoneLabel || "Linked Device",
    displayPhone: formatPhoneFromJid(parsed.rawJid),
  };
}

function matchesDeviceFilter(
  meta: { channel: "CLOUD_API" | "QR"; deviceId: string | null },
  deviceFilter: string
): boolean {
  if (!deviceFilter || deviceFilter === "all") return true;
  if (deviceFilter === "cloud") return meta.channel === "CLOUD_API";
  return meta.deviceId === deviceFilter;
}

function buildFallbackFromEvents(
  events: Array<{
    id: string;
    phoneNumberId: string;
    contactWaId: string;
    customerMessage: string;
    customerMessageAt: Date;
    sentReply: string | null;
    source: string;
    status: string;
    updatedAt: Date;
  }>,
  requestedJid: string | null,
  activeLinks: Array<{ id: string; deviceName: string | null; phoneLabel: string | null }>,
  cloudConn: { displayName: string; providerAccountId: string | null } | null,
  deviceFilter: string
): { chats: ChatSummaryDto[]; messages: ChatMessageDto[]; activeJid: string | null } {
  const map = new Map<string, ChatSummaryDto>();
  const messagesByJid = new Map<string, ChatMessageDto[]>();

  for (const ev of [...events].reverse()) {
    const linked = isLinkedDevicePhoneId(ev.phoneNumberId);
    const linkedSessionId = extractLinkedSessionId(ev.phoneNumberId);
    const parsedExisting = parseScopedJid(ev.contactWaId);
    const jid =
      parsedExisting.kind !== "legacy"
        ? ev.contactWaId
        : linked
          ? linkedSessionId
            ? makeDeviceScopedJid(linkedSessionId, ev.contactWaId)
            : ev.contactWaId
          : makeCloudScopedJid(ev.phoneNumberId, ev.contactWaId);

    const meta = resolveChatMeta(jid, activeLinks, cloudConn);
    if (!matchesDeviceFilter(meta, deviceFilter)) continue;

    const list = messagesByJid.get(jid) ?? [];
    list.push({
      id: `ev-in-${ev.id}`,
      remoteJid: jid,
      direction: "INBOUND",
      sender: "CUSTOMER",
      text: ev.customerMessage,
      timestamp: ev.customerMessageAt.toISOString(),
      status: "RECEIVED",
    });
    let latestText = ev.customerMessage;
    let latestAt = ev.customerMessageAt;
    let latestDir = "INBOUND";
    if (ev.sentReply && ev.status === "SENT") {
      list.push({
        id: `ev-out-${ev.id}`,
        remoteJid: jid,
        direction: "OUTBOUND",
        sender: ev.source || "AI",
        text: ev.sentReply,
        timestamp: ev.updatedAt.toISOString(),
        status: "SENT",
      });
      latestText = ev.sentReply;
      latestAt = ev.updatedAt;
      latestDir = "OUTBOUND";
    }
    messagesByJid.set(jid, list);

    const existing = map.get(jid);
    const pendingInc = ev.status === "PENDING_REVIEW" ? 1 : 0;
    map.set(jid, {
      id: existing?.id ?? `ev-chat-${ev.id}`,
      remoteJid: jid,
      contactPhone: meta.displayPhone,
      contactName: null,
      displayPhone: meta.displayPhone,
      channel: meta.channel,
      deviceId: meta.deviceId,
      deviceLabel: meta.deviceLabel,
      lastMessageText: latestText.slice(0, 280),
      lastMessageAt: latestAt.toISOString(),
      lastDirection: latestDir,
      unreadCount: (existing?.unreadCount ?? 0) + pendingInc,
    });
  }

  const chats = Array.from(map.values()).sort(
    (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
  );
  const activeJid =
    requestedJid && map.has(requestedJid) ? requestedJid : chats[0]?.remoteJid ?? null;
  const messages = activeJid ? messagesByJid.get(activeJid) ?? [] : [];
  return { chats, messages, activeJid };
}

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const requestedJid = request.nextUrl.searchParams.get("jid")?.trim() || null;
    const deviceFilter = request.nextUrl.searchParams.get("device")?.trim() || "all";

    const [activeLinks, cloudConn] = await Promise.all([
      prisma.whatsAppLinkSession.findMany({
        where: { userId: user.id, status: "CONNECTED", revokedAt: null },
        orderBy: [{ connectedAt: "desc" }, { createdAt: "desc" }],
        select: { id: true, deviceName: true, phoneLabel: true, lastActiveAt: true },
      }),
      prisma.integrationConnection.findFirst({
        where: {
          userId: user.id,
          provider: "WHATSAPP_CLOUD",
          status: "CONNECTED",
          providerAccountId: { not: null },
        },
        select: { displayName: true, providerAccountId: true },
      }),
    ]);

    const connectedDevices: ConnectedDeviceBrief[] = [
      ...(cloudConn
        ? [
            {
              id: "cloud",
              label: cloudConn.displayName || "Cloud API",
              type: "CLOUD_API" as const,
            },
          ]
        : []),
      ...activeLinks.map((s) => ({
        id: s.id,
        label: s.deviceName || s.phoneLabel || "Linked Device",
        type: "QR" as const,
      })),
    ];

    const primaryLink = activeLinks[0] ?? null;
    const basePayload = {
      connected: activeLinks.length > 0 || Boolean(cloudConn),
      cloudConnected: Boolean(cloudConn),
      linkedCount: activeLinks.length,
      connectedDevices,
      deviceName: primaryLink?.deviceName ?? cloudConn?.displayName ?? null,
      phoneLabel: primaryLink?.phoneLabel ?? null,
    };

    if (!hasChatDelegates()) {
      const events = await prisma.aiReplyEvent.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 150,
      });
      const fb = buildFallbackFromEvents(
        events,
        requestedJid,
        activeLinks,
        cloudConn,
        deviceFilter
      );
      return apiOk({ ...basePayload, syncedFromEvents: true, ...fb });
    }

    const allChats = await prisma.whatsAppChat.findMany({
      where: { userId: user.id },
      orderBy: { lastMessageAt: "desc" },
      take: 100,
    });

    if (allChats.length === 0) {
      const events = await prisma.aiReplyEvent.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 150,
      });
      const fb = buildFallbackFromEvents(
        events,
        requestedJid,
        activeLinks,
        cloudConn,
        deviceFilter
      );
      return apiOk({ ...basePayload, syncedFromEvents: fb.chats.length > 0, ...fb });
    }

    const annotatedAll = allChats.map((c) => {
      const meta = resolveChatMeta(c.remoteJid, activeLinks, cloudConn);
      return { raw: c, meta };
    });
    const filtered = annotatedAll.filter(({ meta }) =>
      matchesDeviceFilter(meta, deviceFilter)
    );

    const activeEntry =
      (requestedJid && filtered.find(({ raw }) => raw.remoteJid === requestedJid)) ||
      filtered[0] ||
      null;
    const activeJid = activeEntry?.raw.remoteJid ?? null;

    let messages: ChatMessageDto[] = [];
    if (activeEntry) {
      if (activeEntry.raw.unreadCount > 0 && requestedJid) {
        await prisma.whatsAppChat
          .updateMany({
            where: { id: activeEntry.raw.id, userId: user.id },
            data: { unreadCount: 0 },
          })
          .catch(() => undefined);
      }

      const rawMessages = await prisma.whatsAppChatMessage.findMany({
        where: { userId: user.id, remoteJid: activeEntry.raw.remoteJid },
        orderBy: { timestamp: "asc" },
        take: 100,
      });
      messages = rawMessages.map((m) => ({
        id: m.id,
        remoteJid: m.remoteJid,
        direction: m.direction,
        sender: m.sender,
        text: m.text,
        mediaType: m.mediaType || "NONE",
        mediaMetaJson: m.mediaMetaJson ?? null,
        timestamp: m.timestamp.toISOString(),
        status: m.status,
      }));
    }

    return apiOk({
      ...basePayload,
      syncedFromEvents: false,
      activeJid,
      chats: filtered.map(({ raw: c, meta }) => ({
        id: c.id,
        remoteJid: c.remoteJid,
        contactPhone: c.contactPhone || meta.displayPhone,
        contactName: c.contactName,
        displayPhone: meta.displayPhone,
        channel: meta.channel,
        deviceId: meta.deviceId,
        deviceLabel: meta.deviceLabel,
        lastMessageText: c.lastMessageText,
        lastMessageAt: c.lastMessageAt.toISOString(),
        lastDirection: c.lastDirection,
        unreadCount: c.remoteJid === requestedJid ? 0 : c.unreadCount,
      })),
      messages,
    });
  });
}

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const body = sendChatSchema.parse(await request.json());
    const parsed = parseScopedJid(body.remoteJid);
    const clientMsgId = `manual:${crypto.randomUUID().slice(0, 16)}`;

    let sent = false;
    let providerMessageId: string | undefined;

    if (parsed.kind === "cloud") {
      const credentials = await getWhatsAppCredentials(user.id, parsed.phoneNumberId);
      if (!credentials) {
        return apiError(
          "This WhatsApp Cloud API number is not connected. Reconnect it under Integrations.",
          409
        );
      }
      const res = await sendWhatsAppTextDetailed({
        phoneNumberId: parsed.phoneNumberId,
        recipient: parsed.waId,
        accessToken: credentials.accessToken,
        text: body.text,
      });
      if (!res.ok) {
        return apiError(
          res.error || "Meta Cloud API could not deliver this message.",
          502
        );
      }
      sent = true;
      providerMessageId = res.messageId;
    } else {
      const targetLink =
        parsed.kind === "device"
          ? await prisma.whatsAppLinkSession.findFirst({
              where: {
                id: parsed.sessionId,
                userId: user.id,
                status: "CONNECTED",
                revokedAt: null,
              },
              select: { id: true },
            })
          : await prisma.whatsAppLinkSession.findFirst({
              where: { userId: user.id, status: "CONNECTED", revokedAt: null },
              orderBy: [{ connectedAt: "desc" }, { createdAt: "desc" }],
              select: { id: true },
            });

      if (!targetLink) {
        return apiError(
          "This WhatsApp linked device is disconnected. Reconnect it before sending messages.",
          409
        );
      }

      const sendSessionId = parsed.kind === "device" ? parsed.sessionId : targetLink.id;
      sent = isBridgeConfigured()
        ? await sendBridgeTextMessage(
            user.id,
            body.remoteJid,
            body.text,
            sendSessionId
          )
        : isDaemonEnabled()
          ? (
              await waitForDaemonCommand(
                await queueDaemonCommand({
                  userId: user.id,
                  sessionId: sendSessionId,
                  type: "SEND_TEXT",
                  payload: {
                    recipientJid: body.remoteJid,
                    text: body.text,
                    clientMsgId,
                  },
                  ttlMs: 25_000,
                }),
                15_000
              )
            ).status === "DONE"
          : await sendLinkedWhatsAppMessage(
              user.id,
              body.remoteJid,
              body.text,
              sendSessionId
            );
    }

    if (!sent) {
      return apiError(
        "WhatsApp could not confirm message delivery. Check your connection status and try again.",
        502
      );
    }

    const now = new Date();
    const messageKeyId = providerMessageId || clientMsgId;
    if (hasChatDelegates()) {
      const displayPhone = formatPhoneFromJid(parsed.rawJid);
      const chat = await prisma.whatsAppChat.upsert({
        where: {
          userId_remoteJid: { userId: user.id, remoteJid: body.remoteJid },
        },
        update: {
          lastMessageText: body.text.slice(0, 280),
          lastMessageAt: now,
          lastDirection: "OUTBOUND",
        },
        create: {
          userId: user.id,
          remoteJid: body.remoteJid,
          contactPhone: displayPhone,
          lastMessageText: body.text.slice(0, 280),
          lastMessageAt: now,
          lastDirection: "OUTBOUND",
          unreadCount: 0,
        },
      });

      const waMessageKey = `${user.id}:${messageKeyId}`;
      const existing = await prisma.whatsAppChatMessage.findUnique({
        where: { waMessageKey },
      });
      if (!existing) {
        await prisma.whatsAppChatMessage.create({
          data: {
            userId: user.id,
            chatId: chat.id,
            remoteJid: body.remoteJid,
            waMessageKey,
            direction: "OUTBOUND",
            sender: "HUMAN",
            text: body.text,
            timestamp: now,
            status: "SENT",
          },
        });
      }
    }

    return apiOk({
      ok: true,
      message: {
        id: messageKeyId,
        remoteJid: body.remoteJid,
        direction: "OUTBOUND",
        sender: "HUMAN",
        text: body.text,
        timestamp: now.toISOString(),
        status: "SENT",
      },
    });
  });
}
