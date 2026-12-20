import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { apiOk } from "@/lib/security";
import { getOrCreateWallet, getWalletCapabilities } from "@/lib/wallet";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const wallet = await getOrCreateWallet(user.id, user.currency);
    const transactions = await prisma.walletTransaction.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    const capabilities = getWalletCapabilities(wallet.currency);

    return apiOk({
      wallet,
      transactions,
      capabilities,
    });
  });
}
