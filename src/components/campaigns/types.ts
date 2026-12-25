import {
  CAMPAIGN_CHANNELS,
  CAMPAIGN_STATUSES,
  CAMPAIGN_TYPES,
} from "@/lib/validation";

export type ChannelValue = (typeof CAMPAIGN_CHANNELS)[number];
export type CampaignTypeValue = (typeof CAMPAIGN_TYPES)[number];
export type CampaignStatusValue = (typeof CAMPAIGN_STATUSES)[number];
export type ActionTypeValue = "VISIT_WEBSITE" | "CALL_PHONE" | "QUICK_REPLY";
export type AudienceFilterValue =
  | "ALL_LEADS"
  | "NEW_LEADS"
  | "CONTACTED_LEADS"
  | "QUALIFIED_LEADS"
  | "PROPOSAL_LEADS"
  | "WON_LEADS"
  | "TAG_FILTER"
  | "SELECTED_LEADS"
  | "CUSTOM_LIST";

export interface CampaignActionDraft {
  id: string;
  type: ActionTypeValue;
  label: string;
  url: string;
}

export interface CampaignBroadcastSummary {
  id: string;
  title?: string;
  status: string;
  channel: string;
  subject?: string | null;
  body?: string;
  audienceFilter: string;
  tags?: string[];
  leadIds?: string[];
  customContactsText?: string | null;
  providerMode: string;
  deviceSessionId?: string | null;
  messageCategory?: string;
  templateName: string | null;
  templateLanguage?: string | null;
  templateParams?: string[];
  templateHeaderHasImage?: boolean;
  mediaUrl?: string | null;
  footerText?: string | null;
  links?: Array<{ label: string; url: string }>;
  delayMs?: number;
  skipDuplicates?: boolean;
  invalidCount?: number;
  duplicateCount?: number;
  lastError?: string | null;
  isTemplateRecord?: boolean;
  chargedUnitRateCents?: number;
  totalChargedCents?: number;
  recipientCount: number;
  deliveredCount: number;
  failedCount: number;
  pendingCount: number;
  scheduledAt: string | null;
  sentAt: string | null;
  createdAt?: string;
}

export interface CampaignMetaTemplateInfo {
  id: string | null;
  name: string;
  language: string;
  category: string;
  status: string;
  providerMode?: "AUTO" | "CLOUD_API" | "QR_DEVICE" | string;
  deviceSessionId?: string | null;
  rejectionReason: string | null;
  hasImageHeader: boolean;
  variableCount: number;
  submittedAt: string | null;
  lastCheckedAt: string | null;
}

export interface CampaignLeadSummary {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  sourceChannel: string;
  stage: string;
  estimatedValueCents: number;
  createdAt: string;
}

export interface CampaignDailyMetric {
  id: string;
  date: string;
  sentCount: number;
  deliveredCount: number;
  clickCount: number;
  leadCount: number;
  revenueCents: number;
  spendCents: number;
  impressionsCount: number;
}

export interface LinkedSocialPostSummary {
  id: string;
  campaignId?: string | null;
  platform: string;
  postType?: string;
  mediaType?: string;
  title?: string;
  content?: string;
  mediaUrl?: string | null;
  metaOptionsJson?: string | null;
  status: string;
  externalPostId?: string | null;
  lastError?: string | null;
  scheduledAt: string | null;
  publishedAt: string | null;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  reachCount: number;
}

export interface LinkedAdCampaignSummary {
  id: string;
  campaignId?: string | null;
  name?: string;
  platform: string;
  objective: string;
  status: string;
  billingMode: string;
  syncStatus: string;
  metaCampaignId: string | null;
  placementsJson?: string | null;
  headline?: string | null;
  primaryText?: string | null;
  destinationUrl?: string | null;
  callToAction?: string | null;
  mediaUrl?: string | null;
  targetingJson?: string | null;
  dailyBudgetCents: number;
  lifetimeCapCents: number;
  reservedCents?: number;
  billedSpendCents?: number;
  spendCents: number;
  impressionsCount: number;
  clicksCount: number;
  conversionsCount: number;
  revenueCents: number;
  lastError: string | null;
  lastSyncedAt?: string | null;
}

