import { NextRequest } from "next/server";
import {
  extractRequestMeta,
  withProtectedRoute,
  writeAuditLog,
} from "@/lib/auth";
import { isAiReplySchemaReady, prisma } from "@/lib/db";
import { apiError, apiOk, getUserAgent } from "@/lib/security";
import {
  parseDeviceLabel,
  serializeLinkSession,
  syncExpiredQrSessions,
  verifyPackedChallengeToken,
  whatsappLinkConfirmSchema,
} from "@/lib/whatsapp-link";

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    if (!isAiReplySchemaReady()) {
      return apiError(
        "WhatsApp Link database models are not loaded yet. Stop and restart `npm run dev`.",
        503
      );
    }
    if (!request.headers.get("content-type")?.startsWith("application/json")) {
      return apiError("Expected JSON.", 415);
    }

    const input = whatsappLinkConfirmSchema.parse(await request.json());
    await syncExpiredQrSessions(user.id);

    let verifiedTokenHash: string | undefined;
    if (input.token) {
      const check = verifyPackedChallengeToken(user.id, input.token);
      if (!check.valid || !check.tokenHash) {
        return apiError("Invalid or forged QR pairing token.", 403);
      }
      verifiedTokenHash = check.tokenHash;
    }

    const target = await prisma.whatsAppLinkSession.findFirst({
      where: {
        userId: user.id,
        ...(input.sessionId ? { id: input.sessionId } : {}),
        ...(verifiedTokenHash ? { tokenHash: verifiedTokenHash } : {}),
        status: { in: ["QR_READY", "PAIRING"] },
        revokedAt: null,
      },
      orderBy: { createdAt: "desc" },
    });

    if (!target) {
      return apiError(
        "Active QR pairing session not found or already expired. Refresh QR and try again.",
        404
      );
    }

    const now = new Date();
    if (!target.expiresAt || target.expiresAt <= now) {
      await prisma.whatsAppLinkSession.update({
        where: { id: target.id },
        data: { status: "EXPIRED", qrPayload: null },
      });
      return apiError("This QR code has expired. Click Refresh QR to continue.", 410);
    }

    const derivedDevice = parseDeviceLabel(getUserAgent(request));
    const deviceName = (input.deviceName ?? derivedDevice.deviceName).slice(0, 120);
    const platform = (input.platform ?? derivedDevice.platform).slice(0, 64);

    const updated = await prisma.$transaction(async (tx) => {
      const claim = await tx.whatsAppLinkSession.updateMany({
        where: {
          id: target.id,
          userId: user.id,
          status: { in: ["QR_READY", "PAIRING"] },
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: {
          status: "CONNECTED",
          qrPayload: null,
          deviceName,
          platform,
          ...(input.phoneLabel ? { phoneLabel: input.phoneLabel } : {}),
          connectedAt: now,
          lastActiveAt: now,
        },
      });
      if (claim.count !== 1) return null;

      await tx.notification.create({
        data: {
          userId: user.id,
          title: "WhatsApp device linked",
          message: `${deviceName} is now linked to your workspace for AI reply automation.`,
          category: "INTEGRATION",
          actionUrl: "/automation",
        },
      });

      return tx.whatsAppLinkSession.findUnique({ where: { id: target.id } });
    });

    if (!updated) {
      return apiError("QR pairing conflict. Please refresh QR and retry.", 409);
    }

    const meta = extractRequestMeta(request);
    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: "WHATSAPP_LINK_CONNECTED",
      entityType: "WhatsAppLinkSession",
      entityId: updated.id,
      metadata: { deviceName, platform },
      ...meta,
    });

    return apiOk({ session: serializeLinkSession(updated) });
  });
}
