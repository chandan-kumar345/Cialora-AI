import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute } from "@/lib/auth";
import {
  decodeBulkMeta,
  dispatchBulkMessage,
  encodeBulkMeta,
} from "@/lib/bulk-messaging";
import { prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 60;

type RouteParams = { params: Promise<{ id: string }> };

const patchSchema = z.object({
  action: z.enum(["pause", "resume", "retry_failed", "cancel"]),
});

export async function GET(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const row = await prisma.bulkMessage.findFirst({
      where: { id, userId: user.id },
      include: { campaign: { select: { id: true, name: true } } },
    });
    if (!row) return apiError("Broadcast not found.", 404);
    const meta = decodeBulkMeta(row.audienceFilter);
    return apiOk({
      message: {
        id: row.id,
        title: row.title,
        channel: row.channel,
        subject: row.subject,
        body: row.body,
        audienceFilter: meta.filter,
        messageCategory: meta.messageCategory || "MARKETING",
        footerText: meta.footerText ?? null,
        links: meta.links ?? [],
        providerMode: meta.providerMode,
        deviceSessionId: meta.deviceSessionId ?? null,
        templateName: meta.templateName ?? null,
        templateLanguage: meta.templateLanguage ?? null,
        mediaUrl: meta.mediaUrl ?? null,
        delayMs: meta.delayMs,
        lastError: meta.lastError ?? null,
        recipientCount: row.recipientCount,
        deliveredCount: row.deliveredCount,
        failedCount: row.failedCount,
        pendingCount: meta.recipients.filter((r) => r.status === "PENDING").length,
        status: row.status,
        scheduledAt: row.scheduledAt ? row.scheduledAt.toISOString() : null,
        sentAt: row.sentAt ? row.sentAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
        campaign: row.campaign,
        recipients: meta.recipients,
      },
    });
  });
}

export async function PATCH(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const { action } = patchSchema.parse(await request.json());

    const row = await prisma.bulkMessage.findFirst({
      where: { id, userId: user.id },
    });
    if (!row) return apiError("Broadcast not found.", 404);

    if (action === "pause") {
      if (row.status !== "SENDING" && row.status !== "SCHEDULED") {
        return apiError("Only sending or scheduled broadcasts can be paused.", 409);
      }
      await prisma.bulkMessage.update({
        where: { id: row.id },
        data: { status: "PAUSED" },
      });
      return apiOk({ ok: true, status: "PAUSED" });
    }

    if (action === "cancel") {
      const meta = decodeBulkMeta(row.audienceFilter);
      meta.lastError = "Cancelled by user.";
      for (const r of meta.recipients) {
        if (r.status === "PENDING") r.status = "SKIPPED";
      }
      await prisma.bulkMessage.update({
        where: { id: row.id },
        data: {
          status: row.deliveredCount > 0 ? "PARTIAL" : "DRAFT",
          audienceFilter: encodeBulkMeta(meta),
        },
      });
      return apiOk({ ok: true });
    }

    if (action === "resume") {
      const dispatch = await dispatchBulkMessage(row.id, user.id, {
        retryFailedOnly: false,
      });
      return apiOk({ ok: true, dispatch });
    }

    const dispatch = await dispatchBulkMessage(row.id, user.id, {
      retryFailedOnly: true,
    });
    return apiOk({ ok: true, dispatch });
  });
}

export async function DELETE(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const res = await prisma.bulkMessage.deleteMany({
      where: { id, userId: user.id },
    });
    if (res.count === 0) return apiError("Message not found.", 404);
    return apiOk({ ok: true });
  });
}
