import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute, writeAuditLog } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  DEFAULT_FORM_FIELDS,
  DEFAULT_REWARD_TEMPLATE,
  DEFAULT_WHEEL_SLICES,
  GAMIFICATION_CAMPAIGN_TYPE,
  GAMIFICATION_SPIN_ACTION,
  MAX_WHEEL_SLICES,
  MIN_WHEEL_SLICES,
  decodeSpinConfig,
  encodeSpinConfig,
  getRewardRedemptionStatus,
  getSpinCampaignAvailability,
  sanitizePublicCtaUrl,
  slugifySpinSlug,
  type SpinEntryRecord,
} from "@/lib/gamification";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";

const sliceSchema = z.object({
  id: z.string().trim().min(1).max(32),
  label: z.string().trim().min(1).max(40),
  description: z.string().trim().max(160).optional().default(""),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/),
  weight: z.number().min(0).max(1000),
  couponPrefix: z.string().trim().min(1).max(10),
  isNoPrize: z.boolean().optional().default(false),
  stockLimit: z.number().int().min(1).max(100_000).nullable().optional(),
});

const formFieldsSchema = z.object({
  showBirthday: z.boolean().optional().default(true),
  showAnniversary: z.boolean().optional().default(true),
  showFamilyDetails: z.boolean().optional().default(true),
  showEmail: z.boolean().optional().default(false),
});

const dateTimeOptional = z
  .string()
  .trim()
  .refine((v) => !v || Number.isFinite(Date.parse(v)), "Invalid date/time")
  .nullable()
  .optional();

const createSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z.string().trim().min(2).max(60).optional(),
  isActive: z.boolean().optional(),
  gameType: z.enum(["SPIN_WHEEL", "JELLY_POP"]).optional(),
  jellyGoalScore: z.number().int().min(3).max(100).optional(),
  jellyDurationSec: z.number().int().min(8).max(45).optional(),
  businessName: z.string().trim().max(80).optional(),
  headline: z.string().trim().min(2).max(100).optional(),
  subtitle: z.string().trim().max(240).optional(),
  buttonLabel: z.string().trim().min(2).max(24).optional(),
  oneTimePerPhone: z.boolean().optional(),
  cooldownHours: z.number().int().min(0).max(8760).optional(),
  expiresDays: z.number().int().min(1).max(365).optional(),
  startsAt: dateTimeOptional,
  endsAt: dateTimeOptional,
  maxTotalSpins: z.number().int().min(1).max(1_000_000).nullable().optional(),
  termsText: z.string().trim().max(320).optional(),
  soundEnabled: z.boolean().optional(),
  autoSendWhatsApp: z.boolean().optional(),
  ctaLabel: z.string().trim().max(48).nullable().optional(),
  ctaUrl: z.string().trim().max(300).nullable().optional(),
  formFields: formFieldsSchema.optional(),
  rewardMessageTemplate: z.string().trim().min(5).max(1500).optional(),
  templateName: z.string().trim().max(120).nullable().optional(),
  templateLanguage: z.string().trim().max(20).optional(),
  templateCategory: z.enum(["MARKETING", "UTILITY"]).optional(),
  providerMode: z.enum(["AUTO", "CLOUD_API", "QR_DEVICE"]).optional(),
  deviceSessionId: z.string().trim().max(80).nullable().optional(),
  slices: z.array(sliceSchema).min(MIN_WHEEL_SLICES).max(MAX_WHEEL_SLICES).optional(),
});

