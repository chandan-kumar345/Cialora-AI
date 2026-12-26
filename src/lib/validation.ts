import { z } from "zod";
import {
  GLOBAL_CURRENCIES,
  isValidLocale,
  isValidTimezone,
} from "@/lib/format";
import { isSafeHttpUrl } from "@/lib/security";

const allowedCurrencyCodes = new Set(GLOBAL_CURRENCIES.map((c) => c.code));

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Please enter a valid email address.")
  .max(254, "Email is too long.");

export const strongPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(128, "Password must be at most 128 characters.")
  .regex(/[A-Z]/, "Password must include at least one uppercase letter.")
  .regex(/[a-z]/, "Password must include at least one lowercase letter.")
  .regex(/[0-9]/, "Password must include at least one number.")
  .regex(/[^A-Za-z0-9]/, "Password must include at least one special character.");

export const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((val) => allowedCurrencyCodes.has(val), {
    message: "Unsupported currency code.",
  });

export const localeSchema = z
  .string()
  .trim()
  .min(2)
  .max(20)
  .refine(isValidLocale, { message: "Invalid BCP-47 locale." });

export const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isValidTimezone, { message: "Invalid IANA timezone." });

export const optionalSafeUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .refine((val) => val === "" || isSafeHttpUrl(val), {
    message: "URL must start with http:// or https://",
  })
  .optional()
  .transform((v) => (v === "" ? undefined : v));

export const optionalPhoneE164Schema = z
  .string()
  .trim()
  .max(20)
  .refine((val) => val === "" || /^\+[1-9]\d{6,14}$/.test(val), {
    message: "Phone must use global E.164 format (e.g. +14155552671).",
  })
  .optional()
  .transform((v) => (v === "" ? undefined : v));

export const optionalLeadPhoneSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const compact = val.trim().replace(/[\s().-]/g, "");
    if (compact === "") return null;
    return compact;
  })
  .refine(
    (val) =>
      val === undefined ||
      val === null ||
      /^\+?[1-9]\d{6,14}$/.test(val),
    {
      message: "Enter a valid phone number (7–15 digits, optional + country code).",
    }
  );

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required.").max(100),
  workspaceName: z
    .string()
    .trim()
    .min(2, "Workspace name is required.")
    .max(100),
  email: emailSchema,
  password: strongPasswordSchema,
  country: z.string().trim().min(2).max(4).default("US"),
  currency: currencySchema.default("USD"),
  locale: localeSchema.default("en-US"),
  timezone: timezoneSchema.default("UTC"),
  rememberMe: z.boolean().optional().default(false),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required.").max(128),
  rememberMe: z.boolean().optional().default(false),
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(16, "Invalid reset token.").max(256),
  password: strongPasswordSchema,
});

export const CAMPAIGN_CHANNELS = [
  "WHATSAPP",
  "META_ADS",
  "GOOGLE_ADS",
  "EMAIL",
  "SMS",
  "INSTAGRAM",
  "FACEBOOK",
  "LINKEDIN",
] as const;

export const CAMPAIGN_TYPES = [
  "MARKETING",
  "UTILITY",
  "PROMOTIONAL",
  "TRANSACTIONAL",
  "AWARENESS",
] as const;

export const CAMPAIGN_STATUSES = [
  "DRAFT",
  "SCHEDULED",
  "ACTIVE",
  "PAUSED",
  "COMPLETED",
] as const;

export const CAMPAIGN_MEDIA_TYPES = ["NONE", "IMAGE", "VIDEO"] as const;

export const CAMPAIGN_ACTION_TYPES = [
  "VISIT_WEBSITE",
  "CALL_PHONE",
  "QUICK_REPLY",
] as const;

export const campaignMediaUrlSchema = z
  .string()
  .trim()
  .max(1_500_000, "Uploaded image exceeds maximum size.")
  .refine(
    (val) =>
      val === "" ||
      /^\/images\/[A-Za-z0-9._-]+$/.test(val) ||
      isSafeHttpUrl(val) ||
      /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val),
    {
      message:
        "Media must be an uploaded raster image (PNG, JPEG, WebP, GIF) or http(s) URL.",
    }
  )
  .optional()
  .nullable()
  .transform((v) => (!v ? undefined : v));

