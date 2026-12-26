import { isValidLocale, isValidTimezone } from "@/lib/format";

export type SettingsTabId =
  | "workspace"
  | "business"
  | "plan"
  | "channels"
  | "security"
  | "sessions"
  | "notifications"
  | "activity";

export interface SettingsOverviewPayload {
  currentSessionId: string;
  accountMeta: {
    googleConnected: boolean;
    updatedAt: string | null;
  };
  usage: {
    campaigns: number;
    gamificationGames: number;
    leads: number;
    socialPosts: number;
    broadcasts: number;
    loyaltyPrograms: number;
    loyaltyMembers: number;
    workflows: number;
    activeWorkflows: number;
    billingDocuments: number;
    connectedIntegrations: number;
    linkedWhatsAppDevices: number;
    activeSessions: number;
    unreadNotifications: number;
  };
  wallet: {
    currency: string;
    balanceCents: number;
    reservedCents: number;
    totalToppedUpCents: number;
    totalSpentCents: number;
  };
  channels: {
    whatsappCloudConnected: boolean;
    whatsappCloudDisplayName: string | null;
    whatsappCloudPhoneId: string | null;
    linkedWhatsAppDevices: number;
    otpSender: {
      phoneNumberId: string;
      wabaId: string;
      tokenConfigured: boolean;
      templateName: string | null;
      templateLanguage: string;
    };
    aiReply: {
      ready: boolean;
      enabled: boolean;
      mode: string;
      tone: string;
      confidenceThreshold: number;
      activeRules: number;
      activeExamples: number;
      geminiConfigured: boolean;
      webhookConfigured: boolean;
      bridgeConfigured: boolean;
      qrSupported: boolean;
    };
  };
}

export interface BusinessProfileFormState {
  businessName: string;
  email: string;
  phone: string;
  address: string;
  taxId: string;
  website: string;
  bankDetails: string;
  defaultTerms: string;
  defaultTaxMode: "GST_SPLIT" | "IGST" | "SINGLE" | "NONE";
  defaultTaxPercent: number;
  logoUrl: string;
  signatureDataUrl: string;
  signatoryName: string;
  signatoryTitle: string;
  signatureInkColor: string;
  signatureUpdatedAt: string | null;
  sealEnabled: boolean;
  sealText: string;
}

export interface IntegrationItem {
  provider: string;
  name: string;
  description: string;
  category: string;
  status: string;
  displayName: string;
  configPreview: string | null;
  lastSyncedAt: string | null;
  whatsappMeta?: {
    phoneNumberId: string | null;
    wabaId: string | null;
    registeredAt: string | null;
    subscribedAt: string | null;
    webhookOverrideUrl: string | null;
  };
}

export interface SessionItem {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  rememberMe: boolean;
  lastActiveAt: string;
  expiresAt: string;
  createdAt: string;
  isCurrent: boolean;
}

export interface AuditLogItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  category: string;
  isRead: boolean;
  actionUrl: string | null;
  createdAt: string;
}

export const LANGUAGE_OPTIONS = [
  { code: "en", label: "English" },
  { code: "hi", label: "Hindi (हिन्दी)" },
  { code: "es", label: "Spanish (Español)" },
  { code: "fr", label: "French (Français)" },
  { code: "de", label: "German (Deutsch)" },
  { code: "pt", label: "Portuguese (Português)" },
  { code: "ja", label: "Japanese (日本語)" },
  { code: "ar", label: "Arabic (العربية)" },
] as const;

export const TAX_MODE_OPTIONS = [
  { value: "GST_SPLIT", label: "GST Split (CGST + SGST)" },
  { value: "IGST", label: "IGST (Inter-state)" },
  { value: "SINGLE", label: "Single Tax (VAT / Sales Tax)" },
  { value: "NONE", label: "No Default Tax" },
] as const;

export const INK_COLOR_SWATCHES = [
  { hex: "#1d4ed8", label: "Royal Blue" },
  { hex: "#240b52", label: "Deep Berry" },
  { hex: "#0f172a", label: "Jet Black" },
  { hex: "#047857", label: "Emerald" },
  { hex: "#9f1239", label: "Crimson" },
] as const;

