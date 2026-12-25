import React from "react";
import { CampaignWizard } from "@/components/campaigns/CampaignWizard";

export default async function EditCampaignPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CampaignWizard mode="edit" campaignId={id} />;
}
