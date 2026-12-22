import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { withProtectedRoute } from "@/lib/auth";
import { utcMidnight } from "@/lib/analytics";
import { apiError, apiOk } from "@/lib/security";
import { leadCreateSchema } from "@/lib/validation";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const stage = request.nextUrl.searchParams.get("stage")?.trim();
    const source = request.nextUrl.searchParams.get("source")?.trim();
    const search = request.nextUrl.searchParams.get("search")?.trim();

    const allLeads = await prisma.lead.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    });

    const stageCounts: Record<string, number> = {};
    const stageValues: Record<string, number> = {};
    for (const item of allLeads) {
      stageCounts[item.stage] = (stageCounts[item.stage] ?? 0) + 1;
      stageValues[item.stage] =
        (stageValues[item.stage] ?? 0) + (item.estimatedValueCents || 0);
    }

    const q = search?.toLowerCase() ?? "";
    const leads = allLeads.filter((lead) => {
      if (stage && stage !== "ALL" && lead.stage !== stage) return false;
      if (source && source !== "ALL" && lead.sourceChannel !== source) return false;
      if (!q) return true;
      return (
        lead.fullName.toLowerCase().includes(q) ||
        (lead.email ?? "").toLowerCase().includes(q) ||
        (lead.company ?? "").toLowerCase().includes(q) ||
        (lead.phone ?? "").toLowerCase().includes(q) ||
        (lead.tags ?? "").toLowerCase().includes(q) ||
        (lead.notes ?? "").toLowerCase().includes(q)
      );
    });

    return apiOk({
      leads,
      totalCount: allLeads.length,
      stageCounts,
      stageValues,
    });
  });
}

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const body = await request.json();
    const data = leadCreateSchema.parse(body);

    if (data.campaignId) {
      const ownedCampaign = await prisma.campaign.findFirst({
        where: { id: data.campaignId, userId: user.id },
        select: { id: true },
      });
      if (!ownedCampaign) {
        return apiError("Linked campaign not found.", 404);
      }
    }

    const now = new Date();
    const lead = await prisma.$transaction(async (tx) => {
      const created = await tx.lead.create({
        data: {
          userId: user.id,
          campaignId: data.campaignId ?? null,
          fullName: data.fullName,
          email: data.email ?? null,
          phone: data.phone ?? null,
          company: data.company ?? null,
          country: data.country ?? null,
          sourceChannel: data.sourceChannel,
          stage: data.stage,
          estimatedValueCents: data.estimatedValueCents,
          tags: data.tags,
          notes: data.notes ?? null,
        },
      });

      if (data.campaignId) {
        const day = utcMidnight(now);
        await tx.campaign.update({
          where: { id: data.campaignId },
          data: { leadCount: { increment: 1 } },
        });
        await tx.campaignMetricDaily.upsert({
          where: {
            campaignId_date: {
              campaignId: data.campaignId,
              date: day,
            },
          },
          update: { leadCount: { increment: 1 } },
          create: {
            userId: user.id,
            campaignId: data.campaignId,
            date: day,
            leadCount: 1,
          },
        });
      }

      const activeAutomations = await tx.automationWorkflow.findMany({
        where: {
          userId: user.id,
          isActive: true,
          triggerType: "LEAD_CREATED",
        },
      });

      if (activeAutomations.length > 0) {
        await tx.automationWorkflow.updateMany({
          where: {
            id: { in: activeAutomations.map((a) => a.id) },
            userId: user.id,
          },
          data: {
            executionCount: { increment: 1 },
            lastExecutedAt: now,
          },
        });
      }

      await tx.notification.create({
        data: {
          userId: user.id,
          title: "New lead captured",
          message: `${created.fullName} added to Leads CRM (${created.stage}).`,
          category: "LEAD",
          actionUrl: "/leads",
        },
      });

      return created;
    });

    return apiOk({ lead }, 201);
  });
}
