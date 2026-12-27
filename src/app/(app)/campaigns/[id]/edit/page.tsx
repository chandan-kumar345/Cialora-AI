import React from "react";
import { redirect } from "next/navigation";
import { requireAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { CampaignWizard } from "@/components/campaigns/CampaignWizard";
import { isSocialChannel } from "@/components/campaigns/types";

export default async function EditCampaignPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  try {
    const auth = await requireAuthContext();
    const campaign = await prisma.campaign.findFirst({
      where: { id, userId: auth.user.id },
      select: { channel: true },
    });
    if (campaign && isSocialChannel(campaign.channel)) {
      redirect(`/campaigns/${id}`);
    }
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      "digest" in err &&
      typeof err.digest === "string" &&
      err.digest.startsWith("NEXT_REDIRECT")
    ) {
      throw err;
    }
  }

  return <CampaignWizard mode="edit" campaignId={id} />;
}
