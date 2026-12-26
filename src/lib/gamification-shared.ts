export const GAMIFICATION_CAMPAIGN_TYPE = "GAMIFICATION";
export const GAMIFICATION_SPIN_ACTION = "GAMIFICATION_SPIN";
export const MAX_WHEEL_SLICES = 10;
export const MIN_WHEEL_SLICES = 2;

export type GamificationGameType = "SPIN_WHEEL" | "JELLY_POP";
export type GamificationObjective =
  | "CAPTURE_DATA"
  | "REPEAT_VISITS"
  | "INCREASE_BILL"
  | "FESTIVE";
export type GamificationTriggerMode = "AFTER_BILL" | "BEFORE_BILL";
export type GamificationBoosterRule =
  | "ALWAYS_ON"
  | "MIN_BILL"
  | "QR_ASSISTED"
  | "CAMPAIGN_LINKED";
export type GamificationOrderType = "DELIVERY" | "TAKE_AWAY" | "DINE_IN";
export type GamificationOutcomeStyle = "ALL_WIN" | "MIXED" | "GRAND_PRIZE";
export type GamificationRedeemMode = "NEXT_VISIT" | "SAME_VISIT";
export type SpinRewardType =
  | "POINTS"
  | "PERCENT_OFF"
  | "FLAT_OFF"
  | "FREE_ITEM"
  | "CASHBACK"
  | "COUPON"
  | "NO_WIN";

export interface SpinSlice {
  id: string;
  label: string;
  description?: string;
  color: string;
  weight: number;
  couponPrefix: string;
  isNoPrize?: boolean;
  stockLimit?: number | null;
  rewardType?: SpinRewardType;
  rewardValue?: number;
  minBillAmount?: number;
}

export interface SpinBillTier {
  id: string;
  minBill: number;
  maxBill: number | null;
  spinsAwarded: number;
}

export interface SpinBonusRule {
  key: "MON_THU" | "REFER_FRIEND" | "GOOGLE_REVIEW" | "DIRECT_ORDER";
  label: string;
  enabled: boolean;
  bonusSpins: number;
}

export interface SpinChannelTemplates {
  earned: string;
  redemption: string;
  reminder: string;
  expiry: string;
}

export interface SpinChannelToggles {
  whatsappUtility: boolean;
  smsUtility: boolean;
  email: boolean;
}

export interface SpinFamilyMember {
  name: string;
  relation: "Spouse" | "Child" | "Parent" | "Sibling" | "Other";
  occasionDate?: string | null;
}

export interface SpinFamilyDetails {
  spouseName?: string | null;
  kidsCount?: number | null;
  note?: string | null;
  members?: SpinFamilyMember[] | null;
}

export const COUNTRY_DIAL_CODES = [
  { code: "+91", label: "IN +91" },
  { code: "+1", label: "US/CA +1" },
  { code: "+44", label: "UK +44" },
  { code: "+971", label: "UAE +971" },
  { code: "+65", label: "SG +65" },
  { code: "+61", label: "AU +61" },
  { code: "+49", label: "DE +49" },
  { code: "+33", label: "FR +33" },
  { code: "+81", label: "JP +81" },
  { code: "+966", label: "SA +966" },
  { code: "+974", label: "QA +974" },
  { code: "+92", label: "PK +92" },
  { code: "+880", label: "BD +880" },
  { code: "+977", label: "NP +977" },
  { code: "+94", label: "LK +94" },
] as const;

export const OBJECTIVE_OPTIONS: Array<{
  id: GamificationObjective;
  title: string;
  description: string;
}> = [
  {
    id: "CAPTURE_DATA",
    title: "Capture Customer Data",
    description: "Collect customer details and turn Spin & Win into a walk-in attraction.",
  },
  {
    id: "REPEAT_VISITS",
    title: "Drive Repeat Visits",
    description: "Reward customers after billing with offers that bring them back.",
  },
  {
    id: "INCREASE_BILL",
    title: "Increase Bill Value",
    description: "Use thresholds and premium rewards to lift average order value.",
  },
  {
    id: "FESTIVE",
    title: "Run Festive Campaigns",
    description: "Create a limited-time promo that feels playful and shareable.",
  },
];

export const TRIGGER_OPTIONS: Array<{
  id: GamificationTriggerMode;
  title: string;
  description: string;
}> = [
  {
    id: "AFTER_BILL",
    title: "After Bill",
    description: "Unlock Spin & Win after billing is completed so the reward drives the next visit.",
  },
  {
    id: "BEFORE_BILL",
    title: "Before Bill",
    description: "Capture customer name and mobile first, then let them spin on the spot.",
  },
];

