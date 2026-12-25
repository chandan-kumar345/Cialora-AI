import crypto from "node:crypto";
import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { normalizeBulkPhone } from "@/lib/bulk-messaging";
import { sendLinkedWhatsAppMessage } from "@/lib/whatsapp-baileys";
import {
  isBridgeConfigured,
  isDaemonEnabled,
  makeCloudScopedJid,
  makeDeviceScopedJid,
  queueDaemonCommand,
  sendBridgeTextMessage,
  waitForDaemonCommand,
} from "@/lib/whatsapp-link";

export const GAMIFICATION_CAMPAIGN_TYPE = "GAMIFICATION";
export const GAMIFICATION_SPIN_ACTION = "GAMIFICATION_SPIN";
export const MAX_WHEEL_SLICES = 10;
export const MIN_WHEEL_SLICES = 2;

export interface SpinSlice {
  id: string;
  label: string;
  description?: string;
  color: string;
  weight: number;
  couponPrefix: string;
  isNoPrize?: boolean;
  stockLimit?: number | null;
}

export interface SpinFamilyDetails {
  spouseName?: string | null;
  kidsCount?: number | null;
  note?: string | null;
}

export interface SpinFormFieldsConfig {
  showBirthday: boolean;
  showAnniversary: boolean;
  showFamilyDetails: boolean;
  showEmail: boolean;
}

export interface SpinCampaignConfig {
  slug: string;
  isActive: boolean;
  businessName: string;
  headline: string;
  subtitle: string;
  buttonLabel: string;
  oneTimePerPhone: boolean;
  cooldownHours: number;
  expiresDays: number;
  startsAt: string | null;
  endsAt: string | null;
  maxTotalSpins: number | null;
  termsText: string;
  soundEnabled: boolean;
  autoSendWhatsApp: boolean;
  ctaLabel: string | null;
  ctaUrl: string | null;
  formFields: SpinFormFieldsConfig;
  rewardMessageTemplate: string;
  templateName: string | null;
  templateLanguage: string;
  templateCategory: "MARKETING" | "UTILITY";
  providerMode: "AUTO" | "CLOUD_API" | "QR_DEVICE";
  deviceSessionId: string | null;
  slices: SpinSlice[];
}

export interface SpinEntryRecord {
  entryId: string;
  slug: string;
  name: string;
  phone: string;
  email?: string | null;
  birthday: string | null;
  anniversary: string | null;
  familyDetails: SpinFamilyDetails | null;
  rewardSliceId: string;
  rewardLabel: string;
  couponCode: string;
  isNoPrize: boolean;
  waStatus: "SENT" | "FAILED" | "NOT_CONFIGURED";
  waProvider: string | null;
  waMessageId: string | null;
  waError: string | null;
  spunAt: string;
  redeemed?: boolean;
  redeemedAt?: string | null;
  redeemedNote?: string | null;
  redeemedBy?: string | null;
}

export type RewardRedemptionStatus = "REDEEMED" | "ACTIVE" | "EXPIRED" | "NO_PRIZE";

export function getRewardRedemptionStatus(
  entry: Pick<SpinEntryRecord, "isNoPrize" | "redeemed" | "spunAt">,
  expiresDays: number,
  nowMs = Date.now()
): { status: RewardRedemptionStatus; expiresAt: string | null } {
  if (entry.isNoPrize) {
    return { status: "NO_PRIZE", expiresAt: null };
  }
  const safeDays = Number.isFinite(expiresDays) && expiresDays > 0 ? expiresDays : 7;
  const spunMs = Date.parse(entry.spunAt);
  const expiresMs = Number.isFinite(spunMs) ? spunMs + safeDays * 86_400_000 : NaN;
  const expiresAt = Number.isFinite(expiresMs) ? new Date(expiresMs).toISOString() : null;
  if (entry.redeemed) {
    return { status: "REDEEMED", expiresAt };
  }
  if (Number.isFinite(expiresMs) && nowMs > expiresMs) {
    return { status: "EXPIRED", expiresAt };
  }
  return { status: "ACTIVE", expiresAt };
}

export interface UpcomingSpecialDate {
  entryId: string;
  name: string;
  phone: string;
  kind: "BIRTHDAY" | "ANNIVERSARY";
  dateStr: string;
  daysAway: number;
  familySummary: string;
}

