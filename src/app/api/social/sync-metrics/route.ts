import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { apiOk } from "@/lib/security";
import { syncUserSocialMetrics } from "@/lib/social-metrics";

export const runtime = "nodejs";
export const maxDuration = 60;

const syncSchema = z
  .object({
    postId: z.string().trim().min(1).max(64).optional(),
  })
  .optional();

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const raw = (await request.text()).trim();
    const parsed = raw ? syncSchema.parse(JSON.parse(raw)) : undefined;
    const summary = await syncUserSocialMetrics(user.id, {
      postId: parsed?.postId,
    });
    const posts = await prisma.socialPost.findMany({
      where: { userId: user.id },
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
    return apiOk({ ...summary, posts });
  });
}
