import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { verifyRedemptionOtp } from "@/lib/loyalty";
import { apiError, apiOk } from "@/lib/security";
import { loyaltyOtpVerifySchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const data = loyaltyOtpVerifySchema.parse(await request.json());
    const result = await verifyRedemptionOtp(user.id, {
      phone: data.phone,
      stageId: data.stageId,
      otp: data.otp,
    });
    if (!result.ok) {
      return apiError(result.error, result.status);
    }
    return apiOk(result);
  });
}