export function getUpcomingSpecialDates(
  entries: Array<
    Pick<SpinEntryRecord, "entryId" | "name" | "phone" | "birthday" | "anniversary" | "familyDetails">
  >,
  windowDays = 30,
  now = new Date()
): UpcomingSpecialDate[] {
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const seen = new Set<string>();
  const results: UpcomingSpecialDate[] = [];

  const checkDate = (
    dateStr: string | null | undefined,
    kind: "BIRTHDAY" | "ANNIVERSARY",
    entry: (typeof entries)[number]
  ) => {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
    const phoneDigits = entry.phone.replace(/\D/g, "") || entry.phone;
    const dedupeKey = `${phoneDigits}:${kind}:${dateStr.slice(5)}`;
    if (seen.has(dedupeKey)) return;

    const month = Number(dateStr.slice(5, 7));
    const day = Number(dateStr.slice(8, 10));
    if (month < 1 || month > 12 || day < 1 || day > 31) return;

    let nextUtc = Date.UTC(now.getUTCFullYear(), month - 1, day);
    if (nextUtc < todayUtc) {
      nextUtc = Date.UTC(now.getUTCFullYear() + 1, month - 1, day);
    }
    const daysAway = Math.round((nextUtc - todayUtc) / 86_400_000);
    if (daysAway >= 0 && daysAway <= windowDays) {
      seen.add(dedupeKey);
      results.push({
        entryId: entry.entryId,
        name: entry.name,
        phone: entry.phone,
        kind,
        dateStr,
        daysAway,
        familySummary: formatFamilyDetailsSummary(entry.familyDetails),
      });
    }
  };

  for (const e of entries) {
    checkDate(e.birthday, "BIRTHDAY", e);
    checkDate(e.anniversary, "ANNIVERSARY", e);
  }

  return results.sort((a, b) => a.daysAway - b.daysAway || a.name.localeCompare(b.name));
}

export interface SpinWheelPreset {
  id: "retail" | "cafe" | "festive" | "lead";
  label: string;
  tagline: string;
  headline: string;
  subtitle: string;
  buttonLabel: string;
  termsText: string;
  slices: SpinSlice[];
}

export const DEFAULT_FORM_FIELDS: SpinFormFieldsConfig = {
  showBirthday: true,
  showAnniversary: true,
  showFamilyDetails: true,
  showEmail: false,
};

