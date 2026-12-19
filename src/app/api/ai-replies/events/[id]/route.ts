import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute, writeAuditLog } from "@/lib/auth";
import { getWhatsAppCredentials, sendWhatsAppText } from "@/lib/ai-reply-engine";
import { isAiReplySchemaReady, prisma } from "@/lib/db";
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

    const isLinkedDeviceEvent = event.phoneNumberId === LINKED_DEVICES_PHONE_ID;
    let accessToken = "";

    if (isLinkedDeviceEvent) {
      const activeLink = await prisma.whatsAppLinkSession.findFirst({
        where: { userId: user.id, status: "CONNECTED", revokedAt: null },
        select: { id: true },
      });
      if (!activeLink) {
        return apiError("The WhatsApp Linked Device session is disconnected.", 409);
      }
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

    const sent = isLinkedDeviceEvent
      ? isBridgeConfigured()
        ? await sendBridgeTextMessage(user.id, event.contactWaId, payload.reply)
        : isDaemonEnabled()
          ? (
              await waitForDaemonCommand(
                await queueDaemonCommand({
                  userId: user.id,
                  type: "SEND_TEXT",
                  payload: { recipientJid: event.contactWaId, text: payload.reply },
                  ttlMs: 25_000,
                }),
                12_000
              )
            ).status === "DONE"
          : await sendLinkedWhatsAppMessage(user.id, event.contactWaId, payload.reply)
      : await sendWhatsAppText({
          phoneNumberId: event.phoneNumberId,
          recipient: event.contactWaId,
          accessToken,
          text: payload.reply,
        });
    await prisma.aiReplyEvent.update({
      where: { id },
      data: { status: sent ? "SENT" : "SEND_FAILED", errorCode: sent ? null : "PROVIDER_SEND_FAILED" },
    });

    if (!sent) return apiError("WhatsApp could not confirm delivery. Check the conversation before retrying.", 502);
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
