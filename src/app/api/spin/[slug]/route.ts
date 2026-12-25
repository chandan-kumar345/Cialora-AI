import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { normalizeBulkPhone } from "@/lib/bulk-messaging";
import { prisma } from "@/lib/db";
import {
  GAMIFICATION_SPIN_ACTION,
  generateCouponCode,
  getPublicSpinCampaignBySlug,
  pickWeightedSlice,
  sendGamificationWhatsAppReward,
  upsertGamificationLead,
  type SpinEntryRecord,
} from "@/lib/gamification";
import { apiError, apiOk, checkRateLimit } from "@/lib/security";

export const runtime = "nodejs";

type RouteParams = { params: Promise<{ slug: string }> };

const spinSubmitSchema = z.object({
  name: z.string().trim().min(2, "Please enter your full name.").max(100),
  phone: z.string().trim().min(7, "Please enter a valid WhatsApp phone number.").max(24),
  birthday: z
    .string()
    .trim()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Invalid birthday date.")
    .optional()
    .nullable(),
  anniversary: z
    .string()
    .trim()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Invalid anniversary date.")
    .optional()
    .nullable(),
  spouseName: z.string().trim().max(100).optional().nullable(),
  kidsCount: z.number().int().min(0).max(20).optional().nullable(),
  familyNote: z.string().trim().max(240).optional().nullable(),
});

export async function GET(_request: NextRequest, context: RouteParams) {
  const { slug } = await context.params;
  const found = await getPublicSpinCampaignBySlug(slug);
  if (!found || !found.config.isActive) {
    return apiError("This Spin & Win wheel is not active right now.", 404);
  }
  const { config } = found;
  return apiOk({
    slug: config.slug,
    businessName: config.businessName,
    headline: config.headline,
    subtitle: config.subtitle,
    buttonLabel: config.buttonLabel,
    expiresDays: config.expiresDays,
    cooldownHours: config.cooldownHours,
    slices: config.slices.map((s) => ({
      id: s.id,
      label: s.label,
      description: s.description || "",
      color: s.color,
      isNoPrize: Boolean(s.isNoPrize),
    })),
  });
}

export async function POST(request: NextRequest, context: RouteParams) {
  const { slug } = await context.params;
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const rl = checkRateLimit(`spin_ip:${slug}:${ip}`, 25, 60_000);
  if (!rl.allowed) {
    return apiError("Too many spin requests. Please wait a minute and try again.", 429);
  }

  const found = await getPublicSpinCampaignBySlug(slug);
  if (!found || !found.config.isActive) {
    return apiError("This Spin & Win wheel is not active right now.", 404);
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = spinSubmitSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message || "Invalid entry details.", 400);
  }

  const normalizedPhone = normalizeBulkPhone(parsed.data.phone);
  if (!normalizedPhone) {
    return apiError(
      "Enter a valid phone number with country code (e.g. +919876543210).",
      400
    );
  }

  const { campaign, config } = found;
  const existingLogs = await prisma.auditLog.findMany({
    where: {
      userId: campaign.userId,
      action: GAMIFICATION_SPIN_ACTION,
      entityType: "Campaign",
      entityId: campaign.id,
    },
    orderBy: { createdAt: "desc" },
    take: 500,
    select: { metadataJson: true, createdAt: true },
  });

  const usedCountsBySliceId: Record<string, number> = {};
  const cooldownMs = config.cooldownHours * 60 * 60 * 1000;
  const nowMs = Date.now();
  const phoneDigits = normalizedPhone.replace(/\D/g, "");

  for (const row of existingLogs) {
    if (!row.metadataJson) continue;
    try {
      const e = JSON.parse(row.metadataJson) as Partial<SpinEntryRecord>;
      if (e.rewardSliceId) {
        usedCountsBySliceId[e.rewardSliceId] =
          (usedCountsBySliceId[e.rewardSliceId] || 0) + 1;
      }
      if (cooldownMs > 0 && e.phone && e.phone.replace(/\D/g, "") === phoneDigits) {
        const ageMs = nowMs - row.createdAt.getTime();
        if (ageMs < cooldownMs) {
          const remainingHours = Math.max(1, Math.ceil((cooldownMs - ageMs) / 3_600_000));
          return apiError(
            `You already spun this wheel with ${normalizedPhone}! Your previous reward was "${e.rewardLabel}" (${e.couponCode}). Try again in ${remainingHours}h.`,
            409
          );
        }
      }
    } catch {
      continue;
    }
  }

  const { index: sliceIndex, slice } = pickWeightedSlice(
    config.slices,
    usedCountsBySliceId
  );
  const couponCode = slice.isNoPrize
    ? "TRY-AGAIN"
    : generateCouponCode(slice.couponPrefix);
  const entryId = `spin_${crypto.randomUUID().slice(0, 12)}`;
  const familyDetails =
    parsed.data.spouseName ||
    typeof parsed.data.kidsCount === "number" ||
    parsed.data.familyNote
      ? {
          spouseName: parsed.data.spouseName?.trim() || null,
          kidsCount:
            typeof parsed.data.kidsCount === "number" ? parsed.data.kidsCount : null,
          note: parsed.data.familyNote?.trim() || null,
        }
      : null;

  const isNewLead = await upsertGamificationLead({
    userId: campaign.userId,
    campaignId: campaign.id,
    slug: config.slug,
    name: parsed.data.name,
    phone: normalizedPhone,
    birthday: parsed.data.birthday || null,
    anniversary: parsed.data.anniversary || null,
    familyDetails,
    rewardLabel: slice.label,
    couponCode,
  });

  // Real WhatsApp reward dispatch (never fake-sends)
  const waResult = slice.isNoPrize
    ? { status: "NOT_CONFIGURED" as const, provider: null, messageId: null, error: null }
    : await sendGamificationWhatsAppReward({
        userId: campaign.userId,
        phone: normalizedPhone,
        name: parsed.data.name,
        rewardLabel: slice.label,
        couponCode,
        birthday: parsed.data.birthday || null,
        anniversary: parsed.data.anniversary || null,
        config,
      });

  const entryRecord: SpinEntryRecord = {
    entryId,
    slug: config.slug,
    name: parsed.data.name,
    phone: normalizedPhone,
    birthday: parsed.data.birthday || null,
    anniversary: parsed.data.anniversary || null,
    familyDetails,
    rewardSliceId: slice.id,
    rewardLabel: slice.label,
    couponCode,
    isNoPrize: Boolean(slice.isNoPrize),
    waStatus: waResult.status,
    waProvider: waResult.provider,
    waMessageId: waResult.messageId,
    waError: waResult.error,
    spunAt: new Date().toISOString(),
  };

  await Promise.all([
    prisma.auditLog.create({
      data: {
        userId: campaign.userId,
        action: GAMIFICATION_SPIN_ACTION,
        entityType: "Campaign",
        entityId: campaign.id,
        metadataJson: JSON.stringify(entryRecord),
      },
    }),
    prisma.campaign.update({
      where: { id: campaign.id },
      data: {
        ...(isNewLead ? { leadCount: { increment: 1 } } : {}),
        ...(waResult.status === "SENT"
          ? { sentCount: { increment: 1 }, deliveredCount: { increment: 1 } }
          : {}),
      },
    }),
  ]);

  return apiOk({
    entryId,
    sliceIndex,
    rewardLabel: slice.label,
    rewardDescription: slice.description || "",
    couponCode,
    isNoPrize: Boolean(slice.isNoPrize),
    expiresDays: config.expiresDays,
    waStatus: waResult.status,
  });
}
