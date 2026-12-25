import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute, writeAuditLog } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  DEFAULT_REWARD_TEMPLATE,
  DEFAULT_WHEEL_SLICES,
  GAMIFICATION_CAMPAIGN_TYPE,
  GAMIFICATION_SPIN_ACTION,
  MAX_WHEEL_SLICES,
  MIN_WHEEL_SLICES,
  decodeSpinConfig,
  encodeSpinConfig,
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

const createSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z.string().trim().min(2).max(60).optional(),
  businessName: z.string().trim().max(80).optional(),
  headline: z.string().trim().min(2).max(100).optional(),
  subtitle: z.string().trim().max(240).optional(),
  buttonLabel: z.string().trim().min(2).max(24).optional(),
  cooldownHours: z.number().int().min(0).max(8760).optional(),
  expiresDays: z.number().int().min(1).max(365).optional(),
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
  businessName: z.string().trim().max(80).optional(),
  headline: z.string().trim().min(2).max(100).optional(),
  subtitle: z.string().trim().max(240).optional(),
  buttonLabel: z.string().trim().min(2).max(24).optional(),
  cooldownHours: z.number().int().min(0).max(8760).optional(),
  expiresDays: z.number().int().min(1).max(365).optional(),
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
        take: 250,
        select: { id: true, entityId: true, metadataJson: true, createdAt: true },
      }),
    ]);

    const entries = logs
      .map(parseEntryLog)
      .filter((e): e is SpinEntryRecord & { campaignId: string } => Boolean(e));

    const serialized = campaigns.map((c) => {
      const config = decodeSpinConfig(c.actionsJson, c.footerText || slugifySpinSlug(c.name));
      const campEntries = entries.filter((e) => e.campaignId === c.id);
      return {
        id: c.id,
        name: c.name,
        slug: config.slug,
        status: c.status,
        leadCount: c.leadCount,
        sentCount: c.sentCount,
        deliveredCount: c.deliveredCount,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        config,
        entryCount: campEntries.length,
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

    const config = {
      slug,
      isActive: true,
      businessName: data.businessName?.trim() || user.workspaceName || "Cielora AI",
      headline: data.headline?.trim() || "Spin & Win Exciting Rewards!",
      subtitle:
        data.subtitle?.trim() ||
        "Enter your details below and spin the wheel to unlock your instant coupon on WhatsApp.",
      buttonLabel: data.buttonLabel?.trim() || "SPIN NOW",
      cooldownHours: data.cooldownHours ?? 24,
      expiresDays: data.expiresDays ?? 7,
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
        description: `Spin & Win Gamification wheel (/spin/${slug})`,
        channel: "WHATSAPP",
        type: GAMIFICATION_CAMPAIGN_TYPE,
        status: "ACTIVE",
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

    const nextCfg = {
      ...prevCfg,
      slug: nextSlug,
      ...(typeof data.isActive === "boolean" ? { isActive: data.isActive } : {}),
      ...(data.businessName !== undefined ? { businessName: data.businessName } : {}),
      ...(data.headline !== undefined ? { headline: data.headline } : {}),
      ...(data.subtitle !== undefined ? { subtitle: data.subtitle } : {}),
      ...(data.buttonLabel !== undefined ? { buttonLabel: data.buttonLabel } : {}),
      ...(data.cooldownHours !== undefined ? { cooldownHours: data.cooldownHours } : {}),
      ...(data.expiresDays !== undefined ? { expiresDays: data.expiresDays } : {}),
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