export const WHEEL_PRESETS: SpinWheelPreset[] = [
  {
    id: "retail",
    label: "Retail & Salon",
    tagline: "Discounts, free gifts & VIP perks",
    headline: "Spin & Win Exciting Rewards!",
    subtitle: "Enter your details below and spin the wheel to unlock your instant coupon on WhatsApp.",
    buttonLabel: "SPIN NOW",
    termsText: "One coupon per visit. Cannot be combined with other offers.",
    slices: [
      { id: "r1", label: "10% OFF", description: "Enjoy 10% off your next purchase!", color: "#7C3AED", weight: 30, couponPrefix: "WIN10" },
      { id: "r2", label: "FREE GIFT", description: "Claim a surprise gift on your visit!", color: "#EC4899", weight: 15, couponPrefix: "GIFT" },
      { id: "r3", label: "FLAT ₹200 OFF", description: "Save ₹200 on orders above ₹999!", color: "#0EA5E9", weight: 20, couponPrefix: "SAVE200" },
      { id: "r4", label: "15% VIP OFF", description: "VIP discount valid across all services!", color: "#10B981", weight: 12, couponPrefix: "VIP15" },
      { id: "r5", label: "FREE DELIVERY", description: "Zero delivery charges on your next order!", color: "#F59E0B", weight: 18, couponPrefix: "FREEDEL" },
      { id: "r6", label: "NEXT TIME LUCK", description: "Thanks for playing — special offers coming soon!", color: "#64748B", weight: 5, couponPrefix: "LUCK", isNoPrize: true },
    ],
  },
  {
    id: "cafe",
    label: "Cafe & Food",
    tagline: "Free dessert, drinks & combo offers",
    headline: "Spin for a Tasty Treat!",
    subtitle: "Tell us your birthday & anniversary for surprise treats, then spin the wheel!",
    buttonLabel: "TRY LUCK",
    termsText: "Valid for dine-in & takeaway orders. Show WhatsApp coupon while ordering.",
    slices: [
      { id: "c1", label: "FREE COFFEE", description: "One complimentary regular coffee!", color: "#F59E0B", weight: 20, couponPrefix: "BREW" },
      { id: "c2", label: "FREE DESSERT", description: "Free dessert on bill above ₹499!", color: "#EC4899", weight: 15, couponPrefix: "SWEET" },
      { id: "c3", label: "15% OFF BILL", description: "Flat 15% off your total bill!", color: "#10B981", weight: 25, couponPrefix: "YUM15" },
      { id: "c4", label: "BUY 1 GET 1", description: "BOGO on selected drinks!", color: "#7C3AED", weight: 12, couponPrefix: "BOGO" },
      { id: "c5", label: "₹100 OFF", description: "₹100 off your next order above ₹399!", color: "#0EA5E9", weight: 23, couponPrefix: "CAFE100" },
      { id: "c6", label: "BETTER LUCK", description: "Thanks for visiting — come back soon!", color: "#64748B", weight: 5, couponPrefix: "LUCK", isNoPrize: true },
    ],
  },
  {
    id: "festive",
    label: "Festive Event",
    tagline: "Big celebration prizes & cashback",
    headline: "Festive Spin & Win!",
    subtitle: "Celebrate with us — spin the festive wheel for instant WhatsApp vouchers!",
    buttonLabel: "SPIN!",
    termsText: "Limited festive stock. Show coupon code at checkout before expiry.",
    slices: [
      { id: "f1", label: "₹500 VOUCHER", description: "Festive ₹500 voucher on ₹2499+!", color: "#EC4899", weight: 10, couponPrefix: "FEST500", stockLimit: 25 },
      { id: "f2", label: "20% OFF", description: "Flat 20% festive celebration discount!", color: "#7C3AED", weight: 20, couponPrefix: "FEST20" },
      { id: "f3", label: "FREE GIFT BOX", description: "Special festive gift box with purchase!", color: "#F59E0B", weight: 12, couponPrefix: "GIFTBOX", stockLimit: 30 },
      { id: "f4", label: "10% CASHBACK", description: "10% instant cashback on next visit!", color: "#10B981", weight: 28, couponPrefix: "BACK10" },
      { id: "f5", label: "₹150 OFF", description: "Save ₹150 instantly at billing!", color: "#0EA5E9", weight: 25, couponPrefix: "FEST150" },
      { id: "f6", label: "FREE SHIPPING", description: "Complimentary delivery anywhere!", color: "#6366F1", weight: 5, couponPrefix: "SHIPFREE" },
    ],
  },
  {
    id: "lead",
    label: "Lead Magnet",
    tagline: "High-converting consultation & bonuses",
    headline: "Unlock Your Bonus Perk!",
    subtitle: "Fill your details once and win an instant bonus delivered right on WhatsApp.",
    buttonLabel: "CLAIM NOW",
    termsText: "Bonus applies to new bookings only. Redeem within validity window.",
    slices: [
      { id: "l1", label: "FREE AUDIT", description: "1-on-1 complimentary expert review!", color: "#7C3AED", weight: 25, couponPrefix: "AUDIT" },
      { id: "l2", label: "25% OFF TRIAL", description: "25% off your first month/session!", color: "#10B981", weight: 22, couponPrefix: "TRY25" },
      { id: "l3", label: "FREE E-GUIDE", description: "Exclusive starter playbook & templates!", color: "#0EA5E9", weight: 28, couponPrefix: "GUIDE" },
      { id: "l4", label: "VIP UPGRADE", description: "Free upgrade to priority tier!", color: "#EC4899", weight: 10, couponPrefix: "VIPUP", stockLimit: 15 },
      { id: "l5", label: "₹300 CREDIT", description: "Instant credit toward any plan!", color: "#F59E0B", weight: 15, couponPrefix: "CR300" },
    ],
  },
];

export function sanitizePublicCtaUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getSpinCampaignAvailability(
  config: Pick<SpinCampaignConfig, "isActive" | "startsAt" | "endsAt" | "maxTotalSpins">,
  totalSpins: number,
  nowMs = Date.now()
): {
  available: boolean;
  status: "LIVE" | "PAUSED" | "SCHEDULED" | "ENDED" | "LIMIT_REACHED";
  message: string | null;
} {
  if (!config.isActive) {
    return {
      available: false,
      status: "PAUSED",
      message: "This Spin & Win wheel is currently paused. Check back soon!",
    };
  }
  if (config.startsAt) {
    const startMs = Date.parse(config.startsAt);
    if (Number.isFinite(startMs) && nowMs < startMs) {
      return {
        available: false,
        status: "SCHEDULED",
        message: `This Spin & Win wheel opens on ${new Date(startMs).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}.`,
      };
    }
  }
  if (config.endsAt) {
    const endMs = Date.parse(config.endsAt);
    if (Number.isFinite(endMs) && nowMs > endMs) {
      return {
        available: false,
        status: "ENDED",
        message: "This Spin & Win campaign has ended. Thanks for participating!",
      };
    }
  }
  if (
    typeof config.maxTotalSpins === "number" &&
    config.maxTotalSpins > 0 &&
    totalSpins >= config.maxTotalSpins
  ) {
    return {
      available: false,
      status: "LIMIT_REACHED",
      message: "All available spins for this campaign have been claimed!",
    };
  }
  return { available: true, status: "LIVE", message: null };
}

