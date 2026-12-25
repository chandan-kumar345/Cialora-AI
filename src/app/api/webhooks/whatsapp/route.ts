import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  getWhatsAppCredentials,
  sendWhatsAppSuggestion,
  suggestReply,
  type ReplySuggestion,
} from "@/lib/ai-reply-engine";
import { makeCloudScopedJid } from "@/lib/whatsapp-link";
import { handleLoyaltyWhatsAppWebhookStatus } from "@/lib/loyalty";

export const runtime = "nodejs";

type WhatsAppReferral = {
  source_url?: string;
  source_type?: string;
  headline?: string;
  body?: string;
  ctwa_clid?: string;
};

type WhatsAppMessage = {
  id?: string;
  from?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string };
  interactive?: {
    button_reply?: { title?: string };
    list_reply?: { title?: string };
  };
  image?: { caption?: string };
  video?: { caption?: string };
  document?: { caption?: string };
  referral?: WhatsAppReferral;
};

function hasChatDelegates(): boolean {
  const delegates = prisma as unknown as Record<string, unknown>;
  return (
    typeof delegates.whatsAppChat === "object" &&
    delegates.whatsAppChat !== null &&
    typeof delegates.whatsAppChatMessage === "object" &&
    delegates.whatsAppChatMessage !== null
  );
}

function extractMessageText(message: WhatsAppMessage): string {
  switch (message.type) {
    case "text":
      return message.text?.body?.trim() || "";
    case "button":
      return message.button?.text?.trim() || "";
    case "interactive":
      return (
        message.interactive?.button_reply?.title?.trim() ||
        message.interactive?.list_reply?.title?.trim() ||
        ""
      );
    case "image":
      return message.image?.caption?.trim() || "";
    case "video":
      return message.video?.caption?.trim() || "";
    case "document":
      return message.document?.caption?.trim() || "";
    default:
      return message.text?.body?.trim() || "";
  }
}

function formatCloudPhone(waId: string): string | null {
  const digits = waId.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  return `+${digits}`;
}

async function persistCloudChatMessage(input: {
  userId: string;
  remoteJid: string;
  contactWaId: string;
  contactName?: string | null;
  waMessageKey: string;
  direction: "INBOUND" | "OUTBOUND";
  sender: string;
  text: string;
  timestamp: Date;
  status: string;
  incrementUnread?: boolean;
  mediaType?: string;
  mediaMetaJson?: string | null;
}): Promise<void> {
  if (!hasChatDelegates()) return;
  try {
    const contactPhone = formatCloudPhone(input.contactWaId);
    const chat = await prisma.whatsAppChat.upsert({
      where: {
        userId_remoteJid: { userId: input.userId, remoteJid: input.remoteJid },
      },
      update: {
        ...(input.contactName ? { contactName: input.contactName.slice(0, 120) } : {}),
        ...(contactPhone ? { contactPhone } : {}),
        lastMessageText: input.text.slice(0, 280),
        lastMessageAt: input.timestamp,
        lastDirection: input.direction,
        ...(input.incrementUnread ? { unreadCount: { increment: 1 } } : {}),
      },
      create: {
        userId: input.userId,
        remoteJid: input.remoteJid,
        contactPhone,
        contactName: input.contactName ? input.contactName.slice(0, 120) : null,
        lastMessageText: input.text.slice(0, 280),
        lastMessageAt: input.timestamp,
        lastDirection: input.direction,
        unreadCount: input.incrementUnread ? 1 : 0,
      },
      select: { id: true },
    });

    const existing = await prisma.whatsAppChatMessage.findUnique({
      where: { waMessageKey: input.waMessageKey },
      select: { id: true },
    });
    if (existing) return;

    await prisma.whatsAppChatMessage.create({
      data: {
        userId: input.userId,
        chatId: chat.id,
        remoteJid: input.remoteJid,
        waMessageKey: input.waMessageKey,
        direction: input.direction,
        sender: input.sender,
        text: input.text.slice(0, 4000),
        mediaType: input.mediaType || "NONE",
        mediaMetaJson: input.mediaMetaJson ?? null,
        timestamp: input.timestamp,
        status: input.status,
      },
    });
  } catch (err) {
    if (isDuplicateError(err)) return;
    console.error("[WHATSAPP_CLOUD_CHAT_PERSIST_FAILED]", err);
  }
}

type WebhookContact = {
  wa_id?: string;
  profile?: { name?: string };
};

type WebhookStatus = {
  id?: string;
  status?: string;
  errors?: Array<{ title?: string; message?: string }>;
};

type WebhookValue = {
  metadata?: { phone_number_id?: string };
  contacts?: WebhookContact[];
  messages?: WhatsAppMessage[];
  statuses?: WebhookStatus[];
};

