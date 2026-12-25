export type LoyaltyRewardType = "PERCENT" | "FIXED";
export type LoyaltyOrderType = "DINE_IN" | "TAKEAWAY" | "DELIVERY" | "INVOICE";
export type LoyaltyMetaHeaderSource = "BUSINESS_WHATSAPP" | "CIELORA_BRAND";
export type LoyaltyDateRange = "TODAY" | "7D" | "30D" | "90D" | "THIS_MONTH" | "ALL";
export type LoyaltyWhatsAppStatus =
  | "PENDING"
  | "SENT"
  | "DELIVERED"
  | "READ"
  | "FAILED"
  | "SKIPPED"
  | "NOT_CONFIGURED";

export const LOYALTY_ORDER_TYPES: Array<{ value: LoyaltyOrderType; label: string }> = [
  { value: "DINE_IN", label: "Dine-In" },
  { value: "TAKEAWAY", label: "Takeaway" },
  { value: "DELIVERY", label: "Delivery" },
];

export const LOYALTY_DATE_RANGES: Array<{ value: LoyaltyDateRange; label: string }> = [
  { value: "TODAY", label: "Today" },
  { value: "7D", label: "Last 7 Days" },
  { value: "30D", label: "Last 30 Days" },
  { value: "90D", label: "Last 90 Days" },
  { value: "THIS_MONTH", label: "This Month" },
  { value: "ALL", label: "All Time" },
];

export interface LoyaltyProgramView {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  isActive: boolean;
  rewardType: LoyaltyRewardType;
  cashbackValue: number;
  minOrderAmount: number;
  maxCashbackCap: number | null;
  validFrom: string | null;
  validUntil: string | null;
  orderTypes: LoyaltyOrderType[];
  whatsappEnabled: boolean;
  metaHeaderSource: LoyaltyMetaHeaderSource;
  earnTemplateName: string | null;
  redeemTemplateName: string | null;
  otpTemplateName: string | null;
  templateLanguage: string;
  messageTemplate: string | null;
  termsText: string | null;
  createdAt: string;
  updatedAt: string;
  stats?: {
    members: number;
    totalCashbackEarned: number;
    totalCashbackRedeemed: number;
    redemptionsCount: number;
    revenueInfluenced: number;
  };
}

export interface LoyaltyTransactionView {
  id: string;
  programId: string | null;
  programName?: string | null;
  customerLoyaltyId: string;
  normalizedPhone: string;
  customerPhone?: string;
  customerName: string | null;
  orderRef: string | null;
  orderType: string | null;
  orderAmount: number;
  type: "EARN" | "REDEEM" | "ADJUST";
  amount: number;
  balanceAfter: number;
  whatsappStatus: LoyaltyWhatsAppStatus;
  whatsappMessageId: string | null;
  whatsappProvider: string | null;
  whatsappError: string | null;
  retryCount: number;
  nextRetryAt: string | null;
  description: string | null;
  createdAt: string;
}

export interface CustomerLoyaltyView {
  customerPhone: string;
  normalizedPhone: string;
  customerName: string;
  cashbackBalance: number;
  totalCashbackEarned: number;
  totalCashbackRedeemed: number;
  totalVisits: number;
  totalOrderValue: number;
  lastOrderAt: string | null;
  programName: string | null;
  isProgramActive: boolean;
  hasActiveCashback: boolean;
  orderTypes: LoyaltyOrderType[];
  transactions?: LoyaltyTransactionView[];
  timestamp: string;
}

export interface LoyaltyUpdatedPayload {
  customerPhone: string;
  customerName: string;
  cashbackBalance: number;
  totalCashbackEarned: number;
  totalCashbackRedeemed: number;
  totalVisits: number;
  programName: string | null;
  isProgramActive: boolean;
  hasActiveCashback: boolean;
  orderTypes: LoyaltyOrderType[];
  timestamp: string;
}

