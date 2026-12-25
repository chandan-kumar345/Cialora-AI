import { LoyaltyProgramDetailClient } from "@/components/loyalty/LoyaltyProgramDetailClient";

export const dynamic = "force-dynamic";

export default async function LoyaltyProgramDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <LoyaltyProgramDetailClient programId={id} />;
}
