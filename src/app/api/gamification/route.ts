import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute, writeAuditLog } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  DEFAULT_BILL_RULES,
  DEFAULT_BONUS_SPINS,
  DEFAULT_CHANNEL_TEMPLATES,
  DEFAULT_CHANNEL_TOGGLES,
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
  sanitizeHexColor,
  sanitizeLogoUrl,
  sanitizePublicCtaUrl,
  slugifySpinSlug,
  type SpinEntryRecord,
} from "@/lib/gamification";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";

const rewardTypeEnum = z.enum([
  "POINTS",
  "PERCENT_OFF",
  "FLAT_OFF",
  "FREE_ITEM",
  "CASHBACK",
  "COUPON",
  "NO_WIN",
]);

const sliceSchema = z.object({
  id: z.string().trim().min(1).max(32),
  label: z.string().trim().min(1).max(40),
  description: z.string().trim().max(160).optional().default(""),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/),
  weight: z.number().min(0).max(1000),
  couponPrefix: z.string().trim().min(1).max(10),
  isNoPrize: z.boolean().optional().default(false),
  stockLimit: z.number().int().min(1).max(100_000).nullable().optional(),
  rewardType: rewardTypeEnum.optional(),
  rewardValue: z.number().min(0).max(1_000_000).optional(),
  minBillAmount: z.number().min(0).max(1_000_000).optional(),
});

const billTierSchema = z.object({
  id: z.string().trim().min(1).max(40),
  minBill: z.number().min(0).max(10_000_000),
  maxBill: z.number().min(0).max(10_000_000).nullable(),
  spinsAwarded: z.number().int().min(1).max(20),
});

const bonusRuleSchema = z.object({
  key: z.enum(["MON_THU", "REFER_FRIEND", "GOOGLE_REVIEW", "DIRECT_ORDER"]),
  label: z.string().trim().min(1).max(80),
  enabled: z.boolean(),
  bonusSpins: z.number().int().min(1).max(10),
});

const channelTemplatesSchema = z.object({
  earned: z.string().trim().max(1500),
  redemption: z.string().trim().max(1500),
  reminder: z.string().trim().max(1500),
  expiry: z.string().trim().max(1500),
});

const channelTogglesSchema = z.object({
  whatsappUtility: z.boolean(),
  smsUtility: z.boolean(),
  email: z.boolean(),
});

const formFieldsSchema = z.object({
  showBirthday: z.boolean().optional().default(true),
  showAnniversary: z.boolean().optional().default(true),
  showFamilyDetails: z.boolean().optional().default(true),
  showEmail: z.boolean().optional().default(false),
  requireName: z.boolean().optional().default(true),
  requirePhone: z.boolean().optional().default(true),
});

const dateTimeOptional = z
  .string()
  .trim()
  .refine((v) => !v || Number.isFinite(Date.parse(v)), "Invalid date/time")
  .nullable()
  .optional();