export interface CampaignHubItem {
  id: string;
  name: string;
  description: string | null;
  channel: string;
  type: string;
  status: string;
  mediaType?: string;
  mediaUrl?: string | null;
  footerText?: string | null;
  actionsJson?: string | null;
  budgetCents: number;
  sentCount: number;
  deliveredCount: number;
  clickCount: number;
  leadCount: number;
  revenueCents: number;
  scheduledAt: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
  broadcastCount?: number;
  linkedLeadsCount?: number;
  socialPostCount?: number;
  adCampaignCount?: number;
  totalChargedCents?: number;
  metaTemplate?: CampaignMetaTemplateInfo | null;
  latestBroadcast?: CampaignBroadcastSummary | null;
  linkedSocialPost?: LinkedSocialPostSummary | null;
  linkedAd?: LinkedAdCampaignSummary | null;
}

export interface CampaignDetailRecord extends CampaignHubItem {
  metricsDaily: CampaignDailyMetric[];
  bulkMessages: CampaignBroadcastSummary[];
  sendRuns?: CampaignBroadcastSummary[];
  socialPosts?: LinkedSocialPostSummary[];
  adCampaigns?: LinkedAdCampaignSummary[];
  leads: CampaignLeadSummary[];
}

export interface MessagingCapabilitiesPayload {
  channels: {
    whatsappCloud: {
      connected: boolean;
      displayName: string | null;
      phoneNumberId: string | null;
      wabaId: string | null;
      subscribedAt: string | null;
      webhookOverrideUrl: string | null;
    };
    whatsappQrDevices: Array<{
      id: string;
      label: string;
      phoneLabel: string | null;
    }>;
    smsTwilio: {
      connected: boolean;
      displayName: string | null;
      hasAccountSid: boolean;
      fromPhone: string | null;
    };
    emailSendgrid: {
      connected: boolean;
      displayName: string | null;
      fromEmail: string | null;
    };
  };
  social?: {
    instagram: {
      connected: boolean;
      displayName: string | null;
      accountId: string | null;
    };
    facebook: {
      connected: boolean;
      displayName: string | null;
      accountId: string | null;
    };
    linkedin: {
      connected: boolean;
      displayName: string | null;
      accountId: string | null;
    };
    blobUploadConfigured: boolean;
  };
  ads?: {
    metaAds: {
      ownAccountConfigured: boolean;
      ownAccountId: string | null;
      ownAccountPageReady: boolean;
      facebookConnected: boolean;
      facebookName: string | null;
      instagramConnected: boolean;
      instagramName: string | null;
      prepaidMasterReady: boolean;
      prepaidMasterAccountId: string | null;
      razorpayConfigured: boolean;
      stripeConfigured: boolean;
      platformFeePercent: number;
      safetyBufferCents: number;
      walletBalanceCents: number;
      walletReservedCents: number;
      walletCurrency: string;
    };
    googleAds: {
      connected: boolean;
      displayName: string | null;
      customerId: string | null;
      apiReady: boolean;
    };
  };
  audience: {
    totalLeads: number;
    withPhone: number;
    withEmail: number;
    byStage: Record<string, number>;
    tags: string[];
  };
  limits: {
    maxRecipients: number;
  };
}

export interface AudiencePreviewResponse {
  recipientCount: number;
  invalidCount: number;
  duplicateCount: number;
  truncatedCount: number;
  samples: Array<{
    name: string;
    target: string;
    company: string | null;
    renderedBody: string;
    renderedSubject: string;
  }>;
}

export interface MetaTemplateOption {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  bodyText: string;
  footerText: string | null;
  hasImageHeader: boolean;
  variableCount: number;
  buttons: Array<{ type: string; text: string; url?: string }>;
}

export interface CrmLeadOption {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  stage: string;
  tags: string;
}

export const MESSAGING_CHANNEL_SET = new Set<string>([
  "WHATSAPP",
  "SMS",
  "EMAIL",
]);

export const SOCIAL_CHANNEL_SET = new Set<string>([
  "INSTAGRAM",
  "FACEBOOK",
  "LINKEDIN",
]);

export const AD_CHANNEL_SET = new Set<string>(["META_ADS", "GOOGLE_ADS"]);

export function isMessagingChannel(ch: string): boolean {
  return MESSAGING_CHANNEL_SET.has(ch);
}

export function isSocialChannel(ch: string): boolean {
  return SOCIAL_CHANNEL_SET.has(ch);
}

export function isAdChannel(ch: string): boolean {
  return AD_CHANNEL_SET.has(ch);
}