export const DEFAULT_WHEEL_SLICES: SpinSlice[] = [
  {
    id: "s1",
    label: "10% OFF",
    description: "Enjoy 10% off your next purchase!",
    color: "#7C3AED",
    weight: 30,
    couponPrefix: "WIN10",
  },
  {
    id: "s2",
    label: "FREE GIFT",
    description: "Claim a surprise gift on your visit!",
    color: "#EC4899",
    weight: 15,
    couponPrefix: "GIFT",
  },
  {
    id: "s3",
    label: "FLAT ₹200 OFF",
    description: "Save ₹200 on orders above ₹999!",
    color: "#0EA5E9",
    weight: 20,
    couponPrefix: "SAVE200",
  },
  {
    id: "s4",
    label: "15% VIP OFF",
    description: "VIP discount valid across all services!",
    color: "#10B981",
    weight: 12,
    couponPrefix: "VIP15",
  },
  {
    id: "s5",
    label: "FREE DELIVERY",
    description: "Zero delivery charges on your next order!",
    color: "#F59E0B",
    weight: 18,
    couponPrefix: "FREEDEL",
  },
  {
    id: "s6",
    label: "NEXT TIME LUCK",
    description: "Thanks for playing — special offers coming soon!",
    color: "#64748B",
    weight: 5,
    couponPrefix: "LUCK",
    isNoPrize: true,
  },
];

export const DEFAULT_REWARD_TEMPLATE =
  "Hi {{first_name}}! 🎉 Congrats from {{business}}! You spun our wheel and won: *{{reward}}*.\nYour Coupon Code: *{{coupon}}*\nValid for {{validity}} days. Show this message to redeem!";