export const BOOSTER_OPTIONS: Array<{
  id: GamificationBoosterRule;
  title: string;
  description: string;
}> = [
  {
    id: "ALWAYS_ON",
    title: "Always On",
    description: "Spin is available whenever the main entry mode is met.",
  },
  {
    id: "MIN_BILL",
    title: "Minimum Bill Threshold",
    description: "Only unlock Spin & Win when the bill crosses a chosen amount.",
  },
  {
    id: "QR_ASSISTED",
    title: "QR Assisted",
    description: "Use QR scan as an extra prompt on table tents, posters, or counter cards.",
  },
  {
    id: "CAMPAIGN_LINKED",
    title: "Campaign Linked",
    description: "Only open the game from a campaign message or CTA.",
  },
];

export const ORDER_TYPE_OPTIONS: Array<{ id: GamificationOrderType; label: string }> = [
  { id: "DELIVERY", label: "Delivery" },
  { id: "TAKE_AWAY", label: "Take Away" },
  { id: "DINE_IN", label: "Dine In" },
];

export const REWARD_TYPE_OPTIONS: Array<{ id: SpinRewardType; label: string }> = [
  { id: "PERCENT_OFF", label: "Discount %" },
  { id: "FLAT_OFF", label: "Flat Cash Off" },
  { id: "POINTS", label: "Points" },
  { id: "FREE_ITEM", label: "Free Item" },
  { id: "CASHBACK", label: "Cashback" },
  { id: "COUPON", label: "Coupon" },
  { id: "NO_WIN", label: "No Win" },
];

export const DEFAULT_BILL_RULES: SpinBillTier[] = [
  { id: "tier-1", minBill: 0, maxBill: 999, spinsAwarded: 1 },
  { id: "tier-2", minBill: 1000, maxBill: 1999, spinsAwarded: 1 },
  { id: "tier-3", minBill: 2000, maxBill: null, spinsAwarded: 2 },
];

export const DEFAULT_BONUS_SPINS: SpinBonusRule[] = [
  { key: "MON_THU", label: "Visit during Mon–Thu", enabled: false, bonusSpins: 1 },
  { key: "REFER_FRIEND", label: "Refer a friend", enabled: false, bonusSpins: 1 },
  { key: "GOOGLE_REVIEW", label: "Google review", enabled: false, bonusSpins: 1 },
  {
    key: "DIRECT_ORDER",
    label: "Order directly through Cielora",
    enabled: false,
    bonusSpins: 1,
  },
];

export const DEFAULT_REWARD_TEMPLATE =
  "Hi {{first_name}}! 🎉 Congrats from {{business}}! You spun our wheel and won: *{{reward}}*.\nYour Coupon Code: *{{coupon}}*\nValid for {{validity}} days. Show this message to redeem!";

export const DEFAULT_CHANNEL_TEMPLATES: SpinChannelTemplates = {
  earned: DEFAULT_REWARD_TEMPLATE,
  redemption:
    "Hi {{first_name}}! Your reward *{{reward}}* ({{coupon}}) was redeemed at {{business}}. Thanks for visiting!",
  reminder:
    "Hi {{first_name}}, friendly reminder! Your *{{reward}}* coupon ({{coupon}}) at {{business}} expires soon. Claim it before it ends!",
  expiry:
    "Hi {{first_name}}, your reward *{{reward}}* ({{coupon}}) at {{business}} expires today. Visit us to redeem!",
};

export const DEFAULT_CHANNEL_TOGGLES: SpinChannelToggles = {
  whatsappUtility: true,
  smsUtility: false,
  email: false,
};

export function parseTermsBullets(termsText: string | null | undefined): string[] {
  if (!termsText || !termsText.trim()) return [];
  return termsText
    .split(/\r?\n|(?=\s[•*]\s)/)
    .map((line) => line.replace(/^[\s*•\-–—]+/, "").trim())
    .filter(Boolean);
}

export interface SpinFormFieldsConfig {
  showBirthday: boolean;
  showAnniversary: boolean;
  showFamilyDetails: boolean;
  showEmail: boolean;
  requireName?: boolean;
  requirePhone?: boolean;
}