export const PLAN_OPTIONS = [
  {
    tier: "STARTER" as const,
    title: "Starter",
    price: "$0 / mo",
    tone: "jelly-card-violet",
    badge: "Base Workspace",
    features: [
      "Isolated workspace & RBAC session security",
      "Campaigns, Leads CRM & Reports export",
      "Global currency, locale & timezone",
    ],
  },
  {
    tier: "PRO" as const,
    title: "Pro",
    price: "$49 / mo",
    tone: "jelly-card-rose",
    badge: "Most Popular",
    features: [
      "Unlimited Automation journeys & AI Replies",
      "Bulk WhatsApp/Email/SMS & Ads Wallet",
      "Gamification Spin & Win + Loyalty OTP",
    ],
  },
  {
    tier: "ENTERPRISE" as const,
    title: "Enterprise",
    price: "$199 / mo",
    tone: "jelly-card-mint",
    badge: "Global Scale",
    features: [
      "Extended audit retention & session controls",
      "Custom encrypted Webhook vault",
      "Multi-region billing & tax branding",
    ],
  },
] as const;

export function formatDateTime(
  dateInput: Date | string | null | undefined,
  timezone = "UTC",
  locale = "en-US"
): string {
  if (!dateInput) return "—";
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "—";
  const safeLocale = isValidLocale(locale) ? locale : "en-US";
  const safeTz = isValidTimezone(timezone) ? timezone : "UTC";
  return new Intl.DateTimeFormat(safeLocale, {
    timeZone: safeTz,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function parseUserAgent(ua: string | null): { browser: string; os: string; isMobile: boolean } {
  if (!ua) return { browser: "Web Browser", os: "Unknown OS", isMobile: false };
  const s = ua;
  let browser = "Browser";
  if (/Edg\//i.test(s)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(s)) browser = "Opera";
  else if (/Chrome\//i.test(s) && !/Chromium/i.test(s)) browser = "Chrome";
  else if (/Safari\//i.test(s) && !/Chrome\//i.test(s)) browser = "Safari";
  else if (/Firefox\//i.test(s)) browser = "Firefox";

  let os = "Unknown OS";
  let isMobile = false;
  if (/iPhone|iPad|iPod/i.test(s)) {
    os = /iPad/i.test(s) ? "iPadOS" : "iOS";
    isMobile = true;
  } else if (/Android/i.test(s)) {
    os = "Android";
    isMobile = true;
  } else if (/Windows NT/i.test(s)) os = "Windows";
  else if (/Mac OS X|Macintosh/i.test(s)) os = "macOS";
  else if (/Linux/i.test(s)) os = "Linux";

  return { browser, os, isMobile };
}

export function checkPasswordRules(pw: string) {
  return [
    { key: "len", label: "8+ characters", ok: pw.length >= 8 },
    { key: "upper", label: "Uppercase letter (A–Z)", ok: /[A-Z]/.test(pw) },
    { key: "lower", label: "Lowercase letter (a–z)", ok: /[a-z]/.test(pw) },
    { key: "num", label: "Number (0–9)", ok: /[0-9]/.test(pw) },
    { key: "sym", label: "Special symbol (!@#...)", ok: /[^A-Za-z0-9]/.test(pw) },
  ];
}

export function auditBadgeClass(action: string): string {
  const a = action.toUpperCase();
  if (a.includes("FAIL") || a.includes("REVOKE") || a.includes("DELETE") || a.includes("LOGOUT")) {
    return "bg-rose-100 text-rose-700";
  }
  if (a.includes("PASSWORD") || a.includes("SECURITY") || a.includes("PLAN")) {
    return "bg-amber-100 text-amber-800";
  }
  if (a.includes("UPDATE") || a.includes("SAVED") || a.includes("CONNECT")) {
    return "bg-emerald-100 text-emerald-800";
  }
  if (a.includes("GAMIFICATION") || a.includes("LOYALTY")) {
    return "bg-pink-100 text-pink-800";
  }
  return "bg-violet-100 text-violet-800";
}