export function slugifySpinSlug(input: string): string {
  return String(input || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function generateCouponCode(prefix: string): string {
  const clean = String(prefix || "WIN")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8) || "WIN";
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    suffix += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return `${clean}-${suffix}`;
}

export function pickWeightedSlice(
  slices: SpinSlice[],
  usedCountsBySliceId: Record<string, number> = {},
  randomUnit?: number
): { index: number; slice: SpinSlice } {
  const eligible = slices
    .map((slice, index) => ({ slice, index }))
    .filter(({ slice }) => {
      if (slice.weight <= 0) return false;
      if (typeof slice.stockLimit === "number" && slice.stockLimit > 0) {
        return (usedCountsBySliceId[slice.id] || 0) < slice.stockLimit;
      }
      return true;
    });

  if (eligible.length === 0) {
    const fallbackIdx = Math.max(0, slices.findIndex((s) => s.isNoPrize));
    return { index: fallbackIdx, slice: slices[fallbackIdx] || slices[0] };
  }

  const totalWeight = eligible.reduce((sum, item) => sum + item.slice.weight, 0);
  const r =
    typeof randomUnit === "number" && randomUnit >= 0 && randomUnit < 1
      ? randomUnit * totalWeight
      : (crypto.randomInt(0, 1_000_000) / 1_000_000) * totalWeight;

  let cumulative = 0;
  for (const item of eligible) {
    cumulative += item.slice.weight;
    if (r < cumulative) return item;
  }
  return eligible[eligible.length - 1];
}

export function encodeSpinConfig(config: SpinCampaignConfig): string {
  return `v1:${JSON.stringify(config)}`;
}

export function decodeSpinConfig(
  raw: string | null | undefined,
  fallbackSlug = "spin-and-win"
): SpinCampaignConfig {
  const defaults: SpinCampaignConfig = {
    slug: fallbackSlug,
    isActive: true,
    businessName: "Cielora AI",
    headline: "Spin & Win Exciting Rewards!",
    subtitle: "Enter your details below and spin the jelly wheel to unlock your instant coupon.",
    buttonLabel: "SPIN NOW",
    oneTimePerPhone: false,
    cooldownHours: 24,
    expiresDays: 7,
    startsAt: null,
    endsAt: null,
    maxTotalSpins: null,
    termsText: "",
    soundEnabled: true,
    autoSendWhatsApp: true,
    ctaLabel: null,
    ctaUrl: null,
    formFields: { ...DEFAULT_FORM_FIELDS },
    rewardMessageTemplate: DEFAULT_REWARD_TEMPLATE,
    templateName: null,
    templateLanguage: "en_US",
    templateCategory: "UTILITY",
    providerMode: "AUTO",
    deviceSessionId: null,
    slices: DEFAULT_WHEEL_SLICES,
  };
  if (!raw || !raw.startsWith("v1:")) return defaults;
  try {
    const parsed = JSON.parse(raw.slice(3)) as Partial<SpinCampaignConfig>;
    const pf = parsed.formFields;
    return {
      slug: typeof parsed.slug === "string" && parsed.slug ? parsed.slug : fallbackSlug,
      isActive: parsed.isActive !== false,
      businessName:
        typeof parsed.businessName === "string" && parsed.businessName.trim()
          ? parsed.businessName.trim()
          : defaults.businessName,
      headline:
        typeof parsed.headline === "string" && parsed.headline.trim()
          ? parsed.headline.trim()
          : defaults.headline,
      subtitle:
        typeof parsed.subtitle === "string"
          ? parsed.subtitle.trim()
          : defaults.subtitle,
      buttonLabel:
        typeof parsed.buttonLabel === "string" && parsed.buttonLabel.trim()
          ? parsed.buttonLabel.trim()
          : defaults.buttonLabel,
      oneTimePerPhone: parsed.oneTimePerPhone === true,
      cooldownHours:
        typeof parsed.cooldownHours === "number" && Number.isFinite(parsed.cooldownHours)
          ? Math.max(0, Math.min(8760, Math.floor(parsed.cooldownHours)))
          : 24,
      expiresDays:
        typeof parsed.expiresDays === "number" && Number.isFinite(parsed.expiresDays)
          ? Math.max(1, Math.min(365, Math.floor(parsed.expiresDays)))
          : 7,
      startsAt:
        typeof parsed.startsAt === "string" && Number.isFinite(Date.parse(parsed.startsAt))
          ? parsed.startsAt
          : null,
      endsAt:
        typeof parsed.endsAt === "string" && Number.isFinite(Date.parse(parsed.endsAt))
          ? parsed.endsAt
          : null,
      maxTotalSpins:
        typeof parsed.maxTotalSpins === "number" &&
        Number.isFinite(parsed.maxTotalSpins) &&
        parsed.maxTotalSpins > 0
          ? Math.min(1_000_000, Math.floor(parsed.maxTotalSpins))
          : null,
      termsText: typeof parsed.termsText === "string" ? parsed.termsText.trim().slice(0, 320) : "",
      soundEnabled: parsed.soundEnabled !== false,
      autoSendWhatsApp: parsed.autoSendWhatsApp !== false,
      ctaLabel:
        typeof parsed.ctaLabel === "string" && parsed.ctaLabel.trim()
          ? parsed.ctaLabel.trim().slice(0, 48)
          : null,
      ctaUrl: sanitizePublicCtaUrl(parsed.ctaUrl),
      formFields: {
        showBirthday: pf ? pf.showBirthday !== false : true,
        showAnniversary: pf ? pf.showAnniversary !== false : true,
        showFamilyDetails: pf ? pf.showFamilyDetails !== false : true,
        showEmail: pf ? pf.showEmail === true : false,
      },
      rewardMessageTemplate:
        typeof parsed.rewardMessageTemplate === "string" &&
        parsed.rewardMessageTemplate.trim()
          ? parsed.rewardMessageTemplate
          : DEFAULT_REWARD_TEMPLATE,
      templateName:
        typeof parsed.templateName === "string" && parsed.templateName.trim()
          ? parsed.templateName.trim()
          : null,
      templateLanguage:
        typeof parsed.templateLanguage === "string" && parsed.templateLanguage.trim()
          ? parsed.templateLanguage.trim()
          : "en_US",
      templateCategory:
        parsed.templateCategory === "MARKETING" ? "MARKETING" : "UTILITY",
      providerMode:
        parsed.providerMode === "CLOUD_API" || parsed.providerMode === "QR_DEVICE"
          ? parsed.providerMode
          : "AUTO",
      deviceSessionId:
        typeof parsed.deviceSessionId === "string" && parsed.deviceSessionId.trim()
          ? parsed.deviceSessionId.trim()
          : null,
      slices:
        Array.isArray(parsed.slices) && parsed.slices.length >= MIN_WHEEL_SLICES
          ? parsed.slices
          : DEFAULT_WHEEL_SLICES,
    };
  } catch {
    return defaults;
  }
}

export function renderGamificationMessage(
  template: string,
  vars: {
    name: string;
    reward: string;
    coupon: string;
    business: string;
    validity: number;
    birthday?: string | null;
    anniversary?: string | null;
  }
): string {
  const safeName = vars.name.trim() || "Friend";
  const firstName = safeName.split(/\s+/)[0] || "Friend";
  return template
    .replace(/\{\{\s*first_?name\s*\}\}/gi, firstName)
    .replace(/\{\{\s*name\s*\}\}/gi, safeName)
    .replace(/\{\{\s*reward\s*\}\}/gi, vars.reward)
    .replace(/\{\{\s*coupon\s*\}\}/gi, vars.coupon)
    .replace(/\{\{\s*business\s*\}\}/gi, vars.business)
    .replace(/\{\{\s*validity\s*\}\}/gi, String(vars.validity))
    .replace(/\{\{\s*birthday\s*\}\}/gi, vars.birthday || "")
    .replace(/\{\{\s*anniversary\s*\}\}/gi, vars.anniversary || "")
    .trim();
}

export function formatFamilyDetailsSummary(
  family: SpinFamilyDetails | null | undefined
): string {
  if (!family) return "";
  const parts: string[] = [];
  if (family.spouseName?.trim()) parts.push(`Spouse: ${family.spouseName.trim()}`);
  if (typeof family.kidsCount === "number" && family.kidsCount >= 0) {
    parts.push(`Kids: ${family.kidsCount}`);
  }
  if (family.note?.trim()) parts.push(family.note.trim());
  return parts.join(" · ");
}

function readEncryptedJson(encryptedConfig: string | null): Record<string, unknown> {
  if (!encryptedConfig) return {};
  try {
    const parsed = JSON.parse(decryptSecret(encryptedConfig)) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function hasChatDelegates(): boolean {
  const delegates = prisma as unknown as Record<string, unknown>;
  return (
    typeof delegates.whatsAppChat === "object" &&
    delegates.whatsAppChat !== null &&
    typeof delegates.whatsAppChatMessage === "object" &&
    delegates.whatsAppChatMessage !== null
  );
}

async function persistChatOut(input: {
  userId: string;
  remoteJid: string;
  contactPhone: string;
  contactName: string;
  messageId: string;
  text: string;
}): Promise<void> {
  if (!hasChatDelegates()) return;
  const now = new Date();
  const waMessageKey = `${input.userId}:${input.messageId}`;
  try {
    const chat = await prisma.whatsAppChat.upsert({
      where: {
        userId_remoteJid: { userId: input.userId, remoteJid: input.remoteJid },
      },
      update: {
        lastMessageText: input.text.slice(0, 280),
        lastMessageAt: now,
        lastDirection: "OUTBOUND",
      },
      create: {
        userId: input.userId,
        remoteJid: input.remoteJid,
        contactPhone: input.contactPhone,
        contactName: input.contactName,
        lastMessageText: input.text.slice(0, 280),
        lastMessageAt: now,
        lastDirection: "OUTBOUND",
        unreadCount: 0,
      },
      select: { id: true },
    });
    const exists = await prisma.whatsAppChatMessage.findUnique({
      where: { waMessageKey },
      select: { id: true },
    });
    if (!exists) {
      await prisma.whatsAppChatMessage.create({
        data: {
          userId: input.userId,
          chatId: chat.id,
          remoteJid: input.remoteJid,
          waMessageKey,
          direction: "OUTBOUND",
          sender: "HUMAN",
          text: input.text.slice(0, 4000),
          timestamp: now,
          status: "SENT",
        },
      });
    }
  } catch {
    // Non-fatal
  }
}

export async function sendGamificationWhatsAppReward(input: {
  userId: string;
  phone: string;
  name: string;
  rewardLabel: string;
  couponCode: string;
  birthday?: string | null;
  anniversary?: string | null;
  config: SpinCampaignConfig;
}): Promise<{
  status: "SENT" | "FAILED" | "NOT_CONFIGURED";
  provider: string | null;
  messageId: string | null;
  error: string | null;
}> {
  const normalizedPhone = normalizeBulkPhone(input.phone);
  if (!normalizedPhone) {
    return {
      status: "FAILED",
      provider: null,
      messageId: null,
      error: "Invalid phone number.",
    };
  }

  const renderedText = renderGamificationMessage(input.config.rewardMessageTemplate, {
    name: input.name,
    reward: input.rewardLabel,
    coupon: input.couponCode,
    business: input.config.businessName,
    validity: input.config.expiresDays,
    birthday: input.birthday,
    anniversary: input.anniversary,
  });

  const [waConn, qrList] = await Promise.all([
    prisma.integrationConnection.findFirst({
      where: { userId: input.userId, provider: "WHATSAPP_CLOUD", status: "CONNECTED" },
      select: { providerAccountId: true, encryptedConfig: true },
    }),
    prisma.whatsAppLinkSession.findMany({
      where: { userId: input.userId, status: "CONNECTED", revokedAt: null },
      orderBy: [{ connectedAt: "desc" }, { createdAt: "desc" }],
      select: { id: true, deviceName: true },
    }),
  ]);

  const waCfg = readEncryptedJson(waConn?.encryptedConfig ?? null);
  const waPhoneId =
    waConn?.providerAccountId ||
    (typeof waCfg.accountId === "string" ? waCfg.accountId : null);
  const waToken = typeof waCfg.apiKey === "string" ? waCfg.apiKey.trim() : null;
  const hasCloud = Boolean(waPhoneId && waToken);

  const pickQr = () => {
    if (input.config.deviceSessionId) {
      return qrList.find((q) => q.id === input.config.deviceSessionId) || null;
    }
    return qrList[0] || null;
  };

  const useCloud =
    input.config.providerMode === "CLOUD_API" ||
    (input.config.providerMode === "AUTO" && hasCloud);
  const useQr =
    input.config.providerMode === "QR_DEVICE" ||
    (input.config.providerMode === "AUTO" && !hasCloud && qrList.length > 0);

  if (useCloud) {
    if (!hasCloud) {
      return {
        status: "NOT_CONFIGURED",
        provider: "CLOUD_API",
        messageId: null,
        error: "WhatsApp Cloud API is not connected.",
      };
    }
    const version = process.env.META_GRAPH_VERSION?.trim() || "v27.0";
    const to = normalizedPhone.replace(/\D/g, "");
    const firstName = (input.name.trim().split(/\s+/)[0] || "Friend").slice(0, 60);
    const payload = input.config.templateName
      ? {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "template",
          template: {
            name: input.config.templateName,
            language: { code: input.config.templateLanguage || "en_US" },
            components: [
              {
                type: "body",
                parameters: [
                  { type: "text", text: firstName },
                  { type: "text", text: input.rewardLabel.slice(0, 80) },
                  { type: "text", text: input.couponCode },
                  { type: "text", text: String(input.config.expiresDays) },
                ],
              },
            ],
          },
        }
      : {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "text",
          text: { body: renderedText.slice(0, 4096), preview_url: false },
        };

    try {
      const res = await fetch(
        `https://graph.facebook.com/${version}/${encodeURIComponent(waPhoneId!)}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${waToken!}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          cache: "no-store",
          signal: AbortSignal.timeout(12_000),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string; code?: number };
      };
      if (!res.ok) {
        const hint =
          json.error?.code === 131047
            ? " (24h window closed — select an approved Meta template)"
            : "";
        return {
          status: "FAILED",
          provider: "CLOUD_API",
          messageId: null,
          error: `${json.error?.message || `Meta HTTP ${res.status}`}${hint}`.slice(0, 180),
        };
      }
      const messageId = json.messages?.[0]?.id || `spin_cloud:${crypto.randomUUID().slice(0, 12)}`;
      await persistChatOut({
        userId: input.userId,
        remoteJid: makeCloudScopedJid(waPhoneId!, normalizedPhone),
        contactPhone: normalizedPhone,
        contactName: input.name,
        messageId,
        text: renderedText,
      });
      return {
        status: "SENT",
        provider: "CLOUD_API",
        messageId,
        error: null,
      };
    } catch {
      return {
        status: "FAILED",
        provider: "CLOUD_API",
        messageId: null,
        error: "Could not reach Meta Cloud API.",
      };
    }
  }

  if (useQr) {
    const qr = pickQr();
    if (!qr) {
      return {
        status: "NOT_CONFIGURED",
        provider: "QR_DEVICE",
        messageId: null,
        error: "No connected WhatsApp QR device available.",
      };
    }
    const rawJid = `${normalizedPhone.replace(/\D/g, "")}@s.whatsapp.net`;
    const scopedJid = makeDeviceScopedJid(qr.id, rawJid);
    const clientMsgId = `spin:${crypto.randomUUID().slice(0, 14)}`;
    try {
      const ok = isBridgeConfigured()
        ? await sendBridgeTextMessage(input.userId, scopedJid, renderedText, qr.id)
        : isDaemonEnabled()
          ? (
              await waitForDaemonCommand(
                await queueDaemonCommand({
                  userId: input.userId,
                  sessionId: qr.id,
                  type: "SEND_TEXT",
                  payload: {
                    recipientJid: scopedJid,
                    text: renderedText,
                    clientMsgId,
                  },
                  ttlMs: 25_000,
                }),
                15_000
              )
            ).status === "DONE"
          : await sendLinkedWhatsAppMessage(input.userId, scopedJid, renderedText, qr.id);

      if (!ok) {
        return {
          status: "FAILED",
          provider: `QR:${qr.deviceName || "Linked"}`,
          messageId: null,
          error: "Linked WhatsApp device could not confirm send.",
        };
      }
      await persistChatOut({
        userId: input.userId,
        remoteJid: scopedJid,
        contactPhone: normalizedPhone,
        contactName: input.name,
        messageId: clientMsgId,
        text: renderedText,
      });
      return {
        status: "SENT",
        provider: `QR:${qr.deviceName || "Linked"}`,
        messageId: clientMsgId,
        error: null,
      };
    } catch (err) {
      return {
        status: "FAILED",
        provider: `QR:${qr.deviceName || "Linked"}`,
        messageId: null,
        error: err instanceof Error ? err.message.slice(0, 180) : "QR send failed.",
      };
    }
  }

  return {
    status: "NOT_CONFIGURED",
    provider: null,
    messageId: null,
    error: "No WhatsApp sender connected (Cloud API or QR Device).",
  };
}

export async function upsertGamificationLead(input: {
  userId: string;
  campaignId: string;
  slug: string;
  name: string;
  phone: string;
  email?: string | null;
  birthday?: string | null;
  anniversary?: string | null;
  familyDetails?: SpinFamilyDetails | null;
  rewardLabel: string;
  couponCode: string;
}): Promise<boolean> {
  const digits = input.phone.replace(/\D/g, "");
  const tail = digits.length >= 10 ? digits.slice(-10) : digits;
  const familyText = formatFamilyDetailsSummary(input.familyDetails);
  const noteLines = [
    `Spin & Win (${input.slug}) · Reward: ${input.rewardLabel} · Coupon: ${input.couponCode}`,
    input.email ? `Email: ${input.email}` : "",
    input.birthday ? `Birthday: ${input.birthday}` : "",
    input.anniversary ? `Anniversary: ${input.anniversary}` : "",
    familyText ? `Family: ${familyText}` : "",
  ].filter(Boolean);
  const noteEntry = noteLines.join(" | ");

  const existing = await prisma.lead.findFirst({
    where: {
      userId: input.userId,
      OR: [
        { phone: input.phone },
        ...(tail.length >= 10 ? [{ phone: { endsWith: tail } }] : []),
      ],
    },
  });

  if (existing) {
    const tagSet = new Set(
      (existing.tags || "")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
    );
    tagSet.add("gamification");
    tagSet.add("spin-win");
    tagSet.add(input.slug.slice(0, 32));
    await prisma.lead.update({
      where: { id: existing.id },
      data: {
        fullName: input.name.slice(0, 120),
        ...(input.email && !existing.email ? { email: input.email.slice(0, 160) } : {}),
        tags: Array.from(tagSet).join(",").slice(0, 240),
        notes: [existing.notes, noteEntry].filter(Boolean).join("\n").slice(0, 2000),
      },
    });
    return false;
  }

  await prisma.lead.create({
    data: {
      userId: input.userId,
      campaignId: input.campaignId,
      fullName: input.name.slice(0, 120),
      phone: input.phone,
      ...(input.email ? { email: input.email.slice(0, 160) } : {}),
      sourceChannel: "WHATSAPP",
      stage: "NEW",
      estimatedValueCents: 0,
      tags: `gamification,spin-win,${input.slug.slice(0, 32)}`,
      notes: noteEntry.slice(0, 2000),
    },
  });

  const now = new Date();
  await Promise.all([
    prisma.automationWorkflow
      .updateMany({
        where: { userId: input.userId, isActive: true, triggerType: "LEAD_CREATED" },
        data: { executionCount: { increment: 1 }, lastExecutedAt: now },
      })
      .catch(() => undefined),
    prisma.notification
      .create({
        data: {
          userId: input.userId,
          title: "New Spin & Win Lead!",
          message: `${input.name} (${input.phone}) won "${input.rewardLabel}" (${input.couponCode}).`,
          category: "LEAD",
          actionUrl: "/gamification",
        },
      })
      .catch(() => undefined),
  ]);

  return true;
}

export async function getPublicSpinCampaignBySlug(slug: string) {
  const clean = slugifySpinSlug(slug);
  if (!clean) return null;
  const campaign = await prisma.campaign.findFirst({
    where: { type: GAMIFICATION_CAMPAIGN_TYPE, footerText: clean },
    select: {
      id: true,
      userId: true,
      name: true,
      status: true,
      actionsJson: true,
    },
  });
  if (!campaign) return null;
  const config = decodeSpinConfig(campaign.actionsJson, clean);
  return { campaign, config };
}