export interface SpinCampaignConfig {
  slug: string;
  isActive: boolean;
  isDraft?: boolean;
  gameType: GamificationGameType;
  jellyGoalScore: number;
  jellyDurationSec: number;
  businessName: string;
  headline: string;
  subtitle: string;
  promotionHeadline?: string;
  buttonLabel: string;
  objective?: GamificationObjective;
  triggerMode?: GamificationTriggerMode;
  boosterRule?: GamificationBoosterRule;
  boosterMinBill?: number | null;
  orderTypes?: GamificationOrderType[];
  outcomeStyle?: GamificationOutcomeStyle;
  primaryColor?: string;
  secondaryColor?: string;
  textColor?: string;
  logoUrl?: string | null;
  customerAssignment?: "ALL" | "SELECTED";
  assignedCustomers?: string;
  redeemMode?: GamificationRedeemMode;
  topPrizeThreshold?: number;
  maxWinsPerDay?: number | null;
  maxClaimsPerCustomer?: number | null;
  billRules?: SpinBillTier[];
  bonusSpins?: SpinBonusRule[];
  spinsPerBillLimit?: number;
  spinsPerDayLimit?: number;
  spinsPerCustomerLimit?: number;
  allowedOutlets?: string;
  allowedCustomerTags?: string;
  firstTimeOnly?: boolean;
  repeatOnly?: boolean;
  blockPromoStacking?: boolean;
  expiryUnit?: "DAYS" | "HOURS";
  remindBefore?: number;
  reminderUnit?: "DAYS" | "HOURS";
  channelTemplates?: SpinChannelTemplates;
  channelToggles?: SpinChannelToggles;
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
  gameType?: GamificationGameType;
  gameScore?: number | null;
  gameMaxCombo?: number | null;
}

export type RewardRedemptionStatus = "REDEEMED" | "ACTIVE" | "EXPIRED" | "NO_PRIZE";

export interface UpcomingSpecialDate {
  entryId: string;
  name: string;
  phone: string;
  kind: "BIRTHDAY" | "ANNIVERSARY";
  dateStr: string;
  daysAway: number;
  familySummary: string;
}