const AD_KEYWORD_RE =
  /\b(from (?:your |the |an )?ad|saw (?:your |this )?ad|facebook ad|instagram ad|meta ad|google ad|ad dekha|ad se|advertisement|enquir(?:y|e)|inquir(?:y|e))\b/i;

async function captureLeadFromCloudWebhook(input: {
  userId: string;
  contactWaId: string;
  contactName: string | null;
  messageText: string;
  referral?: WhatsAppReferral;
}): Promise<void> {
  const digits = input.contactWaId.replace(/\D/g, "");
  const phone = digits.length >= 7 && digits.length <= 15 ? `+${digits}` : null;
  const tail = digits.length >= 10 ? digits.slice(-10) : digits;
  const hasAdReferral = Boolean(
    input.referral?.source_type === "ad" ||
      input.referral?.ctwa_clid ||
      input.referral?.headline ||
      input.referral?.source_url
  );
  const isAdEnquiry = hasAdReferral || AD_KEYWORD_RE.test(input.messageText);
  const sourceChannel = isAdEnquiry ? "META_ADS" : "WHATSAPP";
  const adSummary = hasAdReferral
    ? `Ad enquiry${input.referral?.headline ? ` · ${input.referral.headline}` : ""}${
        input.referral?.source_url ? ` (${input.referral.source_url})` : ""
      }`
    : "";

  const existing = phone
    ? await prisma.lead.findFirst({
        where: {
          userId: input.userId,
          OR: [
            { phone },
            ...(tail.length >= 10 ? [{ phone: { endsWith: tail } }] : []),
          ],
        },
      })
    : null;

  const now = new Date();
  if (existing) {
    const patch: {
      sourceChannel?: string;
      fullName?: string;
      tags?: string;
      notes?: string;
    } = {};
    if (isAdEnquiry && existing.sourceChannel === "WHATSAPP") {
      patch.sourceChannel = "META_ADS";
    }
    if (
      input.contactName &&
      (existing.fullName === "WhatsApp Lead" || existing.fullName === existing.phone)
    ) {
      patch.fullName = input.contactName.slice(0, 120);
    }
    if (isAdEnquiry && !/ad-enquiry/i.test(existing.tags || "")) {
      patch.tags = [existing.tags, "ad-enquiry"]
        .filter(Boolean)
        .join(",")
        .slice(0, 240);
    }
    if (adSummary && !(existing.notes || "").includes(adSummary)) {
      patch.notes = [existing.notes, adSummary]
        .filter(Boolean)
        .join("\n")
        .slice(0, 2000);
    }
    if (Object.keys(patch).length > 0) {
      await prisma.lead.update({ where: { id: existing.id }, data: patch });
    }
    return;
  }

  const created = await prisma.lead.create({
    data: {
      userId: input.userId,
      fullName: (input.contactName || phone || "WhatsApp Lead").slice(0, 120),
      phone,
      sourceChannel,
      stage: "NEW",
      estimatedValueCents: 0,
      tags: isAdEnquiry ? "whatsapp,ad-enquiry" : "whatsapp",
      notes: [adSummary, input.messageText ? `Enquiry: ${input.messageText.slice(0, 500)}` : ""]
        .filter(Boolean)
        .join("\n")
        .slice(0, 2000),
    },
  });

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
          title: isAdEnquiry ? "New Ad Lead from WhatsApp" : "New WhatsApp Lead",
          message: `${created.fullName}${created.phone ? ` (${created.phone})` : ""} captured automatically into Leads CRM.`,
          category: "LEAD",
          actionUrl: "/leads",
        },
      })
      .catch(() => undefined),
  ]);
}

