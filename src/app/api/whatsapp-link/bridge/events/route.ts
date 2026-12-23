import { NextRequest } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/auth";
import { isAiReplySchemaReady, prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";
import { sendLinkedReplyDecision } from "@/lib/whatsapp-baileys-replies";
import { verifyBridgeToken } from "@/lib/whatsapp-link";

export const runtime = "nodejs";

const userIdSchema = z.string().regex(/^[A-Za-z0-9_-]{4,80}$/);
const isoDateSchema = z.string().datetime().optional();

const bridgeEventSchema = z.discriminatedUnion("event", [
  z.object({
    event: z.literal("qr"),
    userId: userIdSchema,
    sessionId: z.string().max(80).optional(),
    qr: z.string().min(10).max(2048),
    expiresAt: isoDateSchema,
  }),
  z.object({
    event: z.literal("pairing"),
    userId: userIdSchema,
    sessionId: z.string().max(80).optional(),
    expiresAt: isoDateSchema,
  }),
  z.object({
    event: z.literal("connected"),
    userId: userIdSchema,
    sessionId: z.string().max(80).optional(),
    deviceName: z.string().trim().min(2).max(120),
    platform: z.string().trim().min(2).max(64),
    phoneLabel: z.string().trim().max(32).optional(),
  }),
  z.object({
    event: z.literal("expired"),
    userId: userIdSchema,
    sessionId: z.string().max(80).optional(),
  }),
  z.object({
    event: z.literal("disconnected"),
    userId: userIdSchema,
    sessionId: z.string().max(80).optional(),
  }),
  z.object({
    event: z.literal("message"),
    userId: userIdSchema,
    sessionId: z.string().max(80).optional(),
    remoteJid: z.string().trim().min(3).max(120),
    messageId: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(4000),
    customerMessageAt: isoDateSchema,
  }),
  z.object({
    event: z.literal("delivery"),
    userId: userIdSchema,
    eventId: z.string().trim().min(1).max(80),
    sent: z.boolean(),
    sentReply: z.string().max(4000).optional(),
  }),
]);

export async function POST(request: NextRequest) {
  if (!process.env.WHATSAPP_LINK_BRIDGE_TOKEN?.trim()) {
    return apiError("WHATSAPP_LINK_BRIDGE_TOKEN is not configured.", 503);
  }
  if (!verifyBridgeToken(request.headers.get("authorization"))) {
    return apiError("Unauthorized", 401);
  }
  if (!isAiReplySchemaReady()) {
    return apiError("WhatsApp Link database models are not ready.", 503);
  }

  let parsedBody: unknown;
  try {
    parsedBody = await request.json();
  } catch {
    return apiError("Invalid JSON.", 400);
  }

  const parsed = bridgeEventSchema.safeParse(parsedBody);
  if (!parsed.success) {
    return apiError("Invalid bridge event payload.", 400);
  }

  const payload = parsed.data;
  const now = new Date();

  try {
    switch (payload.event) {
      case "qr": {
        const expiresAt = payload.expiresAt
          ? new Date(payload.expiresAt)
          : new Date(Date.now() + 60_000);
        await prisma.whatsAppLinkSession.updateMany({
          where: {
            userId: payload.userId,
            ...(payload.sessionId ? { id: payload.sessionId } : {}),
            status: { in: ["QR_READY", "PAIRING"] },
            revokedAt: null,
          },
          data: {
            qrPayload: payload.qr,
            expiresAt,
          },
        });
        return apiOk({ ok: true });
      }

      case "pairing": {
        const expiresAt = payload.expiresAt
          ? new Date(payload.expiresAt)
          : new Date(Date.now() + 90_000);
        await prisma.whatsAppLinkSession.updateMany({
          where: {
            userId: payload.userId,
            ...(payload.sessionId ? { id: payload.sessionId } : {}),
            status: { in: ["QR_READY", "PAIRING"] },
            revokedAt: null,
          },
          data: {
            status: "PAIRING",
            qrPayload: null,
            expiresAt,
          },
        });
        return apiOk({ ok: true });
      }

      case "connected": {
        const target = await prisma.whatsAppLinkSession.findFirst({
          where: {
            userId: payload.userId,
            ...(payload.sessionId ? { id: payload.sessionId } : {}),
            status: { in: ["QR_READY", "PAIRING", "CONNECTED"] },
            revokedAt: null,
          },
          orderBy: { createdAt: "desc" },
        });
        const fallback =
          target ??
          (await prisma.whatsAppLinkSession.findFirst({
            where: {
              userId: payload.userId,
              status: { in: ["QR_READY", "PAIRING", "CONNECTED"] },
              revokedAt: null,
            },
            orderBy: { createdAt: "desc" },
          }));

        if (fallback) {
          const isFirstConnect = fallback.status !== "CONNECTED";
          await prisma.$transaction(async (tx) => {
            await tx.whatsAppLinkSession.update({
              where: { id: fallback.id },
              data: {
                status: "CONNECTED",
                qrPayload: null,
                deviceName: payload.deviceName,
                platform: payload.platform,
                phoneLabel: payload.phoneLabel ?? null,
                linkMethod: "LINKED_DEVICES",
                expiresAt: null,
                connectedAt: fallback.connectedAt ?? now,
                lastActiveAt: now,
                revokedAt: null,
              },
            });

            if (isFirstConnect) {
              await tx.notification.create({
                data: {
                  userId: payload.userId,
                  title: "WhatsApp device linked",
                  message: `${payload.deviceName} is now linked to your workspace for AI reply automation.`,
                  category: "INTEGRATION",
                  actionUrl: "/automation",
                },
              });
            }
          });

          if (isFirstConnect) {
            await writeAuditLog({
              userId: payload.userId,
              action: "WHATSAPP_LINK_CONNECTED",
              entityType: "WhatsAppLinkSession",
              entityId: fallback.id,
              metadata: {
                deviceName: payload.deviceName,
                platform: payload.platform,
              },
            });
          }
        }
        return apiOk({ ok: true });
      }

      case "expired": {
        await prisma.whatsAppLinkSession.updateMany({
          where: {
            userId: payload.userId,
            ...(payload.sessionId ? { id: payload.sessionId } : {}),
            status: { in: ["QR_READY", "PAIRING"] },
            revokedAt: null,
          },
          data: {
            status: "EXPIRED",
            qrPayload: null,
          },
        });
        return apiOk({ ok: true });
      }

      case "disconnected": {
        await prisma.$transaction(async (tx) => {
          await tx.whatsAppLinkSession.updateMany({
            where: {
              userId: payload.userId,
              ...(payload.sessionId ? { id: payload.sessionId } : {}),
              status: { in: ["CONNECTED", "QR_READY", "PAIRING"] },
              revokedAt: null,
            },
            data: {
              status: "DISCONNECTED",
              qrPayload: null,
              revokedAt: now,
            },
          });

          const [remainingQr, cloudConnected] = await Promise.all([
            tx.whatsAppLinkSession.findFirst({
              where: {
                userId: payload.userId,
                status: "CONNECTED",
                revokedAt: null,
              },
              select: { id: true },
            }),
            tx.integrationConnection.findFirst({
              where: {
                userId: payload.userId,
                provider: "WHATSAPP_CLOUD",
                status: "CONNECTED",
                providerAccountId: { not: null },
              },
              select: { id: true },
            }),
          ]);

          if (!remainingQr && !cloudConnected) {
            await tx.aiReplySettings.updateMany({
              where: { userId: payload.userId, enabled: true },
              data: { enabled: false },
            });
          }
        });
        return apiOk({ ok: true });
      }

      case "message": {
        const customerMessageAt = payload.customerMessageAt
          ? new Date(payload.customerMessageAt)
          : now;
        const result = await sendLinkedReplyDecision({
          userId: payload.userId,
          sessionId: payload.sessionId ?? null,
          remoteJid: payload.remoteJid,
          messageId: payload.messageId,
          body: payload.body,
          customerMessageAt,
          deferSend: true,
        });
        return apiOk(result);
      }

      case "delivery": {
        await prisma.aiReplyEvent.updateMany({
          where: {
            id: payload.eventId,
            userId: payload.userId,
            status: "SENDING",
          },
          data: {
            status: payload.sent ? "SENT" : "SEND_FAILED",
            sentReply: payload.sent ? payload.sentReply ?? null : null,
            errorCode: payload.sent ? null : "LINKED_DEVICE_SEND_FAILED",
          },
        });
        return apiOk({ ok: true });
      }
    }
  } catch (error) {
    console.error("[WHATSAPP_BRIDGE_EVENT_FAILED]", error);
    return apiError("Failed to process bridge event.", 500);
  }
}