export interface SpinWheelPreset {
  id: "retail" | "cafe" | "festive" | "lead" | "jelly";
  label: string;
  tagline: string;
  gameType?: GamificationGameType;
  jellyGoalScore?: number;
  jellyDurationSec?: number;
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
  requireName: true,
  requirePhone: true,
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
      { id: "r1", label: "10% OFF", description: "Enjoy 10% off your next purchase!", color: "#7C3AED", weight: 30, couponPrefix: "WIN10", rewardType: "PERCENT_OFF", rewardValue: 10 },
      { id: "r2", label: "FREE GIFT", description: "Claim a surprise gift on your visit!", color: "#EC4899", weight: 15, couponPrefix: "GIFT", rewardType: "FREE_ITEM", rewardValue: 1 },
      { id: "r3", label: "FLAT ₹200 OFF", description: "Save ₹200 on orders above ₹999!", color: "#0EA5E9", weight: 20, couponPrefix: "SAVE200", rewardType: "FLAT_OFF", rewardValue: 200, minBillAmount: 999 },
      { id: "r4", label: "15% VIP OFF", description: "VIP discount valid across all services!", color: "#10B981", weight: 12, couponPrefix: "VIP15", rewardType: "PERCENT_OFF", rewardValue: 15 },
      { id: "r5", label: "FREE DELIVERY", description: "Zero delivery charges on your next order!", color: "#F59E0B", weight: 18, couponPrefix: "FREEDEL", rewardType: "COUPON", rewardValue: 0 },
      { id: "r6", label: "NEXT TIME LUCK", description: "Thanks for playing — special offers coming soon!", color: "#64748B", weight: 5, couponPrefix: "LUCK", isNoPrize: true, rewardType: "NO_WIN", rewardValue: 0 },
    ],
  },
  {
    id: "cafe",
    label: "Cafe & Food",
    tagline: "Free dessert, drinks & combo offers",
    headline: "Spin for a Tasty Treat!",
    subtitle: "Tell us your birthday & anniversary for surprise treats, then spin the wheel!",
    buttonLabel: "TRY LUCK",
    termsText: "Valid for dine-in & takeaway orders.\nShow WhatsApp coupon while ordering.",
    slices: [
      { id: "c1", label: "FREE COFFEE", description: "One complimentary regular coffee!", color: "#F59E0B", weight: 20, couponPrefix: "BREW", rewardType: "FREE_ITEM", rewardValue: 1 },
      { id: "c2", label: "FREE DESSERT", description: "Free dessert on bill above ₹499!", color: "#EC4899", weight: 15, couponPrefix: "SWEET", rewardType: "FREE_ITEM", rewardValue: 1, minBillAmount: 499 },
      { id: "c3", label: "15% OFF BILL", description: "Flat 15% off your total bill!", color: "#10B981", weight: 25, couponPrefix: "YUM15", rewardType: "PERCENT_OFF", rewardValue: 15 },
      { id: "c4", label: "BUY 1 GET 1", description: "BOGO on selected drinks!", color: "#7C3AED", weight: 12, couponPrefix: "BOGO", rewardType: "COUPON", rewardValue: 0 },
      { id: "c5", label: "₹100 OFF", description: "₹100 off your next order above ₹399!", color: "#0EA5E9", weight: 23, couponPrefix: "CAFE100", rewardType: "FLAT_OFF", rewardValue: 100, minBillAmount: 399 },
      { id: "c6", label: "BETTER LUCK", description: "Thanks for visiting — come back soon!", color: "#64748B", weight: 5, couponPrefix: "LUCK", isNoPrize: true, rewardType: "NO_WIN", rewardValue: 0 },
    ],
  },
  {
    id: "festive",
    label: "Festive Event",
    tagline: "Big celebration prizes & cashback",
    headline: "Festive Spin & Win!",
    subtitle: "Celebrate with us — spin the festive wheel for instant WhatsApp vouchers!",
    buttonLabel: "SPIN!",
    termsText: "Limited festive stock.\nShow coupon code at checkout before expiry.",
    slices: [
      { id: "f1", label: "₹500 VOUCHER", description: "Festive ₹500 voucher on ₹2499+!", color: "#EC4899", weight: 10, couponPrefix: "FEST500", stockLimit: 25, rewardType: "FLAT_OFF", rewardValue: 500, minBillAmount: 2499 },
      { id: "f2", label: "20% OFF", description: "Flat 20% festive celebration discount!", color: "#7C3AED", weight: 20, couponPrefix: "FEST20", rewardType: "PERCENT_OFF", rewardValue: 20 },
      { id: "f3", label: "FREE GIFT BOX", description: "Special festive gift box with purchase!", color: "#F59E0B", weight: 12, couponPrefix: "GIFTBOX", stockLimit: 30, rewardType: "FREE_ITEM", rewardValue: 1 },
      { id: "f4", label: "10% CASHBACK", description: "10% instant cashback on next visit!", color: "#10B981", weight: 28, couponPrefix: "BACK10", rewardType: "CASHBACK", rewardValue: 10 },
      { id: "f5", label: "₹150 OFF", description: "Save ₹150 instantly at billing!", color: "#0EA5E9", weight: 25, couponPrefix: "FEST150", rewardType: "FLAT_OFF", rewardValue: 150 },
      { id: "f6", label: "FREE SHIPPING", description: "Complimentary delivery anywhere!", color: "#6366F1", weight: 5, couponPrefix: "SHIPFREE", rewardType: "COUPON", rewardValue: 0 },
    ],
  },
  {
    id: "lead",
    label: "Lead Magnet",
    tagline: "High-converting consultation & bonuses",
    headline: "Unlock Your Bonus Perk!",
    subtitle: "Fill your details once and win an instant bonus delivered right on WhatsApp.",
    buttonLabel: "CLAIM NOW",
    termsText: "Bonus applies to new bookings only.\nRedeem within validity window.",
    slices: [
      { id: "l1", label: "FREE AUDIT", description: "1-on-1 complimentary expert review!", color: "#7C3AED", weight: 25, couponPrefix: "AUDIT", rewardType: "FREE_ITEM", rewardValue: 1 },
      { id: "l2", label: "25% OFF TRIAL", description: "25% off your first month/session!", color: "#10B981", weight: 22, couponPrefix: "TRY25", rewardType: "PERCENT_OFF", rewardValue: 25 },
      { id: "l3", label: "FREE E-GUIDE", description: "Exclusive starter playbook & templates!", color: "#0EA5E9", weight: 28, couponPrefix: "GUIDE", rewardType: "FREE_ITEM", rewardValue: 1 },
      { id: "l4", label: "VIP UPGRADE", description: "Free upgrade to priority tier!", color: "#EC4899", weight: 10, couponPrefix: "VIPUP", stockLimit: 15, rewardType: "COUPON", rewardValue: 0 },
      { id: "l5", label: "₹300 CREDIT", description: "Instant credit toward any plan!", color: "#F59E0B", weight: 15, couponPrefix: "CR300", rewardType: "FLAT_OFF", rewardValue: 300 },
    ],
  },
  {
    id: "jelly",
    label: "Jelly Pop Rush",
    tagline: "Tap bouncing 3D jellies to win!",
    gameType: "JELLY_POP",
    jellyGoalScore: 12,
    jellyDurationSec: 15,
    headline: "Pop the Jellies & Win!",
    subtitle: "Squish & pop glossy jellies in 15 seconds to unlock an instant reward coupon on WhatsApp!",
    buttonLabel: "PLAY NOW",
    termsText: "One game per visit.\nGolden Star Jellies give +3 bonus points!",
    slices: [
      { id: "j1", label: "15% OFF", description: "Sweet 15% off your next order!", color: "#EC4899", weight: 28, couponPrefix: "JELLY15", rewardType: "PERCENT_OFF", rewardValue: 15 },
      { id: "j2", label: "FREE TREAT", description: "Claim a surprise candy/treat on us!", color: "#7C3AED", weight: 18, couponPrefix: "TREAT", rewardType: "FREE_ITEM", rewardValue: 1 },
      { id: "j3", label: "FLAT ₹150 OFF", description: "Instant ₹150 off bills above ₹699!", color: "#0EA5E9", weight: 22, couponPrefix: "POP150", rewardType: "FLAT_OFF", rewardValue: 150, minBillAmount: 699 },
      { id: "j4", label: "20% VIP PASS", description: "Top-tier Jelly Champion discount!", color: "#10B981", weight: 12, couponPrefix: "VIP20", rewardType: "PERCENT_OFF", rewardValue: 20 },
      { id: "j5", label: "FREE DELIVERY", description: "Zero delivery charges on next order!", color: "#F59E0B", weight: 20, couponPrefix: "JELLYDL", rewardType: "COUPON", rewardValue: 0 },
    ],
  },
];

