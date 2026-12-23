import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import {
  MAX_BULK_RECIPIENTS,
  normalizeBulkEmail,
  normalizeBulkPhone,
  resolveUserChannelAvailability,
} from "@/lib/bulk-messaging";
import { prisma } from "@/lib/db";
import { apiOk } from "@/lib/security";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const [channels, leads] = await Promise.all([
      resolveUserChannelAvailability(user.id),
      prisma.lead.findMany({
        where: { userId: user.id },
        select: { stage: true, phone: true, email: true, tags: true },
      }),
    ]);

    const byStage: Record<string, number> = {};
    const tagSet = new Set<string>();
    let withPhone = 0;
    let withEmail = 0;

    for (const l of leads) {
      byStage[l.stage] = (byStage[l.stage] || 0) + 1;
      if (normalizeBulkPhone(l.phone)) withPhone += 1;
      if (normalizeBulkEmail(l.email)) withEmail += 1;
      for (const t of (l.tags || "").split(",")) {
        const clean = t.trim();
        if (clean) tagSet.add(clean);
      }
    }

    return apiOk({
      channels,
      audience: {
        totalLeads: leads.length,
        withPhone,
        withEmail,
        byStage,
        tags: Array.from(tagSet).sort().slice(0, 40),
      },
      limits: {
        maxRecipients: MAX_BULK_RECIPIENTS,
      },
    });
  });
}