export const CHANNEL_CATALOG: Array<{
  value: ChannelValue;
  label: string;
  group: "MESSAGING" | "SOCIAL" | "ADS";
  tagline: string;
  jellyCard: string;
  badgeColor: string;
}> = [
  {
    value: "WHATSAPP",
    label: "WhatsApp",
    group: "MESSAGING",
    tagline: "Templates, media & buttons via Cloud API or QR phone",
    jellyCard: "jelly-card-mint",
    badgeColor: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  {
    value: "EMAIL",
    label: "Email",
    group: "MESSAGING",
    tagline: "Personalized campaigns via SendGrid / SMTP",
    jellyCard: "jelly-card-violet",
    badgeColor: "bg-violet-100 text-violet-800 border-violet-200",
  },
  {
    value: "SMS",
    label: "SMS",
    group: "MESSAGING",
    tagline: "Instant text blasts via Twilio SMS",
    jellyCard: "jelly-card-sky",
    badgeColor: "bg-sky-100 text-sky-800 border-sky-200",
  },
  {
    value: "INSTAGRAM",
    label: "Instagram",
    group: "SOCIAL",
    tagline: "Feed drops & visual stories linked to Social Studio",
    jellyCard: "jelly-card-rose",
    badgeColor: "bg-pink-100 text-pink-800 border-pink-200",
  },
  {
    value: "FACEBOOK",
    label: "Facebook",
    group: "SOCIAL",
    tagline: "Page posts & offers synced to Publish Calendar",
    jellyCard: "jelly-card-sky",
    badgeColor: "bg-blue-100 text-blue-800 border-blue-200",
  },
  {
    value: "LINKEDIN",
    label: "LinkedIn",
    group: "SOCIAL",
    tagline: "B2B launches & executive thought leadership",
    jellyCard: "jelly-card-violet",
    badgeColor: "bg-cyan-100 text-cyan-800 border-cyan-200",
  },
  {
    value: "META_ADS",
    label: "Meta Ads",
    group: "ADS",
    tagline: "Instagram & Facebook paid campaigns + tracking",
    jellyCard: "jelly-card-amber",
    badgeColor: "bg-indigo-100 text-indigo-800 border-indigo-200",
  },
  {
    value: "GOOGLE_ADS",
    label: "Google Ads",
    group: "ADS",
    tagline: "Search & display campaigns with ROI tracking",
    jellyCard: "jelly-card-lime",
    badgeColor: "bg-amber-100 text-amber-800 border-amber-200",
  },
];

export const CHANNEL_LABEL_MAP: Record<string, string> = Object.fromEntries(
  CHANNEL_CATALOG.map((c) => [c.value, c.label])
);

export const GOAL_OPTIONS: Array<{
  value: CampaignTypeValue;
  label: string;
  desc: string;
  emoji: string;
  cardClass: string;
}> = [
  {
    value: "PROMOTIONAL",
    label: "Promotional Offer",
    desc: "Flash sales, festive discounts & limited drops",
    emoji: "🎁",
    cardClass: "jelly-card-rose",
  },
  {
    value: "MARKETING",
    label: "Product Launch",
    desc: "Announce new collections, features & releases",
    emoji: "🚀",
    cardClass: "jelly-card-violet",
  },
  {
    value: "AWARENESS",
    label: "Brand Awareness",
    desc: "Stay top-of-mind with stories & highlights",
    emoji: "✨",
    cardClass: "jelly-card-amber",
  },
  {
    value: "UTILITY",
    label: "Utility & Reminder",
    desc: "Booking reminders, renewals & service alerts",
    emoji: "🔔",
    cardClass: "jelly-card-mint",
  },
  {
    value: "TRANSACTIONAL",
    label: "Order & Follow-Up",
    desc: "Post-purchase updates, quotes & confirmations",
    emoji: "✅",
    cardClass: "jelly-card-sky",
  },
];

export const AUDIENCE_PRESETS: Array<{
  value: AudienceFilterValue;
  label: string;
  desc: string;
  stageKey?: string;
}> = [
  {
    value: "ALL_LEADS",
    label: "All CRM Leads",
    desc: "Everyone in your workspace with a valid contact",
  },
  {
    value: "NEW_LEADS",
    label: "New Leads",
    desc: "Fresh inquiries ready for first touch",
    stageKey: "NEW",
  },
  {
    value: "CONTACTED_LEADS",
    label: "Contacted",
    desc: "Warm follow-ups already engaged",
    stageKey: "CONTACTED",
  },
  {
    value: "QUALIFIED_LEADS",
    label: "Qualified",
    desc: "High-intent prospects close to buying",
    stageKey: "QUALIFIED",
  },
  {
    value: "PROPOSAL_LEADS",
    label: "Proposal Sent",
    desc: "Decision-stage buyers with open quotes",
    stageKey: "PROPOSAL",
  },
  {
    value: "WON_LEADS",
    label: "Won Customers",
    desc: "Repeat buyers & loyalty announcements",
    stageKey: "WON",
  },
  {
    value: "TAG_FILTER",
    label: "By CRM Tags",
    desc: "Match leads tagged VIP, festive, retail, etc.",
  },
  {
    value: "SELECTED_LEADS",
    label: "Pick Specific Leads",
    desc: "Hand-select contacts from your CRM list",
  },
  {
    value: "CUSTOM_LIST",
    label: "Paste / Upload CSV",
    desc: "Send to an ad-hoc phone or email list",
  },
];

export const AUDIENCE_FILTER_LABEL: Record<string, string> = Object.fromEntries(
  AUDIENCE_PRESETS.map((a) => [a.value, a.label])
);

export const STUDIO_MEDIA_PRESETS = [
  {
    id: "festive",
    label: "Festive Jewellery",
    src: "/images/campaign-festive-jewellery.jpg",
  },
  {
    id: "product",
    label: "Product Launch",
    src: "/images/campaign-product-launch.jpg",
  },
];

export const EMOJI_PALETTE = [
  "✨",
  "🎉",
  "🛍️",
  "💎",
  "🔥",
  "🚀",
  "💜",
  "👋",
  "🎁",
  "⚡",
  "🌟",
  "✅",
];

export const STATUS_CARD_TINT: Record<string, string> = {
  DRAFT: "jelly-card-violet",
  SCHEDULED: "jelly-card-amber",
  ACTIVE: "jelly-card-mint",
  PAUSED: "jelly-card-rose",
  COMPLETED: "jelly-card-sky",
};

export function parseCampaignActions(
  actionsJson: string | null | undefined
): CampaignActionDraft[] {
  if (!actionsJson) return [];
  try {
    const parsed = JSON.parse(actionsJson) as Array<{
      type?: string;
      label?: string;
      url?: string;
    }>;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.label === "string" && item.label.trim())
      .slice(0, 3)
      .map((item, idx) => ({
        id: `action-${idx + 1}`,
        type:
          item.type === "CALL_PHONE" || item.type === "QUICK_REPLY"
            ? item.type
            : "VISIT_WEBSITE",
        label: item.label!.trim(),
        url: typeof item.url === "string" ? item.url.trim() : "",
      }));
  } catch {
    return [];
  }
}

