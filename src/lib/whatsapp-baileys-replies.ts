import { suggestReply } from "@/lib/ai-reply-engine";
import { prisma } from "@/lib/db";

export const LINKED_DEVICES_PHONE_ID = "LINKED_DEVICES";

/**
 * Evaluates an inbound Linked Devices message against the workspace's FAQ rules
 * and AI configuration, auto-sending confident replies or queueing for review.
 */
export async function sendLinkedReplyDecision(input: {
  userId: string;
  remoteJid: string;
  messageId: string;
  body: string;
  customerMessageAt: Date;
  sendText?: (targetJid: string, replyText: string) => Promise<boolean>;
  deferSend?: boolean;
}): Promise<{ eventId: string | null; sendReply: string | null }> {
  const {
    userId,
    remoteJid,
    messageId,
    body,
    customerMessageAt,
    sendText,
    deferSend = false,
  } = input;
  const now = new Date();

  await prisma.whatsAppLinkSession
    .updateMany({
      where: { userId, status: "CONNECTED", revokedAt: null },
      data: { lastActiveAt: now },
    })
    .catch(() => undefined);

  const [settings, rules, examples, recentMessages] = await Promise.all([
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
      take: 12,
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

  const sendAutomatically =
    settings.mode === "AUTO" &&
    !suggestion.needsReview &&
    Boolean(suggestion.reply.trim()) &&
    suggestion.confidence >= settings.confidenceThreshold;

  const uniqueMsgId = `wa_link:${userId}:${messageId}`;
  let eventId: string | null = null;

  try {
    const created = await prisma.aiReplyEvent.create({
      data: {
        userId,
        metaMessageId: uniqueMsgId,
        phoneNumberId: LINKED_DEVICES_PHONE_ID,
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
