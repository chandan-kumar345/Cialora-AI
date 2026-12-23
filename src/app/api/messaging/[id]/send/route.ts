import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { dispatchBulkMessage } from "@/lib/bulk-messaging";
import { prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 60;

type RouteParams = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const existing = await prisma.bulkMessage.findFirst({
      where: { id, userId: user.id },
      select: { id: true, status: true },
    });
    if (!existing) return apiError("Bulk message not found.", 404);
    if (existing.status === "SENT") {
      return apiError("All recipients for this broadcast have already been sent.", 400);
    }

    const body = (await request.json().catch(() => ({}))) as {
      retryFailedOnly?: unknown;
    };
    const retryFailedOnly = Boolean(body?.retryFailedOnly);

    const dispatch = await dispatchBulkMessage(existing.id, user.id, {
      retryFailedOnly,
    });

    const refreshed = await prisma.bulkMessage.findUnique({
      where: { id: existing.id },
      include: { campaign: { select: { id: true, name: true } } },
    });

    return apiOk({ message: refreshed, dispatch });
  });
}
