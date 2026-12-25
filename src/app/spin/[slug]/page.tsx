import React from "react";
import { notFound } from "next/navigation";
import PublicSpinExperience from "@/components/gamification/PublicSpinExperience";
import { prisma } from "@/lib/db";
import {
  GAMIFICATION_SPIN_ACTION,
  getPublicSpinCampaignBySlug,
  getSpinCampaignAvailability,
} from "@/lib/gamification";

export const dynamic = "force-dynamic";

export default async function PublicSpinPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const found = await getPublicSpinCampaignBySlug(slug);
  if (!found) {
    notFound();
  }
  const { campaign, config } = found;
  const totalSpins = await prisma.auditLog.count({
    where: {
      userId: campaign.userId,
      action: GAMIFICATION_SPIN_ACTION,
      entityType: "Campaign",
      entityId: campaign.id,
    },
  });
  const availability = getSpinCampaignAvailability(config, totalSpins);

  return (
    <PublicSpinExperience
      campaign={{
        slug: config.slug,
        gameType: config.gameType,
        jellyGoalScore: config.jellyGoalScore,
        jellyDurationSec: config.jellyDurationSec,
        businessName: config.businessName,
        headline: config.headline,
        subtitle: config.subtitle,
        buttonLabel: config.buttonLabel,
        expiresDays: config.expiresDays,
        oneTimePerPhone: config.oneTimePerPhone,
        cooldownHours: config.cooldownHours,
        termsText: config.termsText,
        soundEnabled: config.soundEnabled,
        ctaLabel: config.ctaLabel,
        ctaUrl: config.ctaUrl,
        formFields: config.formFields,
        availability,
        slices: config.slices.map((s) => ({
          id: s.id,
          label: s.label,
          description: s.description || "",
          color: s.color,
          isNoPrize: Boolean(s.isNoPrize),
        })),
      }}
    />
  );
}