export const campaignActionSchema = z.object({
  type: z.enum(CAMPAIGN_ACTION_TYPES),
  label: z.string().trim().min(1, "Action button text is required.").max(40),
  url: z
    .string()
    .trim()
    .max(500)
    .refine(
      (val) =>
        val === "" ||
        isSafeHttpUrl(val) ||
        /^\+?[0-9\s()-]{5,20}$/.test(val),
      {
        message: "Action target must use https:// or a valid phone number.",
      }
    )
    .optional()
    .transform((v) => (!v ? undefined : v)),
});

export const campaignCreateSchema = z.object({
  name: z.string().trim().min(2, "Campaign name is required.").max(140),
  description: z.string().trim().max(2000).optional(),
  channel: z.enum(CAMPAIGN_CHANNELS),
  type: z.enum(CAMPAIGN_TYPES),
  status: z.enum(CAMPAIGN_STATUSES).optional().default("DRAFT"),
  mediaType: z.enum(CAMPAIGN_MEDIA_TYPES).optional().default("NONE"),
  mediaUrl: campaignMediaUrlSchema,
  footerText: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (!v ? undefined : v)),
  actions: z.array(campaignActionSchema).max(3).optional(),
  budgetCents: z.number().int().min(0).max(1_000_000_000_000).optional().default(0),
  scheduledAt: z.string().datetime().optional().nullable(),
});

export const campaignUpdateSchema = campaignCreateSchema.partial();

export const campaignEventSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format.")
    .optional(),
  sentCount: z.number().int().min(0).max(10_000_000).optional().default(0),
  deliveredCount: z.number().int().min(0).max(10_000_000).optional().default(0),
  clickCount: z.number().int().min(0).max(10_000_000).optional().default(0),
  leadCount: z.number().int().min(0).max(1_000_000).optional().default(0),
  revenueCents: z.number().int().min(0).max(1_000_000_000_000).optional().default(0),
  spendCents: z.number().int().min(0).max(1_000_000_000_000).optional().default(0),
  impressionsCount: z.number().int().min(0).max(100_000_000).optional().default(0),
});

export const campaignLaunchModeSchema = z.enum([
  "DRAFT",
  "SUBMIT_META",
  "SCHEDULE",
  "SEND_NOW",
]);