const patchSchema = z.object({
  id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(2).max(100).optional(),
  slug: z.string().trim().min(2).max(60).optional(),
  isActive: z.boolean().optional(),
  gameType: z.enum(["SPIN_WHEEL", "JELLY_POP"]).optional(),
  jellyGoalScore: z.number().int().min(3).max(100).optional(),
  jellyDurationSec: z.number().int().min(8).max(45).optional(),
  businessName: z.string().trim().max(80).optional(),
  headline: z.string().trim().min(2).max(100).optional(),
  subtitle: z.string().trim().max(240).optional(),
  buttonLabel: z.string().trim().min(2).max(24).optional(),
  oneTimePerPhone: z.boolean().optional(),
  cooldownHours: z.number().int().min(0).max(8760).optional(),
  expiresDays: z.number().int().min(1).max(365).optional(),
  startsAt: dateTimeOptional,
  endsAt: dateTimeOptional,
  maxTotalSpins: z.number().int().min(1).max(1_000_000).nullable().optional(),
  termsText: z.string().trim().max(320).optional(),
  soundEnabled: z.boolean().optional(),
  autoSendWhatsApp: z.boolean().optional(),
  ctaLabel: z.string().trim().max(48).nullable().optional(),
  ctaUrl: z.string().trim().max(300).nullable().optional(),
  formFields: formFieldsSchema.optional(),
  rewardMessageTemplate: z.string().trim().min(5).max(1500).optional(),
  templateName: z.string().trim().max(120).nullable().optional(),
  templateLanguage: z.string().trim().max(20).optional(),
  templateCategory: z.enum(["MARKETING", "UTILITY"]).optional(),
  providerMode: z.enum(["AUTO", "CLOUD_API", "QR_DEVICE"]).optional(),
  deviceSessionId: z.string().trim().max(80).nullable().optional(),
  slices: z.array(sliceSchema).min(MIN_WHEEL_SLICES).max(MAX_WHEEL_SLICES).optional(),
});

