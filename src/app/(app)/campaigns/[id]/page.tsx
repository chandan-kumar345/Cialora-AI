import React from "react";
import { CampaignDetailClient } from "@/components/campaigns/CampaignDetailClient";

export default async function CampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CampaignDetailClient campaignId={id} />;
}