export const campaignLaunchSchema = z.object({
  campaignId: z.string().trim().min(1).max(64).optional().nullable(),
  mode: campaignLaunchModeSchema.default("DRAFT"),
  name: z.string().trim().min(2, "Campaign name is required.").max(140),
  channel: z.enum(CAMPAIGN_CHANNELS),
  type: z.enum(CAMPAIGN_TYPES),
  budgetCents: z.number().int().min(0).max(1_000_000_000_000).optional().default(0),
  description: z.string().trim().max(5000).optional().default(""),
  subject: z.string().trim().max(200).optional().nullable(),
  footerText: z
    .string()
    .trim()
    .max(120)
    .optional()
    .nullable()
    .transform((v) => (!v ? undefined : v)),
  mediaType: z.enum(CAMPAIGN_MEDIA_TYPES).optional().default("NONE"),
  mediaUrl: campaignMediaUrlSchema,
  actions: z.array(campaignActionSchema).max(3).optional().default([]),
  scheduledAt: z.string().datetime().optional().nullable(),
  // Optional legacy audience fields (no longer required during campaign creation)
  audienceFilter: z
    .enum([
      "ALL_LEADS",
      "NEW_LEADS",
      "CONTACTED_LEADS",
      "QUALIFIED_LEADS",
      "PROPOSAL_LEADS",
      "WON_LEADS",
      "TAG_FILTER",
      "SELECTED_LEADS",
      "CUSTOM_LIST",
    ])
    .optional()
    .default("ALL_LEADS"),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  leadIds: z.array(z.string().trim().min(1).max(64)).max(500).optional().default([]),
  customContactsText: z.string().max(120_000).optional().nullable(),
  skipDuplicates: z.boolean().optional().default(true),
  providerMode: z.enum(["AUTO", "CLOUD_API", "QR_DEVICE"]).optional().default("AUTO"),
  deviceSessionId: z.string().trim().max(80).optional().nullable(),
  messageCategory: z.enum(["MARKETING", "UTILITY"]).optional().default("MARKETING"),
  templateName: z
    .string()
    .trim()
    .max(120)
    .regex(/^[a-z0-9_]*$/i, "Template name can only contain letters, numbers, and underscores.")
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
  templateLanguage: z.string().trim().max(20).optional().nullable(),
  templateParams: z.array(z.string().max(400)).max(15).optional().default([]),
  templateHeaderHasImage: z.boolean().optional().default(false),
  delayMs: z.number().int().min(0).max(10_000).optional(),
  // Optional handoff links for non-messaging channels
  createLinkedSocialPost: z.boolean().optional().default(false),
  createLinkedAd: z.boolean().optional().default(false),
  // Rich Social Studio & Paid Ads configuration persisted when creating/updating campaigns
  socialConfig: z
    .object({
      postType: z.enum(["POST", "REEL", "CAROUSEL", "STORY"]).optional().default("POST"),
      mediaType: z.enum(["NONE", "IMAGE", "VIDEO"]).optional().default("NONE"),
      hashtags: z.array(z.string().trim().min(1).max(60)).max(30).optional().default([]),
      hashtagPlacement: z.enum(["CAPTION", "FIRST_COMMENT"]).optional().default("CAPTION"),
      firstComment: z.string().trim().max(2200).optional(),
      shareToFeed: z.boolean().optional().default(true),
      coverUrl: optionalSafeUrlSchema,
      altText: z.string().trim().max(500).optional(),
      locationName: z.string().trim().max(120).optional(),
      linkUrl: optionalSafeUrlSchema,
      collaborators: z.array(z.string().trim().min(1).max(40)).max(3).optional().default([]),
      carouselUrls: z
        .array(
          z.string().trim().max(1000).refine((val) => isSafeHttpUrl(val), {
            message: "Each carousel item must be an http(s) URL.",
          })
        )
        .max(10)
        .optional()
        .default([]),
    })
    .optional(),
  adConfig: z
    .object({
      billingMode: z.enum(["TRACK_ONLY", "OWN_ACCOUNT", "PREPAID_WALLET"]).optional().default("TRACK_ONLY"),
      objective: z
        .enum(["CONVERSIONS", "TRAFFIC", "LEAD_GENERATION", "BRAND_AWARENESS"])
        .optional(),
      dailyBudgetCents: z.number().int().min(0).max(1_000_000_000_000).optional(),
      lifetimeCapCents: z.number().int().min(0).max(1_000_000_000_000).optional().default(0),
      launchStatus: z.enum(["ACTIVE", "PAUSED"]).optional().default("ACTIVE"),
      placements: z.array(z.enum(["INSTAGRAM", "FACEBOOK"])).min(1).max(2).optional(),
      headline: z.string().trim().max(120).optional().nullable(),
      primaryText: z.string().trim().max(2000).optional().nullable(),
      destinationUrl: optionalSafeUrlSchema,
      callToAction: z
        .enum([
          "LEARN_MORE",
          "SHOP_NOW",
          "SIGN_UP",
          "CONTACT_US",
          "BOOK_NOW",
          "APPLY_NOW",
          "DOWNLOAD",
          "WHATSAPP_MESSAGE",
        ])
        .optional()
        .default("LEARN_MORE"),
      targeting: z
        .object({
          countries: z
            .array(z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/))
            .min(1)
            .max(25)
            .default(["US"]),
          ageMin: z.number().int().min(18).max(65).default(18),
          ageMax: z.number().int().min(18).max(65).default(65),
          googleCampaignFormat: z
            .enum(["SEARCH", "DISPLAY", "PERFORMANCE_MAX"])
            .optional(),
          keywords: z.string().trim().max(1000).optional(),
        })
        .optional(),
    })
    .optional(),
});

export const campaignSendSchema = z.object({
  channelMode: z.enum(["CLOUD_API", "QR_DEVICE"]).default("CLOUD_API"),
  deviceSessionId: z.string().trim().max(80).optional().nullable(),
  recipientSource: z.enum(["NUMBERS", "CRM", "GROUPS"]),
  // Used when recipientSource === "NUMBERS"
  numbersText: z.string().max(120_000).optional().nullable(),
  // Used when recipientSource === "CRM"
  crmMode: z.enum(["ALL", "SELECTED"]).optional().default("ALL"),
  leadIds: z.array(z.string().trim().min(1).max(64)).max(500).optional().default([]),
  // Used when recipientSource === "GROUPS"
  groupFilter: z
    .enum([
      "ALL_LEADS",
      "NEW_LEADS",
      "CONTACTED_LEADS",
      "QUALIFIED_LEADS",
      "PROPOSAL_LEADS",
      "WON_LEADS",
      "TAG_FILTER",
    ])
    .optional()
    .default("ALL_LEADS"),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  skipDuplicates: z.boolean().optional().default(true),
  // Optional template overrides
  templateParams: z.array(z.string().max(400)).max(15).optional().default([]),
  headerImageUrl: z.string().trim().max(1000).optional().nullable(),
  sendMode: z.enum(["SEND_NOW", "SCHEDULE"]).default("SEND_NOW"),
  scheduledAt: z.string().datetime().optional().nullable(),
  delayMs: z.number().int().min(0).max(10_000).optional(),
});

