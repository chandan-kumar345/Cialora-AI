import React from "react";
import { notFound } from "next/navigation";
import PublicSpinExperience from "@/components/gamification/PublicSpinExperience";
import { getPublicSpinCampaignBySlug } from "@/lib/gamification";

export const dynamic = "force-dynamic";

export default async function PublicSpinPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const found = await getPublicSpinCampaignBySlug(slug);
  if (!found || !found.config.isActive) {
    notFound();
  }
  const { config } = found;
  return (
    <PublicSpinExperience
      campaign={{
        slug: config.slug,
        businessName: config.businessName,
        headline: config.headline,
        subtitle: config.subtitle,
        buttonLabel: config.buttonLabel,
        expiresDays: config.expiresDays,
        cooldownHours: config.cooldownHours,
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