function parseEntryLog(row: {
  id: string;
  entityId: string | null;
  metadataJson: string | null;
  createdAt: Date;
}): (SpinEntryRecord & { campaignId: string }) | null {
  if (!row.metadataJson || !row.entityId) return null;
  try {
    const parsed = JSON.parse(row.metadataJson) as Partial<SpinEntryRecord>;
    return {
      campaignId: row.entityId,
      entryId: parsed.entryId || row.id,
      slug: parsed.slug || "",
      name: parsed.name || "Customer",
      phone: parsed.phone || "",
      email: parsed.email ?? null,
      birthday: parsed.birthday ?? null,
      anniversary: parsed.anniversary ?? null,
      familyDetails: parsed.familyDetails ?? null,
      rewardSliceId: parsed.rewardSliceId || "",
      rewardLabel: parsed.rewardLabel || "",
      couponCode: parsed.couponCode || "",
      isNoPrize: Boolean(parsed.isNoPrize),
      waStatus:
        parsed.waStatus === "SENT" || parsed.waStatus === "FAILED"
          ? parsed.waStatus
          : "NOT_CONFIGURED",
      waProvider: parsed.waProvider ?? null,
      waMessageId: parsed.waMessageId ?? null,
      waError: parsed.waError ?? null,
      spunAt: parsed.spunAt || row.createdAt.toISOString(),
      redeemed: parsed.redeemed === true,
      redeemedAt: parsed.redeemedAt ?? null,
      redeemedNote: parsed.redeemedNote ?? null,
      redeemedBy: parsed.redeemedBy ?? null,
      gameType: parsed.gameType === "JELLY_POP" ? "JELLY_POP" : "SPIN_WHEEL",
      gameScore: typeof parsed.gameScore === "number" ? parsed.gameScore : null,
      gameMaxCombo: typeof parsed.gameMaxCombo === "number" ? parsed.gameMaxCombo : null,
    };
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const [campaigns, logs] = await Promise.all([
      prisma.campaign.findMany({
        where: { userId: user.id, type: GAMIFICATION_CAMPAIGN_TYPE },
        orderBy: { createdAt: "desc" },
      }),
      prisma.auditLog.findMany({
        where: {
          userId: user.id,
          action: GAMIFICATION_SPIN_ACTION,
          entityType: "Campaign",
        },
        orderBy: { createdAt: "desc" },
        take: 1000,
        select: { id: true, entityId: true, metadataJson: true, createdAt: true },
      }),
    ]);

    const rawEntries = logs
      .map(parseEntryLog)
      .filter((e): e is SpinEntryRecord & { campaignId: string } => Boolean(e));

    const campaignMetaMap = new Map(
      campaigns.map((c) => {
        const cfg = decodeSpinConfig(c.actionsJson, c.footerText || slugifySpinSlug(c.name));
        return [c.id, { name: c.name, config: cfg }];
      })
    );

    const entries = rawEntries.map((e) => {
      const meta = campaignMetaMap.get(e.campaignId);
      const expiresDays = meta?.config.expiresDays ?? 7;
      const sliceColor =
        meta?.config.slices.find((s) => s.id === e.rewardSliceId)?.color ||
        meta?.config.slices.find((s) => s.label === e.rewardLabel)?.color ||
        "#7C3AED";
      const redStatus = getRewardRedemptionStatus(e, expiresDays);
      return {
        ...e,
        campaignName: meta?.name || e.slug || "Spin & Win",
        expiresDays,
        sliceColor,
        redemptionStatus: redStatus.status,
        expiresAt: redStatus.expiresAt,
      };
    });

    const serialized = campaigns.map((c) => {
      const meta = campaignMetaMap.get(c.id)!;
      const config = meta.config;
      const campEntries = entries.filter((e) => e.campaignId === c.id);
      const stockUsedBySliceId: Record<string, number> = {};
      for (const e of campEntries) {
        if (e.rewardSliceId) {
          stockUsedBySliceId[e.rewardSliceId] = (stockUsedBySliceId[e.rewardSliceId] || 0) + 1;
        }
      }
      const availability = getSpinCampaignAvailability(config, campEntries.length);
      return {
        id: c.id,
        name: c.name,
        slug: config.slug,
        status: c.status,
        availabilityStatus: availability.status,
        leadCount: c.leadCount,
        sentCount: c.sentCount,
        deliveredCount: c.deliveredCount,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        config,
        stockUsedBySliceId,
        entryCount: campEntries.length,
        redeemedCount: campEntries.filter((e) => e.redeemed).length,
        waSentCount: campEntries.filter((e) => e.waStatus === "SENT").length,
        waFailedCount: campEntries.filter((e) => e.waStatus === "FAILED").length,
      };
    });

    return apiOk({
      campaigns: serialized,
      entries,
      stats: {
        activeWheels: serialized.filter((c) => c.config.isActive).length,
        totalSpins: entries.length,
        rewardsWon: entries.filter((e) => !e.isNoPrize).length,
        redeemedCount: entries.filter((e) => e.redeemed).length,
        activeCoupons: entries.filter((e) => e.redemptionStatus === "ACTIVE").length,
        expiredCoupons: entries.filter((e) => e.redemptionStatus === "EXPIRED").length,
        waSent: entries.filter((e) => e.waStatus === "SENT").length,
        waFailed: entries.filter((e) => e.waStatus === "FAILED").length,
      },
    });
  });
}

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const data = createSchema.parse(await request.json());
    const baseSlug = slugifySpinSlug(data.slug || data.name);
    if (baseSlug.length < 2) {
      return apiError("Enter a valid campaign name or URL slug.", 400);
    }

    let slug = baseSlug;
    const collision = await prisma.campaign.findFirst({
      where: { type: GAMIFICATION_CAMPAIGN_TYPE, footerText: slug },
      select: { id: true },
    });
    if (collision) {
      slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
    }

    const startsAtNorm = data.startsAt ? new Date(data.startsAt).toISOString() : null;
    const endsAtNorm = data.endsAt ? new Date(data.endsAt).toISOString() : null;
    if (startsAtNorm && endsAtNorm && Date.parse(endsAtNorm) <= Date.parse(startsAtNorm)) {
      return apiError("End date must be after the start date.", 400);
    }

    const ctaUrlClean = data.ctaUrl ? sanitizePublicCtaUrl(data.ctaUrl) : null;
    if (data.ctaUrl?.trim() && !ctaUrlClean) {
      return apiError("Bonus CTA link must start with https:// or http://.", 400);
    }

    const config = {
      slug,
      isActive: data.isActive !== false,
      gameType: data.gameType === "JELLY_POP" ? ("JELLY_POP" as const) : ("SPIN_WHEEL" as const),
      jellyGoalScore: data.jellyGoalScore ?? 12,
      jellyDurationSec: data.jellyDurationSec ?? 15,
      businessName: data.businessName?.trim() || user.workspaceName || "Cielora AI",
      headline: data.headline?.trim() || "Spin & Win Exciting Rewards!",
      subtitle:
        data.subtitle?.trim() ||
        "Enter your details below and spin the wheel to unlock your instant coupon on WhatsApp.",
      buttonLabel: data.buttonLabel?.trim() || "SPIN NOW",
      oneTimePerPhone: data.oneTimePerPhone === true,
      cooldownHours: data.cooldownHours ?? 24,
      expiresDays: data.expiresDays ?? 7,
      startsAt: startsAtNorm,
      endsAt: endsAtNorm,
      maxTotalSpins: data.maxTotalSpins ?? null,
      termsText: data.termsText?.trim() || "",
      soundEnabled: data.soundEnabled !== false,
      autoSendWhatsApp: data.autoSendWhatsApp !== false,
      ctaLabel: data.ctaLabel?.trim() || null,
      ctaUrl: ctaUrlClean,
      formFields: {
        showBirthday: data.formFields?.showBirthday ?? DEFAULT_FORM_FIELDS.showBirthday,
        showAnniversary: data.formFields?.showAnniversary ?? DEFAULT_FORM_FIELDS.showAnniversary,
        showFamilyDetails: data.formFields?.showFamilyDetails ?? DEFAULT_FORM_FIELDS.showFamilyDetails,
        showEmail: data.formFields?.showEmail ?? DEFAULT_FORM_FIELDS.showEmail,
      },
      rewardMessageTemplate:
        data.rewardMessageTemplate?.trim() || DEFAULT_REWARD_TEMPLATE,
      templateName: data.templateName?.trim() || null,
      templateLanguage: data.templateLanguage?.trim() || "en_US",
      templateCategory: data.templateCategory ?? "UTILITY",
      providerMode: data.providerMode ?? "AUTO",
      deviceSessionId: data.deviceSessionId || null,
      slices: data.slices ?? DEFAULT_WHEEL_SLICES,
    };

    const created = await prisma.campaign.create({
      data: {
        userId: user.id,
        name: data.name,
        description:
          config.gameType === "JELLY_POP"
            ? `Jelly Pop Rush gamification game (/spin/${slug})`
            : `Spin & Win Gamification wheel (/spin/${slug})`,
        channel: "WHATSAPP",
        type: GAMIFICATION_CAMPAIGN_TYPE,
        status: config.isActive ? "ACTIVE" : "PAUSED",
        footerText: slug,
        actionsJson: encodeSpinConfig(config),
      },
    });

    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: "GAMIFICATION_CREATED",
      entityType: "Campaign",
      entityId: created.id,
      metadata: { slug, sliceCount: config.slices.length },
    });

    return apiOk({ id: created.id, name: created.name, slug, config }, 201);
  });
}