export const campaignLifecycleActionSchema = z.object({
  action: z.enum(["pause", "resume", "complete", "duplicate", "retry_failed"]),
});

export const CAMPAIGN_AI_TONES = [
  "FRIENDLY",
  "PROMOTIONAL",
  "URGENT",
  "PROFESSIONAL",
  "CASUAL",
  "LUXURY",
] as const;

export const CAMPAIGN_AI_LANGUAGES = ["ENGLISH", "HINGLISH", "HINDI"] as const;

export const CAMPAIGN_AI_REWRITE_MODES = [
  "FIX_GRAMMAR",
  "SHORTER",
  "PERSUASIVE",
  "FRIENDLY",
  "URGENT",
  "ADD_EMOJIS",
  "EXPAND",
  "PROFESSIONAL",
] as const;

export const campaignAiCopySchema = z.object({
  mode: z.enum(["GENERATE", "REWRITE"]).optional().default("GENERATE"),
  name: z.string().trim().max(140).optional().default(""),
  channel: z.enum(CAMPAIGN_CHANNELS),
  type: z.enum(CAMPAIGN_TYPES),
  prompt: z.string().trim().max(1000).optional().default(""),
  tone: z.enum(CAMPAIGN_AI_TONES).optional().default("FRIENDLY"),
  language: z.enum(CAMPAIGN_AI_LANGUAGES).optional().default("ENGLISH"),
  rewriteStyle: z.enum(CAMPAIGN_AI_REWRITE_MODES).optional(),
  currentSubject: z.string().trim().max(200).optional().default(""),
  currentText: z.string().trim().max(4000).optional().default(""),
});

export const SOCIAL_POST_TYPES = ["POST", "REEL", "CAROUSEL", "STORY"] as const;
export const SOCIAL_MEDIA_TYPES = ["NONE", "IMAGE", "VIDEO"] as const;

export const socialMetaOptionsSchema = z.object({
  hashtags: z.array(z.string().trim().min(1).max(60)).max(30).optional().default([]),
  hashtagPlacement: z.enum(["CAPTION", "FIRST_COMMENT"]).optional().default("CAPTION"),
  firstComment: z.string().trim().max(2200).optional(),
  shareToFeed: z.boolean().optional().default(true),
  coverUrl: optionalSafeUrlSchema,
  altText: z.string().trim().max(500).optional(),
  locationName: z.string().trim().max(120).optional(),
  locationId: z.string().trim().regex(/^\d{1,32}$/, "Meta Place ID must be numeric.").optional().or(z.literal("")).transform((v) => (v === "" ? undefined : v)),
  linkUrl: optionalSafeUrlSchema,
  collaborators: z.array(z.string().trim().min(1).max(40)).max(3).optional().default([]),
  audioName: z.string().trim().max(100).optional(),
  audioArtist: z.string().trim().max(100).optional(),
  audioUrl: optionalSafeUrlSchema,
  audioId: z
    .string()
    .trim()
    .regex(/^\d{1,64}$/, "Instagram Audio ID must be numeric.")
    .optional()
    .or(z.literal(""))
    .transform((v) => (v === "" ? undefined : v)),
  audioVolume: z.number().int().min(0).max(100).optional(),
  videoVolume: z.number().int().min(0).max(100).optional(),
  audioStartSec: z.number().int().min(0).max(600).optional(),
  carouselUrls: z
    .array(
      z.string().trim().max(1000).refine((val) => isSafeHttpUrl(val), {
        message: "Each carousel item must be an http(s) URL.",
      })
    )
    .max(10)
    .optional()
    .default([]),
  userTags: z.array(z.string().trim().min(1).max(40)).max(10).optional().default([]),
});