export interface LoyaltyBrandingSummary {
  businessName: string;
  currency: string;
  locale: string;
  hasActiveProgram: boolean;
  activeProgramCount: number;
  programs: LoyaltyProgramView[];
  whatsappCloudConnected: boolean;
  whatsappQrConnected: boolean;
}

export function roundCashback(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function normalizeLoyaltyPhone(raw: string, defaultCountryCode = "91"): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  // Strip leading zeros if local format (e.g. 09876543210 -> 9876543210 -> 919876543210)
  const stripped = digits.replace(/^0+/, "");
  if (stripped.length === 10 && defaultCountryCode) {
    return `${defaultCountryCode.replace(/\D/g, "")}${stripped}`;
  }
  if (stripped.length >= 11 && stripped.length <= 15) {
    return stripped;
  }
  return stripped.length >= 7 ? stripped : "";
}

export function formatDisplayLoyaltyPhone(raw: string, defaultCountryCode = "91"): string {
  const norm = normalizeLoyaltyPhone(raw, defaultCountryCode);
  return norm ? `+${norm}` : raw.trim();
}

export function expandPhoneVariants(raw: string, defaultCountryCode = "91"): string[] {
  const set = new Set<string>();
  const trimmed = String(raw || "").trim();
  if (trimmed) set.add(trimmed);
  const digits = trimmed.replace(/\D/g, "");
  if (digits) set.add(digits);
  const stripped = digits.replace(/^0+/, "");
  if (stripped) {
    set.add(stripped);
    set.add(`0${stripped}`);
    set.add(`+${stripped}`);
  }
  const cc = defaultCountryCode.replace(/\D/g, "");
  if (stripped.length === 10 && cc) {
    set.add(`${cc}${stripped}`);
    set.add(`+${cc}${stripped}`);
  }
  if (cc && stripped.startsWith(cc) && stripped.length > cc.length + 7) {
    const local = stripped.slice(cc.length);
    set.add(local);
    set.add(`0${local}`);
    set.add(`+${stripped}`);
  }
  const norm = normalizeLoyaltyPhone(raw, defaultCountryCode);
  if (norm) {
    set.add(norm);
    set.add(`+${norm}`);
  }
  return Array.from(set).filter(Boolean);
}

export function parseOrderTypesJson(json: string | null | undefined): LoyaltyOrderType[] {
  if (!json) return ["DINE_IN", "TAKEAWAY", "DELIVERY"];
  try {
    const parsed = JSON.parse(json) as unknown;
    if (!Array.isArray(parsed)) return ["DINE_IN", "TAKEAWAY", "DELIVERY"];
    const valid = new Set<string>(["DINE_IN", "TAKEAWAY", "DELIVERY", "INVOICE"]);
    const cleaned = parsed
      .map((item) => String(item).toUpperCase())
      .filter((item): item is LoyaltyOrderType => valid.has(item));
    return cleaned.length > 0 ? cleaned : ["DINE_IN", "TAKEAWAY", "DELIVERY"];
  } catch {
    return ["DINE_IN", "TAKEAWAY", "DELIVERY"];
  }
}

export function computeCashbackForOrder(
  program: {
    isActive: boolean;
    rewardType: string;
    cashbackValue: number;
    minOrderAmount: number;
    maxCashbackCap: number | null;
    validFrom: Date | string | null;
    validUntil: Date | string | null;
    orderTypesJson?: string;
    orderTypes?: LoyaltyOrderType[];
  },
  orderAmount: number,
  orderType: LoyaltyOrderType = "DINE_IN",
  now: Date = new Date()
): number {
  if (!program.isActive || orderAmount <= 0) return 0;
  if (orderAmount < (program.minOrderAmount || 0)) return 0;

  if (program.validFrom) {
    const from = new Date(program.validFrom);
    if (!Number.isNaN(from.getTime()) && now < from) return 0;
  }
  if (program.validUntil) {
    const until = new Date(program.validUntil);
    if (!Number.isNaN(until.getTime()) && now > until) return 0;
  }

  const allowedTypes = program.orderTypes ?? parseOrderTypesJson(program.orderTypesJson);
  if (orderType !== "INVOICE" && allowedTypes.length > 0 && !allowedTypes.includes(orderType)) {
    return 0;
  }

  let reward =
    program.rewardType === "FIXED"
      ? program.cashbackValue
      : (orderAmount * program.cashbackValue) / 100;

  if (typeof program.maxCashbackCap === "number" && program.maxCashbackCap > 0) {
    reward = Math.min(reward, program.maxCashbackCap);
  }
  return roundCashback(Math.max(0, reward));
}

