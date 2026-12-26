import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import {
  extractRequestMeta,
  revokeAllUserSessions,
  withProtectedRoute,
  writeAuditLog,
} from "@/lib/auth";
import { apiOk } from "@/lib/security";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user, sessionId }) => {
    const now = new Date();
    const sessions = await prisma.session.findMany({
      where: {
        userId: user.id,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { lastActiveAt: "desc" },
      select: {
        id: true,
        ipAddress: true,
        userAgent: true,
        rememberMe: true,
        lastActiveAt: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    return apiOk({
      sessions: sessions.map((s) => ({
        ...s,
        isCurrent: s.id === sessionId,
      })),
    });
  });
}

export async function DELETE(request: NextRequest) {
  return withProtectedRoute(request, async ({ user, sessionId }) => {
    const otherActive = await prisma.session.count({
      where: {
        userId: user.id,
        revokedAt: null,
        id: { not: sessionId },
        expiresAt: { gt: new Date() },
      },
    });

    await revokeAllUserSessions(user.id, sessionId);

    const meta = extractRequestMeta(request);
    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: "SESSIONS_REVOKED_ALL",
      entityType: "Session",
      entityId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { revokedCount: otherActive },
    });

    return apiOk({ ok: true, revokedCount: otherActive });
  });
}