export function getDefaultScheduleLocalInputs(timezone: string): {
  date: string;
  time: string;
} {
  const future = new Date(Date.now() + 2 * 60 * 60 * 1000);
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(future);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    const hh = get("hour") === "24" ? "00" : get("hour");
    return {
      date: `${get("year")}-${get("month")}-${get("day")}`,
      time: `${hh}:${get("minute")}`,
    };
  } catch {
    return {
      date: future.toISOString().slice(0, 10),
      time: "10:00",
    };
  }
}

export function convertLocalDateTimeToIso(
  dateStr: string,
  timeStr: string,
  timezone: string
): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^\d{2}:\d{2}$/.test(timeStr)) {
    return null;
  }
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  const utcGuess = Date.UTC(y, m - 1, d, hh, mm, 0);

  try {
    // Compute the offset between UTC and target timezone at utcGuess
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
    const parts = fmt.formatToParts(new Date(utcGuess));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? "0");
    const tzAsUtc = Date.UTC(
      get("year"),
      get("month") - 1,
      get("day"),
      get("hour") === 24 ? 0 : get("hour"),
      get("minute"),
      get("second")
    );
    const offsetMs = tzAsUtc - utcGuess;
    return new Date(utcGuess - offsetMs).toISOString();
  } catch {
    return new Date(utcGuess).toISOString();
  }
}

export const WHATSAPP_TEMPLATE_LANGUAGES = [
  { code: "en_US", label: "English (US)" },
  { code: "en", label: "English (Global)" },
  { code: "hi", label: "Hindi (हिंदी)" },
  { code: "es", label: "Spanish" },
  { code: "pt_BR", label: "Portuguese (BR)" },
  { code: "ar", label: "Arabic" },
];

export const META_STATUS_BADGE: Record<
  string,
  { label: string; cls: string; dot: string }
