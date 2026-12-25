import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { sendRedemptionOtp } from "@/lib/loyalty";
import { apiError, apiOk } from "@/lib/security";
import { loyaltyOtpSendSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const data = loyaltyOtpSendSchema.parse(await request.json());
    const result = await sendRedemptionOtp(user.id, {
      phone: data.phone,
      amount: data.amount,
      programId: data.programId ?? null,
      orderRef: data.orderRef ?? null,
      customerName: data.customerName ?? null,
    });
    if (!result.ok) {
      return apiError(result.error, result.status);
    }
    return apiOk(result);
  });
}
