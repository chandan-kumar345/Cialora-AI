import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  getWhatsAppCredentials,
  sendWhatsAppText,
  suggestReply,
  type ReplySuggestion,
} from "@/lib/ai-reply-engine";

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
  referral?: WhatsAppReferral;
};

type WebhookContact = {
  wa_id?: string;
  profile?: { name?: string };
};

type WebhookValue = {
  metadata?: { phone_number_id?: string };
  contacts?: WebhookContact[];
  messages?: WhatsAppMessage[];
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
  const body = message.type === "text" ? message.text?.body?.trim() : "";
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

  const [, settings, rules, examples, recentEvents] = await Promise.all([
    captureLeadFromCloudWebhook({
      userId: integration.userId,
      contactWaId,
      contactName,
      messageText: body || "",
      referral: message.referral,
    }).catch((err) => {
      console.error("[WHATSAPP_LEAD_CAPTURE_FAILED]", err);
    }),
    body && body.length <= 4000
      ? prisma.aiReplySettings.findUnique({ where: { userId: integration.userId } })
      : Promise.resolve(null),
    body && body.length <= 4000
      ? prisma.aiReplyRule.findMany({
          where: { userId: integration.userId, isActive: true },
          orderBy: { priority: "asc" },
        })
      : Promise.resolve([]),
    body && body.length <= 4000
      ? prisma.aiReplyExample.findMany({
          where: { userId: integration.userId, isActive: true },
          orderBy: { createdAt: "desc" },
          take: 12,
        })
      : Promise.resolve([]),
    body && body.length <= 4000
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

  if (!body || body.length > 4000 || !settings?.enabled) return;

  const conversationHistory = recentEvents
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

  const sendAutomatically =
    settings.mode === "AUTO" &&
    !suggestion.needsReview &&
    Boolean(suggestion.reply.trim()) &&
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
  const sent = credentials && await sendWhatsAppText({
    phoneNumberId,
    recipient: contactWaId,
    accessToken: credentials.accessToken,
    text: suggestion.reply,
  });
  await prisma.aiReplyEvent.update({
    where: { id: event.id },
    data: {
      status: sent ? "SENT" : "SEND_FAILED",
      sentReply: sent ? suggestion.reply : null,
      errorCode: sent ? null : "PROVIDER_SEND_FAILED",
    },
  });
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
