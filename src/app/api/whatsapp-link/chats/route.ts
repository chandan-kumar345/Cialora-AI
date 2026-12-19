import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";
import { sendLinkedWhatsAppMessage } from "@/lib/whatsapp-baileys";
import { LINKED_DEVICES_PHONE_ID } from "@/lib/whatsapp-baileys-replies";
import {
  isBridgeConfigured,
  isDaemonEnabled,
  queueDaemonCommand,
  sendBridgeTextMessage,
  waitForDaemonCommand,
} from "@/lib/whatsapp-link";

export const runtime = "nodejs";

const sendChatSchema = z.object({
  remoteJid: z.string().trim().min(5).max(120),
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

interface ChatSummaryDto {
  id: string;
  remoteJid: string;
  contactPhone: string | null;
  contactName: string | null;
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

function buildFallbackFromEvents(
  events: Array<{
    id: string;
    contactWaId: string;
    customerMessage: string;
    customerMessageAt: Date;
    sentReply: string | null;
    source: string;
    status: string;
    updatedAt: Date;
  }>,
  requestedJid: string | null
): { chats: ChatSummaryDto[]; messages: ChatMessageDto[]; activeJid: string | null } {
  const map = new Map<string, ChatSummaryDto>();
  const messagesByJid = new Map<string, ChatMessageDto[]>();

  for (const ev of [...events].reverse()) {
    const jid = ev.contactWaId;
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
      contactPhone: formatPhoneFromJid(jid),
      contactName: null,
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

    const activeLink = await prisma.whatsAppLinkSession.findFirst({
      where: { userId: user.id, status: "CONNECTED", revokedAt: null },
      select: { id: true, deviceName: true, phoneLabel: true, lastActiveAt: true },
    });

    if (!hasChatDelegates()) {
      const events = await prisma.aiReplyEvent.findMany({
        where: { userId: user.id, phoneNumberId: LINKED_DEVICES_PHONE_ID },
        orderBy: { createdAt: "desc" },
        take: 100,
      });
      const fb = buildFallbackFromEvents(events, requestedJid);
      return apiOk({
        connected: Boolean(activeLink),
        deviceName: activeLink?.deviceName ?? null,
        phoneLabel: activeLink?.phoneLabel ?? null,
        syncedFromEvents: true,
        ...fb,
      });
    }

    const chats = await prisma.whatsAppChat.findMany({
      where: { userId: user.id },
      orderBy: { lastMessageAt: "desc" },
      take: 50,
    });

    if (chats.length === 0) {
      const events = await prisma.aiReplyEvent.findMany({
        where: { userId: user.id, phoneNumberId: LINKED_DEVICES_PHONE_ID },
        orderBy: { createdAt: "desc" },
        take: 100,
      });
      const fb = buildFallbackFromEvents(events, requestedJid);
      return apiOk({
        connected: Boolean(activeLink),
        deviceName: activeLink?.deviceName ?? null,
        phoneLabel: activeLink?.phoneLabel ?? null,
        syncedFromEvents: fb.chats.length > 0,
        ...fb,
      });
    }

    const activeJid =
      requestedJid && chats.some((c) => c.remoteJid === requestedJid)
        ? requestedJid
        : chats[0]?.remoteJid ?? null;

    let messages: ChatMessageDto[] = [];
    if (activeJid) {
      const activeChat = chats.find((c) => c.remoteJid === activeJid);
      if (activeChat && activeChat.unreadCount > 0 && requestedJid) {
        await prisma.whatsAppChat
          .updateMany({
            where: { id: activeChat.id, userId: user.id },
            data: { unreadCount: 0 },
          })
          .catch(() => undefined);
      }

      const rawMessages = await prisma.whatsAppChatMessage.findMany({
        where: { userId: user.id, remoteJid: activeJid },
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
      connected: Boolean(activeLink),
      deviceName: activeLink?.deviceName ?? null,
      phoneLabel: activeLink?.phoneLabel ?? null,
      syncedFromEvents: false,
      activeJid,
      chats: chats.map((c) => ({
        id: c.id,
        remoteJid: c.remoteJid,
        contactPhone: c.contactPhone,
        contactName: c.contactName,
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
    const activeLink = await prisma.whatsAppLinkSession.findFirst({
      where: { userId: user.id, status: "CONNECTED", revokedAt: null },
      select: { id: true },
    });
    if (!activeLink) {
      return apiError(
        "Connect WhatsApp via Linked Devices QR before sending messages.",
        409
      );
    }

    const clientMsgId = `manual:${crypto.randomUUID().slice(0, 16)}`;
    const sent = isBridgeConfigured()
      ? await sendBridgeTextMessage(user.id, body.remoteJid, body.text)
      : isDaemonEnabled()
        ? (
            await waitForDaemonCommand(
              await queueDaemonCommand({
                userId: user.id,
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
        : await sendLinkedWhatsAppMessage(user.id, body.remoteJid, body.text);

    if (!sent) {
      return apiError(
        "WhatsApp could not confirm message delivery. Check your linked device status and try again.",
        502
      );
    }

    const now = new Date();
    if (hasChatDelegates()) {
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
          contactPhone: formatPhoneFromJid(body.remoteJid),
          lastMessageText: body.text.slice(0, 280),
          lastMessageAt: now,
          lastDirection: "OUTBOUND",
          unreadCount: 0,
        },
      });

      const waMessageKey = `${user.id}:${clientMsgId}`;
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
        id: clientMsgId,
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