const commonConfigFields = {
  isActive: z.boolean().optional(),
  isDraft: z.boolean().optional(),
  gameType: z.enum(["SPIN_WHEEL", "JELLY_POP"]).optional(),
  jellyGoalScore: z.number().int().min(3).max(100).optional(),
  jellyDurationSec: z.number().int().min(8).max(45).optional(),
  businessName: z.string().trim().max(80).optional(),
  headline: z.string().trim().min(2).max(100).optional(),
  subtitle: z.string().trim().max(240).optional(),
  promotionHeadline: z.string().trim().max(120).optional(),
  buttonLabel: z.string().trim().min(2).max(24).optional(),
  objective: z.enum(["CAPTURE_DATA", "REPEAT_VISITS", "INCREASE_BILL", "FESTIVE"]).optional(),
  triggerMode: z.enum(["AFTER_BILL", "BEFORE_BILL"]).optional(),
  boosterRule: z.enum(["ALWAYS_ON", "MIN_BILL", "QR_ASSISTED", "CAMPAIGN_LINKED"]).optional(),
  boosterMinBill: z.number().min(0).max(10_000_000).nullable().optional(),
  orderTypes: z.array(z.enum(["DELIVERY", "TAKE_AWAY", "DINE_IN"])).max(3).optional(),
  outcomeStyle: z.enum(["ALL_WIN", "MIXED", "GRAND_PRIZE"]).optional(),
  primaryColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  secondaryColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  textColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  logoUrl: z.string().max(225_000).nullable().optional(),
  customerAssignment: z.enum(["ALL", "SELECTED"]).optional(),
  assignedCustomers: z.string().max(1000).optional(),
  redeemMode: z.enum(["NEXT_VISIT", "SAME_VISIT"]).optional(),
  topPrizeThreshold: z.number().min(0).max(10_000_000).optional(),
  maxWinsPerDay: z.number().int().min(0).max(10_000).nullable().optional(),
  maxClaimsPerCustomer: z.number().int().min(0).max(1_000).nullable().optional(),
  billRules: z.array(billTierSchema).max(10).optional(),
  bonusSpins: z.array(bonusRuleSchema).max(6).optional(),
  spinsPerBillLimit: z.number().int().min(1).max(20).optional(),
  spinsPerDayLimit: z.number().int().min(0).max(1_000).optional(),
  spinsPerCustomerLimit: z.number().int().min(0).max(1_000).optional(),
  allowedOutlets: z.string().max(240).optional(),
  allowedCustomerTags: z.string().max(240).optional(),
  firstTimeOnly: z.boolean().optional(),
  repeatOnly: z.boolean().optional(),
  blockPromoStacking: z.boolean().optional(),
  expiryUnit: z.enum(["DAYS", "HOURS"]).optional(),
  remindBefore: z.number().int().min(0).max(90).optional(),
  reminderUnit: z.enum(["DAYS", "HOURS"]).optional(),
  channelTemplates: channelTemplatesSchema.optional(),
  channelToggles: channelTogglesSchema.optional(),
  oneTimePerPhone: z.boolean().optional(),
  cooldownHours: z.number().int().min(0).max(8760).optional(),
  expiresDays: z.number().int().min(1).max(365).optional(),
  startsAt: dateTimeOptional,
  endsAt: dateTimeOptional,
  maxTotalSpins: z.number().int().min(1).max(1_000_000).nullable().optional(),
  termsText: z.string().trim().max(800).optional(),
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
};

const createSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z.string().trim().min(2).max(60).optional(),
  ...commonConfigFields,
});

