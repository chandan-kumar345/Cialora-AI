import crypto from "node:crypto";
import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import {
  GAMIFICATION_CAMPAIGN_TYPE,
  GAMIFICATION_SPIN_ACTION,
  decodeSpinConfig,
  getRewardRedemptionStatus,
  type SpinEntryRecord,
} from "@/lib/gamification-shared";
import { emitLoyaltyUpdated } from "@/lib/loyalty-events";
import {
  computeCashbackForOrder,
  defaultEarnMessageTemplate,
  defaultRedeemMessageTemplate,
  expandPhoneVariants,
  formatDisplayLoyaltyPhone,
  formatMajorMoney,
  getDateRangeStart,
  normalizeLoyaltyPhone,
  parseOrderTypesJson,
  renderLoyaltyMessage,
  roundCashback,
  type CustomerLoyaltyView,
  type LoyaltyDateRange,
  type LoyaltyMetaHeaderSource,
  type LoyaltyOrderType,
  type LoyaltyProgramView,
  type LoyaltyRewardType,
  type LoyaltyTransactionView,
  type LoyaltyUpdatedPayload,
  type LoyaltyWhatsAppStatus,
} from "@/lib/loyalty-shared";
import { sendLinkedWhatsAppMessage } from "@/lib/whatsapp-baileys";
import {
  isBridgeConfigured,
  isDaemonEnabled,
  makeDeviceScopedJid,
  queueDaemonCommand,
  sendBridgeTextMessage,
  waitForDaemonCommand,
} from "@/lib/whatsapp-link";

export * from "@/lib/loyalty-shared";

const ORDER_LOCK_KEY = "__cieloraLoyaltyOrderLocks";
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const MAX_RETRY_COUNT = 3;

export const DEFAULT_OTP_PHONE_NUMBER_ID = "1284061438133660";
export const DEFAULT_OTP_WABA_ID = "2525727467906581";

export function getOtpSenderConfig() {
  return {
    phoneNumberId: process.env.META_OTP_PHONE_NUMBER_ID?.trim() || DEFAULT_OTP_PHONE_NUMBER_ID,
    wabaId: process.env.META_OTP_WABA_ID?.trim() || DEFAULT_OTP_WABA_ID,
    accessToken: process.env.META_OTP_ACCESS_TOKEN?.trim() || "",
    templateName: process.env.META_OTP_TEMPLATE_NAME?.trim() || null,
    templateLanguage: process.env.META_OTP_TEMPLATE_LANGUAGE?.trim() || "en",
  };
}

function getOrderLockMap(): Map<string, Promise<unknown>> {
  const g = globalThis as unknown as Record<string, Map<string, Promise<unknown>> | undefined>;
  if (!g[ORDER_LOCK_KEY]) {
    g[ORDER_LOCK_KEY] = new Map<string, Promise<unknown>>();
  }
  return g[ORDER_LOCK_KEY]!;
}

/**
 * Serializes concurrent earn/redeem settlement calls for the same tenant + orderRef
 * so duplicate webhooks or rapid double-clicks never double-credit or double-deduct.
 */
export async function withOrderLoyaltyLock<T>(
  lockKey: string,
  fn: () => Promise<T>
): Promise<T> {
  const locks = getOrderLockMap();
  const prev = locks.get(lockKey) ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => next);
  locks.set(lockKey, chained);

  try {
    await prev;
    return await fn();
  } finally {
    release();
    if (locks.get(lockKey) === chained) {
      locks.delete(lockKey);
    }
  }
}

export function defaultCountryCodeForCountry(country: string | null | undefined): string {
  switch ((country || "IN").toUpperCase()) {
    case "IN":
      return "91";
    case "US":
    case "CA":
      return "1";
    case "GB":
      return "44";
    case "AE":
      return "971";
    case "SG":
      return "65";
    case "AU":
      return "61";
    case "DE":
      return "49";
    case "FR":
      return "33";
    default:
      return "91";
  }
}

function hashOtpCode(code: string, userId: string, normalizedPhone: string): string {
  const salt = `${userId}:${normalizedPhone}`;
  const key = process.env.SESSION_SECRET || process.env.ENCRYPTION_KEY || "cielora-loyalty-otp";
  return crypto.createHmac("sha256", key).update(`${salt}:${code}`).digest("hex");
}

