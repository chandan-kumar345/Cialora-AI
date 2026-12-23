import { NextRequest } from "next/server";
import {
  extractRequestMeta,
  withProtectedRoute,
  writeAuditLog,
} from "@/lib/auth";
import { isAiReplySchemaReady, prisma } from "@/lib/db";
import { apiError, apiOk, checkRateLimit } from "@/lib/security";
import {
  disconnectWhatsAppSocket,
  ensureConnectedWhatsAppSocket,
  SERVERLESS_QR_UNSUPPORTED_MESSAGE,
  startWhatsAppQrSession,
} from "@/lib/whatsapp-baileys";
import {
  buildSignedQrChallenge,
  disconnectBridgeSession,
  fetchBridgeQrPayload,
  isBridgeConfigured,
  isDaemonEnabled,
  isQrLinkingSupported,
  isServerlessRuntime,
  MAX_LINKED_DEVICES,
  QR_CHALLENGE_TTL_MS,
  queueDaemonCommand,
  serializeLinkSession,
  syncExpiredQrSessions,
  waitForDaemonCommand,
} from "@/lib/whatsapp-link";

export const runtime = "nodejs";

function resolveAppOrigin(request: NextRequest): string {
  const configured = process.env.APP_ORIGIN?.trim();
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0].trim() ||
    request.headers.get("host");
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0].trim() ||
    (request.url.startsWith("https://") ? "https" : "http");
  if (host) return `${proto}://${host}`;
  return configured || new URL(request.url).origin;
}

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    if (!isAiReplySchemaReady()) {
      return apiError(
        "WhatsApp Link database models are not loaded yet. Stop and restart `npm run dev` after running `npx prisma db push && npx prisma generate`.",
        503
      );
    }

    await syncExpiredQrSessions(user.id);

    const activeSessions = await prisma.whatsAppLinkSession.findMany({
      where: {
        userId: user.id,
        status: { in: ["CONNECTED", "PAIRING", "QR_READY"] },
        revokedAt: null,
      },
      orderBy: [{ connectedAt: "desc" }, { createdAt: "desc" }],
    });

    for (const s of activeSessions) {
      if (s.status === "CONNECTED" && s.linkMethod === "LINKED_DEVICES") {
        ensureConnectedWhatsAppSocket(user.id, s.id);
      }
    }

    const latest =
      activeSessions[0] ??
      (await prisma.whatsAppLinkSession.findFirst({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
      }));

    return apiOk({
      session: serializeLinkSession(latest),
      sessions: activeSessions.map((s) => serializeLinkSession(s)).filter(Boolean),
      maxLinkedDevices: MAX_LINKED_DEVICES,
      bridgeConfigured: isBridgeConfigured(),
      qrSupported: isQrLinkingSupported(),
    });
  });
}

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    if (!isAiReplySchemaReady()) {
      return apiError(
        "WhatsApp Link database models are not loaded yet. Stop and restart `npm run dev`.",
        503
      );
    }

    const qrRl = checkRateLimit(`wa_link_qr:${user.id}`, 20, 60_000);
    if (!qrRl.allowed) {
      return apiError(
        "Too many QR refresh attempts. Please wait a few seconds.",
        429
      );
    }

    const activeCount = await prisma.whatsAppLinkSession.count({
      where: {
        userId: user.id,
        status: { in: ["CONNECTED", "PAIRING"] },
        revokedAt: null,
      },
    });
    if (activeCount >= MAX_LINKED_DEVICES) {
      return apiError(
        `Maximum of ${MAX_LINKED_DEVICES} WhatsApp devices can be linked per workspace. Disconnect an existing device to add another.`,
        409
      );
    }

    const bridgeConfigured = isBridgeConfigured();
    const daemonEnabled = isDaemonEnabled();
    if (!bridgeConfigured && !daemonEnabled && isServerlessRuntime()) {
      return apiError(SERVERLESS_QR_UNSUPPORTED_MESSAGE, 503);
    }

    const challenge = buildSignedQrChallenge(user.id, resolveAppOrigin(request));

    const session = await prisma.$transaction(async (tx) => {
      // Only expire stale un-scanned QR codes; keep CONNECTED and PAIRING devices untouched.
      await tx.whatsAppLinkSession.updateMany({
        where: {
          userId: user.id,
          status: "QR_READY",
          revokedAt: null,
        },
        data: {
          status: "EXPIRED",
          qrPayload: null,
          revokedAt: new Date(),
        },
      });

      return tx.whatsAppLinkSession.create({
        data: {
          userId: user.id,
          status: "QR_READY",
          tokenHash: challenge.tokenHash,
          qrPayload: null,
          linkMethod: "LINKED_DEVICES",
          expiresAt: challenge.expiresAt,
        },
      });
    });

    let resolvedQr: string | null = null;
    let resolvedExpiresAt = challenge.expiresAt;

    if (bridgeConfigured) {
      const bridgeResult = await fetchBridgeQrPayload(
        user.id,
        challenge.nonce,
        session.id
      );
      if (!bridgeResult) {
        await prisma.whatsAppLinkSession.update({
          where: { id: session.id },
          data: { status: "EXPIRED", qrPayload: null, revokedAt: new Date() },
        });
        return apiError(
          "WhatsApp Linked Devices bridge did not return a QR code. Check the bridge service and click Refresh QR.",
          503
        );
      }
      resolvedQr = bridgeResult.qr;
      if (bridgeResult.expiresAt) {
        resolvedExpiresAt = bridgeResult.expiresAt;
      }
    } else if (daemonEnabled) {
      const cmdId = await queueDaemonCommand({
        userId: user.id,
        sessionId: session.id,
        type: "START_QR",
        ttlMs: 30_000,
      });
      const outcome = await waitForDaemonCommand(cmdId, 20_000);
      const refreshed = await prisma.whatsAppLinkSession.findUnique({
        where: { id: session.id },
      });
      if (outcome.status !== "DONE" || !refreshed?.qrPayload) {
        await prisma.whatsAppLinkSession.updateMany({
          where: { id: session.id, status: "QR_READY", revokedAt: null },
          data: { status: "EXPIRED", qrPayload: null, revokedAt: new Date() },
        });
        return apiError(
          outcome.errorMessage ||
            "WhatsApp bridge worker did not return a QR code. Try Refresh QR.",
          503
        );
      }
      resolvedQr = refreshed.qrPayload;
      if (refreshed.expiresAt) {
        resolvedExpiresAt = refreshed.expiresAt;
      }
    } else {
      try {
        const liveResult = await startWhatsAppQrSession(user.id, session.id);
        resolvedQr = liveResult.qr;
        resolvedExpiresAt = liveResult.expiresAt;
      } catch (err) {
        await prisma.whatsAppLinkSession.update({
          where: { id: session.id },
          data: { status: "EXPIRED", qrPayload: null, revokedAt: new Date() },
        });
        return apiError(
          err instanceof Error
            ? err.message
            : "Could not obtain a live WhatsApp QR code. Check server internet connectivity and click Refresh QR.",
          503
        );
      }
    }

    const updated = await prisma.whatsAppLinkSession.update({
      where: { id: session.id },
      data: {
        qrPayload: resolvedQr,
        expiresAt: resolvedExpiresAt,
      },
    });

    const meta = extractRequestMeta(request);
    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: "WHATSAPP_LINK_QR_CREATED",
      entityType: "WhatsAppLinkSession",
      entityId: updated.id,
      ...meta,
    });

    const ttlSeconds = Math.max(
      15,
      Math.round((resolvedExpiresAt.getTime() - Date.now()) / 1000) ||
        Math.round(QR_CHALLENGE_TTL_MS / 1000)
    );

    return apiOk(
      {
        session: serializeLinkSession(updated),
        ttlSeconds,
        bridgeConfigured,
      },
      201
    );
  });
}

