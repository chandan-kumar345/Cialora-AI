import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute } from "@/lib/auth";
import { apiOk } from "@/lib/security";
import { dispatchDueSocialPosts } from "@/lib/social-scheduler";

export const runtime = "nodejs";

const dispatchSchema = z
  .object({
    postId: z.string().trim().min(1).max(64).optional(),
  })
  .optional();

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const raw = (await request.text()).trim();
    const parsed = raw ? dispatchSchema.parse(JSON.parse(raw)) : undefined;
    const summary = await dispatchDueSocialPosts(user.id, {
      postId: parsed?.postId,
      actorEmail: user.email,
    });
    return apiOk(summary);
  });
}
