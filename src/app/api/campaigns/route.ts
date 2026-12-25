import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import {
  extractRequestMeta,
  withProtectedRoute,
  writeAuditLog,
} from "@/lib/auth";
import { decodeBulkMeta } from "@/lib/bulk-messaging";
import { apiOk } from "@/lib/security";
import { campaignCreateSchema } from "@/lib/validation";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const status = request.nextUrl.searchParams.get("status")?.trim();
    const channel = request.nextUrl.searchParams.get("channel")?.trim();
    const search = request.nextUrl.searchParams.get("search")?.trim();
    const limitParam = Number(request.nextUrl.searchParams.get("limit") ?? 50);
    const limit = Number.isFinite(limitParam)
      ? Math.min(Math.max(1, limitParam), 100)
      : 50;

    const rawCampaigns = await prisma.campaign.findMany({
      where: {
        userId: user.id,
        ...(status && status !== "ALL" ? { status } : {}),
        ...(channel && channel !== "ALL" ? { channel } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search } },
                { description: { contains: search } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        bulkMessages: {
          orderBy: { createdAt: "desc" },
          take: 15,
          select: {
            id: true,
            status: true,
            channel: true,
            audienceFilter: true,
            recipientCount: true,
            deliveredCount: true,
            failedCount: true,
            scheduledAt: true,
            sentAt: true,
          },
        },
        socialPosts: {
          orderBy: { createdAt: "desc" },
          take: 5,
          select: {
            id: true,
            platform: true,
            postType: true,
            status: true,
            externalPostId: true,
            lastError: true,
            scheduledAt: true,
            publishedAt: true,
            likesCount: true,
            commentsCount: true,
            sharesCount: true,
            reachCount: true,
          },
        },
        adCampaigns: {
          orderBy: { createdAt: "desc" },
          take: 5,
          select: {
            id: true,
            platform: true,
            objective: true,
            status: true,
            billingMode: true,
            syncStatus: true,
            metaCampaignId: true,
            dailyBudgetCents: true,
            lifetimeCapCents: true,
            spendCents: true,
            impressionsCount: true,
            clicksCount: true,
            conversionsCount: true,
            revenueCents: true,
            lastError: true,
          },
        },
        _count: {
          select: {
            bulkMessages: true,
            leads: true,
            socialPosts: true,
            adCampaigns: true,
          },
        },
      },
    });

    const campaigns = rawCampaigns.map(
      ({ bulkMessages, socialPosts, adCampaigns, _count, ...camp }) => {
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
      let totalChargedCents = 0;
      let latestSendRun: (typeof bulkMessages)[number] | null = null;
      let latestSendMeta: ReturnType<typeof decodeBulkMeta> | null = null;

      for (const bm of bulkMessages) {
        const m = decodeBulkMeta(bm.audienceFilter);
        if (typeof m.totalChargedCents === "number") {
          totalChargedCents += m.totalChargedCents;
        }
        if (!metaTemplate && (m.isTemplateRecord || m.metaTemplateStatus || m.templateName)) {
          metaTemplate = {
            id: m.metaTemplateId ?? null,
            name: m.templateName || "",
            language: m.templateLanguage || "en_US",
            category: m.messageCategory || "MARKETING",
            status: m.metaTemplateStatus || "NOT_SUBMITTED",
            providerMode: m.providerMode || "AUTO",
            deviceSessionId: m.deviceSessionId ?? null,
            rejectionReason: m.metaRejectionReason ?? null,
            hasImageHeader: Boolean(m.templateHeaderHasImage),
            variableCount: m.templateParams?.length ?? 0,
            submittedAt: m.metaSubmittedAt ?? null,
            lastCheckedAt: m.metaLastCheckedAt ?? null,
          };
        }
        if (!latestSendRun && !m.isTemplateRecord && bm.recipientCount > 0) {
          latestSendRun = bm;
          latestSendMeta = m;
        }
      }

      return {
        ...camp,
        broadcastCount: _count.bulkMessages,
        linkedLeadsCount: _count.leads,
        socialPostCount: _count.socialPosts,
        adCampaignCount: _count.adCampaigns,
        linkedSocialPost: socialPosts[0] ?? null,
        linkedAd: adCampaigns[0] ?? null,
        totalChargedCents,
        metaTemplate,
        latestBroadcast: latestSendRun
          ? {
              id: latestSendRun.id,
              status: latestSendRun.status,
              channel: latestSendRun.channel,
              audienceFilter: latestSendMeta?.filter ?? "ALL_LEADS",
              providerMode: latestSendMeta?.providerMode ?? "AUTO",
              templateName: latestSendMeta?.templateName ?? null,
              recipientCount: latestSendRun.recipientCount,
              deliveredCount: latestSendRun.deliveredCount,
              failedCount: latestSendRun.failedCount,
              pendingCount:
                latestSendMeta?.recipients.filter((r) => r.status === "PENDING").length ?? 0,
              scheduledAt: latestSendRun.scheduledAt
                ? latestSendRun.scheduledAt.toISOString()
                : null,
              sentAt: latestSendRun.sentAt ? latestSendRun.sentAt.toISOString() : null,
            }
          : null,
      };
    });

    return apiOk({ campaigns });
  });
}

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const body = await request.json();
    const data = campaignCreateSchema.parse(body);

    const now = new Date();
    const campaign = await prisma.$transaction(async (tx) => {
      const created = await tx.campaign.create({
        data: {
          userId: user.id,
          name: data.name,
          description: data.description,
          channel: data.channel,
          type: data.type,
          status: data.status,
          mediaType: data.mediaType,
          mediaUrl: data.mediaType === "IMAGE" ? (data.mediaUrl ?? null) : null,
          footerText: data.footerText ?? null,
          actionsJson:
            data.actions && data.actions.length > 0
              ? JSON.stringify(data.actions)
              : null,
          budgetCents: data.budgetCents,
          scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null,
          startedAt: data.status === "ACTIVE" ? now : null,
          completedAt: data.status === "COMPLETED" ? now : null,
        },
      });

      await tx.notification.create({
        data: {
          userId: user.id,
          title: "Campaign created",
          message: `"${created.name}" (${created.channel}) is saved as ${created.status}.`,
          category: "CAMPAIGN",
          actionUrl: "/campaigns",
        },
      });

      return created;
    });

    const meta = extractRequestMeta(request);
    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: "CAMPAIGN_CREATED",
      entityType: "Campaign",
      entityId: campaign.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return apiOk({ campaign }, 201);
  });
}