export async function DELETE(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    if (!isAiReplySchemaReady()) {
      return apiError(
        "WhatsApp Link database models are not loaded yet. Stop and restart `npm run dev`.",
        503
      );
    }

    let sessionId = request.nextUrl.searchParams.get("sessionId")?.trim() || undefined;
    if (!sessionId) {
      const body = (await request.json().catch(() => null)) as { sessionId?: unknown } | null;
      if (body && typeof body.sessionId === "string" && body.sessionId.trim()) {
        sessionId = body.sessionId.trim();
      }
    }

    if (sessionId) {
      const owned = await prisma.whatsAppLinkSession.findFirst({
        where: { id: sessionId, userId: user.id },
        select: { id: true },
      });
      if (!owned) {
        return apiError("WhatsApp device session not found.", 404);
      }
    }

    await Promise.all([
      disconnectBridgeSession(user.id, sessionId),
      isDaemonEnabled()
        ? queueDaemonCommand({
            userId: user.id,
            ...(sessionId ? { sessionId } : {}),
            type: "DISCONNECT",
            ttlMs: 30_000,
          }).catch(() => undefined)
        : Promise.resolve(),
      disconnectWhatsAppSocket(user.id, sessionId),
    ]);
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      await tx.whatsAppLinkSession.updateMany({
        where: {
          userId: user.id,
          ...(sessionId ? { id: sessionId } : {}),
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
          where: { userId: user.id, status: "CONNECTED", revokedAt: null },
          select: { id: true },
        }),
        tx.integrationConnection.findFirst({
          where: {
            userId: user.id,
            provider: "WHATSAPP_CLOUD",
            status: "CONNECTED",
            providerAccountId: { not: null },
          },
          select: { id: true },
        }),
      ]);

      if (!remainingQr && !cloudConnected) {
        await tx.aiReplySettings.updateMany({
          where: { userId: user.id, enabled: true },
          data: { enabled: false },
        });
      }
    });

    const meta = extractRequestMeta(request);
    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: "WHATSAPP_LINK_DISCONNECTED",
      entityType: "WhatsAppLinkSession",
      ...(sessionId ? { entityId: sessionId } : {}),
      ...meta,
    });

    return apiOk({ disconnected: true, sessionId: sessionId ?? null });
  });
}
