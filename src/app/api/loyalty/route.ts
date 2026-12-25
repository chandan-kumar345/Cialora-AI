import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getLoyaltyOverview, serializeLoyaltyProgram } from "@/lib/loyalty";
import { apiError, apiOk } from "@/lib/security";
import { loyaltyProgramCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const overview = await getLoyaltyOverview(user.id);
    return apiOk(overview);
  });
}

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const data = loyaltyProgramCreateSchema.parse(await request.json());

    if (data.rewardType === "PERCENT" && data.cashbackValue > 100) {
      return apiError("Percentage cashback cannot exceed 100%.", 400);
    }
    if (data.validFrom && data.validUntil && new Date(data.validFrom) > new Date(data.validUntil)) {
      return apiError("Start date cannot be after end date.", 400);
    }

    const created = await prisma.loyaltyProgram.create({
      data: {
        userId: user.id,
        name: data.name,
        description: data.description ?? null,
        isActive: data.isActive,
        rewardType: data.rewardType,
        cashbackValue: data.cashbackValue,
        minOrderAmount: data.minOrderAmount,
        maxCashbackCap: data.maxCashbackCap ?? null,
        validFrom: data.validFrom ? new Date(data.validFrom) : null,
        validUntil: data.validUntil ? new Date(data.validUntil) : null,
        orderTypesJson: JSON.stringify(data.orderTypes),
        whatsappEnabled: data.whatsappEnabled,
        metaHeaderSource: data.metaHeaderSource,
        earnTemplateName: data.earnTemplateName || null,
        redeemTemplateName: data.redeemTemplateName || null,
        otpTemplateName: data.otpTemplateName || null,
        templateLanguage: data.templateLanguage,
        messageTemplate: data.messageTemplate || null,
        termsText: data.termsText || null,
      },
    });

    return apiOk({ program: serializeLoyaltyProgram(created) }, 201);
  });
}
