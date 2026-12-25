import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { awardPointsForCompletedOrder } from "@/lib/loyalty";
import { apiError, apiOk } from "@/lib/security";
import { loyaltySettleOrderSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const data = loyaltySettleOrderSchema.parse(await request.json());
    const result = await awardPointsForCompletedOrder({
      userId: user.id,
      orderRef: data.orderRef,
      customerPhone: data.customerPhone,
      customerName: data.customerName ?? null,
      orderAmount: data.orderAmount,
      orderType: data.orderType,
      programId: data.programId ?? null,
      loyaltyDiscountAmount: data.loyaltyDiscountAmount,
      loyaltyPointsRedeemed: data.loyaltyPointsRedeemed,
      loyaltyStageId: data.loyaltyStageId ?? null,
      requireVerifiedOtp: data.requireVerifiedOtp,
      sendWhatsApp: data.sendWhatsApp,
    });

    if (!result.ok) {
      return apiError(result.error, result.status);
    }
    return apiOk(result, 200);
  });
}
