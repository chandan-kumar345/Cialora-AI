import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { isAiReplySchemaReady, prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    if (!isAiReplySchemaReady()) {
      return apiError("Database models not loaded yet.", 503);
    }

    const now = new Date();
    const res = await prisma.whatsAppLinkSession.updateMany({
      where: {
        userId: user.id,
        status: "CONNECTED",
        revokedAt: null,
      },
      data: { lastActiveAt: now },
    });

    return apiOk({
      active: res.count > 0,
      lastActiveAt: res.count > 0 ? now.toISOString() : null,
    });
  });
}
