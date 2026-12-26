import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute } from "@/lib/auth";
import {
  awardPointsForCompletedOrder,
  getCustomerCouponsForPhone,
  getCustomerLoyaltySummary,
  sendQuickLoyaltyOtp,
  verifyAndRedeemQuickLoyalty,
  type LoyaltyOrderType,
} from "@/lib/loyalty";
import { prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";

const orderTypeEnum = z.enum(["DINE_IN", "TAKEAWAY", "DELIVERY", "INVOICE"]);

const quickPostSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("send_otp"),
    phone: z.string().trim().min(7).max(24),
    customerName: z.string().trim().max(100).optional().nullable(),
    billAmount: z.number().min(0).max(10_000_000).default(0),
    cashbackAmount: z.number().min(0).max(10_000_000).default(0),
    couponEntryIds: z.array(z.string().trim().min(1).max(80)).max(10).default([]),
  }),
  z.object({
    action: z.literal("verify_and_redeem"),
    phone: z.string().trim().min(7).max(24),
    stageId: z.string().trim().min(1).max(80),
    otp: z.string().trim().regex(/^\d{4}$/, "Enter the 4-digit OTP code."),
    customerName: z.string().trim().max(100).optional().nullable(),
    billAmount: z.number().min(0).max(10_000_000).default(0),
    cashbackAmount: z.number().min(0).max(10_000_000).default(0),
    couponEntryIds: z.array(z.string().trim().min(1).max(80)).max(10).default([]),
    orderType: orderTypeEnum.default("DINE_IN"),
  }),
  z.object({
    action: z.literal("settle_only"),
    phone: z.string().trim().min(7).max(24),
    customerName: z.string().trim().max(100).optional().nullable(),
    billAmount: z.number().positive("Enter a valid bill amount greater than 0.").max(10_000_000),
    orderType: orderTypeEnum.default("DINE_IN"),
  }),
]);

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const phone = request.nextUrl.searchParams.get("phone")?.trim() || "";
    const orderTypeRaw = (request.nextUrl.searchParams.get("orderType") || "").toUpperCase();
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

    const [profile, customer, coupons] = await Promise.all([
      prisma.user.findUnique({
        where: { id: user.id },
        select: { workspaceName: true, currency: true, locale: true, country: true },
      }),
      getCustomerLoyaltySummary(user.id, phone, orderType),
      getCustomerCouponsForPhone(user.id, phone),
    ]);

    if (!customer) {
      return apiError("Could not normalize customer phone number.", 400);
    }

    return apiOk({
      branding: {
        businessName: profile?.workspaceName || "Cielora Store",
        currency: profile?.currency || "INR",
        locale: profile?.locale || "en-IN",
        country: profile?.country || "IN",
      },
      customer,
      coupons,
    });
  });
}

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const body = quickPostSchema.parse(await request.json());

    if (body.action === "send_otp") {
      const res = await sendQuickLoyaltyOtp(user.id, {
        phone: body.phone,
        customerName: body.customerName ?? null,
        billAmount: body.billAmount,
        cashbackAmount: body.cashbackAmount,
        couponEntryIds: body.couponEntryIds,
      });
      if (!res.ok) return apiError(res.error, res.status);
      return apiOk(res);
    }

    if (body.action === "verify_and_redeem") {
      const res = await verifyAndRedeemQuickLoyalty(user.id, {
        phone: body.phone,
        stageId: body.stageId,
        otp: body.otp,
        customerName: body.customerName ?? null,
        billAmount: body.billAmount,
        cashbackAmount: body.cashbackAmount,
        couponEntryIds: body.couponEntryIds,
        orderType: body.orderType,
        actorEmail: user.email || "staff",
      });
      if (!res.ok) return apiError(res.error, res.status);
      return apiOk(res);
    }

    // settle_only — continue without redeeming cashback/coupons
    const orderRef = `QL-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const res = await awardPointsForCompletedOrder({
      userId: user.id,
      orderRef,
      customerPhone: body.phone,
      customerName: body.customerName ?? null,
      orderAmount: body.billAmount,
      orderType: body.orderType,
      sendWhatsApp: true,
    });
    if (!res.ok) return apiError(res.error, res.status);
    return apiOk({
      ok: true,
      redeemedCoupons: [],
      cashbackRedeemed: res.redeemedAmount,
      cashbackEarned: res.earnedAmount,
      netPayable: body.billAmount,
      whatsappStatus: res.whatsappStatus,
      customer: res.customer,
    });
  });
}
