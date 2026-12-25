import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import {
  MAX_BULK_RECIPIENTS,
  normalizeBulkEmail,
  normalizeBulkPhone,
  resolveUserChannelAvailability,
} from "@/lib/bulk-messaging";
import { prisma } from "@/lib/db";
import { getGoogleAdsCapabilities } from "@/lib/google-ads";
import { getMetaAdsCapabilities } from "@/lib/meta-ads";
import { apiOk } from "@/lib/security";
import { getOrCreateWallet } from "@/lib/wallet";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const [channels, leads, socialConns, metaAdsCaps, googleAdsCaps, wallet] =
      await Promise.all([
        resolveUserChannelAvailability(user.id),
        prisma.lead.findMany({
          where: { userId: user.id },
          select: { stage: true, phone: true, email: true, tags: true },
        }),
        prisma.integrationConnection.findMany({
          where: {
            userId: user.id,
            provider: { in: ["INSTAGRAM", "FACEBOOK", "LINKEDIN"] },
            status: "CONNECTED",
          },
          select: {
            provider: true,
            displayName: true,
            providerAccountId: true,
          },
        }),
        getMetaAdsCapabilities(user.id, user.currency),
        getGoogleAdsCapabilities(user.id),
        getOrCreateWallet(user.id, user.currency),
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

    const socialMap = new Map(socialConns.map((c) => [c.provider, c]));
    const ig = socialMap.get("INSTAGRAM");
    const fb = socialMap.get("FACEBOOK");
    const li = socialMap.get("LINKEDIN");

    return apiOk({
      channels,
      social: {
        instagram: {
          connected: Boolean(ig),
          displayName: ig?.displayName ?? null,
          accountId: ig?.providerAccountId ?? null,
        },
        facebook: {
          connected: Boolean(fb),
          displayName: fb?.displayName ?? null,
          accountId: fb?.providerAccountId ?? null,
        },
        linkedin: {
          connected: Boolean(li),
          displayName: li?.displayName ?? null,
          accountId: li?.providerAccountId ?? null,
        },
        blobUploadConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim()),
      },
      ads: {
        metaAds: {
          ...metaAdsCaps,
          walletBalanceCents: wallet.balanceCents,
          walletReservedCents: wallet.reservedCents,
          walletCurrency: wallet.currency,
        },
        googleAds: googleAdsCaps,
      },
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