function verifySignature(body: string, signature: string | null): boolean {
  const secret = process.env.META_APP_SECRET?.trim();
  if (!secret || !signature || !signature.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(body).digest();
  let supplied: Buffer;
  try {
    supplied = Buffer.from(signature.slice(7), "hex");
  } catch {
    return false;
  }
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function isDuplicateError(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "P2002");
}

async function handleCustomerMessage(
  phoneNumberId: string,
  message: WhatsAppMessage,
  contactName: string | null = null
): Promise<void> {
  const messageId = message.id;
  const contactWaId = message.from;
  const body = extractMessageText(message);
  if (!messageId || !contactWaId) return;
  const messageTimestamp = Number(message.timestamp);
  const customerMessageAt = Number.isFinite(messageTimestamp) && messageTimestamp > 0
    ? new Date(messageTimestamp * 1000)
    : new Date();

  const integration = await prisma.integrationConnection.findFirst({
    where: { provider: "WHATSAPP_CLOUD", providerAccountId: phoneNumberId, status: "CONNECTED" },
    select: { userId: true },
  });
  if (!integration) return;

  const scopedRemoteJid = makeCloudScopedJid(phoneNumberId, contactWaId);
  const inboundKey = `${integration.userId}:${messageId}`;
  const canProcessAi = Boolean(body && body.length <= 4000);
  const chatReady = hasChatDelegates();

  const [, , settings, rules, examples, recentChatMessages, recentEvents] = await Promise.all([
    captureLeadFromCloudWebhook({
      userId: integration.userId,
      contactWaId,
      contactName,
      messageText: body || "",
      referral: message.referral,
    }).catch((err) => {
      console.error("[WHATSAPP_LEAD_CAPTURE_FAILED]", err);
    }),
    body
      ? persistCloudChatMessage({
          userId: integration.userId,
          remoteJid: scopedRemoteJid,
          contactWaId,
          contactName,
          waMessageKey: inboundKey,
          direction: "INBOUND",
          sender: "CUSTOMER",
          text: body,
          timestamp: customerMessageAt,
          status: "RECEIVED",
          incrementUnread: true,
        })
      : Promise.resolve(),
    canProcessAi
      ? prisma.aiReplySettings.findUnique({ where: { userId: integration.userId } })
      : Promise.resolve(null),
    canProcessAi
      ? prisma.aiReplyRule.findMany({
          where: { userId: integration.userId, isActive: true },
          orderBy: { priority: "asc" },
        })
      : Promise.resolve([]),
    canProcessAi
      ? prisma.aiReplyExample.findMany({
          where: { userId: integration.userId, isActive: true },
          orderBy: { createdAt: "desc" },
          take: 12,
        })
      : Promise.resolve([]),
    canProcessAi && chatReady
      ? prisma.whatsAppChatMessage
          .findMany({
            where: {
              userId: integration.userId,
              remoteJid: scopedRemoteJid,
              waMessageKey: { notIn: [messageId, inboundKey] },
              timestamp: { lte: customerMessageAt },
            },
            orderBy: { timestamp: "desc" },
            take: 10,
            select: { direction: true, sender: true, text: true, timestamp: true },
          })
          .catch(() => [])
      : Promise.resolve([]),
    canProcessAi
      ? prisma.aiReplyEvent.findMany({
          where: {
            userId: integration.userId,
            phoneNumberId,
            contactWaId,
            metaMessageId: { not: messageId },
            customerMessageAt: { lte: customerMessageAt },
          },
          orderBy: { customerMessageAt: "desc" },
          take: 8,
          select: {
            customerMessage: true,
            customerMessageAt: true,
            sentReply: true,
            status: true,
            updatedAt: true,
          },
        })
      : Promise.resolve([]),
  ]);

  if (!canProcessAi || !settings?.enabled) return;

  const conversationHistory =
    recentChatMessages.length > 0
      ? recentChatMessages.reverse().map((m) => ({
          role: (m.direction === "OUTBOUND" ? "business" : "customer") as
            | "customer"
            | "business",
          sender: m.sender,
          text: m.text,
          timestampMs: m.timestamp.getTime(),
        }))
      : recentEvents
          .reverse()
          .flatMap((evt) => {
            const turns: Array<{ role: "customer" | "business"; text: string; timestampMs: number }> = [
              {
                role: "customer",
                text: evt.customerMessage,
                timestampMs: evt.customerMessageAt.getTime(),
              },
            ];
            if (evt.status === "SENT" && evt.sentReply) {
              turns.push({
                role: "business",
                text: evt.sentReply,
                timestampMs: evt.updatedAt.getTime(),
              });
            }
            return turns;
          })
          .slice(-10);

  const suggestion: ReplySuggestion = await suggestReply({
    customerMessage: body,
    settings,
    rules,
    examples,
    conversationHistory,
    contactName,
  });

  if (suggestion.shouldReply === false) {
    try {
      await prisma.aiReplyEvent.create({
        data: {
          userId: integration.userId,
          metaMessageId: messageId,
          phoneNumberId,
          contactWaId,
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
      });
    } catch (error) {
      if (isDuplicateError(error)) return;
      throw error;
    }
    return;
  }

  const hasSendablePayload = Boolean(
    suggestion.reply.trim() ||
      (suggestion.mediaType === "IMAGE" && suggestion.mediaUrl) ||
      (suggestion.mediaType === "VOICE" && suggestion.mediaUrl) ||
      (suggestion.mediaType === "LOCATION" &&
        typeof suggestion.locationLat === "number" &&
        typeof suggestion.locationLng === "number")
  );

  const sendAutomatically =
    settings.mode === "AUTO" &&
    !suggestion.needsReview &&
    hasSendablePayload &&
    suggestion.confidence >= settings.confidenceThreshold;
  const withinCustomerServiceWindow = Date.now() - customerMessageAt.getTime() < 24 * 60 * 60 * 1000;
  const shouldSend = sendAutomatically && withinCustomerServiceWindow;

  let event;
  try {
    event = await prisma.aiReplyEvent.create({
      data: {
        userId: integration.userId,
        metaMessageId: messageId,
        phoneNumberId,
        contactWaId,
        customerMessage: body,
        customerMessageAt,
        suggestedReply: suggestion.reply || null,
        source: suggestion.source,
        status: shouldSend ? "SENDING" : "PENDING_REVIEW",
        confidence: suggestion.confidence,
        errorCode: !withinCustomerServiceWindow
          ? "Customer service window expired. Use an approved WhatsApp template."
          : suggestion.reason?.slice(0, 120) ?? null,
      },
    });
  } catch (error) {
    if (isDuplicateError(error)) return;
    throw error;
  }

  if (!shouldSend) return;

  const credentials = await getWhatsAppCredentials(integration.userId, phoneNumberId);
  const sentResult = credentials
    ? await sendWhatsAppSuggestion({
        phoneNumberId,
        recipient: contactWaId,
        accessToken: credentials.accessToken,
        suggestion,
      })
    : { ok: false, displayText: suggestion.reply, error: "MISSING_CREDENTIALS" };

  const outboundText = sentResult.displayText || suggestion.reply;
  const mediaMetaJson =
    suggestion.mediaType === "LOCATION" &&
    typeof suggestion.locationLat === "number" &&
    typeof suggestion.locationLng === "number"
      ? JSON.stringify({
          locationLat: suggestion.locationLat,
          locationLng: suggestion.locationLng,
          locationName: suggestion.locationName ?? null,
          locationAddress: suggestion.locationAddress ?? null,
        })
      : null;

  await Promise.all([
    prisma.aiReplyEvent.update({
      where: { id: event.id },
      data: {
        status: sentResult.ok ? "SENT" : "SEND_FAILED",
        sentReply: sentResult.ok ? outboundText : null,
        errorCode: sentResult.ok
          ? null
          : sentResult.error?.slice(0, 120) || "PROVIDER_SEND_FAILED",
      },
    }),
    sentResult.ok && outboundText
      ? persistCloudChatMessage({
          userId: integration.userId,
          remoteJid: scopedRemoteJid,
          contactWaId,
          contactName,
          waMessageKey: `${integration.userId}:${sentResult.messageId || `cloud:${event.id}`}`,
          direction: "OUTBOUND",
          sender: suggestion.source,
          text: outboundText,
          timestamp: new Date(),
          status: "SENT",
          mediaType: suggestion.mediaType || "NONE",
          mediaMetaJson,
        })
      : Promise.resolve(),
  ]);
}

export async function GET(request: NextRequest) {
  const verifyToken = process.env.META_WEBHOOK_VERIFY_TOKEN?.trim();
  const mode = request.nextUrl.searchParams.get("hub.mode");
  const token = request.nextUrl.searchParams.get("hub.verify_token");
  const challenge = request.nextUrl.searchParams.get("hub.challenge");
  if (!verifyToken) return new NextResponse("Webhook verification is not configured.", { status: 503 });
  if (mode !== "subscribe" || token !== verifyToken || !challenge) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  return new NextResponse(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > 1_000_000) return new NextResponse("Payload too large", { status: 413 });
  if (!verifySignature(rawBody, request.headers.get("x-hub-signature-256"))) {
    return new NextResponse("Invalid signature", { status: 401 });
  }

  let payload: {
    entry?: Array<{ changes?: Array<{ value?: WebhookValue }> }>;
  };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new NextResponse("Invalid JSON", { status: 400 });
  }

  try {
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        const phoneNumberId = value?.metadata?.phone_number_id;
        if (!phoneNumberId) continue;
        for (const st of value?.statuses ?? []) {
          if (st.id && st.status) {
            const errTitle = st.errors?.[0]?.title || st.errors?.[0]?.message || null;
            await handleLoyaltyWhatsAppWebhookStatus(st.id, st.status, errTitle).catch(
              () => undefined
            );
          }
        }
        const contacts = value?.contacts ?? [];
        for (const message of value?.messages ?? []) {
          const matchedContact = contacts.find((c) => c.wa_id === message.from) ?? contacts[0];
          const profileName = matchedContact?.profile?.name?.trim() || null;
          await handleCustomerMessage(phoneNumberId, message, profileName);
        }
      }
    }
  } catch (error) {
    console.error("[WHATSAPP_WEBHOOK_PROCESSING_FAILED]", error);
    return new NextResponse("Temporary processing failure", { status: 500 });
  }

  return NextResponse.json({ received: true });
}
