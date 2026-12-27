import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { withProtectedRoute } from "@/lib/auth";
import { apiOk } from "@/lib/security";
import { socialPostCreateSchema } from "@/lib/validation";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const status = request.nextUrl.searchParams.get("status")?.trim();
    const posts = await prisma.socialPost.findMany({
      where: {
        userId: user.id,
        ...(status && status !== "ALL" ? { status } : {}),
      },
      orderBy: { createdAt: "desc" },
      include: {
        campaign: {
          select: {
            id: true,
            name: true,
            leadCount: true,
            _count: { select: { leads: true } },
          },
        },
      },
    });
    return apiOk({ posts });
  });
}

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const body = await request.json();
    const data = socialPostCreateSchema.parse(body);
    const now = new Date();
    const targetPlatforms = Array.from(
      new Set(data.platforms?.length ? data.platforms : [data.platform])
    );

    let verifiedCampaignId: string | null = null;
    if (data.campaignId) {
      const parent = await prisma.campaign.findFirst({
        where: { id: data.campaignId, userId: user.id },
        select: { id: true },
      });
      verifiedCampaignId = parent?.id ?? null;
    }

    const posts = await prisma.$transaction(
      targetPlatforms.map((platform) =>
        prisma.socialPost.create({
          data: {
            userId: user.id,
            campaignId: verifiedCampaignId,
            platform,
            postType: data.postType,
            mediaType: data.mediaType,
            title: data.title,
            content: data.content,
            mediaUrl: data.mediaUrl ?? null,
            metaOptionsJson: data.metaOptions ? JSON.stringify(data.metaOptions) : null,
            status: data.status,
            scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null,
            publishedAt: data.status === "PUBLISHED" ? now : null,
          },
        })
      )
    );

    return apiOk({ post: posts[0], posts }, 201);
  });
}
