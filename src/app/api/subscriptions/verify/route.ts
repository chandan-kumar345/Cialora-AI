import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";
import {
  activatePaidSubscription,
  getSubscriptionOverview,
} from "@/lib/subscriptions";
import { razorpayVerifySchema } from "@/lib/validation";
import {
  isRazorpayConfigured,
  verifyRazorpayPaymentSignature,
} from "@/lib/wallet";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    if (!isRazorpayConfigured()) {
      return apiError("Razorpay is not configured on this server.", 503);
    }

    const data = razorpayVerifySchema.parse(await request.json());
    const valid = verifyRazorpayPaymentSignature(
      data.razorpayOrderId,
      data.razorpayPaymentId,
      data.razorpaySignature
    );
    if (!valid) {
      return apiError("Invalid Razorpay payment signature.", 400);
    }

    try {
      const result = await activatePaidSubscription({
        userId: user.id,
        externalOrderId: data.razorpayOrderId,
        externalPaymentId: data.razorpayPaymentId,
        provider: "RAZORPAY",
        verifiedVia: "CHECKOUT_SIGNATURE",
      });

      const [updatedUser, overview] = await Promise.all([
        prisma.user.findUnique({
          where: { id: user.id },
          select: {
            id: true,
            email: true,
            fullName: true,
            workspaceName: true,
            country: true,
            currency: true,
            locale: true,
            timezone: true,
            language: true,
            planTier: true,
            createdAt: true,
          },
        }),
        getSubscriptionOverview(user.id),
      ]);

      return apiOk({
        ok: true,
        duplicate: result.duplicate,
        payment: result.payment,
        user: updatedUser,
        overview,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not verify subscription payment.";
      return apiError(msg, msg.includes("not found") ? 404 : 400);
    }
  });
}
