import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import {
  lookupCustomerProfileAndCoupons,
  type LoyaltyOrderType,
} from "@/lib/loyalty";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";

/**
 * GET /api/loyalty/customer/lookup?phone=...&orderType=...
 * Automatically resolves a customer's name across Loyalty, Leads CRM,
 * Spin & Win / Jelly Pop entries, and WhatsApp chats, and returns all
 * gamification coupons won by that customer plus their cashback balance.
 */
export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const phone = request.nextUrl.searchParams.get("phone")?.trim() || "";
    const orderTypeRaw = (
      request.nextUrl.searchParams.get("orderType") || ""
    ).toUpperCase();

    if (phone.replace(/\D/g, "").length < 7) {
      return apiError("Enter a valid mobile number (at least 7 digits).", 400);
    }

    const orderType =
      orderTypeRaw === "DINE_IN" ||
      orderTypeRaw === "TAKEAWAY" ||
      orderTypeRaw === "DELIVERY" ||
      orderTypeRaw === "INVOICE"
        ? (orderTypeRaw as LoyaltyOrderType)
        : "DINE_IN";

    const result = await lookupCustomerProfileAndCoupons(user.id, phone, orderType);
    if (!result) {
      return apiError("Could not normalize customer phone number.", 400);
    }

    return apiOk(result);
  });
}
