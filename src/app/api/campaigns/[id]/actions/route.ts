import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import {
  extractRequestMeta,
  withProtectedRoute,
  writeAuditLog,
} from "@/lib/auth";
import {
  decodeBulkMeta,
  dispatchBulkMessage,
  encodeBulkMeta,
} from "@/lib/bulk-messaging";
import { apiError, apiOk } from "@/lib/security";
import { campaignLifecycleActionSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 60;

type RouteParams = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const { action } = campaignLifecycleActionSchema.parse(await request.json());

    const campaign = await prisma.campaign.findFirst({
      where: { id, userId: user.id },
      include: {
        bulkMessages: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    if (!campaign) {
      return apiError("Campaign not found.", 404);
    }

    const latestBroadcast = campaign.bulkMessages[0] ?? null;
    const now = new Date();
    const reqMeta = extractRequestMeta(request);

    if (action === "duplicate") {
      const cloned = await prisma.$transaction(async (tx) => {
        const created = await tx.campaign.create({
          data: {
            userId: user.id,
            name: `${campaign.name} (Copy)`.slice(0, 140),
            description: campaign.description,
            channel: campaign.channel,
            type: campaign.type,
            status: "DRAFT",
            mediaType: campaign.mediaType,
            mediaUrl: campaign.mediaUrl,
            footerText: campaign.footerText,
            actionsJson: campaign.actionsJson,
            budgetCents: campaign.budgetCents,
            scheduledAt: null,
            startedAt: null,
            completedAt: null,
          },
        });

        if (latestBroadcast) {
          const oldMeta = decodeBulkMeta(latestBroadcast.audienceFilter);
          const resetRecipients = oldMeta.recipients.map((r) => ({
            ...r,
            status: "PENDING" as const,
            messageId: null,
            error: null,
            sentAt: null,
          }));
          await tx.bulkMessage.create({
            data: {
              userId: user.id,
              campaignId: created.id,
              title: created.name,
              channel: latestBroadcast.channel,
              subject: latestBroadcast.subject,
              body: latestBroadcast.body,
              audienceFilter: encodeBulkMeta({
                ...oldMeta,
                lastError: null,
                recipients: resetRecipients,
              }),
              recipientCount: resetRecipients.length,
              deliveredCount: 0,
              failedCount: 0,
              status: "DRAFT",
              scheduledAt: null,
              sentAt: null,
            },
          });
        }

        return created;
      });

      await writeAuditLog({
        userId: user.id,
        actorEmail: user.email,
        action: "CAMPAIGN_DUPLICATED",
        entityType: "Campaign",
        entityId: cloned.id,
        ipAddress: reqMeta.ipAddress,
        userAgent: reqMeta.userAgent,
      });

      return apiOk({ campaign: cloned }, 201);
    }

    if (action === "pause") {
      const updated = await prisma.campaign.update({
        where: { id: campaign.id },
        data: { status: "PAUSED" },
      });
      if (
        latestBroadcast &&
        (latestBroadcast.status === "SENDING" || latestBroadcast.status === "SCHEDULED")
      ) {
        await prisma.bulkMessage.update({
          where: { id: latestBroadcast.id },
          data: { status: "PAUSED" },
        });
      }
      return apiOk({ campaign: updated });
    }

    if (action === "complete") {
      const updated = await prisma.campaign.update({
        where: { id: campaign.id },
        data: {
          status: "COMPLETED",
          completedAt: now,
          startedAt: campaign.startedAt ?? now,
        },
      });
      return apiOk({ campaign: updated });
    }

    if (action === "resume") {
      let dispatch = null;
      if (
        latestBroadcast &&
        (latestBroadcast.status === "PAUSED" ||
          latestBroadcast.status === "DRAFT" ||
          latestBroadcast.status === "PARTIAL")
      ) {
        const meta = decodeBulkMeta(latestBroadcast.audienceFilter);
        const hasPending = meta.recipients.some((r) => r.status === "PENDING");
        if (hasPending) {
          dispatch = await dispatchBulkMessage(latestBroadcast.id, user.id, {
            retryFailedOnly: false,
          });
        }
      }
      const updated = await prisma.campaign.update({
        where: { id: campaign.id },
        data: {
          status: "ACTIVE",
          startedAt: campaign.startedAt ?? now,
        },
      });
      return apiOk({ campaign: updated, dispatch });
    }

    // retry_failed
    if (!latestBroadcast) {
      return apiError("No linked broadcast found to retry.", 404);
    }
    const dispatch = await dispatchBulkMessage(latestBroadcast.id, user.id, {
      retryFailedOnly: true,
    });
    const refreshed = await prisma.campaign.findUnique({
      where: { id: campaign.id },
    });
    return apiOk({ campaign: refreshed ?? campaign, dispatch });
  });
}