export function getDateRangeStart(range: LoyaltyDateRange, now: Date = new Date()): Date | null {
  const start = new Date(now);
  switch (range) {
    case "TODAY":
      start.setHours(0, 0, 0, 0);
      return start;
    case "7D":
      start.setDate(start.getDate() - 6);
      start.setHours(0, 0, 0, 0);
      return start;
    case "30D":
      start.setDate(start.getDate() - 29);
      start.setHours(0, 0, 0, 0);
      return start;
    case "90D":
      start.setDate(start.getDate() - 89);
      start.setHours(0, 0, 0, 0);
      return start;
    case "THIS_MONTH":
      start.setDate(1);
      start.setHours(0, 0, 0, 0);
      return start;
    case "ALL":
    default:
      return null;
  }
}

export function formatMajorMoney(amount: number, currency = "INR", locale = "en-IN"): string {
  const rounded = roundCashback(amount);
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currency.toUpperCase(),
      minimumFractionDigits: rounded % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(rounded);
  } catch {
    const sym = currency.toUpperCase() === "INR" ? "₹" : "$";
    return `${sym}${rounded.toFixed(rounded % 1 === 0 ? 0 : 2)}`;
  }
}

export function defaultEarnMessageTemplate(): string {
  return "Hi {{name}}! You earned {{cashback}} cashback on your {{order_amount}} order at {{business_name}}. Your new balance is {{balance}}.";
}

export function defaultRedeemMessageTemplate(): string {
  return "Hi {{name}}! {{redeemed}} cashback was redeemed on your order at {{business_name}}. Remaining balance: {{balance}}.";
}

export function renderLoyaltyMessage(
  template: string,
  vars: {
    name: string;
    businessName: string;
    cashback?: string;
    redeemed?: string;
    orderAmount?: string;
    balance: string;
    otp?: string;
  }
): string {
  return template
    .replace(/\{\{\s*name\s*\}\}/gi, vars.name || "Customer")
    .replace(/\{\{\s*business_name\s*\}\}/gi, vars.businessName || "Our Store")
    .replace(/\{\{\s*cashback\s*\}\}/gi, vars.cashback || "0")
    .replace(/\{\{\s*redeemed\s*\}\}/gi, vars.redeemed || "0")
    .replace(/\{\{\s*order_amount\s*\}\}/gi, vars.orderAmount || "0")
    .replace(/\{\{\s*balance\s*\}\}/gi, vars.balance || "0")
    .replace(/\{\{\s*otp\s*\}\}/gi, vars.otp || "");
}

export function computeDynamicPresets(maxRedeemable: number): number[] {
  const max = Math.floor(maxRedeemable);
  if (max <= 0) return [];
  const base = [50, 100, 200].filter((v) => v < max);
  base.push(roundCashback(maxRedeemable));
  return Array.from(new Set(base)).sort((a, b) => a - b);
}

export function formatOrderTypeLabel(type: string | null | undefined): string {
  switch ((type || "").toUpperCase()) {
    case "DINE_IN":
      return "Dine-In";
    case "TAKEAWAY":
      return "Takeaway";
    case "DELIVERY":
      return "Delivery";
    case "INVOICE":
      return "Invoice";
    default:
      return type || "Order";
  }
}