export const DEFAULT_WHEEL_SLICES: SpinSlice[] = [
  {
    id: "s1",
    label: "10% OFF",
    description: "Enjoy 10% off your next purchase!",
    color: "#7C3AED",
    weight: 30,
    couponPrefix: "WIN10",
    rewardType: "PERCENT_OFF",
    rewardValue: 10,
  },
  {
    id: "s2",
    label: "FREE GIFT",
    description: "Claim a surprise gift on your visit!",
    color: "#EC4899",
    weight: 15,
    couponPrefix: "GIFT",
    rewardType: "FREE_ITEM",
    rewardValue: 1,
  },
  {
    id: "s3",
    label: "FLAT ₹200 OFF",
    description: "Save ₹200 on orders above ₹999!",
    color: "#0EA5E9",
    weight: 20,
    couponPrefix: "SAVE200",
    rewardType: "FLAT_OFF",
    rewardValue: 200,
    minBillAmount: 999,
  },
  {
    id: "s4",
    label: "15% VIP OFF",
    description: "VIP discount valid across all services!",
    color: "#10B981",
    weight: 12,
    couponPrefix: "VIP15",
    rewardType: "PERCENT_OFF",
    rewardValue: 15,
  },
  {
    id: "s5",
    label: "FREE DELIVERY",
    description: "Zero delivery charges on your next order!",
    color: "#F59E0B",
    weight: 18,
    couponPrefix: "FREEDEL",
    rewardType: "COUPON",
    rewardValue: 0,
  },
  {
    id: "s6",
    label: "NEXT TIME LUCK",
    description: "Thanks for playing — special offers coming soon!",
    color: "#64748B",
    weight: 5,
    couponPrefix: "LUCK",
    isNoPrize: true,
    rewardType: "NO_WIN",
    rewardValue: 0,
  },
];

export function sanitizeHexColor(raw: string | null | undefined, fallback: string): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

/** Allows http/https URLs or small raster data URLs (PNG/JPEG/WEBP/GIF). Blocks SVG/JS. */
export function sanitizeLogoUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed.length <= 220_000 ? trimmed : null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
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
  if (Array.isArray(family.members) && family.members.length > 0) {
    for (const m of family.members) {
      const mName = m.name?.trim();
      if (!mName) continue;
      const dateBit = m.occasionDate?.trim() ? ` (${m.occasionDate.trim()})` : "";
      parts.push(`${m.relation}: ${mName}${dateBit}`);
    }
  }
  if (family.note?.trim()) parts.push(family.note.trim());
  return parts.join(" · ");
}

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

