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

type WhatsAppMessage = {
  id?: string;
  from?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
};

type WebhookValue = {
  metadata?: { phone_number_id?: string };
  messages?: WhatsAppMessage[];
};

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
  message: WhatsAppMessage
): Promise<void> {
  const messageId = message.id;
  const contactWaId = message.from;
  const body = message.type === "text" ? message.text?.body?.trim() : "";
  if (!messageId || !contactWaId || !body || body.length > 4000) return;
  const messageTimestamp = Number(message.timestamp);
  const customerMessageAt = Number.isFinite(messageTimestamp) && messageTimestamp > 0
    ? new Date(messageTimestamp * 1000)
    : new Date();

  const integration = await prisma.integrationConnection.findFirst({
    where: { provider: "WHATSAPP_CLOUD", providerAccountId: phoneNumberId, status: "CONNECTED" },
    select: { userId: true },
  });
  if (!integration) return;

  const [settings, rules, examples] = await Promise.all([
    prisma.aiReplySettings.findUnique({ where: { userId: integration.userId } }),
    prisma.aiReplyRule.findMany({ where: { userId: integration.userId, isActive: true }, orderBy: { priority: "asc" } }),
    prisma.aiReplyExample.findMany({ where: { userId: integration.userId, isActive: true }, orderBy: { createdAt: "desc" }, take: 12 }),
  ]);
  if (!settings?.enabled) return;

  const suggestion: ReplySuggestion = await suggestReply({
    customerMessage: body,
    settings,
    rules,
    examples,
  });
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
        for (const message of value?.messages ?? []) {
          await handleCustomerMessage(phoneNumberId, message);
        }
      }
    }
  } catch (error) {
    console.error("[WHATSAPP_WEBHOOK_PROCESSING_FAILED]", error);
    return new NextResponse("Temporary processing failure", { status: 500 });
  }

  return NextResponse.json({ received: true });
}