export const socialPostCreateSchema = z.object({
  campaignId: z.string().trim().min(1).max(64).optional().nullable(),
  platform: z.enum(["INSTAGRAM", "FACEBOOK", "LINKEDIN", "X", "YOUTUBE"]),
  platforms: z
    .array(z.enum(["INSTAGRAM", "FACEBOOK", "LINKEDIN", "X", "YOUTUBE"]))
    .min(1)
    .max(5)
    .optional(),
  postType: z.enum(SOCIAL_POST_TYPES).optional().default("POST"),
  mediaType: z.enum(SOCIAL_MEDIA_TYPES).optional().default("NONE"),
  title: z.string().trim().min(2).max(140),
  content: z.string().trim().min(2).max(5000),
  mediaUrl: optionalSafeUrlSchema,
  metaOptions: socialMetaOptionsSchema.optional().nullable(),
  status: z.enum(["DRAFT", "SCHEDULED", "PUBLISHED"]).optional().default("DRAFT"),
  scheduledAt: z.string().datetime().optional().nullable(),
});

export const socialPostUpdateSchema = socialPostCreateSchema.partial().extend({
  status: z
    .enum(["DRAFT", "SCHEDULED", "PROCESSING", "FAILED", "PUBLISHED"])
    .optional(),
  likesCount: z.number().int().min(0).max(100_000_000).optional(),
  commentsCount: z.number().int().min(0).max(100_000_000).optional(),
  sharesCount: z.number().int().min(0).max(100_000_000).optional(),
  reachCount: z.number().int().min(0).max(100_000_000).optional(),
});

export const AD_BILLING_MODES = [
  "TRACK_ONLY",
  "OWN_ACCOUNT",
  "PREPAID_WALLET",
] as const;

export const AD_CALL_TO_ACTIONS = [
  "LEARN_MORE",
  "SHOP_NOW",
  "SIGN_UP",
  "CONTACT_US",
  "BOOK_NOW",
  "APPLY_NOW",
  "DOWNLOAD",
  "WHATSAPP_MESSAGE",
] as const;

export const adTargetingSchema = z.object({
  countries: z
    .array(z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/))
    .min(1)
    .max(25)
    .default(["US"]),
  ageMin: z.number().int().min(18).max(65).default(18),
  ageMax: z.number().int().min(18).max(65).default(65),
  genders: z.array(z.number().int().min(1).max(2)).max(2).optional(),
  interests: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(64),
        name: z.string().trim().min(1).max(120),
      })
    )
    .max(20)
    .optional(),
  instagramPositions: z
    .array(z.enum(["stream", "story", "reels", "explore"]))
    .max(4)
    .optional(),
  facebookPositions: z
    .array(z.enum(["feed", "story", "facebook_reels", "marketplace", "right_hand_column"]))
    .max(5)
    .optional(),
});

export const AD_SPECIAL_CATEGORIES = [
  "NONE",
  "HOUSING",
  "EMPLOYMENT",
  "CREDIT",
  "ISSUES_ELECTIONS_POLITICS",
] as const;

export const adCampaignCreateSchema = z.object({
  campaignId: z.string().trim().min(1).max(64).optional().nullable(),
  name: z.string().trim().min(2).max(140),
  platform: z.enum(["META_ADS", "GOOGLE_ADS", "LINKEDIN_ADS", "TIKTOK_ADS"]),
  objective: z.enum([
    "CONVERSIONS",
    "TRAFFIC",
    "LEAD_GENERATION",
    "BRAND_AWARENESS",
  ]),
  billingMode: z.enum(AD_BILLING_MODES).optional().default("TRACK_ONLY"),
  status: z.enum(["DRAFT", "ACTIVE", "PAUSED", "COMPLETED"]).optional().default("DRAFT"),
  budgetType: z.enum(["DAILY", "LIFETIME"]).optional().default("DAILY"),
  dailyBudgetCents: z.number().int().min(0).max(1_000_000_000_000).optional().default(0),
  lifetimeBudgetCents: z.number().int().min(0).max(1_000_000_000_000).optional().default(0),
  lifetimeCapCents: z.number().int().min(0).max(1_000_000_000_000).optional().default(0),
  startTime: z.string().datetime().optional().nullable(),
  endTime: z.string().datetime().optional().nullable(),
  specialAdCategories: z.array(z.enum(AD_SPECIAL_CATEGORIES)).max(4).optional(),
  pixelId: z.string().trim().max(64).optional().nullable(),
  customEventType: z
    .enum(["PURCHASE", "LEAD", "COMPLETE_REGISTRATION", "ADD_TO_CART", "INITIATE_CHECKOUT", "CONTACT"])
    .optional()
    .nullable(),
  spendCents: z.number().int().min(0).max(1_000_000_000_000).optional().default(0),
  impressionsCount: z.number().int().min(0).max(1_000_000_000).optional().default(0),
  clicksCount: z.number().int().min(0).max(100_000_000).optional().default(0),
  conversionsCount: z.number().int().min(0).max(10_000_000).optional().default(0),
  revenueCents: z.number().int().min(0).max(1_000_000_000_000).optional().default(0),
  placements: z.array(z.enum(["INSTAGRAM", "FACEBOOK"])).min(1).max(2).optional(),
  headline: z.string().trim().max(120).optional().nullable(),
  primaryText: z.string().trim().max(2000).optional().nullable(),
  description: z.string().trim().max(300).optional().nullable(),
  destinationUrl: optionalSafeUrlSchema,
  destinationType: z.enum(["WEBSITE", "WHATSAPP"]).optional(),
  callToAction: z.enum(AD_CALL_TO_ACTIONS).optional(),
  mediaUrl: optionalSafeUrlSchema,
  targeting: adTargetingSchema.optional(),
});

