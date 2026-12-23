import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute, writeAuditLog } from "@/lib/auth";
import { getWhatsAppCredentials, sendWhatsAppTextDetailed } from "@/lib/ai-reply-engine";
import { isAiReplySchemaReady, prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";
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

function hasChatDelegates(): boolean {
  const delegates = prisma as unknown as Record<string, unknown>;
  return (
    typeof delegates.whatsAppChat === "object" &&
    delegates.whatsAppChat !== null &&
    typeof delegates.whatsAppChatMessage === "object" &&
    delegates.whatsAppChatMessage !== null
  );
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("send"), reply: z.string().trim().min(1).max(1024) }),
  z.object({ action: z.literal("dismiss") }),
]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withProtectedRoute(request, async ({ user }) => {
    if (!isAiReplySchemaReady()) {
      return apiError(
        "AI reply models are not loaded in the running server yet. Stop and restart `npm run dev`.",
        503
      );
    }
    const { id } = await context.params;
    const payload = actionSchema.parse(await request.json());
    const event = await prisma.aiReplyEvent.findFirst({ where: { id, userId: user.id } });
    if (!event) return apiError("Reply review item not found.", 404);
    if (event.status !== "PENDING_REVIEW") return apiError("This reply has already been handled.", 409);

    if (payload.action === "dismiss") {
      const claim = await prisma.aiReplyEvent.updateMany({
        where: { id, userId: user.id, status: "PENDING_REVIEW" },
        data: { status: "DISMISSED" },
      });
      if (claim.count !== 1) return apiError("This reply has already been handled.", 409);
      return apiOk({ status: "DISMISSED" });
    }

    const isLinkedDeviceEvent = isLinkedDevicePhoneId(event.phoneNumberId);
    const linkedSessionId = extractLinkedSessionId(event.phoneNumberId);
    let resolvedSessionId: string | undefined = linkedSessionId ?? undefined;
    let accessToken = "";

    if (isLinkedDeviceEvent) {
      const activeLink = await prisma.whatsAppLinkSession.findFirst({
        where: {
          userId: user.id,
          ...(linkedSessionId ? { id: linkedSessionId } : {}),
          status: "CONNECTED",
          revokedAt: null,
        },
        orderBy: [{ connectedAt: "desc" }, { createdAt: "desc" }],
        select: { id: true },
      });
      if (!activeLink) {
        return apiError("The WhatsApp Linked Device session is disconnected.", 409);
      }
      resolvedSessionId = activeLink.id;
    } else {
      if (Date.now() - event.customerMessageAt.getTime() >= 24 * 60 * 60 * 1000) {
        return apiError("The WhatsApp customer service window has expired. Use an approved message template.", 409);
      }
      const credentials = await getWhatsAppCredentials(user.id, event.phoneNumberId);
      if (!credentials) return apiError("The WhatsApp connection is no longer available.", 409);
      accessToken = credentials.accessToken;
    }

    const claim = await prisma.aiReplyEvent.updateMany({
      where: { id, userId: user.id, status: "PENDING_REVIEW" },
      data: { status: "SENDING", sentReply: payload.reply, source: "HUMAN" },
    });
    if (claim.count !== 1) return apiError("This reply has already been handled.", 409);

    let sent = false;
    let providerMessageId: string | undefined;
    let sendError: string | undefined;

    if (isLinkedDeviceEvent) {
      sent = isBridgeConfigured()
        ? await sendBridgeTextMessage(
            user.id,
            event.contactWaId,
            payload.reply,
            resolvedSessionId
          )
        : isDaemonEnabled()
          ? (
              await waitForDaemonCommand(
                await queueDaemonCommand({
                  userId: user.id,
                  ...(resolvedSessionId ? { sessionId: resolvedSessionId } : {}),
                  type: "SEND_TEXT",
                  payload: { recipientJid: event.contactWaId, text: payload.reply },
                  ttlMs: 25_000,
                }),
                12_000
              )
            ).status === "DONE"
          : await sendLinkedWhatsAppMessage(
              user.id,
              event.contactWaId,
              payload.reply,
              resolvedSessionId
            );
    } else {
      const parsedRecipient = parseScopedJid(event.contactWaId);
      const waId =
        parsedRecipient.kind === "cloud"
          ? parsedRecipient.waId
          : parsedRecipient.rawJid.split("@")[0]?.replace(/\D/g, "") || event.contactWaId;
      const res = await sendWhatsAppTextDetailed({
        phoneNumberId: event.phoneNumberId,
        recipient: waId,
        accessToken,
        text: payload.reply,
      });
      sent = res.ok;
      providerMessageId = res.messageId;
      sendError = res.error;
    }

    await prisma.aiReplyEvent.update({
      where: { id },
      data: {
        status: sent ? "SENT" : "SEND_FAILED",
        errorCode: sent ? null : sendError?.slice(0, 120) || "PROVIDER_SEND_FAILED",
      },
    });

    if (!sent) return apiError(sendError || "WhatsApp could not confirm delivery. Check the conversation before retrying.", 502);

    if (hasChatDelegates()) {
      const parsed = parseScopedJid(event.contactWaId);
      const targetRemoteJid = isLinkedDeviceEvent
        ? parsed.kind !== "legacy"
          ? event.contactWaId
          : linkedSessionId
            ? makeDeviceScopedJid(linkedSessionId, event.contactWaId)
            : event.contactWaId
        : makeCloudScopedJid(
            event.phoneNumberId,
            parsed.kind === "cloud" ? parsed.waId : parsed.rawJid.split("@")[0] || event.contactWaId
          );
      const now = new Date();
      const digits = parseScopedJid(targetRemoteJid).rawJid.split("@")[0]?.replace(/\D/g, "") || "";
      const contactPhone = digits.length >= 7 && digits.length <= 15 ? `+${digits}` : null;
      const waMessageKey = `${user.id}:${providerMessageId || `review:${event.id}`}`;
      try {
        const chat = await prisma.whatsAppChat.upsert({
          where: { userId_remoteJid: { userId: user.id, remoteJid: targetRemoteJid } },
          update: {
            lastMessageText: payload.reply.slice(0, 280),
            lastMessageAt: now,
            lastDirection: "OUTBOUND",
          },
          create: {
            userId: user.id,
            remoteJid: targetRemoteJid,
            contactPhone,
            lastMessageText: payload.reply.slice(0, 280),
            lastMessageAt: now,
            lastDirection: "OUTBOUND",
            unreadCount: 0,
          },
          select: { id: true },
        });
        const existingMsg = await prisma.whatsAppChatMessage.findUnique({
          where: { waMessageKey },
          select: { id: true },
        });
        if (!existingMsg) {
          await prisma.whatsAppChatMessage.create({
            data: {
              userId: user.id,
              chatId: chat.id,
              remoteJid: targetRemoteJid,
              waMessageKey,
              direction: "OUTBOUND",
              sender: "HUMAN",
              text: payload.reply,
              timestamp: now,
              status: "SENT",
            },
          });
        }
      } catch {
        // Non-fatal: outbound reply already succeeded.
      }
    }

    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: "AI_REPLY_REVIEW_SENT",
      entityType: "AiReplyEvent",
      entityId: event.id,
    });
    return apiOk({ status: "SENT" });
  });
}