export function getUpcomingSpecialDates(
  entries: Array<
    Pick<
      SpinEntryRecord,
      "entryId" | "name" | "phone" | "birthday" | "anniversary" | "familyDetails"
    >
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
  config: Pick<
    SpinCampaignConfig,
    "isActive" | "isDraft" | "startsAt" | "endsAt" | "maxTotalSpins"
  >,
  totalSpins: number,
  nowMs = Date.now()
): {
  available: boolean;
  status: "LIVE" | "DRAFT" | "PAUSED" | "SCHEDULED" | "ENDED" | "LIMIT_REACHED";
  message: string | null;
} {
  if (config.isDraft) {
    return {
      available: false,
      status: "DRAFT",
      message: "This game is saved as a draft. Publish it to start accepting plays.",
    };
  }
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

export function slugifySpinSlug(input: string): string {
  return String(input || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function encodeSpinConfig(config: SpinCampaignConfig): string {
  return `v1:${JSON.stringify(config)}`;
}

export function getTopRewardLabel(slices: SpinSlice[]): string {
  const winning = slices.filter((s) => !s.isNoPrize);
  if (winning.length === 0) return "—";
  const ranked = [...winning].sort((a, b) => (b.rewardValue ?? 0) - (a.rewardValue ?? 0));
  return ranked[0]?.label || winning[0]?.label || "—";
}

export function decodeSpinConfig(
  raw: string | null | undefined,
  fallbackSlug = "spin-and-win"
): SpinCampaignConfig {
  const defaults: SpinCampaignConfig = {
    slug: fallbackSlug,
    isActive: true,
    isDraft: false,
    gameType: "SPIN_WHEEL",
    jellyGoalScore: 12,
    jellyDurationSec: 15,
    businessName: "Cielora AI",
    headline: "Spin & Win Exciting Rewards!",
    subtitle: "Enter your details below and spin the jelly wheel to unlock your instant coupon.",
    promotionHeadline: "Surprise Bonus Unlocked — Spin Away!",
    buttonLabel: "SPIN NOW",
    objective: "REPEAT_VISITS",
    triggerMode: "AFTER_BILL",
    boosterRule: "ALWAYS_ON",
    boosterMinBill: null,
    orderTypes: ["DELIVERY", "TAKE_AWAY", "DINE_IN"],
    outcomeStyle: "MIXED",
    primaryColor: "#e43f84",
    secondaryColor: "#ff7f50",
    textColor: "#ffffff",
    logoUrl: null,
    customerAssignment: "ALL",
    assignedCustomers: "",
    redeemMode: "NEXT_VISIT",
    topPrizeThreshold: 0,
    maxWinsPerDay: 0,
    maxClaimsPerCustomer: 0,
    billRules: DEFAULT_BILL_RULES.map((r) => ({ ...r })),
    bonusSpins: DEFAULT_BONUS_SPINS.map((b) => ({ ...b })),
    spinsPerBillLimit: 1,
    spinsPerDayLimit: 1,
    spinsPerCustomerLimit: 1,
    allowedOutlets: "",
    allowedCustomerTags: "",
    firstTimeOnly: false,
    repeatOnly: false,
    blockPromoStacking: true,
    expiryUnit: "DAYS",
    remindBefore: 2,
    reminderUnit: "DAYS",
    channelTemplates: { ...DEFAULT_CHANNEL_TEMPLATES },
    channelToggles: { ...DEFAULT_CHANNEL_TOGGLES },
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
    const validOrderTypes = Array.isArray(parsed.orderTypes)
      ? parsed.orderTypes.filter(
          (o): o is GamificationOrderType =>
            o === "DELIVERY" || o === "TAKE_AWAY" || o === "DINE_IN"
        )
      : defaults.orderTypes!;
    const validBillRules =
      Array.isArray(parsed.billRules) && parsed.billRules.length > 0
        ? parsed.billRules.slice(0, 10).map((r, i) => ({
            id: typeof r.id === "string" && r.id ? r.id : `tier-${i + 1}`,
            minBill: typeof r.minBill === "number" && Number.isFinite(r.minBill) ? Math.max(0, r.minBill) : 0,
            maxBill:
              typeof r.maxBill === "number" && Number.isFinite(r.maxBill) && r.maxBill >= 0
                ? r.maxBill
                : null,
            spinsAwarded:
              typeof r.spinsAwarded === "number" && Number.isFinite(r.spinsAwarded)
                ? Math.max(1, Math.min(20, Math.floor(r.spinsAwarded)))
                : 1,
          }))
        : defaults.billRules!;
    const bonusMap = new Map(
      (Array.isArray(parsed.bonusSpins) ? parsed.bonusSpins : []).map((b) => [b.key, b])
    );
    const validBonusSpins = DEFAULT_BONUS_SPINS.map((def) => {
      const found = bonusMap.get(def.key);
      return found
        ? {
            ...def,
            enabled: found.enabled === true,
            bonusSpins:
              typeof found.bonusSpins === "number" && Number.isFinite(found.bonusSpins)
                ? Math.max(1, Math.min(10, Math.floor(found.bonusSpins)))
                : def.bonusSpins,
          }
        : { ...def };
    });

    return {
      slug: typeof parsed.slug === "string" && parsed.slug ? parsed.slug : fallbackSlug,
      isActive: parsed.isActive !== false,
      isDraft: parsed.isDraft === true,
      gameType: parsed.gameType === "JELLY_POP" ? "JELLY_POP" : "SPIN_WHEEL",
      jellyGoalScore:
        typeof parsed.jellyGoalScore === "number" && Number.isFinite(parsed.jellyGoalScore)
          ? Math.max(3, Math.min(100, Math.floor(parsed.jellyGoalScore)))
          : 12,
      jellyDurationSec:
        typeof parsed.jellyDurationSec === "number" && Number.isFinite(parsed.jellyDurationSec)
          ? Math.max(8, Math.min(45, Math.floor(parsed.jellyDurationSec)))
          : 15,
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
      promotionHeadline:
        typeof parsed.promotionHeadline === "string" && parsed.promotionHeadline.trim()
          ? parsed.promotionHeadline.trim().slice(0, 120)
          : defaults.promotionHeadline,
      buttonLabel:
        typeof parsed.buttonLabel === "string" && parsed.buttonLabel.trim()
          ? parsed.buttonLabel.trim()
          : defaults.buttonLabel,
      objective:
        parsed.objective === "CAPTURE_DATA" ||
        parsed.objective === "REPEAT_VISITS" ||
        parsed.objective === "INCREASE_BILL" ||
        parsed.objective === "FESTIVE"
          ? parsed.objective
          : defaults.objective,
      triggerMode:
        parsed.triggerMode === "BEFORE_BILL" || parsed.triggerMode === "AFTER_BILL"
          ? parsed.triggerMode
          : defaults.triggerMode,
      boosterRule:
        parsed.boosterRule === "ALWAYS_ON" ||
        parsed.boosterRule === "MIN_BILL" ||
        parsed.boosterRule === "QR_ASSISTED" ||
        parsed.boosterRule === "CAMPAIGN_LINKED"
          ? parsed.boosterRule
          : defaults.boosterRule,
      boosterMinBill:
        typeof parsed.boosterMinBill === "number" && Number.isFinite(parsed.boosterMinBill)
          ? Math.max(0, parsed.boosterMinBill)
          : null,
      orderTypes: validOrderTypes.length > 0 ? validOrderTypes : defaults.orderTypes,
      outcomeStyle:
        parsed.outcomeStyle === "ALL_WIN" ||
        parsed.outcomeStyle === "MIXED" ||
        parsed.outcomeStyle === "GRAND_PRIZE"
          ? parsed.outcomeStyle
          : defaults.outcomeStyle,
      primaryColor: sanitizeHexColor(parsed.primaryColor, defaults.primaryColor!),
      secondaryColor: sanitizeHexColor(parsed.secondaryColor, defaults.secondaryColor!),
      textColor: sanitizeHexColor(parsed.textColor, defaults.textColor!),
      logoUrl: sanitizeLogoUrl(parsed.logoUrl),
      customerAssignment: parsed.customerAssignment === "SELECTED" ? "SELECTED" : "ALL",
      assignedCustomers:
        typeof parsed.assignedCustomers === "string"
          ? parsed.assignedCustomers.slice(0, 1000)
          : "",
      redeemMode: parsed.redeemMode === "SAME_VISIT" ? "SAME_VISIT" : "NEXT_VISIT",
      topPrizeThreshold:
        typeof parsed.topPrizeThreshold === "number" && Number.isFinite(parsed.topPrizeThreshold)
          ? Math.max(0, parsed.topPrizeThreshold)
          : 0,
      maxWinsPerDay:
        typeof parsed.maxWinsPerDay === "number" && Number.isFinite(parsed.maxWinsPerDay)
          ? Math.max(0, Math.floor(parsed.maxWinsPerDay))
          : 0,
      maxClaimsPerCustomer:
        typeof parsed.maxClaimsPerCustomer === "number" &&
        Number.isFinite(parsed.maxClaimsPerCustomer)
          ? Math.max(0, Math.floor(parsed.maxClaimsPerCustomer))
          : 0,
      billRules: validBillRules,
      bonusSpins: validBonusSpins,
      spinsPerBillLimit:
        typeof parsed.spinsPerBillLimit === "number" && Number.isFinite(parsed.spinsPerBillLimit)
          ? Math.max(1, Math.min(20, Math.floor(parsed.spinsPerBillLimit)))
          : 1,
      spinsPerDayLimit:
        typeof parsed.spinsPerDayLimit === "number" && Number.isFinite(parsed.spinsPerDayLimit)
          ? Math.max(0, Math.min(1000, Math.floor(parsed.spinsPerDayLimit)))
          : 1,
      spinsPerCustomerLimit:
        typeof parsed.spinsPerCustomerLimit === "number" &&
        Number.isFinite(parsed.spinsPerCustomerLimit)
          ? Math.max(0, Math.min(1000, Math.floor(parsed.spinsPerCustomerLimit)))
          : 1,
      allowedOutlets:
        typeof parsed.allowedOutlets === "string" ? parsed.allowedOutlets.slice(0, 240) : "",
      allowedCustomerTags:
        typeof parsed.allowedCustomerTags === "string"
          ? parsed.allowedCustomerTags.slice(0, 240)
          : "",
      firstTimeOnly: parsed.firstTimeOnly === true,
      repeatOnly: parsed.repeatOnly === true,
      blockPromoStacking: parsed.blockPromoStacking !== false,
      expiryUnit: parsed.expiryUnit === "HOURS" ? "HOURS" : "DAYS",
      remindBefore:
        typeof parsed.remindBefore === "number" && Number.isFinite(parsed.remindBefore)
          ? Math.max(0, Math.min(90, Math.floor(parsed.remindBefore)))
          : 2,
      reminderUnit: parsed.reminderUnit === "HOURS" ? "HOURS" : "DAYS",
      channelTemplates: {
        earned:
          typeof parsed.channelTemplates?.earned === "string" &&
          parsed.channelTemplates.earned.trim()
            ? parsed.channelTemplates.earned
            : typeof parsed.rewardMessageTemplate === "string" &&
                parsed.rewardMessageTemplate.trim()
              ? parsed.rewardMessageTemplate
              : DEFAULT_CHANNEL_TEMPLATES.earned,
        redemption:
          typeof parsed.channelTemplates?.redemption === "string" &&
          parsed.channelTemplates.redemption.trim()
            ? parsed.channelTemplates.redemption
            : DEFAULT_CHANNEL_TEMPLATES.redemption,
        reminder:
          typeof parsed.channelTemplates?.reminder === "string" &&
          parsed.channelTemplates.reminder.trim()
            ? parsed.channelTemplates.reminder
            : DEFAULT_CHANNEL_TEMPLATES.reminder,
        expiry:
          typeof parsed.channelTemplates?.expiry === "string" &&
          parsed.channelTemplates.expiry.trim()
            ? parsed.channelTemplates.expiry
            : DEFAULT_CHANNEL_TEMPLATES.expiry,
      },
      channelToggles: {
        whatsappUtility:
          parsed.channelToggles?.whatsappUtility !== undefined
            ? parsed.channelToggles.whatsappUtility !== false
            : true,
        smsUtility: parsed.channelToggles?.smsUtility === true,
        email: parsed.channelToggles?.email === true,
      },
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
      termsText: typeof parsed.termsText === "string" ? parsed.termsText.trim().slice(0, 800) : "",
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
        requireName: pf ? pf.requireName !== false : true,
        requirePhone: pf ? pf.requirePhone !== false : true,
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
    .replace(/\{\{\s*(first_?name|customer_name)\s*\}\}/gi, firstName)
    .replace(/\{\{\s*name\s*\}\}/gi, safeName)
    .replace(/\{\{\s*(reward|reward_name)\s*\}\}/gi, vars.reward)
    .replace(/\{\{\s*coupon\s*\}\}/gi, vars.coupon)
    .replace(/\{\{\s*(business|store_name)\s*\}\}/gi, vars.business)
    .replace(/\{\{\s*validity\s*\}\}/gi, String(vars.validity))
    .replace(/\{\{\s*birthday\s*\}\}/gi, vars.birthday || "")
    .replace(/\{\{\s*anniversary\s*\}\}/gi, vars.anniversary || "")
    .trim();
}
