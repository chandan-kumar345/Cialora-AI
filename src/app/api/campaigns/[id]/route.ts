import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import {
  extractRequestMeta,
  withProtectedRoute,
  writeAuditLog,
} from "@/lib/auth";
import { decodeBulkMeta } from "@/lib/bulk-messaging";
import { apiError, apiOk } from "@/lib/security";
import { campaignUpdateSchema } from "@/lib/validation";

type RouteParams = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const campaign = await prisma.campaign.findFirst({
      where: { id, userId: user.id },
      include: {
        metricsDaily: {
          orderBy: { date: "asc" },
          take: 90,
        },
        bulkMessages: {
          orderBy: { createdAt: "desc" },
          take: 20,
        },
        socialPosts: {
          orderBy: { createdAt: "desc" },
          take: 20,
        },
        adCampaigns: {
          orderBy: { createdAt: "desc" },
          take: 20,
        },
        leads: {
          orderBy: { createdAt: "desc" },
          take: 50,
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            company: true,
            sourceChannel: true,
            stage: true,
            estimatedValueCents: true,
            createdAt: true,
          },
        },
        _count: {
          select: {
            leads: true,
            bulkMessages: true,
          },
        },
      },
    });

    if (!campaign) {
      return apiError("Campaign not found.", 404);
    }

    const { bulkMessages, socialPosts, adCampaigns, _count, ...rest } = campaign;
    let totalChargedCents = 0;
    let metaTemplate: {
      id: string | null;
      name: string;
      language: string;
      category: string;
      status: string;
      providerMode: string;
      deviceSessionId: string | null;
      rejectionReason: string | null;
      hasImageHeader: boolean;
      variableCount: number;
      submittedAt: string | null;
      lastCheckedAt: string | null;
    } | null = null;

    const serializedBroadcasts = bulkMessages.map((bm) => {
      const meta = decodeBulkMeta(bm.audienceFilter);
      if (typeof meta.totalChargedCents === "number") {
        totalChargedCents += meta.totalChargedCents;
      }
      if (!metaTemplate && (meta.isTemplateRecord || meta.metaTemplateStatus || meta.templateName)) {
        metaTemplate = {
          id: meta.metaTemplateId ?? null,
          name: meta.templateName || "",
          language: meta.templateLanguage || "en_US",
          category: meta.messageCategory || "MARKETING",
          status: meta.metaTemplateStatus || "NOT_SUBMITTED",
          providerMode: meta.providerMode || "AUTO",
          deviceSessionId: meta.deviceSessionId ?? null,
          rejectionReason: meta.metaRejectionReason ?? null,
          hasImageHeader: Boolean(meta.templateHeaderHasImage),
          variableCount: meta.templateParams?.length ?? 0,
          submittedAt: meta.metaSubmittedAt ?? null,
          lastCheckedAt: meta.metaLastCheckedAt ?? null,
        };
      }
      return {
        id: bm.id,
        title: bm.title,
        channel: bm.channel,
        subject: bm.subject,
        body: bm.body,
        status: bm.status,
        recipientCount: bm.recipientCount,
        deliveredCount: bm.deliveredCount,
        failedCount: bm.failedCount,
        pendingCount: meta.recipients.filter((r) => r.status === "PENDING").length,
        scheduledAt: bm.scheduledAt ? bm.scheduledAt.toISOString() : null,
        sentAt: bm.sentAt ? bm.sentAt.toISOString() : null,
        createdAt: bm.createdAt.toISOString(),
        audienceFilter: meta.filter,
        tags: meta.tags ?? [],
        leadIds: meta.leadIds ?? [],
        customContactsText: meta.customContactsText ?? null,
        providerMode: meta.providerMode,
        deviceSessionId: meta.deviceSessionId ?? null,
        messageCategory: meta.messageCategory || "MARKETING",
        templateName: meta.templateName ?? null,
        templateLanguage: meta.templateLanguage ?? null,
        templateParams: meta.templateParams ?? [],
        templateHeaderHasImage: Boolean(meta.templateHeaderHasImage),
        mediaUrl: meta.mediaUrl ?? null,
        footerText: meta.footerText ?? null,
        links: meta.links ?? [],
        delayMs: meta.delayMs,
        skipDuplicates: meta.skipDuplicates,
        invalidCount: meta.invalidCount ?? 0,
        duplicateCount: meta.duplicateCount ?? 0,
        lastError: meta.lastError ?? null,
        isTemplateRecord: Boolean(meta.isTemplateRecord),
        chargedUnitRateCents: meta.chargedUnitRateCents ?? 0,
        totalChargedCents: meta.totalChargedCents ?? 0,
      };
    });

    const sendRuns = serializedBroadcasts.filter(
      (b) => !b.isTemplateRecord && b.recipientCount > 0
    );

    return apiOk({
      campaign: {
        ...rest,
        linkedLeadsCount: _count.leads,
        broadcastCount: _count.bulkMessages,
        socialPosts,
        adCampaigns,
        linkedSocialPost: socialPosts[0] ?? null,
        linkedAd: adCampaigns[0] ?? null,
        totalChargedCents,
        metaTemplate,
        sendRuns,
        bulkMessages: serializedBroadcasts,
      },
    });
  });
}

export async function PATCH(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const existing = await prisma.campaign.findFirst({
      where: { id, userId: user.id },
    });

    if (!existing) {
      return apiError("Campaign not found.", 404);
    }

    const body = await request.json();
    const data = campaignUpdateSchema.parse(body);
    const now = new Date();

    const updated = await prisma.campaign.update({
      where: { id: existing.id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.channel !== undefined ? { channel: data.channel } : {}),
        ...(data.type !== undefined ? { type: data.type } : {}),
        ...(data.mediaType !== undefined ? { mediaType: data.mediaType } : {}),
        ...(data.mediaType === "NONE"
          ? { mediaUrl: null }
          : data.mediaUrl !== undefined
            ? { mediaUrl: data.mediaUrl ?? null }
            : {}),
        ...(data.footerText !== undefined ? { footerText: data.footerText ?? null } : {}),
        ...(data.actions !== undefined
          ? {
              actionsJson:
                data.actions.length > 0 ? JSON.stringify(data.actions) : null,
            }
          : {}),
        ...(data.status !== undefined
          ? {
              status: data.status,
              startedAt:
                data.status === "ACTIVE" && !existing.startedAt
                  ? now
                  : existing.startedAt,
              completedAt:
                data.status === "COMPLETED" ? now : existing.completedAt,
            }
          : {}),
        ...(data.budgetCents !== undefined ? { budgetCents: data.budgetCents } : {}),
        ...(data.scheduledAt !== undefined
          ? { scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null }
          : {}),
      },
    });

    const meta = extractRequestMeta(request);
    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: "CAMPAIGN_UPDATED",
      entityType: "Campaign",
      entityId: updated.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return apiOk({ campaign: updated });
  });
}

export async function DELETE(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const result = await prisma.campaign.deleteMany({
      where: { id, userId: user.id },
    });

    if (result.count === 0) {
      return apiError("Campaign not found.", 404);
    }

    const meta = extractRequestMeta(request);
    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: "CAMPAIGN_DELETED",
      entityType: "Campaign",
      entityId: id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return apiOk({ ok: true });
  });
}