export async function PATCH(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const data = patchSchema.parse(await request.json());
    const existing = await prisma.campaign.findFirst({
      where: { id: data.id, userId: user.id, type: GAMIFICATION_CAMPAIGN_TYPE },
    });
    if (!existing) return apiError("Spin & Win campaign not found.", 404);

    const prevCfg = decodeSpinConfig(existing.actionsJson, existing.footerText || "spin");
    let nextSlug = prevCfg.slug;
    if (data.slug && slugifySpinSlug(data.slug) !== prevCfg.slug) {
      const candidate = slugifySpinSlug(data.slug);
      if (candidate.length < 2) return apiError("Invalid URL slug.", 400);
      const taken = await prisma.campaign.findFirst({
        where: {
          type: GAMIFICATION_CAMPAIGN_TYPE,
          footerText: candidate,
          id: { not: existing.id },
        },
        select: { id: true },
      });
      if (taken) return apiError("That share URL slug is already in use.", 409);
      nextSlug = candidate;
    }

    const nextStartsAt =
      data.startsAt !== undefined
        ? data.startsAt
          ? new Date(data.startsAt).toISOString()
          : null
        : prevCfg.startsAt;
    const nextEndsAt =
      data.endsAt !== undefined
        ? data.endsAt
          ? new Date(data.endsAt).toISOString()
          : null
        : prevCfg.endsAt;
    if (nextStartsAt && nextEndsAt && Date.parse(nextEndsAt) <= Date.parse(nextStartsAt)) {
      return apiError("End date must be after the start date.", 400);
    }

    let nextCtaUrl = prevCfg.ctaUrl;
    if (data.ctaUrl !== undefined) {
      if (data.ctaUrl?.trim()) {
        const cleaned = sanitizePublicCtaUrl(data.ctaUrl);
        if (!cleaned) {
          return apiError("Bonus CTA link must start with https:// or http://.", 400);
        }
        nextCtaUrl = cleaned;
      } else {
        nextCtaUrl = null;
      }
    }

    const nextCfg = {
      ...prevCfg,
      slug: nextSlug,
      ...(typeof data.isActive === "boolean" ? { isActive: data.isActive } : {}),
      ...(data.gameType !== undefined ? { gameType: data.gameType } : {}),
      ...(data.jellyGoalScore !== undefined ? { jellyGoalScore: data.jellyGoalScore } : {}),
      ...(data.jellyDurationSec !== undefined
        ? { jellyDurationSec: data.jellyDurationSec }
        : {}),
      ...(data.businessName !== undefined ? { businessName: data.businessName } : {}),
      ...(data.headline !== undefined ? { headline: data.headline } : {}),
      ...(data.subtitle !== undefined ? { subtitle: data.subtitle } : {}),
      ...(data.buttonLabel !== undefined ? { buttonLabel: data.buttonLabel } : {}),
      ...(typeof data.oneTimePerPhone === "boolean"
        ? { oneTimePerPhone: data.oneTimePerPhone }
        : {}),
      ...(data.cooldownHours !== undefined ? { cooldownHours: data.cooldownHours } : {}),
      ...(data.expiresDays !== undefined ? { expiresDays: data.expiresDays } : {}),
      startsAt: nextStartsAt,
      endsAt: nextEndsAt,
      ...(data.maxTotalSpins !== undefined ? { maxTotalSpins: data.maxTotalSpins } : {}),
      ...(data.termsText !== undefined ? { termsText: data.termsText } : {}),
      ...(typeof data.soundEnabled === "boolean" ? { soundEnabled: data.soundEnabled } : {}),
      ...(typeof data.autoSendWhatsApp === "boolean"
        ? { autoSendWhatsApp: data.autoSendWhatsApp }
        : {}),
      ...(data.ctaLabel !== undefined ? { ctaLabel: data.ctaLabel?.trim() || null } : {}),
      ctaUrl: nextCtaUrl,
      ...(data.formFields !== undefined
        ? {
            formFields: {
              showBirthday: data.formFields.showBirthday ?? prevCfg.formFields.showBirthday,
              showAnniversary: data.formFields.showAnniversary ?? prevCfg.formFields.showAnniversary,
              showFamilyDetails:
                data.formFields.showFamilyDetails ?? prevCfg.formFields.showFamilyDetails,
              showEmail: data.formFields.showEmail ?? prevCfg.formFields.showEmail,
            },
          }
        : {}),
      ...(data.rewardMessageTemplate !== undefined
        ? { rewardMessageTemplate: data.rewardMessageTemplate }
        : {}),
      ...(data.templateName !== undefined ? { templateName: data.templateName || null } : {}),
      ...(data.templateLanguage !== undefined
        ? { templateLanguage: data.templateLanguage }
        : {}),
      ...(data.templateCategory !== undefined
        ? { templateCategory: data.templateCategory }
        : {}),
      ...(data.providerMode !== undefined ? { providerMode: data.providerMode } : {}),
      ...(data.deviceSessionId !== undefined
        ? { deviceSessionId: data.deviceSessionId || null }
        : {}),
      ...(data.slices !== undefined ? { slices: data.slices } : {}),
    };

    const updated = await prisma.campaign.update({
      where: { id: existing.id },
      data: {
        ...(data.name ? { name: data.name } : {}),
        status: nextCfg.isActive ? "ACTIVE" : "PAUSED",
        footerText: nextSlug,
        actionsJson: encodeSpinConfig(nextCfg),
      },
    });

    return apiOk({
      id: updated.id,
      name: updated.name,
      slug: nextSlug,
      status: updated.status,
      config: nextCfg,
    });
  });
}