const patchSchema = z.object({
  id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(2).max(100).optional(),
  slug: z.string().trim().min(2).max(60).optional(),
  ...commonConfigFields,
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
        rewardsWonCount: campEntries.filter((e) => !e.isNoPrize).length,
        redeemedCount: campEntries.filter((e) => e.redeemed).length,
        waSentCount: campEntries.filter((e) => e.waStatus === "SENT").length,
        waFailedCount: campEntries.filter((e) => e.waStatus === "FAILED").length,
      };
    });

    return apiOk({
      campaigns: serialized,
      entries,
      stats: {
        activeWheels: serialized.filter((c) => c.config.isActive && !c.config.isDraft).length,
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

    const logoClean = data.logoUrl ? sanitizeLogoUrl(data.logoUrl) : null;
    if (data.logoUrl?.trim() && !logoClean) {
      return apiError("Logo must be an https:// URL or a PNG/JPG/WEBP image under 160 KB.", 400);
    }

    const isDraft = data.isDraft === true;
    const config = {
      slug,
      isActive: isDraft ? false : data.isActive !== false,
      isDraft,
      gameType: data.gameType === "JELLY_POP" ? ("JELLY_POP" as const) : ("SPIN_WHEEL" as const),
      jellyGoalScore: data.jellyGoalScore ?? 12,
      jellyDurationSec: data.jellyDurationSec ?? 15,
      businessName: data.businessName?.trim() || user.workspaceName || "Cielora AI",
      headline: data.headline?.trim() || "Spin & Win Exciting Rewards!",
      subtitle:
        data.subtitle?.trim() ||
        "Enter your details below and spin the wheel to unlock your instant coupon on WhatsApp.",
      promotionHeadline:
        data.promotionHeadline?.trim() || "Surprise Bonus Unlocked — Spin Away!",
      buttonLabel: data.buttonLabel?.trim() || "SPIN NOW",
      objective: data.objective ?? "REPEAT_VISITS",
      triggerMode: data.triggerMode ?? "AFTER_BILL",
      boosterRule: data.boosterRule ?? "ALWAYS_ON",
      boosterMinBill: data.boosterMinBill ?? null,
      orderTypes:
        data.orderTypes && data.orderTypes.length > 0
          ? data.orderTypes
          : (["DELIVERY", "TAKE_AWAY", "DINE_IN"] as const).slice(),
      outcomeStyle: data.outcomeStyle ?? "MIXED",
      primaryColor: sanitizeHexColor(data.primaryColor, "#e43f84"),
      secondaryColor: sanitizeHexColor(data.secondaryColor, "#ff7f50"),
      textColor: sanitizeHexColor(data.textColor, "#ffffff"),
      logoUrl: logoClean,
      customerAssignment: data.customerAssignment ?? "ALL",
      assignedCustomers: data.assignedCustomers?.trim() || "",
      redeemMode: data.redeemMode ?? "NEXT_VISIT",
      topPrizeThreshold: data.topPrizeThreshold ?? 0,
      maxWinsPerDay: data.maxWinsPerDay ?? 0,
      maxClaimsPerCustomer: data.maxClaimsPerCustomer ?? 0,
      billRules:
        data.billRules && data.billRules.length > 0
          ? data.billRules
          : DEFAULT_BILL_RULES.map((r) => ({ ...r })),
      bonusSpins:
        data.bonusSpins && data.bonusSpins.length > 0
          ? data.bonusSpins
          : DEFAULT_BONUS_SPINS.map((b) => ({ ...b })),
      spinsPerBillLimit: data.spinsPerBillLimit ?? 1,
      spinsPerDayLimit: data.spinsPerDayLimit ?? 1,
      spinsPerCustomerLimit: data.spinsPerCustomerLimit ?? 1,
      allowedOutlets: data.allowedOutlets?.trim() || "",
      allowedCustomerTags: data.allowedCustomerTags?.trim() || "",
      firstTimeOnly: data.firstTimeOnly === true,
      repeatOnly: data.repeatOnly === true,
      blockPromoStacking: data.blockPromoStacking !== false,
      expiryUnit: data.expiryUnit ?? "DAYS",
      remindBefore: data.remindBefore ?? 2,
      reminderUnit: data.reminderUnit ?? "DAYS",
      channelTemplates: data.channelTemplates ?? { ...DEFAULT_CHANNEL_TEMPLATES },
      channelToggles: data.channelToggles ?? { ...DEFAULT_CHANNEL_TOGGLES },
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
        requireName: data.formFields?.requireName ?? true,
        requirePhone: data.formFields?.requirePhone ?? true,
      },
      rewardMessageTemplate:
        data.rewardMessageTemplate?.trim() ||
        data.channelTemplates?.earned?.trim() ||
        DEFAULT_REWARD_TEMPLATE,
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
        status: isDraft ? "DRAFT" : config.isActive ? "ACTIVE" : "PAUSED",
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
      metadata: { slug, sliceCount: config.slices.length, isDraft },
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

    let nextLogoUrl = prevCfg.logoUrl ?? null;
    if (data.logoUrl !== undefined) {
      if (data.logoUrl?.trim()) {
        const cleaned = sanitizeLogoUrl(data.logoUrl);
        if (!cleaned) {
          return apiError("Logo must be an https:// URL or a PNG/JPG/WEBP image under 160 KB.", 400);
        }
        nextLogoUrl = cleaned;
      } else {
        nextLogoUrl = null;
      }
    }

    const nextIsDraft = data.isDraft !== undefined ? data.isDraft : Boolean(prevCfg.isDraft);
    const nextIsActive =
      data.isActive !== undefined
        ? data.isActive
        : nextIsDraft
          ? false
          : prevCfg.isActive;

    const nextCfg = {
      ...prevCfg,
      slug: nextSlug,
      isDraft: nextIsDraft,
      isActive: nextIsDraft ? false : nextIsActive,
      ...(data.gameType !== undefined ? { gameType: data.gameType } : {}),
      ...(data.jellyGoalScore !== undefined ? { jellyGoalScore: data.jellyGoalScore } : {}),
      ...(data.jellyDurationSec !== undefined ? { jellyDurationSec: data.jellyDurationSec } : {}),
      ...(data.businessName !== undefined ? { businessName: data.businessName } : {}),
      ...(data.headline !== undefined ? { headline: data.headline } : {}),
      ...(data.subtitle !== undefined ? { subtitle: data.subtitle } : {}),
      ...(data.promotionHeadline !== undefined
        ? { promotionHeadline: data.promotionHeadline }
        : {}),
      ...(data.buttonLabel !== undefined ? { buttonLabel: data.buttonLabel } : {}),
      ...(data.objective !== undefined ? { objective: data.objective } : {}),
      ...(data.triggerMode !== undefined ? { triggerMode: data.triggerMode } : {}),
      ...(data.boosterRule !== undefined ? { boosterRule: data.boosterRule } : {}),
      ...(data.boosterMinBill !== undefined ? { boosterMinBill: data.boosterMinBill } : {}),
      ...(data.orderTypes !== undefined && data.orderTypes.length > 0
        ? { orderTypes: data.orderTypes }
        : {}),
      ...(data.outcomeStyle !== undefined ? { outcomeStyle: data.outcomeStyle } : {}),
      ...(data.primaryColor !== undefined ? { primaryColor: data.primaryColor } : {}),
      ...(data.secondaryColor !== undefined ? { secondaryColor: data.secondaryColor } : {}),
      ...(data.textColor !== undefined ? { textColor: data.textColor } : {}),
      logoUrl: nextLogoUrl,
      ...(data.customerAssignment !== undefined
        ? { customerAssignment: data.customerAssignment }
        : {}),
      ...(data.assignedCustomers !== undefined
        ? { assignedCustomers: data.assignedCustomers }
        : {}),
      ...(data.redeemMode !== undefined ? { redeemMode: data.redeemMode } : {}),
      ...(data.topPrizeThreshold !== undefined
        ? { topPrizeThreshold: data.topPrizeThreshold }
        : {}),
      ...(data.maxWinsPerDay !== undefined ? { maxWinsPerDay: data.maxWinsPerDay } : {}),
      ...(data.maxClaimsPerCustomer !== undefined
        ? { maxClaimsPerCustomer: data.maxClaimsPerCustomer }
        : {}),
      ...(data.billRules !== undefined ? { billRules: data.billRules } : {}),
      ...(data.bonusSpins !== undefined ? { bonusSpins: data.bonusSpins } : {}),
      ...(data.spinsPerBillLimit !== undefined
        ? { spinsPerBillLimit: data.spinsPerBillLimit }
        : {}),
      ...(data.spinsPerDayLimit !== undefined ? { spinsPerDayLimit: data.spinsPerDayLimit } : {}),
      ...(data.spinsPerCustomerLimit !== undefined
        ? { spinsPerCustomerLimit: data.spinsPerCustomerLimit }
        : {}),
      ...(data.allowedOutlets !== undefined ? { allowedOutlets: data.allowedOutlets } : {}),
      ...(data.allowedCustomerTags !== undefined
        ? { allowedCustomerTags: data.allowedCustomerTags }
        : {}),
      ...(data.firstTimeOnly !== undefined ? { firstTimeOnly: data.firstTimeOnly } : {}),
      ...(data.repeatOnly !== undefined ? { repeatOnly: data.repeatOnly } : {}),
      ...(data.blockPromoStacking !== undefined
        ? { blockPromoStacking: data.blockPromoStacking }
        : {}),
      ...(data.expiryUnit !== undefined ? { expiryUnit: data.expiryUnit } : {}),
      ...(data.remindBefore !== undefined ? { remindBefore: data.remindBefore } : {}),
      ...(data.reminderUnit !== undefined ? { reminderUnit: data.reminderUnit } : {}),
      ...(data.channelTemplates !== undefined
        ? { channelTemplates: data.channelTemplates }
        : {}),
      ...(data.channelToggles !== undefined ? { channelToggles: data.channelToggles } : {}),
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
              requireName: data.formFields.requireName ?? prevCfg.formFields.requireName ?? true,
              requirePhone: data.formFields.requirePhone ?? prevCfg.formFields.requirePhone ?? true,
            },
          }
        : {}),
      ...(data.rewardMessageTemplate !== undefined
        ? { rewardMessageTemplate: data.rewardMessageTemplate }
        : data.channelTemplates?.earned
          ? { rewardMessageTemplate: data.channelTemplates.earned }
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
        status: nextIsDraft ? "DRAFT" : nextCfg.isActive ? "ACTIVE" : "PAUSED",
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