> = {
  NOT_SUBMITTED: {
    label: "Not Submitted",
    cls: "bg-slate-100 text-slate-600 border-slate-200",
    dot: "bg-slate-400",
  },
  PENDING: {
    label: "Pending Meta Review",
    cls: "bg-amber-100 text-amber-800 border-amber-200",
    dot: "bg-amber-500",
  },
  IN_APPEAL: {
    label: "In Appeal",
    cls: "bg-amber-100 text-amber-800 border-amber-200",
    dot: "bg-amber-500",
  },
  APPROVED: {
    label: "Meta Approved",
    cls: "bg-emerald-100 text-emerald-800 border-emerald-200",
    dot: "bg-emerald-500",
  },
  REJECTED: {
    label: "Rejected by Meta",
    cls: "bg-rose-100 text-rose-700 border-rose-200",
    dot: "bg-rose-500",
  },
  PAUSED: {
    label: "Meta Paused",
    cls: "bg-orange-100 text-orange-800 border-orange-200",
    dot: "bg-orange-500",
  },
  DISABLED: {
    label: "Meta Disabled",
    cls: "bg-rose-100 text-rose-700 border-rose-200",
    dot: "bg-rose-500",
  },
  SUBMIT_ERROR: {
    label: "Submission Failed",
    cls: "bg-rose-100 text-rose-700 border-rose-200",
    dot: "bg-rose-500",
  },
};

export function slugifyTemplateLabel(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

export function isoToLocalDateTimeInputs(
  iso: string | null | undefined,
  timezone: string
): { date: string; time: string } | null {
  if (!iso) return null;
  const dt = new Date(iso);
  if (!Number.isFinite(dt.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(dt);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    const hh = get("hour") === "24" ? "00" : get("hour");
    return {
      date: `${get("year")}-${get("month")}-${get("day")}`,
      time: `${hh}:${get("minute")}`,
    };
  } catch {
    return { date: dt.toISOString().slice(0, 10), time: dt.toISOString().slice(11, 16) };
  }
}

export function buildClientUtmUrl(input: {
  destinationUrl: string;
  platform: string;
  campaignName: string;
  medium?: string;
}): string {
  const raw = input.destinationUrl.trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return "";
  try {
    const url = new URL(raw);
    const sourceMap: Record<string, string> = {
      GOOGLE_ADS: "google",
      META_ADS: "meta",
      INSTAGRAM: "instagram",
      FACEBOOK: "facebook",
      LINKEDIN: "linkedin",
    };
    const slug = slugifyTemplateLabel(input.campaignName || "campaign");
    if (!url.searchParams.has("utm_source")) {
      url.searchParams.set(
        "utm_source",
        sourceMap[input.platform] || input.platform.toLowerCase()
      );
    }
    if (!url.searchParams.has("utm_medium")) {
      url.searchParams.set(
        "utm_medium",
        input.medium || (isAdChannel(input.platform) ? "cpc" : "social")
      );
    }
    if (!url.searchParams.has("utm_campaign") && slug) {
      url.searchParams.set("utm_campaign", slug);
    }
    return url.toString();
  } catch {
    return raw;
  }
}

export const SOCIAL_STATUS_BADGE: Record<
  string,
  { label: string; cls: string; dot: string }
> = {
  DRAFT: {
    label: "Studio Draft",
    cls: "bg-slate-100 text-slate-700 border-slate-200",
    dot: "bg-slate-400",
  },
  SCHEDULED: {
    label: "Scheduled",
    cls: "bg-amber-100 text-amber-800 border-amber-200",
    dot: "bg-amber-500",
  },
  PROCESSING: {
    label: "Processing",
    cls: "bg-sky-100 text-sky-800 border-sky-200",
    dot: "bg-sky-500",
  },
  PUBLISHING: {
    label: "Publishing",
    cls: "bg-sky-100 text-sky-800 border-sky-200",
    dot: "bg-sky-500",
  },
  PUBLISHED: {
    label: "Published Live",
    cls: "bg-emerald-100 text-emerald-800 border-emerald-200",
    dot: "bg-emerald-500",
  },
  FAILED: {
    label: "Publish Failed",
    cls: "bg-rose-100 text-rose-700 border-rose-200",
    dot: "bg-rose-500",
  },
};

export const AD_SYNC_BADGE: Record<
  string,
  { label: string; cls: string; dot: string }
> = {
  LIVE: {
    label: "Live Synced",
    cls: "bg-emerald-100 text-emerald-800 border-emerald-200",
    dot: "bg-emerald-500",
  },
  LOCAL: {
    label: "Track Only",
    cls: "bg-violet-100 text-violet-800 border-violet-200",
    dot: "bg-violet-500",
  },
  PAUSED_LOW_BALANCE: {
    label: "Low Balance Pause",
    cls: "bg-amber-100 text-amber-800 border-amber-200",
    dot: "bg-amber-500",
  },
  ERROR: {
    label: "Sync Error",
    cls: "bg-rose-100 text-rose-700 border-rose-200",
    dot: "bg-rose-500",
  },
  COMPLETED: {
    label: "Completed",
    cls: "bg-slate-100 text-slate-700 border-slate-200",
    dot: "bg-slate-400",
  },
};
