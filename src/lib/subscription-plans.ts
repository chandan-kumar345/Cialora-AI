export const PLAN_TIERS = ["STARTER", "PRO", "ENTERPRISE"] as const;
export type PlanTier = (typeof PLAN_TIERS)[number];

export const BILLING_CYCLES = ["MONTHLY", "YEARLY"] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

export const SUBSCRIPTION_CURRENCIES = ["INR", "USD"] as const;
export type SubscriptionCurrency = (typeof SUBSCRIPTION_CURRENCIES)[number];

export const SUBSCRIPTION_STATUSES = [
  "ACTIVE",
  "TRIALING",
  "PAST_DUE",
  "CANCELED",
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export type QuotaKey =
  | "campaignsPerMonth"
  | "leadsMax"
  | "socialPostsPerMonth"
  | "broadcastsPerMonth"
  | "gamificationGamesMax"
  | "loyaltyProgramsMax"
  | "automationWorkflowsMax"
  | "whatsappQrDevicesMax";

export type FeatureKey =
  | "aiCopywriter"
  | "aiAutoReply"
  | "whatsappCloudApi"
  | "metaAdsSync"
  | "customWebhooks"
  | "jsonExport"
  | "prioritySupport";

export interface PlanDefinition {
  tier: PlanTier;
  order: number;
  name: string;
  tagline: string;
  badge: string | null;
  jellyTone: "violet" | "rose" | "mint";
  pricingMinor: Record<
    SubscriptionCurrency,
    { MONTHLY: number; YEARLY: number }
  >;
  trialDays: number;
  limits: Record<QuotaKey, number | null>;
  auditRetentionDays: number;
  features: Record<FeatureKey, boolean>;
  highlights: string[];
}

export const YEARLY_DISCOUNT_PERCENT = 20;
export const PRO_TRIAL_DAYS = 14;
export const INR_GST_PERCENT = 18;

export const PLAN_CATALOG: Record<PlanTier, PlanDefinition> = {
  STARTER: {
    tier: "STARTER",
    order: 0,
    name: "Starter",
    tagline: "Launch your isolated marketing workspace with essentials.",
    badge: "Free Forever",
    jellyTone: "violet",
    pricingMinor: {
      INR: { MONTHLY: 0, YEARLY: 0 },
      USD: { MONTHLY: 0, YEARLY: 0 },
    },
    trialDays: 0,
    limits: {
      campaignsPerMonth: 5,
      leadsMax: 250,
      socialPostsPerMonth: 15,
      broadcastsPerMonth: 3,
      gamificationGamesMax: 1,
      loyaltyProgramsMax: 1,
      automationWorkflowsMax: 2,
      whatsappQrDevicesMax: 1,
    },
    auditRetentionDays: 30,
    features: {
      aiCopywriter: false,
      aiAutoReply: false,
      whatsappCloudApi: false,
      metaAdsSync: false,
      customWebhooks: false,
      jsonExport: false,
      prioritySupport: false,
    },
    highlights: [
      "5 campaigns & 3 bulk broadcasts / month",
      "Up to 250 CRM leads & 15 social posts / mo",
      "1 Spin & Win game + 1 Loyalty cashback program",
      "2 automation workflows & 1 WhatsApp QR device",
      "Reports dashboard with CSV export (30d audit)",
    ],
  },
  PRO: {
    tier: "PRO",
    order: 1,
    name: "Pro",
    tagline: "AI automation, Meta Ads sync, and higher omnichannel limits.",
    badge: "Most Popular",
    jellyTone: "rose",
    pricingMinor: {
      INR: { MONTHLY: 199900, YEARLY: 1919000 }, // ₹1,999/mo · ₹19,190/yr (~20% off)
      USD: { MONTHLY: 4900, YEARLY: 47000 }, // $49/mo · $470/yr (~20% off)
    },
    trialDays: PRO_TRIAL_DAYS,
    limits: {
      campaignsPerMonth: 50,
      leadsMax: 5000,
      socialPostsPerMonth: 150,
      broadcastsPerMonth: 50,
      gamificationGamesMax: 10,
      loyaltyProgramsMax: 5,
      automationWorkflowsMax: 25,
      whatsappQrDevicesMax: 3,
    },
    auditRetentionDays: 180,
    features: {
      aiCopywriter: true,
      aiAutoReply: true,
      whatsappCloudApi: true,
      metaAdsSync: true,
      customWebhooks: false,
      jsonExport: true,
      prioritySupport: false,
    },
    highlights: [
      "50 campaigns & 50 bulk broadcasts / month",
      "5,000 CRM leads & 150 social posts / mo",
      "AI Message, Email & Ad Copywriter + Auto-Reply",
      "WhatsApp Cloud API templates & Meta Ads sync",
      "10 games, 5 loyalty programs, 3 QR devices",
      "CSV + JSON + Print reports (180d audit)",
    ],
  },
  ENTERPRISE: {
    tier: "ENTERPRISE",
    order: 2,
    name: "Enterprise",
    tagline: "Unlimited scale, encrypted webhooks, and extended compliance.",
    badge: "Full Scale",
    jellyTone: "mint",
    pricingMinor: {
      INR: { MONTHLY: 799900, YEARLY: 7679000 }, // ₹7,999/mo · ₹76,790/yr (~20% off)
      USD: { MONTHLY: 19900, YEARLY: 191000 }, // $199/mo · $1,910/yr (~20% off)
    },
    trialDays: 0,
    limits: {
      campaignsPerMonth: null,
      leadsMax: null,
      socialPostsPerMonth: null,
      broadcastsPerMonth: null,
      gamificationGamesMax: null,
      loyaltyProgramsMax: null,
      automationWorkflowsMax: null,
      whatsappQrDevicesMax: 10,
    },
    auditRetentionDays: 365,
    features: {
      aiCopywriter: true,
      aiAutoReply: true,
      whatsappCloudApi: true,
      metaAdsSync: true,
      customWebhooks: true,
      jsonExport: true,
      prioritySupport: true,
    },
    highlights: [
      "Unlimited campaigns, leads, social & broadcasts",
      "Unlimited gamification games, loyalty & flows",
      "Up to 10 linked WhatsApp QR devices",
      "Custom encrypted Webhooks & full API exports",
      "365-day audit log retention & priority support",
    ],
  },
};

export const QUOTA_LABELS: Record<QuotaKey, { label: string; period: string }> = {
  campaignsPerMonth: { label: "Campaigns", period: "this month" },
  leadsMax: { label: "CRM Leads", period: "total" },
  socialPostsPerMonth: { label: "Social Posts", period: "this month" },
  broadcastsPerMonth: { label: "Bulk Broadcasts", period: "this month" },
  gamificationGamesMax: { label: "Gamification Games", period: "total" },
  loyaltyProgramsMax: { label: "Loyalty Programs", period: "total" },
  automationWorkflowsMax: { label: "Automation Flows", period: "total" },
  whatsappQrDevicesMax: { label: "WhatsApp QR Devices", period: "connected" },
};

export const FEATURE_MATRIX: Array<{
  key: FeatureKey;
  label: string;
  description: string;
}> = [
  {
    key: "aiCopywriter",
    label: "AI Copywriter (Message, Email & Ads)",
    description: "Gemini-powered multi-variant drafts & 8 polish styles.",
  },
  {
    key: "aiAutoReply",
    label: "AI Auto-Reply Engine",
    description: "FAQ rules, confidence review queue, and automated WhatsApp replies.",
  },
  {
    key: "whatsappCloudApi",
    label: "WhatsApp Cloud API & Templates",
    description: "Submit Meta templates and dispatch large official broadcasts.",
  },
  {
    key: "metaAdsSync",
    label: "Meta Ads Sync & Prepaid Wallet",
    description: "Sync ROAS/CTR/conversions and manage prepaid ad spend.",
  },
  {
    key: "jsonExport",
    label: "Full JSON & Executive Exports",
    description: "Export machine-readable workspace JSON alongside CSV/PDF.",
  },
  {
    key: "customWebhooks",
    label: "Custom Encrypted Webhooks",
    description: "Stream signed campaign and CRM events to external systems.",
  },
  {
    key: "prioritySupport",
    label: "Dedicated Priority Support",
    description: "Direct onboarding & faster issue resolution SLA.",
  },
];

const DEFAULT_PROMO_PERCENT: Record<string, number> = {
  LAUNCH20: 20,
  CIELORA10: 10,
};

export function normalizePlanTier(raw: string | null | undefined): PlanTier {
  const upper = String(raw || "").trim().toUpperCase();
  if (upper === "PRO") return "PRO";
  if (upper === "ENTERPRISE") return "ENTERPRISE";
  return "STARTER";
}

export function normalizeBillingCycle(raw: string | null | undefined): BillingCycle {
  return String(raw || "").trim().toUpperCase() === "YEARLY" ? "YEARLY" : "MONTHLY";
}

export function normalizeSubscriptionCurrency(
  raw: string | null | undefined
): SubscriptionCurrency {
  return String(raw || "").trim().toUpperCase() === "USD" ? "USD" : "INR";
}

export function getPlanDefinition(tier: string | null | undefined): PlanDefinition {
  return PLAN_CATALOG[normalizePlanTier(tier)];
}

export function getPlanPriceMinor(
  tier: PlanTier,
  cycle: BillingCycle,
  currency: SubscriptionCurrency
): number {
  return PLAN_CATALOG[tier].pricingMinor[currency][cycle];
}

export function getPromoDiscountPercent(rawCode: string | null | undefined): {
  code: string | null;
  percent: number;
} {
  if (!rawCode) return { code: null, percent: 0 };
  const code = rawCode.trim().toUpperCase();
  if (!code) return { code: null, percent: 0 };

  // Support optional env override JSON: {"SPRING25": 25}
  const envJson = typeof process !== "undefined" ? process.env?.SUBSCRIPTION_PROMO_CODES_JSON : undefined;
  if (envJson) {
    try {
      const parsed = JSON.parse(envJson) as Record<string, unknown>;
      const val = Number(parsed[code]);
      if (Number.isFinite(val) && val > 0 && val <= 90) {
        return { code, percent: Math.round(val) };
      }
    } catch {
      // Ignore invalid env JSON and fall back to built-in map
    }
  }

  const pct = DEFAULT_PROMO_PERCENT[code] ?? 0;
  return pct > 0 ? { code, percent: pct } : { code: null, percent: 0 };
}

export interface SubscriptionQuote {
  planTier: PlanTier;
  billingCycle: BillingCycle;
  currency: SubscriptionCurrency;
  subtotalMinor: number;
  discountMinor: number;
  taxPercent: number;
  taxMinor: number;
  totalMinor: number;
  promoCode: string | null;
  promoPercent: number;
  promoApplied: boolean;
  periodDays: number;
}

export function computeSubscriptionQuote(input: {
  planTier: PlanTier;
  billingCycle: BillingCycle;
  currency: SubscriptionCurrency;
  promoCode?: string | null;
}): SubscriptionQuote {
  const subtotalMinor = getPlanPriceMinor(
    input.planTier,
    input.billingCycle,
    input.currency
  );
  const promo =
    subtotalMinor > 0 ? getPromoDiscountPercent(input.promoCode) : { code: null, percent: 0 };
  const discountMinor =
    promo.percent > 0 ? Math.round((subtotalMinor * promo.percent) / 100) : 0;
  const taxableMinor = Math.max(0, subtotalMinor - discountMinor);
  const taxPercent = input.currency === "INR" && taxableMinor > 0 ? INR_GST_PERCENT : 0;
  const taxMinor =
    taxPercent > 0 ? Math.round((taxableMinor * taxPercent) / 100) : 0;
  const totalMinor = taxableMinor + taxMinor;

  return {
    planTier: input.planTier,
    billingCycle: input.billingCycle,
    currency: input.currency,
    subtotalMinor,
    discountMinor,
    taxPercent,
    taxMinor,
    totalMinor,
    promoCode: promo.code,
    promoPercent: promo.percent,
    promoApplied: Boolean(promo.code && discountMinor > 0),
    periodDays: input.billingCycle === "YEARLY" ? 365 : 30,
  };
}