export const adAiCopySchema = z.object({
  prompt: z.string().trim().min(2, "Describe what you want to advertise.").max(600),
  objective: z
    .enum(["CONVERSIONS", "TRAFFIC", "LEAD_GENERATION", "BRAND_AWARENESS"])
    .optional()
    .default("TRAFFIC"),
  tone: z
    .enum(["PROMOTIONAL", "FRIENDLY", "URGENT", "PROFESSIONAL", "LUXURY"])
    .optional()
    .default("PROMOTIONAL"),
  language: z.enum(["ENGLISH", "HINGLISH", "HINDI"]).optional().default("ENGLISH"),
});

export const adCampaignUpdateSchema = adCampaignCreateSchema.partial();

export const walletTopUpSchema = z.object({
  amountCents: z.number().int().min(100, "Minimum top-up is 100 minor units.").max(100_000_000),
});

export const razorpayVerifySchema = z.object({
  razorpayOrderId: z.string().trim().min(6).max(120),
  razorpayPaymentId: z.string().trim().min(6).max(120),
  razorpaySignature: z.string().trim().min(16).max(256),
});

export const BULK_AUDIENCE_FILTERS = [
  "ALL_LEADS",
  "NEW_LEADS",
  "CONTACTED_LEADS",
  "QUALIFIED_LEADS",
  "PROPOSAL_LEADS",
  "WON_LEADS",
  "TAG_FILTER",
  "SELECTED_LEADS",
  "CUSTOM_LIST",
] as const;

export const bulkMessageLinkSchema = z.object({
  label: z.string().trim().min(1, "Link label is required.").max(25),
  url: z
    .string()
    .trim()
    .max(1000)
    .refine((val) => /^https:\/\/[^\s]+$/i.test(val), {
      message: "Action link must use https://",
    }),
});

export const bulkMessageCreateSchema = z.object({
  title: z.string().trim().min(2).max(140),
  channel: z.enum(["WHATSAPP", "SMS", "EMAIL"]),
  messageCategory: z.enum(["MARKETING", "UTILITY"]).optional().default("MARKETING"),
  subject: z.string().trim().max(200).optional(),
  body: z.string().trim().min(2).max(5000),
  footerText: z.string().trim().max(60).optional().nullable(),
  links: z.array(bulkMessageLinkSchema).max(3).optional().default([]),
  campaignId: z.string().trim().min(1).max(64).optional().nullable(),
  audienceFilter: z.enum(BULK_AUDIENCE_FILTERS).optional().default("ALL_LEADS"),
  recipientCount: z.number().int().min(0).max(1_000_000).optional().default(0),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  leadIds: z.array(z.string().trim().min(1).max(64)).max(500).optional().default([]),
  customContactsText: z.string().max(120_000).optional().nullable(),
  providerMode: z.enum(["AUTO", "CLOUD_API", "QR_DEVICE"]).optional().default("AUTO"),
  deviceSessionId: z.string().trim().max(80).optional().nullable(),
  templateName: z
    .string()
    .trim()
    .max(120)
    .regex(/^[a-z0-9_]*$/i, "Template name can only contain letters, numbers, and underscores.")
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
  templateLanguage: z.string().trim().max(20).optional().nullable(),
  templateParams: z.array(z.string().max(400)).max(15).optional().default([]),
  templateHeaderHasImage: z.boolean().optional().default(false),
  mediaUrl: optionalSafeUrlSchema,
  fromEmail: z.string().trim().max(254).optional().nullable(),
  fromPhone: z.string().trim().max(24).optional().nullable(),
  delayMs: z.number().int().min(0).max(10_000).optional(),
  skipDuplicates: z.boolean().optional().default(true),
  sendImmediately: z.boolean().optional().default(false),
  scheduledAt: z.string().datetime().optional().nullable(),
});

