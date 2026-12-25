import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import {
  getCustomerLoyaltySummary,
  type LoyaltyOrderType,
} from "@/lib/loyalty";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const phone = request.nextUrl.searchParams.get("phone")?.trim() || "";
    const orderTypeRaw = (request.nextUrl.searchParams.get("orderType") || "").toUpperCase();
    if (phone.replace(/\D/g, "").length < 7) {
      return apiError("Enter a valid phone number (at least 7 digits).", 400);
    }

    const orderType =
      orderTypeRaw === "DINE_IN" ||
      orderTypeRaw === "TAKEAWAY" ||
      orderTypeRaw === "DELIVERY" ||
      orderTypeRaw === "INVOICE"
        ? (orderTypeRaw as LoyaltyOrderType)
        : undefined;

    const customer = await getCustomerLoyaltySummary(user.id, phone, orderType);
    if (!customer) {
      return apiError("Could not normalize customer phone number.", 400);
    }
    return apiOk({ customer });
  });
}