function verifyOtpHash(
  suppliedCode: string,
  storedHash: string,
  userId: string,
  normalizedPhone: string
): boolean {
  const expectedHex = hashOtpCode(suppliedCode, userId, normalizedPhone);
  const a = Buffer.from(expectedHex, "hex");
  const b = Buffer.from(storedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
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

type LoyaltyProgramRecord = {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  isActive: boolean;
  rewardType: string;
  cashbackValue: number;
  minOrderAmount: number;
  maxCashbackCap: number | null;
  validFrom: Date | null;
  validUntil: Date | null;
  orderTypesJson: string;
  whatsappEnabled: boolean;
  metaHeaderSource: string;
  earnTemplateName: string | null;
  redeemTemplateName: string | null;
  otpTemplateName: string | null;
  templateLanguage: string;
  messageTemplate: string | null;
  termsText: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export function serializeLoyaltyProgram(
  row: LoyaltyProgramRecord,
  stats?: LoyaltyProgramView["stats"]
): LoyaltyProgramView {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    description: row.description,
    isActive: row.isActive,
    rewardType: (row.rewardType === "FIXED" ? "FIXED" : "PERCENT") as LoyaltyRewardType,
    cashbackValue: roundCashback(row.cashbackValue),
    minOrderAmount: roundCashback(row.minOrderAmount),
    maxCashbackCap:
      typeof row.maxCashbackCap === "number" ? roundCashback(row.maxCashbackCap) : null,
    validFrom: row.validFrom ? row.validFrom.toISOString() : null,
    validUntil: row.validUntil ? row.validUntil.toISOString() : null,
    orderTypes: parseOrderTypesJson(row.orderTypesJson),
    whatsappEnabled: row.whatsappEnabled,
    metaHeaderSource: (
      row.metaHeaderSource === "CIELORA_BRAND" ? "CIELORA_BRAND" : "BUSINESS_WHATSAPP"
    ) as LoyaltyMetaHeaderSource,
    earnTemplateName: row.earnTemplateName,
    redeemTemplateName: row.redeemTemplateName,
    otpTemplateName: row.otpTemplateName,
    templateLanguage: row.templateLanguage || "en",
    messageTemplate: row.messageTemplate,
    termsText: row.termsText,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(stats ? { stats } : {}),
  };
}

function serializeTransaction(row: {
  id: string;
  programId: string | null;
  customerLoyaltyId: string;
  normalizedPhone: string;
  customerName: string | null;
  orderRef: string | null;
  orderType: string | null;
  orderAmount: number;
  type: string;
  amount: number;
  balanceAfter: number;
  whatsappStatus: string;
  whatsappMessageId: string | null;
  whatsappProvider: string | null;
  whatsappError: string | null;
  retryCount: number;
  nextRetryAt: Date | null;
  description: string | null;
  createdAt: Date;
  program?: { name: string } | null;
  customerLoyalty?: { customerPhone: string } | null;
}): LoyaltyTransactionView {
  return {
    id: row.id,
    programId: row.programId,
    programName: row.program?.name ?? null,
    customerLoyaltyId: row.customerLoyaltyId,
    normalizedPhone: row.normalizedPhone,
    customerPhone: row.customerLoyalty?.customerPhone ?? `+${row.normalizedPhone}`,
    customerName: row.customerName,
    orderRef: row.orderRef,
    orderType: row.orderType,
    orderAmount: roundCashback(row.orderAmount),
    type:
      row.type === "REDEEM" ? "REDEEM" : row.type === "ADJUST" ? "ADJUST" : "EARN",
    amount: roundCashback(row.amount),
    balanceAfter: roundCashback(row.balanceAfter),
    whatsappStatus: row.whatsappStatus as LoyaltyWhatsAppStatus,
    whatsappMessageId: row.whatsappMessageId,
    whatsappProvider: row.whatsappProvider,
    whatsappError: row.whatsappError,
    retryCount: row.retryCount,
    nextRetryAt: row.nextRetryAt ? row.nextRetryAt.toISOString() : null,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
  };
}

async function getTenantWhatsAppCaps(userId: string) {
  const [waConn, qrSessions] = await Promise.all([
    prisma.integrationConnection.findFirst({
      where: { userId, provider: "WHATSAPP_CLOUD", status: "CONNECTED" },
      select: { providerAccountId: true, encryptedConfig: true },
    }),
    prisma.whatsAppLinkSession.findMany({
      where: { userId, status: "CONNECTED", revokedAt: null },
      orderBy: [{ connectedAt: "desc" }, { createdAt: "desc" }],
      select: { id: true, deviceName: true },
      take: 5,
    }),
  ]);
  const cfg = readEncryptedJson(waConn?.encryptedConfig ?? null);
  const phoneNumberId =
    waConn?.providerAccountId ||
    (typeof cfg.accountId === "string" ? cfg.accountId : null);
  const wabaId = typeof cfg.wabaId === "string" ? cfg.wabaId.trim() : null;
  const accessToken =
    typeof cfg.apiKey === "string"
      ? cfg.apiKey.trim()
      : typeof cfg.accessToken === "string"
        ? cfg.accessToken.trim()
        : "";
  return {
    cloudConnected: Boolean(phoneNumberId && accessToken),
    phoneNumberId,
    wabaId,
    accessToken,
    qrSessions,
  };
}

async function sendLoyaltyWhatsAppDispatch(input: {
  userId: string;
  normalizedPhone: string;
  bodyText: string;
  templateName?: string | null;
  templateLanguage?: string;
  templateParams?: string[];
  isAuthOtp?: boolean;
  useOtpSender?: boolean;
}): Promise<{
  status: "SENT" | "FAILED" | "NOT_CONFIGURED";
  provider: string | null;
  messageId: string | null;
  error: string | null;
  phoneNumberId?: string | null;
  wabaId?: string | null;
}> {
  const caps = await getTenantWhatsAppCaps(input.userId);
  const otpCfg = getOtpSenderConfig();
  const to = input.normalizedPhone.replace(/\D/g, "");
  if (to.length < 7) {
    return {
      status: "FAILED",
      provider: null,
      messageId: null,
      error: "Invalid recipient phone number.",
    };
  }

  // Dedicated platform OTP sender (Phone Number ID 1284061438133660 / WABA 2525727467906581)
  const useDedicatedOtp =
    Boolean(input.useOtpSender) &&
    (Boolean(otpCfg.accessToken) ||
      (caps.cloudConnected && caps.wabaId === otpCfg.wabaId));

  const targetPhoneNumberId = useDedicatedOtp
    ? otpCfg.phoneNumberId
    : caps.phoneNumberId;
  const targetWabaId = useDedicatedOtp ? otpCfg.wabaId : caps.wabaId;
  const targetToken = useDedicatedOtp
    ? otpCfg.accessToken || caps.accessToken
    : caps.accessToken;
  const targetTemplateName =
    input.templateName || (useDedicatedOtp ? otpCfg.templateName : null);
  const targetTemplateLanguage =
    input.templateName
      ? input.templateLanguage || "en"
      : useDedicatedOtp && otpCfg.templateName
        ? otpCfg.templateLanguage
        : input.templateLanguage || "en";

  // Prefer WhatsApp Cloud API when target credentials are present
  if (targetPhoneNumberId && targetToken) {
    const version = process.env.META_GRAPH_VERSION?.trim() || "v27.0";
    const components =
      targetTemplateName && input.templateParams && input.templateParams.length > 0
        ? input.isAuthOtp
          ? [
              {
                type: "body",
                parameters: [{ type: "text", text: input.templateParams[0] }],
              },
              {
                type: "button",
                sub_type: "url",
                index: "0",
                parameters: [{ type: "text", text: input.templateParams[0] }],
              },
            ]
          : [
              {
                type: "body",
                parameters: input.templateParams.map((p) => ({
                  type: "text",
                  text: String(p || "-").slice(0, 120),
                })),
              },
            ]
        : undefined;

    const payload = targetTemplateName
      ? {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "template",
          template: {
            name: targetTemplateName,
            language: { code: targetTemplateLanguage },
            ...(components ? { components } : {}),
          },
        }
      : {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "text",
          text: { preview_url: false, body: input.bodyText.slice(0, 4000) },
        };

    try {
      const res = await fetch(
        `https://graph.facebook.com/${version}/${encodeURIComponent(targetPhoneNumberId)}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${targetToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          cache: "no-store",
          signal: AbortSignal.timeout(12_000),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string };
      };
      if (res.ok && data.messages?.[0]?.id) {
        return {
          status: "SENT",
          provider: useDedicatedOtp ? "CLOUD_API_OTP" : "CLOUD_API",
          messageId: data.messages[0].id,
          error: null,
          phoneNumberId: targetPhoneNumberId,
          wabaId: targetWabaId,
        };
      }
      return {
        status: "FAILED",
        provider: useDedicatedOtp ? "CLOUD_API_OTP" : "CLOUD_API",
        messageId: null,
        error: data.error?.message || `Meta Cloud API rejected message (HTTP ${res.status}).`,
        phoneNumberId: targetPhoneNumberId,
        wabaId: targetWabaId,
      };
    } catch (err) {
      return {
        status: "FAILED",
        provider: useDedicatedOtp ? "CLOUD_API_OTP" : "CLOUD_API",
        messageId: null,
        error: err instanceof Error ? err.message : "Network error sending WhatsApp message.",
        phoneNumberId: targetPhoneNumberId,
        wabaId: targetWabaId,
      };
    }
  }

  // Fallback: linked QR device session (when bridge/daemon is configured)
  const qr = caps.qrSessions[0];
  if (qr) {
    const rawJid = `${to}@s.whatsapp.net`;
    const scopedJid = makeDeviceScopedJid(qr.id, rawJid);
    const clientMsgId = `loyalty:${crypto.randomUUID().slice(0, 14)}`;
    try {
      if (isBridgeConfigured()) {
        const ok = await sendBridgeTextMessage(
          input.userId,
          scopedJid,
          input.bodyText,
          qr.id
        );
        return {
          status: ok ? "SENT" : "FAILED",
          provider: "QR_DEVICE",
          messageId: ok ? clientMsgId : null,
          error: ok ? null : "QR bridge could not confirm send.",
        };
      }
      if (isDaemonEnabled()) {
        const commandId = await queueDaemonCommand({
          userId: input.userId,
          sessionId: qr.id,
          type: "SEND_TEXT",
          payload: {
            recipientJid: scopedJid,
            text: input.bodyText,
            clientMsgId,
          },
          ttlMs: 25_000,
        });
        const done = await waitForDaemonCommand(commandId, 15_000);
        return {
          status: done.status === "DONE" ? "SENT" : "FAILED",
          provider: "QR_DEVICE",
          messageId: done.status === "DONE" ? clientMsgId : null,
          error:
            done.status === "DONE"
              ? null
              : done.errorMessage || "QR daemon send timed out.",
        };
      }
      const ok = await sendLinkedWhatsAppMessage(
        input.userId,
        scopedJid,
        input.bodyText,
        qr.id
      );
      return {
        status: ok ? "SENT" : "FAILED",
        provider: "QR_DEVICE",
        messageId: ok ? clientMsgId : null,
        error: ok ? null : "Linked WhatsApp device could not confirm send.",
      };
    } catch (err) {
      return {
        status: "FAILED",
        provider: "QR_DEVICE",
        messageId: null,
        error: err instanceof Error ? err.message : "QR WhatsApp send failed.",
      };
    }
  }

  return {
    status: "NOT_CONFIGURED",
    provider: null,
    messageId: null,
    error: "No WhatsApp Cloud API or linked QR device connected.",
  };
}

function nextRetryTimestamp(retryCount: number): Date {
  const backoffMin = retryCount <= 1 ? 2 : retryCount === 2 ? 10 : 30;
  return new Date(Date.now() + backoffMin * 60_000);
}

/**
 * Finds the canonical CustomerLoyalty row for a tenant, consolidating any legacy
 * phone format variants into the normalized key so balances never split.
 */
async function findCustomerByVariants(
  userId: string,
  rawPhone: string,
  country: string | null | undefined
) {
  const cc = defaultCountryCodeForCountry(country);
  const normalizedPhone = normalizeLoyaltyPhone(rawPhone, cc);
  const variants = expandPhoneVariants(rawPhone, cc);
  if (!normalizedPhone) return { normalizedPhone: "", record: null, variants: [] as string[] };

  const matches = await prisma.customerLoyalty.findMany({
    where: {
      userId,
      OR: [
        { normalizedPhone },
        ...(variants.length > 0
          ? [{ normalizedPhone: { in: variants } }, { customerPhone: { in: variants } }]
          : []),
      ],
    },
    orderBy: [{ totalVisits: "desc" }, { createdAt: "asc" }],
  });

  if (matches.length === 0) {
    return { normalizedPhone, record: null, variants };
  }
  if (matches.length === 1 && matches[0].normalizedPhone === normalizedPhone) {
    return { normalizedPhone, record: matches[0], variants };
  }

  // Consolidate multiple legacy phone variants into one canonical normalizedPhone row
  const primary =
    matches.find((m) => m.normalizedPhone === normalizedPhone) ?? matches[0];
  const extras = matches.filter((m) => m.id !== primary.id);
  if (extras.length > 0) {
    const mergedBalance = roundCashback(
      primary.cashbackBalance + extras.reduce((s, r) => s + r.cashbackBalance, 0)
    );
    const mergedEarned = roundCashback(
      primary.totalCashbackEarned + extras.reduce((s, r) => s + r.totalCashbackEarned, 0)
    );
    const mergedRedeemed = roundCashback(
      primary.totalCashbackRedeemed + extras.reduce((s, r) => s + r.totalCashbackRedeemed, 0)
    );
    const mergedVisits = primary.totalVisits + extras.reduce((s, r) => s + r.totalVisits, 0);
    const mergedOrderVal = roundCashback(
      primary.totalOrderValue + extras.reduce((s, r) => s + r.totalOrderValue, 0)
    );

    const updated = await prisma.$transaction(async (tx) => {
      for (const extra of extras) {
        await tx.loyaltyTransaction.updateMany({
          where: { customerLoyaltyId: extra.id, userId },
          data: { customerLoyaltyId: primary.id, normalizedPhone },
        });
        await tx.customerLoyalty.delete({ where: { id: extra.id } });
      }
      return tx.customerLoyalty.update({
        where: { id: primary.id },
        data: {
          normalizedPhone,
          customerPhone: formatDisplayLoyaltyPhone(normalizedPhone, cc),
          cashbackBalance: mergedBalance,
          totalCashbackEarned: mergedEarned,
          totalCashbackRedeemed: mergedRedeemed,
          totalVisits: mergedVisits,
          totalOrderValue: mergedOrderVal,
        },
      });
    });
    return { normalizedPhone, record: updated, variants };
  }

  if (primary.normalizedPhone !== normalizedPhone) {
    const migrated = await prisma.customerLoyalty.update({
      where: { id: primary.id },
      data: {
        normalizedPhone,
        customerPhone: formatDisplayLoyaltyPhone(normalizedPhone, cc),
      },
    });
    return { normalizedPhone, record: migrated, variants };
  }
  return { normalizedPhone, record: primary, variants };
}

function pickBestActiveProgram(
  programs: LoyaltyProgramRecord[],
  orderType?: LoyaltyOrderType,
  orderAmount?: number,
  now: Date = new Date()
): LoyaltyProgramRecord | null {
  const active = programs.filter((p) => {
    if (!p.isActive) return false;
    if (p.validFrom && now < p.validFrom) return false;
    if (p.validUntil && now > p.validUntil) return false;
    if (orderType && orderType !== "INVOICE") {
      const types = parseOrderTypesJson(p.orderTypesJson);
      if (types.length > 0 && !types.includes(orderType)) return false;
    }
    return true;
  });
  if (active.length === 0) return null;
  if (typeof orderAmount === "number" && orderAmount > 0) {
    let best: LoyaltyProgramRecord | null = null;
    let bestReward = -1;
    for (const prog of active) {
      const reward = computeCashbackForOrder(prog, orderAmount, orderType ?? "DINE_IN", now);
      if (reward > bestReward) {
        bestReward = reward;
        best = prog;
      }
    }
    if (best && bestReward > 0) return best;
  }
  return active[0];
}

function buildRealtimePayload(input: {
  customerPhone: string;
  customerName: string;
  cashbackBalance: number;
  totalCashbackEarned: number;
  totalCashbackRedeemed: number;
  totalVisits: number;
  program: LoyaltyProgramRecord | null;
}): LoyaltyUpdatedPayload {
  const orderTypes = input.program
    ? parseOrderTypesJson(input.program.orderTypesJson)
    : (["DINE_IN", "TAKEAWAY", "DELIVERY"] as LoyaltyOrderType[]);
  return {
    customerPhone: input.customerPhone,
    customerName: input.customerName,
    cashbackBalance: roundCashback(input.cashbackBalance),
    totalCashbackEarned: roundCashback(input.totalCashbackEarned),
    totalCashbackRedeemed: roundCashback(input.totalCashbackRedeemed),
    totalVisits: input.totalVisits,
    programName: input.program?.name ?? null,
    isProgramActive: Boolean(input.program?.isActive),
    hasActiveCashback: Boolean(input.program?.isActive) || input.cashbackBalance > 0,
    orderTypes,
    timestamp: new Date().toISOString(),
  };
}

export async function getLoyaltyOverview(userId: string) {
  const [user, programs, customers, recentTx, caps] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { workspaceName: true, currency: true, locale: true, country: true },
    }),
    prisma.loyaltyProgram.findMany({
      where: { userId },
      orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
    }),
    prisma.customerLoyalty.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      take: 250,
    }),
    prisma.loyaltyTransaction.findMany({
      where: { userId },
      include: {
        program: { select: { name: true } },
        customerLoyalty: { select: { customerPhone: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
    getTenantWhatsAppCaps(userId),
  ]);

  const txAll = await prisma.loyaltyTransaction.findMany({
    where: { userId },
    select: {
      programId: true,
      customerLoyaltyId: true,
      type: true,
      amount: true,
      orderAmount: true,
    },
  });

  const statsByProgram = new Map<
    string,
    {
      membersSet: Set<string>;
      earned: number;
      redeemed: number;
      redemptionsCount: number;
      revenue: number;
    }
  >();

  let totalCashbackIssued = 0;
  let totalRedemptionsCount = 0;
  let totalCashbackRedeemed = 0;
  let totalRevenue = 0;

  for (const t of txAll) {
    if (t.type === "EARN") {
      totalCashbackIssued += t.amount;
      totalRevenue += t.orderAmount;
    } else if (t.type === "REDEEM") {
      totalRedemptionsCount += 1;
      totalCashbackRedeemed += t.amount;
    }
    if (!t.programId) continue;
    let bucket = statsByProgram.get(t.programId);
    if (!bucket) {
      bucket = {
        membersSet: new Set(),
        earned: 0,
        redeemed: 0,
        redemptionsCount: 0,
        revenue: 0,
      };
      statsByProgram.set(t.programId, bucket);
    }
    bucket.membersSet.add(t.customerLoyaltyId);
    if (t.type === "EARN") {
      bucket.earned += t.amount;
      bucket.revenue += t.orderAmount;
    } else if (t.type === "REDEEM") {
      bucket.redeemed += t.amount;
      bucket.redemptionsCount += 1;
    }
  }

  const serializedPrograms = programs.map((p) => {
    const b = statsByProgram.get(p.id);
    return serializeLoyaltyProgram(p, {
      members: b?.membersSet.size ?? 0,
      totalCashbackEarned: roundCashback(b?.earned ?? 0),
      totalCashbackRedeemed: roundCashback(b?.redeemed ?? 0),
      redemptionsCount: b?.redemptionsCount ?? 0,
      revenueInfluenced: roundCashback(b?.revenue ?? 0),
    });
  });

  const activePrograms = serializedPrograms.filter((p) => p.isActive);

  return {
    branding: {
      businessName: user?.workspaceName || "Cielora Store",
      currency: user?.currency || "INR",
      locale: user?.locale || "en-IN",
      hasActiveProgram: activePrograms.length > 0,
      activeProgramCount: activePrograms.length,
      programs: serializedPrograms,
      whatsappCloudConnected: caps.cloudConnected,
      whatsappQrConnected: caps.qrSessions.length > 0,
    },
    metrics: {
      members: customers.length,
      totalCashback: roundCashback(totalCashbackIssued),
      totalCashbackRedeemed: roundCashback(totalCashbackRedeemed),
      redemptions: totalRedemptionsCount,
      revenue: roundCashback(totalRevenue),
    },
    programs: serializedPrograms,
    recentTransactions: recentTx.map(serializeTransaction),
    customersCount: customers.length,
  };
}

export async function getLoyaltyProgramDetails(
  userId: string,
  programId: string,
  range: LoyaltyDateRange = "30D"
) {
  const [user, program, caps] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { workspaceName: true, currency: true, locale: true },
    }),
    prisma.loyaltyProgram.findFirst({ where: { id: programId, userId } }),
    getTenantWhatsAppCaps(userId),
  ]);

  if (!program) return null;

  const startDate = getDateRangeStart(range);
  const transactions = await prisma.loyaltyTransaction.findMany({
    where: {
      userId,
      programId: program.id,
      ...(startDate ? { createdAt: { gte: startDate } } : {}),
    },
    include: {
      program: { select: { name: true } },
      customerLoyalty: {
        select: {
          id: true,
          customerPhone: true,
          customerName: true,
          cashbackBalance: true,
          totalCashbackEarned: true,
          totalCashbackRedeemed: true,
          totalVisits: true,
          totalOrderValue: true,
          lastOrderAt: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  let earnedTotal = 0;
  let redeemedTotal = 0;
  let redemptionsCount = 0;
  let revenueTotal = 0;
  const membersMap = new Map<
    string,
    {
      id: string;
      customerPhone: string;
      customerName: string;
      cashbackBalance: number;
      totalCashbackEarned: number;
      totalCashbackRedeemed: number;
      totalVisits: number;
      totalOrderValue: number;
      lastOrderAt: string | null;
    }
  >();

  const dailyBuckets = new Map<
    string,
    { date: string; earned: number; redeemed: number; revenue: number; count: number }
  >();

  for (const t of transactions) {
    if (t.type === "EARN") {
      earnedTotal += t.amount;
      revenueTotal += t.orderAmount;
    } else if (t.type === "REDEEM") {
      redeemedTotal += t.amount;
      redemptionsCount += 1;
    }
    if (t.customerLoyalty) {
      membersMap.set(t.customerLoyalty.id, {
        id: t.customerLoyalty.id,
        customerPhone: t.customerLoyalty.customerPhone,
        customerName: t.customerLoyalty.customerName,
        cashbackBalance: roundCashback(t.customerLoyalty.cashbackBalance),
        totalCashbackEarned: roundCashback(t.customerLoyalty.totalCashbackEarned),
        totalCashbackRedeemed: roundCashback(t.customerLoyalty.totalCashbackRedeemed),
        totalVisits: t.customerLoyalty.totalVisits,
        totalOrderValue: roundCashback(t.customerLoyalty.totalOrderValue),
        lastOrderAt: t.customerLoyalty.lastOrderAt
          ? t.customerLoyalty.lastOrderAt.toISOString()
          : null,
      });
    }

    const dayKey = t.createdAt.toISOString().slice(0, 10);
    let day = dailyBuckets.get(dayKey);
    if (!day) {
      day = { date: dayKey, earned: 0, redeemed: 0, revenue: 0, count: 0 };
      dailyBuckets.set(dayKey, day);
    }
    day.count += 1;
    if (t.type === "EARN") {
      day.earned = roundCashback(day.earned + t.amount);
      day.revenue = roundCashback(day.revenue + t.orderAmount);
    } else if (t.type === "REDEEM") {
      day.redeemed = roundCashback(day.redeemed + t.amount);
    }
  }

  const chartSeries = Array.from(dailyBuckets.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  return {
    branding: {
      businessName: user?.workspaceName || "Cielora Store",
      currency: user?.currency || "INR",
      locale: user?.locale || "en-IN",
      whatsappCloudConnected: caps.cloudConnected,
      whatsappQrConnected: caps.qrSessions.length > 0,
    },
    program: serializeLoyaltyProgram(program, {
      members: membersMap.size,
      totalCashbackEarned: roundCashback(earnedTotal),
      totalCashbackRedeemed: roundCashback(redeemedTotal),
      redemptionsCount,
      revenueInfluenced: roundCashback(revenueTotal),
    }),
    range,
    kpis: {
      members: membersMap.size,
      totalCashbackEarned: roundCashback(earnedTotal),
      totalCashbackRedeemed: roundCashback(redeemedTotal),
      redemptionsCount,
      revenueInfluenced: roundCashback(revenueTotal),
    },
    chartSeries,
    customers: Array.from(membersMap.values()).sort(
      (a, b) => b.cashbackBalance - a.cashbackBalance
    ),
    transactions: transactions.map(serializeTransaction),
  };
}

export async function getCustomerLoyaltySummary(
  userId: string,
  rawPhone: string,
  orderType?: LoyaltyOrderType
): Promise<CustomerLoyaltyView | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { country: true },
  });
  const { normalizedPhone, record } = await findCustomerByVariants(
    userId,
    rawPhone,
    user?.country
  );
  if (!normalizedPhone) return null;

  const programs = await prisma.loyaltyProgram.findMany({
    where: { userId, isActive: true },
    orderBy: { createdAt: "desc" },
  });
  const activeProgram = pickBestActiveProgram(programs, orderType);
  const cc = defaultCountryCodeForCountry(user?.country);

  const transactions = record
    ? await prisma.loyaltyTransaction.findMany({
        where: { userId, customerLoyaltyId: record.id },
        include: {
          program: { select: { name: true } },
          customerLoyalty: { select: { customerPhone: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 30,
      })
    : [];

  return {
    customerPhone: record?.customerPhone ?? formatDisplayLoyaltyPhone(normalizedPhone, cc),
    normalizedPhone,
    customerName: record?.customerName ?? "New Customer",
    cashbackBalance: roundCashback(record?.cashbackBalance ?? 0),
    totalCashbackEarned: roundCashback(record?.totalCashbackEarned ?? 0),
    totalCashbackRedeemed: roundCashback(record?.totalCashbackRedeemed ?? 0),
    totalVisits: record?.totalVisits ?? 0,
    totalOrderValue: roundCashback(record?.totalOrderValue ?? 0),
    lastOrderAt: record?.lastOrderAt ? record.lastOrderAt.toISOString() : null,
    programName: activeProgram?.name ?? null,
    isProgramActive: Boolean(activeProgram?.isActive),
    hasActiveCashback: Boolean(activeProgram?.isActive) || (record?.cashbackBalance ?? 0) > 0,
    orderTypes: activeProgram
      ? parseOrderTypesJson(activeProgram.orderTypesJson)
      : ["DINE_IN", "TAKEAWAY", "DELIVERY"],
    transactions: transactions.map(serializeTransaction),
    timestamp: new Date().toISOString(),
  };
}

export async function sendRedemptionOtp(
  userId: string,
  input: {
    phone: string;
    amount: number;
    programId?: string | null;
    orderRef?: string | null;
    customerName?: string | null;
  }
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { country: true, currency: true, locale: true, workspaceName: true },
  });
  const cc = defaultCountryCodeForCountry(user?.country);
  const { normalizedPhone, record } = await findCustomerByVariants(
    userId,
    input.phone,
    user?.country
  );
  if (!normalizedPhone) {
    return { ok: false as const, status: 400, error: "Enter a valid customer phone number." };
  }
  const requestedAmount = roundCashback(input.amount);
  if (requestedAmount <= 0) {
    return { ok: false as const, status: 400, error: "Redemption amount must be greater than 0." };
  }
  if (!record || record.cashbackBalance < requestedAmount) {
    return {
      ok: false as const,
      status: 400,
      error: `Insufficient cashback balance. Available: ${formatMajorMoney(
        record?.cashbackBalance ?? 0,
        user?.currency || "INR",
        user?.locale || "en-IN"
      )}.`,
    };
  }

  // Enforce 60s resend cooldown per customer
  const recentOtp = await prisma.loyaltyOtp.findFirst({
    where: { userId, normalizedPhone, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (recentOtp && recentOtp.resendAvailableAt > new Date()) {
    const waitSec = Math.ceil((recentOtp.resendAvailableAt.getTime() - Date.now()) / 1000);
    return {
      ok: false as const,
      status: 429,
      error: `Please wait ${waitSec}s before requesting another OTP.`,
      retryAfterSec: waitSec,
    };
  }

  const code = String(crypto.randomInt(1000, 10000));
  const now = new Date();
  const otpRow = await prisma.loyaltyOtp.create({
    data: {
      userId,
      normalizedPhone,
      programId: input.programId ?? null,
      orderRef: input.orderRef ?? null,
      amount: requestedAmount,
      codeHash: hashOtpCode(code, userId, normalizedPhone),
      expiresAt: new Date(now.getTime() + OTP_TTL_MS),
      resendAvailableAt: new Date(now.getTime() + OTP_RESEND_COOLDOWN_MS),
    },
  });

  const program = input.programId
    ? await prisma.loyaltyProgram.findFirst({ where: { id: input.programId, userId } })
    : await prisma.loyaltyProgram.findFirst({
        where: { userId, isActive: true },
        orderBy: { createdAt: "desc" },
      });

  const businessName = user?.workspaceName || "Cielora Store";
  const formattedAmt = formatMajorMoney(
    requestedAmount,
    user?.currency || "INR",
    user?.locale || "en-IN"
  );
  const bodyText = `Your OTP to redeem ${formattedAmt} cashback at ${businessName} is ${code}. Valid for 5 minutes. Do not share this code.`;

  const waRes = await sendLoyaltyWhatsAppDispatch({
    userId,
    normalizedPhone,
    bodyText,
    templateName: program?.otpTemplateName ?? null,
    templateLanguage: program?.templateLanguage || "en",
    templateParams: [code],
    isAuthOtp: Boolean(program?.otpTemplateName || getOtpSenderConfig().templateName),
    useOtpSender: true,
  });

  // Never expose plaintext OTP in production; only surface local dev preview when WhatsApp is unconfigured
  const allowDevPreview =
    process.env.NODE_ENV !== "production" && waRes.status === "NOT_CONFIGURED";

  return {
    ok: true as const,
    stageId: otpRow.id,
    normalizedPhone,
    customerPhone: record.customerPhone,
    amount: requestedAmount,
    expiresAt: otpRow.expiresAt.toISOString(),
    resendCooldownSec: 60,
    whatsappStatus: waRes.status,
    whatsappProvider: waRes.provider,
    whatsappError: waRes.error,
    otpPhoneNumberId: waRes.phoneNumberId ?? getOtpSenderConfig().phoneNumberId,
    otpWabaId: waRes.wabaId ?? getOtpSenderConfig().wabaId,
    ...(allowDevPreview ? { devOtpPreview: code } : {}),
  };
}

export async function verifyRedemptionOtp(
  userId: string,
  input: {
    phone: string;
    stageId: string;
    otp: string;
  }
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { country: true },
  });
  const cc = defaultCountryCodeForCountry(user?.country);
  const normalizedPhone = normalizeLoyaltyPhone(input.phone, cc);
  const otpRow = await prisma.loyaltyOtp.findFirst({
    where: { id: input.stageId, userId, normalizedPhone },
  });

  if (!otpRow) {
    return { ok: false as const, status: 404, error: "OTP session not found." };
  }
  if (otpRow.consumedAt) {
    return { ok: false as const, status: 409, error: "This OTP has already been used." };
  }
  if (otpRow.expiresAt < new Date()) {
    return { ok: false as const, status: 410, error: "OTP expired. Please request a new code." };
  }
  if (otpRow.attempts >= OTP_MAX_ATTEMPTS) {
    return {
      ok: false as const,
      status: 429,
      error: "Too many incorrect attempts. Request a new OTP.",
    };
  }

  const valid = verifyOtpHash(input.otp.trim(), otpRow.codeHash, userId, normalizedPhone);
  if (!valid) {
    await prisma.loyaltyOtp.update({
      where: { id: otpRow.id },
      data: { attempts: { increment: 1 } },
    });
    return { ok: false as const, status: 400, error: "Incorrect OTP code. Please try again." };
  }

  await prisma.loyaltyOtp.update({
    where: { id: otpRow.id },
    data: { verifiedAt: new Date() },
  });

  return {
    ok: true as const,
    verified: true,
    stageId: otpRow.id,
    discountAmount: roundCashback(otpRow.amount),
    pointsToRedeem: roundCashback(otpRow.amount),
    normalizedPhone,
  };
}

export interface AwardPointsOrderInput {
  userId: string;
  orderRef: string;
  customerPhone: string;
  customerName?: string | null;
  orderAmount: number;
  orderType?: LoyaltyOrderType;
  programId?: string | null;
  loyaltyDiscountAmount?: number;
  loyaltyPointsRedeemed?: number;
  loyaltyStageId?: string | null;
  requireVerifiedOtp?: boolean;
  sendWhatsApp?: boolean;
}

/**
 * Two-phase atomic order loyalty settlement:
 *  Phase 1: Redeem cashback first (idempotent via redeemKey / idempotencyKey)
 *  Phase 2: Earn new cashback on net payable amount (idempotent via earnKey / idempotencyKey)
 *  Then sends ONE consolidated WhatsApp notification and emits 'loyalty:updated' to the tenant room.
 */
export async function awardPointsForCompletedOrder(input: AwardPointsOrderInput) {
  const lockKey = `${input.userId}:${input.orderRef}`;
  return withOrderLoyaltyLock(lockKey, async () => {
    const user = await prisma.user.findUnique({
      where: { id: input.userId },
      select: { country: true, currency: true, locale: true, workspaceName: true },
    });
    const cc = defaultCountryCodeForCountry(user?.country);
    const currency = user?.currency || "INR";
    const locale = user?.locale || "en-IN";
    const businessName = user?.workspaceName || "Cielora Store";

    const { normalizedPhone, record: existingCustomer } = await findCustomerByVariants(
      input.userId,
      input.customerPhone,
      user?.country
    );
    if (!normalizedPhone) {
      return { ok: false as const, status: 400, error: "Valid customer phone number is required." };
    }

    const orderAmount = roundCashback(Math.max(0, input.orderAmount));
    const orderType: LoyaltyOrderType = input.orderType ?? "DINE_IN";
    const earnIdemKey = `earn:${input.userId}:${input.orderRef}`;
    const redeemIdemKey = `redeem:${input.userId}:${input.orderRef}`;
    const requestedRedeem = roundCashback(
      Math.max(0, input.loyaltyDiscountAmount ?? input.loyaltyPointsRedeemed ?? 0)
    );

    const programs = await prisma.loyaltyProgram.findMany({
      where: { userId: input.userId, isActive: true },
      orderBy: { createdAt: "desc" },
    });
    const explicitProgram = input.programId
      ? programs.find((p) => p.id === input.programId) ?? null
      : null;
    const selectedProgram =
      explicitProgram ?? pickBestActiveProgram(programs, orderType, orderAmount);

    const displayPhone = formatDisplayLoyaltyPhone(normalizedPhone, cc);
    const resolvedName =
      input.customerName?.trim() || existingCustomer?.customerName || "Valued Customer";

    // Optional OTP enforcement for cashier redemptions
    let verifiedOtpId: string | null = null;
    if (requestedRedeem > 0 && input.requireVerifiedOtp) {
      if (!input.loyaltyStageId) {
        return {
          ok: false as const,
          status: 400,
          error: "OTP verification is required before redeeming cashback.",
        };
      }
      const otpRow = await prisma.loyaltyOtp.findFirst({
        where: { id: input.loyaltyStageId, userId: input.userId, normalizedPhone },
      });
      if (!otpRow || !otpRow.verifiedAt || otpRow.consumedAt || otpRow.expiresAt < new Date()) {
        return {
          ok: false as const,
          status: 400,
          error: "Verified OTP session is missing, expired, or already consumed.",
        };
      }
      if (Math.abs(roundCashback(otpRow.amount) - requestedRedeem) > 0.01) {
        return {
          ok: false as const,
          status: 400,
          error: "Redemption amount does not match the verified OTP amount.",
        };
      }
      verifiedOtpId = otpRow.id;
    }

    const txResult = await prisma.$transaction(async (tx) => {
      let customer = existingCustomer
        ? await tx.customerLoyalty.findUnique({ where: { id: existingCustomer.id } })
        : null;

      if (!customer) {
        customer = await tx.customerLoyalty.create({
          data: {
            userId: input.userId,
            normalizedPhone,
            customerPhone: displayPhone,
            customerName: resolvedName,
            cashbackBalance: 0,
            totalCashbackEarned: 0,
            totalCashbackRedeemed: 0,
            totalVisits: 0,
            totalOrderValue: 0,
          },
        });
      } else if (
        input.customerName?.trim() &&
        (customer.customerName === "Valued Customer" || customer.customerName === "New Customer")
      ) {
        customer = await tx.customerLoyalty.update({
          where: { id: customer.id },
          data: { customerName: input.customerName.trim() },
        });
      }

      let balance = roundCashback(customer.cashbackBalance);
      let totalEarned = roundCashback(customer.totalCashbackEarned);
      let totalRedeemed = roundCashback(customer.totalCashbackRedeemed);
      let visits = customer.totalVisits;
      let totalOrderVal = roundCashback(customer.totalOrderValue);
      let redeemedTx = null as null | Awaited<ReturnType<typeof tx.loyaltyTransaction.create>>;
      let earnedTx = null as null | Awaited<ReturnType<typeof tx.loyaltyTransaction.create>>;
      let actualRedeemed = 0;
      let actualEarned = 0;
      let alreadyProcessed = false;

      // Phase 1: Redeem first (idempotent)
      const existingRedeem = await tx.loyaltyTransaction.findUnique({
        where: { idempotencyKey: redeemIdemKey },
      });
      if (existingRedeem) {
        alreadyProcessed = true;
        actualRedeemed = existingRedeem.amount;
        redeemedTx = existingRedeem;
      } else if (requestedRedeem > 0) {
        actualRedeemed = roundCashback(Math.min(requestedRedeem, balance, orderAmount));
        if (actualRedeemed > 0) {
          balance = roundCashback(balance - actualRedeemed);
          totalRedeemed = roundCashback(totalRedeemed + actualRedeemed);
          redeemedTx = await tx.loyaltyTransaction.create({
            data: {
              userId: input.userId,
              programId: selectedProgram?.id ?? null,
              customerLoyaltyId: customer.id,
              normalizedPhone,
              customerName: customer.customerName,
              orderRef: input.orderRef,
              orderType,
              orderAmount,
              type: "REDEEM",
              amount: actualRedeemed,
              balanceAfter: balance,
              idempotencyKey: redeemIdemKey,
              redeemKey: redeemIdemKey,
              whatsappStatus: "PENDING",
              description: `Redeemed cashback on order ${input.orderRef}`,
            },
          });
          if (verifiedOtpId) {
            await tx.loyaltyOtp.update({
              where: { id: verifiedOtpId },
              data: { consumedAt: new Date() },
            });
          }
        }
      }

      // Phase 2: Earn second on net payable amount (idempotent)
      const existingEarn = await tx.loyaltyTransaction.findUnique({
        where: { idempotencyKey: earnIdemKey },
      });
      if (existingEarn) {
        alreadyProcessed = true;
        actualEarned = existingEarn.amount;
        earnedTx = existingEarn;
      } else if (orderAmount > 0) {
        const netPayable = roundCashback(Math.max(0, orderAmount - actualRedeemed));
        actualEarned = selectedProgram
          ? computeCashbackForOrder(selectedProgram, netPayable, orderType)
          : 0;
        visits += 1;
        totalOrderVal = roundCashback(totalOrderVal + orderAmount);
        if (actualEarned > 0) {
          balance = roundCashback(balance + actualEarned);
          totalEarned = roundCashback(totalEarned + actualEarned);
          earnedTx = await tx.loyaltyTransaction.create({
            data: {
              userId: input.userId,
              programId: selectedProgram?.id ?? null,
              customerLoyaltyId: customer.id,
              normalizedPhone,
              customerName: customer.customerName,
              orderRef: input.orderRef,
              orderType,
              orderAmount: netPayable,
              type: "EARN",
              amount: actualEarned,
              balanceAfter: balance,
              idempotencyKey: earnIdemKey,
              earnKey: earnIdemKey,
              whatsappStatus: "PENDING",
              description: `Earned cashback on order ${input.orderRef}`,
            },
          });
        }
      }

      const updatedCustomer = await tx.customerLoyalty.update({
        where: { id: customer.id },
        data: {
          cashbackBalance: balance,
          totalCashbackEarned: totalEarned,
          totalCashbackRedeemed: totalRedeemed,
          totalVisits: visits,
          totalOrderValue: totalOrderVal,
          lastOrderAt: new Date(),
        },
      });

      return {
        updatedCustomer,
        redeemedTx,
        earnedTx,
        actualRedeemed,
        actualEarned,
        alreadyProcessed,
      };
    });

    // Send a SINGLE consolidated WhatsApp notification for the settlement
    const primaryTx = txResult.earnedTx ?? txResult.redeemedTx;
    let waOutcome: {
      status: "SENT" | "FAILED" | "NOT_CONFIGURED" | "SKIPPED";
      provider: string | null;
      messageId: string | null;
      error: string | null;
    } = {
      status: "SKIPPED",
      provider: null,
      messageId: null,
      error: null,
    };

    const shouldSendWa =
      input.sendWhatsApp !== false &&
      Boolean(primaryTx) &&
      !txResult.alreadyProcessed &&
      (selectedProgram ? selectedProgram.whatsappEnabled : true);

    if (primaryTx && shouldSendWa) {
      const earnedStr = formatMajorMoney(txResult.actualEarned, currency, locale);
      const redeemedStr = formatMajorMoney(txResult.actualRedeemed, currency, locale);
      const orderStr = formatMajorMoney(orderAmount, currency, locale);
      const balanceStr = formatMajorMoney(txResult.updatedCustomer.cashbackBalance, currency, locale);

      let messageText = "";
      let templateName: string | null = null;
      let templateParams: string[] = [];

      if (txResult.actualEarned > 0 && txResult.actualRedeemed > 0) {
        messageText = `Hi ${txResult.updatedCustomer.customerName}! ${redeemedStr} cashback was redeemed and you earned ${earnedStr} cashback on your ${orderStr} order at ${businessName}. New balance: ${balanceStr}.`;
        templateName = selectedProgram?.earnTemplateName ?? null;
        templateParams = [
          txResult.updatedCustomer.customerName,
          earnedStr,
          orderStr,
          balanceStr,
        ];
      } else if (txResult.actualEarned > 0) {
        const tpl = selectedProgram?.messageTemplate || defaultEarnMessageTemplate();
        messageText = renderLoyaltyMessage(tpl, {
          name: txResult.updatedCustomer.customerName,
          businessName,
          cashback: earnedStr,
          orderAmount: orderStr,
          balance: balanceStr,
        });
        templateName = selectedProgram?.earnTemplateName ?? null;
        templateParams = [
          txResult.updatedCustomer.customerName,
          earnedStr,
          orderStr,
          balanceStr,
        ];
      } else {
        messageText = renderLoyaltyMessage(defaultRedeemMessageTemplate(), {
          name: txResult.updatedCustomer.customerName,
          businessName,
          redeemed: redeemedStr,
          orderAmount: orderStr,
          balance: balanceStr,
        });
        templateName = selectedProgram?.redeemTemplateName ?? null;
        templateParams = [
          txResult.updatedCustomer.customerName,
          redeemedStr,
          orderStr,
          balanceStr,
        ];
      }

      const dispatch = await sendLoyaltyWhatsAppDispatch({
        userId: input.userId,
        normalizedPhone,
        bodyText: messageText,
        templateName,
        templateLanguage: selectedProgram?.templateLanguage || "en",
        templateParams,
      });
      waOutcome = dispatch;

      const updateData = {
        whatsappStatus: dispatch.status,
        whatsappProvider: dispatch.provider,
        whatsappMessageId: dispatch.messageId,
        whatsappError: dispatch.error ? dispatch.error.slice(0, 280) : null,
        nextRetryAt: dispatch.status === "FAILED" ? nextRetryTimestamp(1) : null,
      };
      if (txResult.earnedTx) {
        await prisma.loyaltyTransaction.update({
          where: { id: txResult.earnedTx.id },
          data: updateData,
        });
      }
      if (txResult.redeemedTx && txResult.redeemedTx.id !== txResult.earnedTx?.id) {
        await prisma.loyaltyTransaction.update({
          where: { id: txResult.redeemedTx.id },
          data: {
            whatsappStatus: txResult.earnedTx ? "SKIPPED" : dispatch.status,
            whatsappProvider: txResult.earnedTx ? null : dispatch.provider,
            whatsappMessageId: txResult.earnedTx ? null : dispatch.messageId,
            whatsappError: txResult.earnedTx
              ? null
              : dispatch.error
                ? dispatch.error.slice(0, 280)
                : null,
            nextRetryAt:
              !txResult.earnedTx && dispatch.status === "FAILED" ? nextRetryTimestamp(1) : null,
          },
        });
      }
    } else if (primaryTx && !txResult.alreadyProcessed && !shouldSendWa) {
      await prisma.loyaltyTransaction.updateMany({
        where: {
          id: {
            in: [txResult.earnedTx?.id, txResult.redeemedTx?.id].filter(Boolean) as string[],
          },
        },
        data: { whatsappStatus: "SKIPPED", nextRetryAt: null },
      });
    }

    const payload = buildRealtimePayload({
      customerPhone: txResult.updatedCustomer.customerPhone,
      customerName: txResult.updatedCustomer.customerName,
      cashbackBalance: txResult.updatedCustomer.cashbackBalance,
      totalCashbackEarned: txResult.updatedCustomer.totalCashbackEarned,
      totalCashbackRedeemed: txResult.updatedCustomer.totalCashbackRedeemed,
      totalVisits: txResult.updatedCustomer.totalVisits,
      program: selectedProgram,
    });
    emitLoyaltyUpdated(input.userId, payload);

    return {
      ok: true as const,
      alreadyProcessed: txResult.alreadyProcessed,
      redeemedAmount: txResult.actualRedeemed,
      earnedAmount: txResult.actualEarned,
      whatsappStatus: waOutcome.status,
      whatsappError: waOutcome.error,
      customer: payload,
      earnedTransactionId: txResult.earnedTx?.id ?? null,
      redeemedTransactionId: txResult.redeemedTx?.id ?? null,
    };
  });
}

export async function retryCashbackNotification(userId: string, txId: string) {
  const txRow = await prisma.loyaltyTransaction.findFirst({
    where: { id: txId, userId },
    include: {
      program: true,
      customerLoyalty: true,
      user: { select: { workspaceName: true, currency: true, locale: true } },
    },
  });
  if (!txRow) {
    return { ok: false as const, status: 404, error: "Transaction not found." };
  }

  const businessName = txRow.user.workspaceName || "Cielora Store";
  const currency = txRow.user.currency || "INR";
  const locale = txRow.user.locale || "en-IN";
  const amtStr = formatMajorMoney(txRow.amount, currency, locale);
  const orderStr = formatMajorMoney(txRow.orderAmount, currency, locale);
  const balStr = formatMajorMoney(txRow.balanceAfter, currency, locale);

  const isRedeem = txRow.type === "REDEEM";
  const tpl = isRedeem
    ? defaultRedeemMessageTemplate()
    : txRow.program?.messageTemplate || defaultEarnMessageTemplate();
  const text = renderLoyaltyMessage(tpl, {
    name: txRow.customerName || txRow.customerLoyalty.customerName,
    businessName,
    cashback: isRedeem ? undefined : amtStr,
    redeemed: isRedeem ? amtStr : undefined,
    orderAmount: orderStr,
    balance: balStr,
  });

  const dispatch = await sendLoyaltyWhatsAppDispatch({
    userId,
    normalizedPhone: txRow.normalizedPhone,
    bodyText: text,
    templateName: isRedeem
      ? txRow.program?.redeemTemplateName ?? null
      : txRow.program?.earnTemplateName ?? null,
    templateLanguage: txRow.program?.templateLanguage || "en",
    templateParams: [
      txRow.customerName || txRow.customerLoyalty.customerName,
      amtStr,
      orderStr,
      balStr,
    ],
  });

  const nextRetries = txRow.retryCount + 1;
  const updated = await prisma.loyaltyTransaction.update({
    where: { id: txRow.id },
    data: {
      whatsappStatus: dispatch.status,
      whatsappProvider: dispatch.provider,
      whatsappMessageId: dispatch.messageId ?? txRow.whatsappMessageId,
      whatsappError: dispatch.error ? dispatch.error.slice(0, 280) : null,
      retryCount: nextRetries,
      nextRetryAt:
        dispatch.status === "FAILED" && nextRetries < MAX_RETRY_COUNT
          ? nextRetryTimestamp(nextRetries)
          : null,
    },
    include: {
      program: { select: { name: true } },
      customerLoyalty: { select: { customerPhone: true } },
    },
  });

  return { ok: true as const, transaction: serializeTransaction(updated), dispatch };
}

export async function retryPendingLoyaltyNotifications(limit = 25) {
  const due = await prisma.loyaltyTransaction.findMany({
    where: {
      whatsappStatus: "FAILED",
      retryCount: { lt: MAX_RETRY_COUNT },
      nextRetryAt: { lte: new Date() },
    },
    orderBy: { nextRetryAt: "asc" },
    take: limit,
    select: { id: true, userId: true },
  });

  let retried = 0;
  let succeeded = 0;
  for (const row of due) {
    retried += 1;
    const res = await retryCashbackNotification(row.userId, row.id);
    if (res.ok && res.dispatch.status === "SENT") {
      succeeded += 1;
    }
  }
  return { checked: due.length, retried, succeeded };
}

export async function handleLoyaltyWhatsAppWebhookStatus(
  messageId: string,
  statusRaw: string,
  errorMsg?: string | null
): Promise<boolean> {
  if (!messageId) return false;
  const status = statusRaw.toUpperCase();
  const mapped: LoyaltyWhatsAppStatus | null =
    status === "SENT"
      ? "SENT"
      : status === "DELIVERED"
        ? "DELIVERED"
        : status === "READ"
          ? "READ"
          : status === "FAILED"
            ? "FAILED"
            : null;
  if (!mapped) return false;

  const updated = await prisma.loyaltyTransaction.updateMany({
    where: { whatsappMessageId: messageId },
    data: {
      whatsappStatus: mapped,
      ...(mapped === "FAILED" && errorMsg
        ? { whatsappError: errorMsg.slice(0, 280), nextRetryAt: nextRetryTimestamp(1) }
        : mapped === "DELIVERED" || mapped === "READ"
          ? { whatsappError: null, nextRetryAt: null }
          : {}),
    },
  });
  return updated.count > 0;
}

function buildQuickSelectionDigest(couponEntryIds: string[]): string {
  const sorted = [...new Set(couponEntryIds.map((x) => x.trim()).filter(Boolean))].sort();
  if (sorted.length === 0) return "QL:NONE";
  const hash = crypto.createHash("sha256").update(sorted.join(",")).digest("hex").slice(0, 24);
  return `QL:${hash}`;
}

function phoneTailMatches(candidate: string | undefined | null, normalizedPhone: string): boolean {
  if (!candidate) return false;
  const a = candidate.replace(/\D/g, "");
  const b = normalizedPhone.replace(/\D/g, "");
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 10 && b.length >= 10) {
    return a.slice(-10) === b.slice(-10);
  }
  return false;
}

export interface CustomerCouponRecord {
  logId: string;
  entryId: string;
  campaignId: string;
  campaignName: string;
  slug: string;
  rewardLabel: string;
  rewardDescription: string;
  couponCode: string;
  sliceColor: string;
  isNoPrize: boolean;
  expiresDays: number;
  expiresAt: string | null;
  redemptionStatus: "ACTIVE" | "REDEEMED" | "EXPIRED" | "NO_PRIZE";
  redeemed: boolean;
  redeemedAt: string | null;
  spunAt: string;
  gameType: "SPIN_WHEEL" | "JELLY_POP";
}

function isGenericCustomerName(name: string | null | undefined): boolean {
  if (!name) return true;
  const clean = name.trim().toLowerCase();
  return !clean || clean === "new customer" || clean === "valued customer" || clean === "customer";
}

function phoneTailDigits(raw: string): string {
  const digits = String(raw || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function parseLeadNoteCoupons(
  lead: { id: string; notes: string | null; createdAt: Date },
  existingCodes: Set<string>,
  campBySlug: Map<
    string,
    { id: string; name: string; expiresDays: number; slices: Array<{ label: string; color: string; description?: string }> }
  >
): CustomerCouponRecord[] {
  if (!lead.notes) return [];
  const results: CustomerCouponRecord[] = [];
  const lines = lead.notes.split(/\r?\n/);
  const re = /Spin\s*&\s*Win\s*\(([^)]*)\)\s*·\s*Reward:\s*([^·|]+?)\s*·\s*Coupon:\s*([A-Z0-9-]+)/i;

  lines.forEach((line, idx) => {
    const m = line.match(re);
    if (!m) return;
    const slug = (m[1] || "").trim();
    const rewardLabel = (m[2] || "").trim() || "Reward";
    const couponCode = (m[3] || "").trim().toUpperCase();
    if (!couponCode || couponCode === "TRY-AGAIN" || existingCodes.has(couponCode)) return;
    existingCodes.add(couponCode);

    const camp = campBySlug.get(slug);
    const expiresDays = camp?.expiresDays ?? 7;
    const slice = camp?.slices.find(
      (s) => s.label.toLowerCase() === rewardLabel.toLowerCase()
    );
    const spunAt = lead.createdAt.toISOString();
    const isRedeemedInNote = Boolean(
      lead.notes && lead.notes.includes(`[REDEEMED ${couponCode} `)
    );
    const red = getRewardRedemptionStatus(
      { isNoPrize: false, redeemed: isRedeemedInNote, spunAt },
      expiresDays
    );

    results.push({
      logId: `lead:${lead.id}:${idx}`,
      entryId: `lead_${lead.id}_${couponCode}`,
      campaignId: camp?.id || "",
      campaignName: camp?.name || slug || "Spin & Win",
      slug,
      rewardLabel,
      rewardDescription: slice?.description || "",
      couponCode,
      sliceColor: slice?.color || "#7C3AED",
      isNoPrize: false,
      expiresDays,
      expiresAt: red.expiresAt,
      redemptionStatus: red.status,
      redeemed: isRedeemedInNote,
      redeemedAt: null,
      spunAt,
      gameType: "SPIN_WHEEL",
    });
  });

  return results;
}

export async function getCustomerCouponsForPhone(
  userId: string,
  rawPhone: string
): Promise<CustomerCouponRecord[]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { country: true },
  });
  const cc = defaultCountryCodeForCountry(user?.country);
  const normalizedPhone = normalizeLoyaltyPhone(rawPhone, cc);
  if (!normalizedPhone) return [];
  const tail = phoneTailDigits(normalizedPhone);

  const [campaigns, logs, matchingLeads] = await Promise.all([
    prisma.campaign.findMany({
      where: { userId, type: GAMIFICATION_CAMPAIGN_TYPE },
      select: { id: true, name: true, footerText: true, actionsJson: true },
    }),
    // Do NOT restrict entityType so legacy/custom spin records are always discovered
    prisma.auditLog.findMany({
      where: {
        userId,
        action: GAMIFICATION_SPIN_ACTION,
      },
      orderBy: { createdAt: "desc" },
      take: 5000,
      select: { id: true, entityId: true, metadataJson: true, createdAt: true },
    }),
    prisma.lead.findMany({
      where: {
        userId,
        OR: [
          { phone: rawPhone.trim() },
          { phone: `+${normalizedPhone}` },
          { phone: normalizedPhone },
          ...(tail.length >= 7 ? [{ phone: { endsWith: tail } }] : []),
        ],
      },
      orderBy: { updatedAt: "desc" },
      take: 25,
      select: { id: true, notes: true, createdAt: true },
    }),
  ]);

  const campMap = new Map(
    campaigns.map((c) => {
      const config = decodeSpinConfig(c.actionsJson, c.footerText || "spin");
      return [
        c.id,
        {
          id: c.id,
          name: c.name,
          config,
        },
      ];
    })
  );
  const campBySlug = new Map(
    Array.from(campMap.values()).map((c) => [
      c.config.slug,
      {
        id: c.id,
        name: c.name,
        expiresDays: c.config.expiresDays,
        slices: c.config.slices,
      },
    ])
  );

  const coupons: CustomerCouponRecord[] = [];
  const seenCodes = new Set<string>();

  for (const row of logs) {
    if (!row.metadataJson) continue;
    try {
      const e = JSON.parse(row.metadataJson) as Partial<SpinEntryRecord>;
      if (!phoneTailMatches(e.phone, normalizedPhone)) continue;
      const code = String(e.couponCode || "").trim().toUpperCase();
      if (e.isNoPrize || code === "TRY-AGAIN") continue;

      const meta =
        (row.entityId ? campMap.get(row.entityId) : undefined) ??
        (e.slug ? Array.from(campMap.values()).find((c) => c.config.slug === e.slug) : undefined);
      const expiresDays = meta?.config.expiresDays ?? 7;
      const slice =
        meta?.config.slices.find((s) => s.id === e.rewardSliceId) ??
        meta?.config.slices.find((s) => s.label === e.rewardLabel);
      const spunAt = e.spunAt || row.createdAt.toISOString();
      const red = getRewardRedemptionStatus(
        {
          isNoPrize: Boolean(e.isNoPrize),
          redeemed: e.redeemed === true,
          spunAt,
        },
        expiresDays
      );

      if (code) seenCodes.add(code);
      coupons.push({
        logId: row.id,
        entryId: e.entryId || row.id,
        campaignId: row.entityId || meta?.id || "",
        campaignName: meta?.name || e.slug || "Spin & Win",
        slug: meta?.config.slug || e.slug || "",
        rewardLabel: e.rewardLabel || "Reward",
        rewardDescription: slice?.description || "",
        couponCode: code,
        sliceColor: slice?.color || "#7C3AED",
        isNoPrize: false,
        expiresDays,
        expiresAt: red.expiresAt,
        redemptionStatus: red.status,
        redeemed: e.redeemed === true,
        redeemedAt: e.redeemedAt ?? null,
        spunAt,
        gameType: e.gameType === "JELLY_POP" ? "JELLY_POP" : "SPIN_WHEEL",
      });
    } catch {
      continue;
    }
  }

  // Fallback: recover any coupon logged only in Lead.notes (deduplicated by couponCode)
  for (const lead of matchingLeads) {
    coupons.push(...parseLeadNoteCoupons(lead, seenCodes, campBySlug));
  }

  const rank: Record<CustomerCouponRecord["redemptionStatus"], number> = {
    ACTIVE: 0,
    EXPIRED: 1,
    REDEEMED: 2,
    NO_PRIZE: 3,
  };
  return coupons.sort(
    (a, b) => rank[a.redemptionStatus] - rank[b.redemptionStatus] || Date.parse(b.spunAt) - Date.parse(a.spunAt)
  );
}

/**
 * Unified customer lookup for Quick Loyalty & Cashier Desk:
 * resolves customer name from Loyalty -> Lead CRM -> Spin & Win entries -> WhatsApp chat,
 * and returns cashback summary + all gamification coupons won by that phone number.
 */
export async function lookupCustomerProfileAndCoupons(
  userId: string,
  rawPhone: string,
  orderType: LoyaltyOrderType = "DINE_IN"
) {
  const [profile, customer] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { workspaceName: true, currency: true, locale: true, country: true },
    }),
    getCustomerLoyaltySummary(userId, rawPhone, orderType),
  ]);
  if (!customer) return null;

  const cc = defaultCountryCodeForCountry(profile?.country);
  const normalizedPhone = normalizeLoyaltyPhone(rawPhone, cc);
  const tail = phoneTailDigits(normalizedPhone);

  const [coupons, leadMatch, spinLogs, chatMatch] = await Promise.all([
    getCustomerCouponsForPhone(userId, rawPhone),
    prisma.lead.findFirst({
      where: {
        userId,
        OR: [
          { phone: rawPhone.trim() },
          { phone: `+${normalizedPhone}` },
          { phone: normalizedPhone },
          ...(tail.length >= 7 ? [{ phone: { endsWith: tail } }] : []),
        ],
      },
      orderBy: { updatedAt: "desc" },
      select: { fullName: true },
    }),
    prisma.auditLog.findMany({
      where: { userId, action: GAMIFICATION_SPIN_ACTION },
      orderBy: { createdAt: "desc" },
      take: 300,
      select: { metadataJson: true },
    }),
    prisma.whatsAppChat
      .findFirst({
        where: {
          userId,
          ...(tail.length >= 7
            ? { contactPhone: { endsWith: tail } }
            : { contactPhone: normalizedPhone }),
        },
        orderBy: { lastMessageAt: "desc" },
        select: { contactName: true },
      })
      .catch(() => null),
  ]);

  let spinName: string | null = null;
  for (const row of spinLogs) {
    if (!row.metadataJson) continue;
    try {
      const e = JSON.parse(row.metadataJson) as Partial<SpinEntryRecord>;
      if (phoneTailMatches(e.phone, normalizedPhone) && !isGenericCustomerName(e.name)) {
        spinName = e.name!.trim();
        break;
      }
    } catch {
      continue;
    }
  }

  const loyaltyName = !isGenericCustomerName(customer.customerName)
    ? customer.customerName.trim()
    : null;
  const leadName = !isGenericCustomerName(leadMatch?.fullName)
    ? leadMatch!.fullName.trim()
    : null;
  const chatName = !isGenericCustomerName(chatMatch?.contactName)
    ? chatMatch!.contactName!.trim()
    : null;

  const resolvedName = loyaltyName || leadName || spinName || chatName || "";
  const hasLoyalty = customer.totalVisits > 0 || customer.cashbackBalance > 0 || Boolean(loyaltyName);
  const found = Boolean(resolvedName || hasLoyalty || coupons.length > 0);

  return {
    found,
    customerName: resolvedName,
    normalizedPhone: customer.normalizedPhone,
    displayPhone: customer.customerPhone,
    activeCouponCount: coupons.filter((c) => c.redemptionStatus === "ACTIVE").length,
    totalCouponCount: coupons.length,
    sources: {
      loyalty: hasLoyalty,
      lead: Boolean(leadName),
      gamification: Boolean(spinName || coupons.length > 0),
      whatsapp: Boolean(chatName),
    },
    branding: {
      businessName: profile?.workspaceName || "Cielora Store",
      currency: profile?.currency || "INR",
      locale: profile?.locale || "en-IN",
      country: profile?.country || "IN",
    },
    customer: {
      ...customer,
      customerName: resolvedName || customer.customerName,
    },
    coupons,
  };
}

export async function sendQuickLoyaltyOtp(
  userId: string,
  input: {
    phone: string;
    customerName?: string | null;
    billAmount: number;
    cashbackAmount: number;
    couponEntryIds: string[];
  }
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { country: true, currency: true, locale: true, workspaceName: true },
  });
  const { normalizedPhone, record } = await findCustomerByVariants(
    userId,
    input.phone,
    user?.country
  );
  if (!normalizedPhone) {
    return { ok: false as const, status: 400, error: "Enter a valid mobile number." };
  }

  const cashbackReq = roundCashback(Math.max(0, input.cashbackAmount));
  const uniqueIds = [...new Set(input.couponEntryIds.map((x) => x.trim()).filter(Boolean))];

  if (cashbackReq <= 0 && uniqueIds.length === 0) {
    return {
      ok: false as const,
      status: 400,
      error: "Select at least one coupon or enter cashback to redeem.",
    };
  }

  if (cashbackReq > 0 && (!record || record.cashbackBalance < cashbackReq)) {
    return {
      ok: false as const,
      status: 400,
      error: `Insufficient cashback balance. Available: ${formatMajorMoney(
        record?.cashbackBalance ?? 0,
        user?.currency || "INR",
        user?.locale || "en-IN"
      )}.`,
    };
  }

  const allCoupons = await getCustomerCouponsForPhone(userId, input.phone);
  const selectedCoupons = uniqueIds.map((id) => allCoupons.find((c) => c.entryId === id));
  if (selectedCoupons.some((c) => !c)) {
    return {
      ok: false as const,
      status: 404,
      error: "One or more selected coupons were not found for this phone number.",
    };
  }
  const invalidCoupon = selectedCoupons.find((c) => c && c.redemptionStatus !== "ACTIVE");
  if (invalidCoupon) {
    return {
      ok: false as const,
      status: 409,
      error: `Coupon ${invalidCoupon.couponCode} is ${invalidCoupon.redemptionStatus.toLowerCase()} and cannot be redeemed.`,
    };
  }

  // Enforce 60s resend cooldown per customer
  const recentOtp = await prisma.loyaltyOtp.findFirst({
    where: { userId, normalizedPhone, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (recentOtp && recentOtp.resendAvailableAt > new Date()) {
    const waitSec = Math.ceil((recentOtp.resendAvailableAt.getTime() - Date.now()) / 1000);
    return {
      ok: false as const,
      status: 429,
      error: `Please wait ${waitSec}s before requesting another OTP.`,
    };
  }

  const code = String(crypto.randomInt(1000, 10000));
  const now = new Date();
  const digest = buildQuickSelectionDigest(uniqueIds);
  const otpRow = await prisma.loyaltyOtp.create({
    data: {
      userId,
      normalizedPhone,
      orderRef: digest,
      amount: cashbackReq,
      codeHash: hashOtpCode(code, userId, normalizedPhone),
      expiresAt: new Date(now.getTime() + OTP_TTL_MS),
      resendAvailableAt: new Date(now.getTime() + OTP_RESEND_COOLDOWN_MS),
    },
  });

  const businessName = user?.workspaceName || "Cielora Store";
  const parts: string[] = [];
  if (selectedCoupons.length > 0) {
    parts.push(
      `coupon(s) ${selectedCoupons.map((c) => c!.couponCode).join(", ")}`
    );
  }
  if (cashbackReq > 0) {
    parts.push(
      `${formatMajorMoney(cashbackReq, user?.currency || "INR", user?.locale || "en-IN")} cashback`
    );
  }
  const bodyText = `Your OTP to redeem ${parts.join(" + ")} at ${businessName} is ${code}. Valid for 5 minutes. Do not share this code.`;

  const activeProgram = await prisma.loyaltyProgram.findFirst({
    where: { userId, isActive: true },
    orderBy: { createdAt: "desc" },
  });

  const waRes = await sendLoyaltyWhatsAppDispatch({
    userId,
    normalizedPhone,
    bodyText,
    templateName: activeProgram?.otpTemplateName ?? null,
    templateLanguage: activeProgram?.templateLanguage || "en",
    templateParams: [code],
    isAuthOtp: Boolean(activeProgram?.otpTemplateName || getOtpSenderConfig().templateName),
    useOtpSender: true,
  });

  const allowDevPreview =
    process.env.NODE_ENV !== "production" && waRes.status === "NOT_CONFIGURED";

  return {
    ok: true as const,
    stageId: otpRow.id,
    expiresAt: otpRow.expiresAt.toISOString(),
    resendCooldownSec: 60,
    whatsappStatus: waRes.status,
    whatsappProvider: waRes.provider,
    whatsappError: waRes.error,
    otpPhoneNumberId: waRes.phoneNumberId ?? getOtpSenderConfig().phoneNumberId,
    otpWabaId: waRes.wabaId ?? getOtpSenderConfig().wabaId,
    ...(allowDevPreview ? { devOtpPreview: code } : {}),
  };
}

export async function verifyAndRedeemQuickLoyalty(
  userId: string,
  input: {
    phone: string;
    stageId: string;
    otp: string;
    customerName?: string | null;
    billAmount: number;
    cashbackAmount: number;
    couponEntryIds: string[];
    orderType: LoyaltyOrderType;
    actorEmail: string;
  }
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { country: true },
  });
  const cc = defaultCountryCodeForCountry(user?.country);
  const normalizedPhone = normalizeLoyaltyPhone(input.phone, cc);
  const uniqueIds = [...new Set(input.couponEntryIds.map((x) => x.trim()).filter(Boolean))];
  const cashbackReq = roundCashback(Math.max(0, input.cashbackAmount));
  const expectedDigest = buildQuickSelectionDigest(uniqueIds);

  const otpRow = await prisma.loyaltyOtp.findFirst({
    where: { id: input.stageId, userId, normalizedPhone },
  });
  if (!otpRow) {
    return { ok: false as const, status: 404, error: "OTP session not found." };
  }
  if (otpRow.consumedAt) {
    return { ok: false as const, status: 409, error: "This OTP has already been used." };
  }
  if (otpRow.expiresAt < new Date()) {
    return { ok: false as const, status: 410, error: "OTP expired. Request a new code." };
  }
  if (otpRow.attempts >= OTP_MAX_ATTEMPTS) {
    return { ok: false as const, status: 429, error: "Too many incorrect attempts. Request a new OTP." };
  }
  if (Math.abs(roundCashback(otpRow.amount) - cashbackReq) > 0.01) {
    return { ok: false as const, status: 400, error: "Cashback amount does not match OTP request." };
  }
  if (otpRow.orderRef !== expectedDigest) {
    return { ok: false as const, status: 400, error: "Selected coupons do not match OTP request." };
  }

  const valid = verifyOtpHash(input.otp.trim(), otpRow.codeHash, userId, normalizedPhone);
  if (!valid) {
    await prisma.loyaltyOtp.update({
      where: { id: otpRow.id },
      data: { attempts: { increment: 1 } },
    });
    return { ok: false as const, status: 400, error: "Incorrect OTP code. Please try again." };
  }

  // Atomically consume OTP right now if no cashback phase needs it, or mark verified for settle
  const now = new Date();
  if (cashbackReq <= 0) {
    const claimed = await prisma.loyaltyOtp.updateMany({
      where: { id: otpRow.id, userId, consumedAt: null },
      data: { verifiedAt: now, consumedAt: now },
    });
    if (claimed.count === 0) {
      return { ok: false as const, status: 409, error: "This OTP has already been used." };
    }
  } else {
    await prisma.loyaltyOtp.update({
      where: { id: otpRow.id },
      data: { verifiedAt: now },
    });
  }

  // Redeem all selected coupons inside AuditLog
  const allCoupons = await getCustomerCouponsForPhone(userId, input.phone);
  const redeemedCoupons: Array<{
    couponCode: string;
    rewardLabel: string;
    campaignName: string;
  }> = [];

  for (const id of uniqueIds) {
    const coupon = allCoupons.find((c) => c.entryId === id);
    if (!coupon || coupon.redemptionStatus !== "ACTIVE") continue;
    if (coupon.logId.startsWith("lead:")) {
      const leadId = coupon.logId.split(":")[1];
      if (!leadId) continue;
      const lead = await prisma.lead.findFirst({
        where: { id: leadId, userId },
        select: { id: true, notes: true },
      });
      if (!lead) continue;
      const marker = `[REDEEMED ${coupon.couponCode} ${now.toISOString()}]`;
      await prisma.lead.update({
        where: { id: lead.id },
        data: {
          notes: `${lead.notes || ""}\n${marker}`.slice(0, 2000),
        },
      });
      redeemedCoupons.push({
        couponCode: coupon.couponCode,
        rewardLabel: coupon.rewardLabel,
        campaignName: coupon.campaignName,
      });
      continue;
    }
    const logRow = await prisma.auditLog.findFirst({
      where: { id: coupon.logId, userId, action: GAMIFICATION_SPIN_ACTION },
      select: { id: true, metadataJson: true },
    });
    if (!logRow?.metadataJson) continue;
    try {
      const parsed = JSON.parse(logRow.metadataJson) as SpinEntryRecord;
      if (parsed.redeemed) continue;
      parsed.redeemed = true;
      parsed.redeemedAt = now.toISOString();
      parsed.redeemedBy = input.actorEmail;
      parsed.redeemedNote = `Redeemed via Quick Loyalty OTP (Bill: ${input.billAmount})`;
      await prisma.auditLog.update({
        where: { id: logRow.id },
        data: { metadataJson: JSON.stringify(parsed) },
      });
      redeemedCoupons.push({
        couponCode: coupon.couponCode,
        rewardLabel: coupon.rewardLabel,
        campaignName: coupon.campaignName,
      });
    } catch {
      continue;
    }
  }

  // Settle cashback + bill earn if billAmount > 0 or cashbackReq > 0
  let cashbackRedeemed = 0;
  let cashbackEarned = 0;
  let whatsappStatus = "NOT_CONFIGURED";
  let customerPayload = null;

  if (input.billAmount > 0 || cashbackReq > 0) {
    const orderRef = `QL-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const settleRes = await awardPointsForCompletedOrder({
      userId,
      orderRef,
      customerPhone: input.phone,
      customerName: input.customerName ?? null,
      orderAmount: Math.max(0, input.billAmount),
      orderType: input.orderType,
      loyaltyDiscountAmount: cashbackReq,
      loyaltyPointsRedeemed: cashbackReq,
      loyaltyStageId: cashbackReq > 0 ? otpRow.id : null,
      requireVerifiedOtp: cashbackReq > 0,
      sendWhatsApp: true,
    });
    if (!settleRes.ok) {
      return settleRes;
    }
    cashbackRedeemed = settleRes.redeemedAmount;
    cashbackEarned = settleRes.earnedAmount;
    whatsappStatus = settleRes.whatsappStatus;
    customerPayload = settleRes.customer;
  }

  return {
    ok: true as const,
    redeemedCoupons,
    cashbackRedeemed,
    cashbackEarned,
    netPayable: roundCashback(Math.max(0, input.billAmount - cashbackRedeemed)),
    whatsappStatus,
    customer: customerPayload,
  };
}
