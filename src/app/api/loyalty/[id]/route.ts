import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  getLoyaltyProgramDetails,
  serializeLoyaltyProgram,
  type LoyaltyDateRange,
} from "@/lib/loyalty";
import { apiError, apiOk } from "@/lib/security";
import { loyaltyProgramUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
type RouteParams = { params: Promise<{ id: string }> };

const VALID_RANGES = new Set<LoyaltyDateRange>([
  "TODAY",
  "7D",
  "30D",
  "90D",
  "THIS_MONTH",
  "ALL",
]);

export async function GET(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const rawRange = (request.nextUrl.searchParams.get("range") || "30D").toUpperCase();
    const range: LoyaltyDateRange = VALID_RANGES.has(rawRange as LoyaltyDateRange)
      ? (rawRange as LoyaltyDateRange)
      : "30D";

    const details = await getLoyaltyProgramDetails(user.id, id, range);
    if (!details) return apiError("Loyalty program not found.", 404);
    return apiOk(details);
  });
}

export async function PATCH(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const existing = await prisma.loyaltyProgram.findFirst({
      where: { id, userId: user.id },
    });
    if (!existing) return apiError("Loyalty program not found.", 404);

    const data = loyaltyProgramUpdateSchema.parse(await request.json());
    const nextType = data.rewardType ?? existing.rewardType;
    const nextVal = data.cashbackValue ?? existing.cashbackValue;
    if (nextType === "PERCENT" && nextVal > 100) {
      return apiError("Percentage cashback cannot exceed 100%.", 400);
    }

    const updated = await prisma.loyaltyProgram.update({
      where: { id: existing.id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description || null } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        ...(data.rewardType !== undefined ? { rewardType: data.rewardType } : {}),
        ...(data.cashbackValue !== undefined ? { cashbackValue: data.cashbackValue } : {}),
        ...(data.minOrderAmount !== undefined ? { minOrderAmount: data.minOrderAmount } : {}),
        ...(data.maxCashbackCap !== undefined ? { maxCashbackCap: data.maxCashbackCap } : {}),
        ...(data.validFrom !== undefined
          ? { validFrom: data.validFrom ? new Date(data.validFrom) : null }
          : {}),
        ...(data.validUntil !== undefined
          ? { validUntil: data.validUntil ? new Date(data.validUntil) : null }
          : {}),
        ...(data.orderTypes !== undefined
          ? { orderTypesJson: JSON.stringify(data.orderTypes) }
          : {}),
        ...(data.whatsappEnabled !== undefined ? { whatsappEnabled: data.whatsappEnabled } : {}),
        ...(data.metaHeaderSource !== undefined
          ? { metaHeaderSource: data.metaHeaderSource }
          : {}),
        ...(data.earnTemplateName !== undefined
          ? { earnTemplateName: data.earnTemplateName || null }
          : {}),
        ...(data.redeemTemplateName !== undefined
          ? { redeemTemplateName: data.redeemTemplateName || null }
          : {}),
        ...(data.otpTemplateName !== undefined
          ? { otpTemplateName: data.otpTemplateName || null }
          : {}),
        ...(data.templateLanguage !== undefined
          ? { templateLanguage: data.templateLanguage }
          : {}),
        ...(data.messageTemplate !== undefined
          ? { messageTemplate: data.messageTemplate || null }
          : {}),
        ...(data.termsText !== undefined ? { termsText: data.termsText || null } : {}),
      },
    });

    return apiOk({ program: serializeLoyaltyProgram(updated) });
  });
}

export async function DELETE(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const deleted = await prisma.loyaltyProgram.deleteMany({
      where: { id, userId: user.id },
    });
    if (deleted.count === 0) return apiError("Loyalty program not found.", 404);
    return apiOk({ deleted: true });
  });
}
