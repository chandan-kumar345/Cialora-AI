import { suggestReply } from "@/lib/ai-reply-engine";
import { prisma } from "@/lib/db";

export const LINKED_DEVICES_PHONE_ID = "LINKED_DEVICES";
export const LINKED_DEVICE_PREFIX = "LINKED_DEVICE:";

export function makeLinkedDevicePhoneId(sessionId?: string | null): string {
  return sessionId ? `${LINKED_DEVICE_PREFIX}${sessionId}` : LINKED_DEVICES_PHONE_ID;
}

export function isLinkedDevicePhoneId(phoneNumberId: string | null | undefined): boolean {
  return (
    phoneNumberId === LINKED_DEVICES_PHONE_ID ||
    Boolean(phoneNumberId?.startsWith(LINKED_DEVICE_PREFIX))
  );
}

export function extractLinkedSessionId(phoneNumberId: string | null | undefined): string | null {
  if (!phoneNumberId?.startsWith(LINKED_DEVICE_PREFIX)) return null;
  const id = phoneNumberId.slice(LINKED_DEVICE_PREFIX.length).trim();
  return id || null;
}

/**
 * Evaluates an inbound Linked Devices message against the workspace's FAQ rules
 * and AI configuration, auto-sending confident replies or queueing for review.
 */
export async function sendLinkedReplyDecision(input: {
  userId: string;
  sessionId?: string | null;
  remoteJid: string;
  messageId: string;
  body: string;
  customerMessageAt: Date;
  sendText?: (targetJid: string, replyText: string) => Promise<boolean>;
  deferSend?: boolean;
}): Promise<{ eventId: string | null; sendReply: string | null; skipped?: boolean }> {
  const {
    userId,
    sessionId = null,
    remoteJid,
    messageId,
    body,
    customerMessageAt,
    sendText,
    deferSend = false,
  } = input;
  const now = new Date();
  const phoneId = makeLinkedDevicePhoneId(sessionId);

  const [, settings, rules, examples, recentMessages] = await Promise.all([
    prisma.whatsAppLinkSession
      .updateMany({
        where: {
          userId,
          ...(sessionId ? { id: sessionId } : {}),
          status: "CONNECTED",
          revokedAt: null,
        },
        data: { lastActiveAt: now },
      })
      .catch(() => undefined),
    prisma.aiReplySettings.findUnique({ where: { userId } }),
    prisma.aiReplyRule.findMany({
      where: { userId, isActive: true },
      orderBy: { priority: "asc" },
    }),
    prisma.aiReplyExample.findMany({
      where: { userId, isActive: true },
      orderBy: { createdAt: "desc" },
      take: 12,
    }),
    prisma.whatsAppChatMessage.findMany({
      where: {
        userId,
        remoteJid,
        waMessageKey: { notIn: [messageId, `${userId}:${messageId}`] },
        timestamp: { lte: customerMessageAt },
      },
      orderBy: { timestamp: "desc" },
      take: 10,
      select: { direction: true, sender: true, text: true, timestamp: true },
    }),
  ]);

  if (!settings?.enabled) return { eventId: null, sendReply: null };

  const conversationHistory = recentMessages
    .reverse()
    .map((m) => ({
      role: (m.direction === "OUTBOUND" ? "business" : "customer") as
        | "customer"
        | "business",
      sender: m.sender,
      text: m.text,
      timestampMs: m.timestamp.getTime(),
    }));

  const suggestion = await suggestReply({
    customerMessage: body,
    settings,
    rules,
    examples,
    conversationHistory,
  });

  const uniqueMsgId = sessionId
    ? `wa_link:${userId}:${sessionId}:${messageId}`
    : `wa_link:${userId}:${messageId}`;

  if (suggestion.shouldReply === false) {
    try {
      const created = await prisma.aiReplyEvent.create({
        data: {
          userId,
          metaMessageId: uniqueMsgId,
          phoneNumberId: phoneId,
          contactWaId: remoteJid,
          customerMessage: body,
          customerMessageAt,
          suggestedReply: null,
          sentReply: null,
          source: suggestion.source,
          status: "SKIPPED",
          confidence: suggestion.confidence,
          errorCode:
            suggestion.reason?.slice(0, 120) ??
            "Conversation closed / acknowledgement — no reply sent.",
        },
        select: { id: true },
      });
      return { eventId: created.id, sendReply: null, skipped: true };
    } catch (err) {
      if (err && typeof err === "object" && "code" in err && err.code === "P2002") {
        return { eventId: null, sendReply: null, skipped: true };
      }
      throw err;
    }
  }

  const sendAutomatically =
    settings.mode === "AUTO" &&
    !suggestion.needsReview &&
    Boolean(suggestion.reply.trim()) &&
    suggestion.confidence >= settings.confidenceThreshold;

  let eventId: string | null = null;

  try {
    const created = await prisma.aiReplyEvent.create({
      data: {
        userId,
        metaMessageId: uniqueMsgId,
        phoneNumberId: phoneId,
        contactWaId: remoteJid,
        customerMessage: body,
        customerMessageAt,
        suggestedReply: suggestion.reply || null,
        source: suggestion.source,
        status: sendAutomatically ? "SENDING" : "PENDING_REVIEW",
        confidence: suggestion.confidence,
        errorCode: suggestion.reason?.slice(0, 120) ?? null,
      },
      select: { id: true },
    });
    eventId = created.id;
  } catch (err) {
    // Ignore duplicate message events (P2002)
    if (err && typeof err === "object" && "code" in err && err.code === "P2002") {
      return { eventId: null, sendReply: null };
    }
    throw err;
  }

  if (!sendAutomatically || !eventId) return { eventId, sendReply: null };
  if (deferSend || !sendText) {
    return { eventId, sendReply: suggestion.reply };
  }

  const sent = await sendText(remoteJid, suggestion.reply);
  await prisma.aiReplyEvent
    .update({
      where: { id: eventId },
      data: {
        status: sent ? "SENT" : "SEND_FAILED",
        sentReply: sent ? suggestion.reply : null,
        errorCode: sent ? null : "LINKED_DEVICE_SEND_FAILED",
      },
    })
    .catch(() => undefined);

  return { eventId, sendReply: null };
}