export const LEAD_STAGES = [
  "NEW",
  "CONTACTED",
  "QUALIFIED",
  "PROPOSAL",
  "WON",
  "LOST",
] as const;

export const leadCreateSchema = z.object({
  fullName: z.string().trim().min(2, "Lead name is required.").max(120),
  email: emailSchema
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((v) => (v === "" ? null : v)),
  phone: optionalLeadPhoneSchema,
  company: z
    .string()
    .trim()
    .max(120)
    .optional()
    .nullable()
    .transform((v) => (v === "" ? null : v)),
  country: z
    .string()
    .trim()
    .max(64)
    .optional()
    .nullable()
    .transform((v) => (v === "" ? null : v)),
  sourceChannel: z.string().trim().min(1).max(40).optional().default("DIRECT"),
  stage: z.enum(LEAD_STAGES).optional().default("NEW"),
  estimatedValueCents: z.number().int().min(0).max(1_000_000_000_000).optional().default(0),
  tags: z.string().trim().max(240).optional().default(""),
  notes: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .nullable()
    .transform((v) => (v === "" ? null : v)),
  campaignId: z.string().trim().max(64).optional().nullable(),
});

export const leadUpdateSchema = leadCreateSchema.partial();

export const automationCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional(),
  triggerType: z.enum([
    "LEAD_CREATED",
    "CAMPAIGN_CLICKED",
    "MESSAGE_DELIVERED",
    "STAGE_CHANGED",
    "SCHEDULE_POST",
    "NEW_CONTENT_ADDED",
    "RECURRING_SCHEDULE",
  ]),
  actionChannel: z.enum([
    "WHATSAPP",
    "EMAIL",
    "SMS",
    "INTERNAL_ALERT",
    "INSTAGRAM",
    "FACEBOOK",
    "INSTAGRAM_AND_FACEBOOK",
  ]),
  actionTemplate: z.string().trim().min(2).max(2000),
  isActive: z.boolean().optional().default(true),
});

export const automationUpdateSchema = automationCreateSchema.partial();

export const INTEGRATION_PROVIDERS = [
  "INSTAGRAM",
  "FACEBOOK",
  "LINKEDIN",
  "WHATSAPP_CLOUD",
  "META_MARKETING",
  "GOOGLE_ADS",
  "SENDGRID_SMTP",
  "TWILIO_SMS",
  "WEBHOOK",
] as const;

export const integrationUpsertSchema = z.object({
  displayName: z.string().trim().min(2).max(100),
  apiKey: z.string().trim().min(6, "Credential token must be at least 6 characters.").max(1000),
  accountId: z.string().trim().max(200).optional(),
  webhookUrl: optionalSafeUrlSchema,
  loginCustomerId: z.string().trim().max(40).optional(),
  oauthAccessToken: z.string().trim().max(2000).optional(),
  providerType: z.enum(["SMTP", "SENDGRID", "RESEND", "BREVO"]).optional(),
  fromEmail: z.string().trim().email("Enter a valid sender email address.").max(254).optional().or(z.literal("")),
  fromName: z.string().trim().max(120).optional(),
  replyTo: z.string().trim().email("Enter a valid reply-to email address.").max(254).optional().or(z.literal("")),
  smtpHost: z.string().trim().max(253).optional(),
  smtpPort: z.number().int().min(1).max(65535).optional(),
  smtpSecure: z.boolean().optional(),
  smtpUser: z.string().trim().max(254).optional(),
});

export const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  workspaceName: z.string().trim().min(2).max(100).optional(),
  country: z.string().trim().min(2).max(4).optional(),
  currency: currencySchema.optional(),
  locale: localeSchema.optional(),
  timezone: timezoneSchema.optional(),
  language: z.string().trim().min(2).max(10).optional(),
});

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: strongPasswordSchema,
});

export const planUpdateSchema = z.object({
  planTier: z.enum(["STARTER", "PRO", "ENTERPRISE"]),
});

