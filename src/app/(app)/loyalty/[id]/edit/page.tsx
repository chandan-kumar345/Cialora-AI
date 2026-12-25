import { notFound } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { serializeLoyaltyProgram } from "@/lib/loyalty";
import { LoyaltyWizard } from "@/components/loyalty/LoyaltyWizard";

export const dynamic = "force-dynamic";

export default async function EditLoyaltyProgramPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await getAuthContext();
  if (!ctx) notFound();

  const row = await prisma.loyaltyProgram.findFirst({
    where: { id, userId: ctx.user.id },
  });
  if (!row) notFound();

  return <LoyaltyWizard initialProgram={serializeLoyaltyProgram(row)} />;
}