export const aiAssistantSchema = z.object({
  prompt: z.string().trim().min(2, "Please ask a question or request a campaign idea.").max(1500),
});

export const LOYALTY_REWARD_TYPES = ["PERCENT", "FIXED"] as const;
export const LOYALTY_ORDER_TYPE_VALUES = ["DINE_IN", "TAKEAWAY", "DELIVERY", "INVOICE"] as const;
export const LOYALTY_META_HEADER_SOURCES = ["BUSINESS_WHATSAPP", "CIELORA_BRAND"] as const;

export const loyaltyProgramCreateSchema = z.object({
  name: z.string().trim().min(2, "Program name is required.").max(120),
  description: z.string().trim().max(600).optional().nullable(),
  isActive: z.boolean().optional().default(true),
  rewardType: z.enum(LOYALTY_REWARD_TYPES).default("PERCENT"),
  cashbackValue: z.number().finite().positive("Cashback value must be greater than 0.").max(100_000),
  minOrderAmount: z.number().finite().min(0).max(1_000_000).optional().default(0),
  maxCashbackCap: z.number().finite().positive().max(1_000_000).optional().nullable(),
  validFrom: z.string().datetime().optional().nullable(),
  validUntil: z.string().datetime().optional().nullable(),
  orderTypes: z
    .array(z.enum(["DINE_IN", "TAKEAWAY", "DELIVERY"]))
    .min(1, "Select at least one eligible order type.")
    .optional()
    .default(["DINE_IN", "TAKEAWAY", "DELIVERY"]),
  whatsappEnabled: z.boolean().optional().default(true),
  metaHeaderSource: z.enum(LOYALTY_META_HEADER_SOURCES).optional().default("BUSINESS_WHATSAPP"),
  earnTemplateName: z
    .string()
    .trim()
    .max(120)
    .regex(/^[a-z0-9_]*$/i, "Template name can only contain letters, numbers, and underscores.")
    .optional()
    .nullable(),
  redeemTemplateName: z
    .string()
    .trim()
    .max(120)
    .regex(/^[a-z0-9_]*$/i, "Template name can only contain letters, numbers, and underscores.")
    .optional()
    .nullable(),
  otpTemplateName: z
    .string()
    .trim()
    .max(120)
    .regex(/^[a-z0-9_]*$/i, "Template name can only contain letters, numbers, and underscores.")
    .optional()
    .nullable(),
  templateLanguage: z.string().trim().min(2).max(20).optional().default("en"),
  messageTemplate: z.string().trim().max(1000).optional().nullable(),
  termsText: z.string().trim().max(1000).optional().nullable(),
});

export const loyaltyProgramUpdateSchema = loyaltyProgramCreateSchema.partial();

export const loyaltyOtpSendSchema = z.object({
  phone: z.string().trim().min(7, "Enter a valid phone number.").max(24),
  amount: z.number().finite().positive("Redemption amount must be greater than 0.").max(1_000_000),
  programId: z.string().trim().max(64).optional().nullable(),
  orderRef: z.string().trim().max(80).optional().nullable(),
  customerName: z.string().trim().max(120).optional().nullable(),
});

export const loyaltyOtpVerifySchema = z.object({
  phone: z.string().trim().min(7, "Enter a valid phone number.").max(24),
  stageId: z.string().trim().min(1).max(64),
  otp: z.string().trim().regex(/^\d{4}$/, "Enter the 4-digit OTP code."),
});

export const loyaltySettleOrderSchema = z.object({
  orderRef: z.string().trim().min(1, "Order reference is required.").max(100),
  customerPhone: z.string().trim().min(7, "Enter a valid phone number.").max(24),
  customerName: z.string().trim().max(120).optional().nullable(),
  orderAmount: z.number().finite().positive("Order amount must be greater than 0.").max(10_000_000),
  orderType: z.enum(LOYALTY_ORDER_TYPE_VALUES).optional().default("DINE_IN"),
  programId: z.string().trim().max(64).optional().nullable(),
  loyaltyDiscountAmount: z.number().finite().min(0).max(1_000_000).optional().default(0),
  loyaltyPointsRedeemed: z.number().finite().min(0).max(1_000_000).optional().default(0),
  loyaltyStageId: z.string().trim().max(64).optional().nullable(),
  requireVerifiedOtp: z.boolean().optional().default(false),
  sendWhatsApp: z.boolean().optional().default(true),
});
