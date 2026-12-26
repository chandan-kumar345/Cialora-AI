import crypto from "node:crypto";
import { utcMidnight } from "@/lib/analytics";
import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import {
  parseEmailCredentials,
  sendEmailViaProvider,
  type EmailProviderCreds,
} from "@/lib/email-provider";
import {
  chargeWalletForCampaignMessages,
  getOrCreateWallet,
  getWhatsAppMessageRateCents,
} from "@/lib/wallet";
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

export const MAX_BULK_RECIPIENTS = 500;
export const DEFAULT_QR_DELAY_MS = 2500;
export const DEFAULT_CLOUD_DELAY_MS = 200;
export const DEFAULT_GENERIC_DELAY_MS = 100;
export const BULK_META_PREFIX = "v1:";

export type BulkChannel = "WHATSAPP" | "SMS" | "EMAIL";
export type BulkProviderMode = "AUTO" | "CLOUD_API" | "QR_DEVICE";
export type BulkRecipientStatus = "PENDING" | "SENT" | "FAILED" | "SKIPPED";

export interface BulkRecipientRecord {
  key: string;
  name: string;
  target: string;
  company?: string | null;
  phone?: string | null;
  email?: string | null;
  leadId?: string | null;
  status: BulkRecipientStatus;
  provider?: string | null;
  messageId?: string | null;
  error?: string | null;
  sentAt?: string | null;
}

export interface BulkActionLink {
  label: string;
  url: string;
}

export interface BulkMessageMeta {
  filter: string;
  messageCategory?: "MARKETING" | "UTILITY";
  footerText?: string | null;
  links?: BulkActionLink[];
  tags?: string[];
  leadIds?: string[];
  customContactsText?: string | null;
  providerMode: BulkProviderMode;
  deviceSessionId?: string | null;
  templateName?: string | null;
  templateLanguage?: string | null;
  templateParams?: string[];
  templateHeaderHasImage?: boolean;
  mediaUrl?: string | null;
  fromEmail?: string | null;
  fromPhone?: string | null;
  delayMs: number;
  skipDuplicates: boolean;
  lastError?: string | null;
  invalidCount?: number;
  duplicateCount?: number;
  isTemplateRecord?: boolean;
  metaTemplateId?: string | null;
  metaTemplateStatus?: string | null;
  metaRejectionReason?: string | null;
  metaSubmittedAt?: string | null;
  metaLastCheckedAt?: string | null;
  chargedUnitRateCents?: number;
  totalChargedCents?: number;
  recipients: BulkRecipientRecord[];
}

export function formatBulkTextWithLinksAndFooter(
  body: string,
  links?: BulkActionLink[],
  footerText?: string | null
): string {
  const parts = [body.trim()];
  if (Array.isArray(links) && links.length > 0) {
    const linkLines = links
      .filter((l) => l && l.url && validateWhatsAppMediaUrl(l.url))
      .map((l) => `🔗 ${l.label.trim() || "Open Link"}: ${l.url.trim()}`);
    if (linkLines.length > 0) parts.push(linkLines.join("\n"));
  }
  if (footerText?.trim()) {
    parts.push(footerText.trim());
  }
  return parts.filter(Boolean).join("\n\n");
}

export interface ChannelAvailability {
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
}

export interface ParsedCustomContacts {
  valid: Array<{
    name: string;
    target: string;
    company: string | null;
    phone: string | null;
    email: string | null;
  }>;
  invalidCount: number;
  duplicateCount: number;
}

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

export function normalizeBulkPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = String(raw).trim().replace(/[\s().-]/g, "");
  if (!cleaned) return null;
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  if (/^0+$/.test(digits)) return null;
  return `+${digits}`;
}

export function normalizeBulkEmail(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = String(raw).trim().toLowerCase();
  if (!cleaned || cleaned.length > 254 || !SIMPLE_EMAIL_RE.test(cleaned)) return null;
  return cleaned;
}

export function validateWhatsAppMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = String(url).trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (trimmed.length > 1000) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function parseCustomRecipientsText(
  rawText: string | null | undefined,
  channel: BulkChannel
): ParsedCustomContacts {
  if (!rawText || !rawText.trim()) {
    return { valid: [], invalidCount: 0, duplicateCount: 0 };
  }
  const seen = new Set<string>();
  const valid: ParsedCustomContacts["valid"] = [];
  let invalidCount = 0;
  let duplicateCount = 0;

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    // Skip obvious CSV header row
    if (
      idx === 0 &&
      /(?:^|[,;\t])\s*(name|full[_\s]?name|phone|mobile|email|number|company)\s*(?:$|[,;\t])/i.test(
        line
      ) &&
      !/\d{7,}/.test(line) &&
      !line.includes("@")
    ) {
      continue;
    }

    const parts = line
      .split(/[,;\t]/)
      .map((p) => p.trim().replace(/^["']|["']$/g, ""))
      .filter((p) => p !== "");

    let name = "";
    let company: string | null = null;
    let target: string | null = null;
    let phone: string | null = null;
    let email: string | null = null;

    if (channel === "EMAIL") {
      const emailIndices = parts
        .map((p, i) => (normalizeBulkEmail(p) !== null ? i : -1))
        .filter((i) => i >= 0);

      // Support comma/semicolon/tab-separated bare email lists on one line (e.g. "a@b.com, c@d.com")
      if (emailIndices.length > 1) {
        for (const ei of emailIndices) {
          const parsedEmail = normalizeBulkEmail(parts[ei]);
          if (!parsedEmail) continue;
          const dedupeKey = parsedEmail.toLowerCase();
          if (seen.has(dedupeKey)) {
            duplicateCount += 1;
            continue;
          }
          seen.add(dedupeKey);
          valid.push({
            name: parsedEmail.split("@")[0].slice(0, 120),
            target: parsedEmail,
            company: null,
            phone: null,
            email: parsedEmail,
          });
        }
        continue;
      }

      const emailIdx = emailIndices[0] ?? -1;
      if (emailIdx >= 0) {
        email = normalizeBulkEmail(parts[emailIdx]);
        target = email;
        const others = parts.filter((_, i) => i !== emailIdx);
        name = others[0] || "";
        company = others[1] || null;
      }
    } else {
      const phoneIndices = parts
        .map((p, i) => (!p.includes("@") && normalizeBulkPhone(p) !== null ? i : -1))
        .filter((i) => i >= 0);

      // Support comma/semicolon/tab-separated bare phone lists on one line (e.g. "+9198..., +9191...")
      if (phoneIndices.length > 1) {
        for (const pi of phoneIndices) {
          const parsedPhone = normalizeBulkPhone(parts[pi]);
          if (!parsedPhone) continue;
          const dedupeKey = parsedPhone.replace(/\D/g, "");
          if (seen.has(dedupeKey)) {
            duplicateCount += 1;
            continue;
          }
          seen.add(dedupeKey);
          valid.push({
            name: parsedPhone.slice(0, 120),
            target: parsedPhone,
            company: null,
            phone: parsedPhone,
            email: null,
          });
        }
        continue;
      }

      const phoneIdx = phoneIndices[0] ?? -1;
      if (phoneIdx >= 0) {
        phone = normalizeBulkPhone(parts[phoneIdx]);
        target = phone;
        const others = parts.filter((_, i) => i !== phoneIdx);
        const maybeEmail = others.find((p) => normalizeBulkEmail(p) !== null);
        if (maybeEmail) {
          email = normalizeBulkEmail(maybeEmail);
        }
        const textParts = others.filter((p) => p !== maybeEmail);
        name = textParts[0] || "";
        company = textParts[1] || null;
      }
    }

    if (!target) {
      invalidCount += 1;
      continue;
    }

    const dedupeKey =
      channel === "EMAIL" ? target.toLowerCase() : target.replace(/\D/g, "");
    if (seen.has(dedupeKey)) {
      duplicateCount += 1;
      continue;
    }
    seen.add(dedupeKey);

    valid.push({
      name: (name || (channel === "EMAIL" ? target.split("@")[0] : target)).slice(0, 120),
      target,
      company: company ? company.slice(0, 120) : null,
      phone,
      email,
    });
  }

  return { valid, invalidCount, duplicateCount };
}

export function renderBulkTemplate(
  template: string,
  contact: {
    name?: string | null;
    company?: string | null;
    phone?: string | null;
    email?: string | null;
  }
): string {
  const fullName = (contact.name || "").trim();
  const isPhoneLike = /^\+?\d[\d\s()-]{5,}$/.test(fullName);
  const safeName = fullName && !isPhoneLike ? fullName : "there";
  const firstName =
    fullName && !isPhoneLike ? fullName.split(/\s+/)[0] || "there" : "there";
  const company = (contact.company || "").trim();
  const phone = (contact.phone || "").trim();
  const email = (contact.email || "").trim();

  return template
    .replace(/\{\{\s*first_?name\s*\}\}/gi, firstName)
    .replace(/\{\{\s*name\s*\}\}/gi, safeName)
    .replace(/\{\{\s*full_?name\s*\}\}/gi, safeName)
    .replace(/\{\{\s*company\s*\}\}/gi, company || "your team")
    .replace(/\{\{\s*phone\s*\}\}/gi, phone)
    .replace(/\{\{\s*email\s*\}\}/gi, email)
    .trim();
}

export function encodeBulkMeta(meta: BulkMessageMeta): string {
  return `${BULK_META_PREFIX}${JSON.stringify(meta)}`;
}

export function decodeBulkMeta(raw: string | null | undefined): BulkMessageMeta {
  if (!raw) {
    return {
      filter: "ALL_LEADS",
      providerMode: "AUTO",
      delayMs: DEFAULT_CLOUD_DELAY_MS,
      skipDuplicates: true,
      recipients: [],
    };
  }
  if (!raw.startsWith(BULK_META_PREFIX)) {
    return {
      filter: raw,
      providerMode: "AUTO",
      delayMs: DEFAULT_CLOUD_DELAY_MS,
      skipDuplicates: true,
      recipients: [],
    };
  }
  try {
    const parsed = JSON.parse(raw.slice(BULK_META_PREFIX.length)) as Partial<BulkMessageMeta>;
    return {
      filter: typeof parsed.filter === "string" ? parsed.filter : "ALL_LEADS",
      messageCategory:
        parsed.messageCategory === "UTILITY" ? "UTILITY" : "MARKETING",
      footerText:
        typeof parsed.footerText === "string" ? parsed.footerText : null,
      links: Array.isArray(parsed.links)
        ? parsed.links.filter(
            (l): l is BulkActionLink =>
              Boolean(l && typeof l.label === "string" && typeof l.url === "string")
          )
        : [],
      tags: Array.isArray(parsed.tags)
        ? parsed.tags.filter((t): t is string => typeof t === "string")
        : undefined,
      leadIds: Array.isArray(parsed.leadIds)
        ? parsed.leadIds.filter((t): t is string => typeof t === "string")
        : undefined,
      customContactsText:
        typeof parsed.customContactsText === "string"
          ? parsed.customContactsText
          : null,
      providerMode:
        parsed.providerMode === "CLOUD_API" || parsed.providerMode === "QR_DEVICE"
          ? parsed.providerMode
          : "AUTO",
      deviceSessionId:
        typeof parsed.deviceSessionId === "string" ? parsed.deviceSessionId : null,
      templateName:
        typeof parsed.templateName === "string" ? parsed.templateName : null,
      templateLanguage:
        typeof parsed.templateLanguage === "string" ? parsed.templateLanguage : null,
      templateParams: Array.isArray(parsed.templateParams)
        ? parsed.templateParams.filter((p): p is string => typeof p === "string")
        : undefined,
      templateHeaderHasImage: Boolean(parsed.templateHeaderHasImage),
      mediaUrl: typeof parsed.mediaUrl === "string" ? parsed.mediaUrl : null,
      fromEmail: typeof parsed.fromEmail === "string" ? parsed.fromEmail : null,
      fromPhone: typeof parsed.fromPhone === "string" ? parsed.fromPhone : null,
      delayMs:
        typeof parsed.delayMs === "number" && Number.isFinite(parsed.delayMs)
          ? Math.max(0, Math.min(10_000, Math.floor(parsed.delayMs)))
          : DEFAULT_CLOUD_DELAY_MS,
      skipDuplicates: parsed.skipDuplicates !== false,
      lastError: typeof parsed.lastError === "string" ? parsed.lastError : null,
      invalidCount:
        typeof parsed.invalidCount === "number" ? parsed.invalidCount : 0,
      duplicateCount:
        typeof parsed.duplicateCount === "number" ? parsed.duplicateCount : 0,
      isTemplateRecord: Boolean(parsed.isTemplateRecord),
      metaTemplateId:
        typeof parsed.metaTemplateId === "string" ? parsed.metaTemplateId : null,
      metaTemplateStatus:
        typeof parsed.metaTemplateStatus === "string"
          ? parsed.metaTemplateStatus
          : null,
      metaRejectionReason:
        typeof parsed.metaRejectionReason === "string"
          ? parsed.metaRejectionReason
          : null,
      metaSubmittedAt:
        typeof parsed.metaSubmittedAt === "string" ? parsed.metaSubmittedAt : null,
      metaLastCheckedAt:
        typeof parsed.metaLastCheckedAt === "string"
          ? parsed.metaLastCheckedAt
          : null,
      chargedUnitRateCents:
        typeof parsed.chargedUnitRateCents === "number"
          ? parsed.chargedUnitRateCents
          : undefined,
      totalChargedCents:
        typeof parsed.totalChargedCents === "number"
          ? parsed.totalChargedCents
          : undefined,
      recipients: Array.isArray(parsed.recipients) ? parsed.recipients : [],
    };
  } catch {
    return {
      filter: "ALL_LEADS",
      providerMode: "AUTO",
      delayMs: DEFAULT_CLOUD_DELAY_MS,
      skipDuplicates: true,
      recipients: [],
    };
  }
}

export function computeBulkStatus(input: {
  sent: number;
  failed: number;
  pending: number;
  pausedByUser?: boolean;
}): "SENT" | "PARTIAL" | "FAILED" | "PAUSED" | "SCHEDULED" {
  if (input.pending > 0) {
    return input.pausedByUser ? "PAUSED" : "SCHEDULED";
  }
  if (input.sent > 0 && input.failed === 0) return "SENT";
  if (input.sent > 0 && input.failed > 0) return "PARTIAL";
  return "FAILED";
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

function parseTwilioCreds(cfg: Record<string, unknown>, fallbackFrom?: string | null): {
  accountSid: string | null;
  authToken: string | null;
  fromPhone: string | null;
} {
  const rawKey = typeof cfg.apiKey === "string" ? cfg.apiKey.trim() : "";
  const rawAcct = typeof cfg.accountId === "string" ? cfg.accountId.trim() : "";
  let accountSid: string | null = null;
  let authToken: string | null = null;
  let fromPhone: string | null = normalizeBulkPhone(fallbackFrom);

  if (rawKey.includes(":")) {
    const [sid, tok] = rawKey.split(":");
    if (/^AC[A-Za-z0-9]{20,}$/.test(sid.trim())) {
      accountSid = sid.trim();
      authToken = tok.trim();
    }
  }
  if (!accountSid && rawAcct.includes("|")) {
    const [sid, from] = rawAcct.split("|");
    if (/^AC[A-Za-z0-9]{20,}$/.test(sid.trim())) {
      accountSid = sid.trim();
      if (!fromPhone) fromPhone = normalizeBulkPhone(from);
    }
  }
  if (!accountSid && /^AC[A-Za-z0-9]{20,}$/.test(rawAcct)) {
    accountSid = rawAcct;
  }
  if (!authToken && rawKey && !rawKey.includes(":")) {
    authToken = rawKey;
  }
  if (!fromPhone && normalizeBulkPhone(rawAcct) && !rawAcct.startsWith("AC")) {
    fromPhone = normalizeBulkPhone(rawAcct);
  }
  return { accountSid, authToken, fromPhone };
}

function parseSendgridCreds(cfg: Record<string, unknown>, fallbackFrom?: string | null): {
  apiKey: string | null;
  fromEmail: string | null;
} {
  const rawKey = typeof cfg.apiKey === "string" ? cfg.apiKey.trim() : "";
  const rawAcct = typeof cfg.accountId === "string" ? cfg.accountId.trim() : "";
  return {
    apiKey: rawKey || null,
    fromEmail: normalizeBulkEmail(fallbackFrom) || normalizeBulkEmail(rawAcct),
  };
}

export async function resolveUserChannelAvailability(
  userId: string
): Promise<ChannelAvailability> {
  const [integrations, qrSessions] = await Promise.all([
    prisma.integrationConnection.findMany({
      where: {
        userId,
        provider: { in: ["WHATSAPP_CLOUD", "TWILIO_SMS", "SENDGRID_SMTP"] },
        status: "CONNECTED",
      },
      select: {
        provider: true,
        displayName: true,
        providerAccountId: true,
        encryptedConfig: true,
      },
    }),
    prisma.whatsAppLinkSession.findMany({
      where: { userId, status: "CONNECTED", revokedAt: null },
      orderBy: [{ connectedAt: "desc" }, { createdAt: "desc" }],
      select: { id: true, deviceName: true, phoneLabel: true },
    }),
  ]);

  const byProvider = new Map(integrations.map((i) => [i.provider, i]));
  const wa = byProvider.get("WHATSAPP_CLOUD");
  const waCfg = readEncryptedJson(wa?.encryptedConfig ?? null);
  const tw = byProvider.get("TWILIO_SMS");
  const twCreds = parseTwilioCreds(readEncryptedJson(tw?.encryptedConfig ?? null));
  const sg = byProvider.get("SENDGRID_SMTP");
  const emailCredsParsed = sg
    ? parseEmailCredentials(readEncryptedJson(sg.encryptedConfig ?? null))
    : null;
  const sgCreds = parseSendgridCreds(readEncryptedJson(sg?.encryptedConfig ?? null));

  return {
    whatsappCloud: {
      connected: Boolean(wa && (wa.providerAccountId || waCfg.accountId)),
      displayName: wa?.displayName ?? null,
      phoneNumberId:
        (wa?.providerAccountId ||
          (typeof waCfg.accountId === "string" ? waCfg.accountId : null)) ??
        null,
      wabaId: typeof waCfg.wabaId === "string" ? waCfg.wabaId : null,
      subscribedAt:
        typeof waCfg.subscribedAt === "string" ? waCfg.subscribedAt : null,
      webhookOverrideUrl:
        typeof waCfg.webhookOverrideUrl === "string"
          ? waCfg.webhookOverrideUrl
          : null,
    },
    whatsappQrDevices: qrSessions.map((s) => ({
      id: s.id,
      label: s.deviceName || s.phoneLabel || "WhatsApp Linked Device",
      phoneLabel: s.phoneLabel ?? null,
    })),
    smsTwilio: {
      connected: Boolean(tw && twCreds.accountSid && twCreds.authToken),
      displayName: tw?.displayName ?? null,
      hasAccountSid: Boolean(twCreds.accountSid),
      fromPhone: twCreds.fromPhone,
    },
    emailSendgrid: {
      connected: Boolean(sg && (emailCredsParsed || sgCreds.apiKey)),
      displayName: sg?.displayName ?? null,
      fromEmail: emailCredsParsed?.fromEmail ?? sgCreds.fromEmail,
    },
  };
}

export async function resolveBulkRecipientsForUser(input: {
  userId: string;
  channel: BulkChannel;
  audienceFilter: string;
  tags?: string[];
  leadIds?: string[];
  customContactsText?: string | null;
  skipDuplicates?: boolean;
}): Promise<{
  recipients: BulkRecipientRecord[];
  invalidCount: number;
  duplicateCount: number;
  truncatedCount: number;
}> {
  const skipDuplicates = input.skipDuplicates !== false;
  const recipients: BulkRecipientRecord[] = [];
  const seen = new Set<string>();
  let invalidCount = 0;
  let duplicateCount = 0;

  if (input.audienceFilter === "CUSTOM_LIST") {
    const parsed = parseCustomRecipientsText(input.customContactsText, input.channel);
    invalidCount = parsed.invalidCount;
    duplicateCount = parsed.duplicateCount;
    for (const c of parsed.valid) {
      recipients.push({
        key:
          input.channel === "EMAIL"
            ? c.target.toLowerCase()
            : c.target.replace(/\D/g, ""),
        name: c.name,
        target: c.target,
        company: c.company,
        phone: c.phone,
        email: c.email,
        leadId: null,
        status: "PENDING",
      });
    }
  } else {
    const stageMap: Record<string, string> = {
      NEW_LEADS: "NEW",
      CONTACTED_LEADS: "CONTACTED",
      QUALIFIED_LEADS: "QUALIFIED",
      PROPOSAL_LEADS: "PROPOSAL",
      WON_LEADS: "WON",
    };
    const stage = stageMap[input.audienceFilter];

    const leads = await prisma.lead.findMany({
      where: {
        userId: input.userId,
        ...(stage ? { stage } : {}),
        ...(input.audienceFilter === "SELECTED_LEADS" && input.leadIds?.length
          ? { id: { in: input.leadIds } }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        company: true,
        tags: true,
      },
    });

    const tagFilters =
      input.audienceFilter === "TAG_FILTER"
        ? (input.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean)
        : [];

    for (const lead of leads) {
      if (tagFilters.length > 0) {
        const leadTags = (lead.tags || "")
          .split(",")
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean);
        if (!tagFilters.some((tf) => leadTags.includes(tf))) continue;
      }

      const target =
        input.channel === "EMAIL"
          ? normalizeBulkEmail(lead.email)
          : normalizeBulkPhone(lead.phone);

      if (!target) {
        invalidCount += 1;
        continue;
      }

      const dedupeKey =
        input.channel === "EMAIL" ? target.toLowerCase() : target.replace(/\D/g, "");
      if (skipDuplicates && seen.has(dedupeKey)) {
        duplicateCount += 1;
        continue;
      }
      seen.add(dedupeKey);

      recipients.push({
        key: `${dedupeKey}:${skipDuplicates ? "u" : lead.id}`,
        name: lead.fullName || target,
        target,
        company: lead.company ?? null,
        phone: normalizeBulkPhone(lead.phone),
        email: normalizeBulkEmail(lead.email),
        leadId: lead.id,
        status: "PENDING",
      });
    }
  }

  const truncatedCount = Math.max(0, recipients.length - MAX_BULK_RECIPIENTS);
  return {
    recipients: recipients.slice(0, MAX_BULK_RECIPIENTS),
    invalidCount,
    duplicateCount,
    truncatedCount,
  };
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

async function persistBroadcastToChatHistory(input: {
  userId: string;
  remoteJid: string;
  contactPhone: string | null;
  contactName: string | null;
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
    // Non-fatal: outbound broadcast delivery already succeeded.
  }
}

async function sendViaWhatsAppCloud(input: {
  phoneNumberId: string;
  accessToken: string;
  recipientPhone: string;
  renderedText: string;
  footerText?: string | null;
  links?: BulkActionLink[];
  templateName?: string | null;
  templateLanguage?: string | null;
  templateParams?: string[];
  templateHeaderHasImage?: boolean;
  recipient: BulkRecipientRecord;
  mediaUrl?: string | null;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const version = process.env.META_GRAPH_VERSION?.trim() || "v27.0";
  const to = input.recipientPhone.replace(/\D/g, "");
  const safeLinks = (input.links || []).filter(
    (l) => l && l.url && validateWhatsAppMediaUrl(l.url)
  );
  let payload: Record<string, unknown>;

  if (input.templateName?.trim()) {
    const components: Array<Record<string, unknown>> = [];
    if (input.mediaUrl && input.templateHeaderHasImage) {
      components.push({
        type: "header",
        parameters: [{ type: "image", image: { link: input.mediaUrl } }],
      });
    }
    const renderedParams = (input.templateParams || []).map((p) => ({
      type: "text",
      text: renderBulkTemplate(p, input.recipient).slice(0, 1024),
    }));
    if (renderedParams.length > 0) {
      components.push({ type: "body", parameters: renderedParams });
    }
    payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "template",
      template: {
        name: input.templateName.trim(),
        language: { code: input.templateLanguage?.trim() || "en_US" },
        ...(components.length > 0 ? { components } : {}),
      },
    };
  } else if (input.mediaUrl) {
    const caption = formatBulkTextWithLinksAndFooter(
      input.renderedText,
      safeLinks,
      input.footerText
    ).slice(0, 1024);
    payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "image",
      image: {
        link: input.mediaUrl,
        ...(caption ? { caption } : {}),
      },
    };
  } else if (safeLinks.length === 1) {
    payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "interactive",
      interactive: {
        type: "cta_url",
        body: { text: input.renderedText.slice(0, 1024) },
        ...(input.footerText?.trim()
          ? { footer: { text: input.footerText.trim().slice(0, 60) } }
          : {}),
        action: {
          name: "cta_url",
          parameters: {
            display_text: (safeLinks[0].label.trim() || "Open Link").slice(0, 20),
            url: safeLinks[0].url,
          },
        },
      },
    };
  } else {
    const fullText = formatBulkTextWithLinksAndFooter(
      input.renderedText,
      safeLinks,
      input.footerText
    );
    payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "text",
      text: { body: fullText.slice(0, 4096), preview_url: safeLinks.length > 0 },
    };
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(input.phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${input.accessToken}`,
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
      const code = json.error?.code;
      const hint =
        code === 131047
          ? " (24h window closed — use an approved Meta template)"
          : "";
      return {
        ok: false,
        error: `${json.error?.message || `Meta HTTP ${res.status}`}${hint}`.slice(0, 180),
      };
    }
    return { ok: true, messageId: json.messages?.[0]?.id };
  } catch {
    return { ok: false, error: "Could not reach Meta Cloud API." };
  }
}

async function sendViaWhatsAppQr(input: {
  userId: string;
  sessionId: string;
  recipientPhone: string;
  renderedText: string;
  mediaUrl?: string | null;
}): Promise<{ ok: boolean; messageId?: string; remoteJid: string; error?: string }> {
  const digits = input.recipientPhone.replace(/\D/g, "");
  const rawJid = `${digits}@s.whatsapp.net`;
  const scopedJid = makeDeviceScopedJid(input.sessionId, rawJid);
  const clientMsgId = `bulk:${crypto.randomUUID().slice(0, 16)}`;

  try {
    const ok = isBridgeConfigured()
      ? await sendBridgeTextMessage(
          input.userId,
          scopedJid,
          input.renderedText,
          input.sessionId
        )
      : isDaemonEnabled()
        ? (
            await waitForDaemonCommand(
              await queueDaemonCommand({
                userId: input.userId,
                sessionId: input.sessionId,
                type: "SEND_TEXT",
                payload: {
                  recipientJid: scopedJid,
                  text: input.renderedText,
                  clientMsgId,
                  ...(input.mediaUrl ? { mediaUrl: input.mediaUrl } : {}),
                },
                ttlMs: 25_000,
              }),
              15_000
            )
          ).status === "DONE"
        : await sendLinkedWhatsAppMessage(
            input.userId,
            scopedJid,
            input.renderedText,
            input.sessionId
          );

    if (!ok) {
      return {
        ok: false,
        remoteJid: scopedJid,
        error: "WhatsApp linked device could not confirm delivery.",
      };
    }
    return { ok: true, messageId: clientMsgId, remoteJid: scopedJid };
  } catch (err) {
    return {
      ok: false,
      remoteJid: scopedJid,
      error: err instanceof Error ? err.message.slice(0, 180) : "QR send failed.",
    };
  }
}

async function sendViaTwilioSms(input: {
  accountSid: string;
  authToken: string;
  fromPhone: string;
  toPhone: string;
  body: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  try {
    const basic = Buffer.from(`${input.accountSid}:${input.authToken}`, "utf8").toString("base64");
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(input.accountSid)}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${basic}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          To: input.toPhone,
          From: input.fromPhone,
          Body: input.body.slice(0, 1600),
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(12_000),
      }
    );
    const json = (await res.json().catch(() => ({}))) as {
      sid?: string;
      message?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        error: (json.message || `Twilio HTTP ${res.status}`).slice(0, 180),
      };
    }
    return { ok: true, messageId: json.sid };
  } catch {
    return { ok: false, error: "Could not reach Twilio SMS API." };
  }
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function sendViaSendgridEmail(input: {
  apiKey: string;
  fromEmail: string;
  fromName: string;
  toEmail: string;
  toName: string;
  subject: string;
  text: string;
  mediaUrl?: string | null;
  links?: BulkActionLink[];
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  try {
    const safeLinks = (input.links || []).filter(
      (l) => l && l.url && validateWhatsAppMediaUrl(l.url)
    );
    const imgHtml = input.mediaUrl
      ? `<div style="margin-bottom:16px"><img src="${escapeHtml(input.mediaUrl)}" alt="" style="max-width:100%;border-radius:12px" /></div>`
      : "";
    const btnsHtml = safeLinks.length
      ? `<div style="margin-top:16px">${safeLinks
          .map(
            (l) =>
              `<a href="${escapeHtml(l.url)}" style="display:inline-block;margin:0 8px 8px 0;padding:10px 18px;border-radius:999px;background:#6d28d9;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px">${escapeHtml(l.label)}</a>`
          )
          .join("")}</div>`
      : "";
    const html = escapeHtml(input.text).replace(/\r?\n/g, "<br />");
    const textWithLinks = formatBulkTextWithLinksAndFooter(input.text, safeLinks);
    const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        personalizations: [
          {
            to: [{ email: input.toEmail, ...(input.toName ? { name: input.toName } : {}) }],
          },
        ],
        from: { email: input.fromEmail, name: input.fromName },
        subject: input.subject.slice(0, 200),
        content: [
          { type: "text/plain", value: textWithLinks },
          {
            type: "text/html",
            value: `<div style="font-family:Arial,sans-serif;line-height:1.5;max-width:600px">${imgHtml}<div>${html}</div>${btnsHtml}</div>`,
          },
        ],
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as {
        errors?: Array<{ message?: string }>;
      };
      return {
        ok: false,
        error: (json.errors?.[0]?.message || `SendGrid HTTP ${res.status}`).slice(0, 180),
      };
    }
    return { ok: true, messageId: res.headers.get("x-message-id") || undefined };
  } catch {
    return { ok: false, error: "Could not reach SendGrid API." };
  }
}

async function sleepMs(ms: number): Promise<void> {
  if (ms <= 0) return;
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function dispatchBulkMessage(
  bulkMessageId: string,
  userId?: string,
  options?: {
    retryFailedOnly?: boolean;
    maxBatchSize?: number;
    requireWalletBalance?: boolean;
  }
): Promise<{
  ok: boolean;
  status: string;
  deliveredCount: number;
  failedCount: number;
  pendingCount: number;
  newlySent: number;
  billedCents?: number;
  lastError: string | null;
}> {
  const retryFailedOnly = Boolean(options?.retryFailedOnly);
  const eligibleStatuses = retryFailedOnly
    ? ["PARTIAL", "FAILED"]
    : ["DRAFT", "SCHEDULED", "PAUSED", "FAILED", "PARTIAL"];

  const claim = await prisma.bulkMessage.updateMany({
    where: {
      id: bulkMessageId,
      ...(userId ? { userId } : {}),
      status: { in: eligibleStatuses },
    },
    data: { status: "SENDING" },
  });

  if (claim.count !== 1) {
    const current = await prisma.bulkMessage.findUnique({
      where: { id: bulkMessageId },
      select: { status: true, deliveredCount: true, failedCount: true },
    });
    return {
      ok: false,
      status: current?.status || "NOT_FOUND",
      deliveredCount: current?.deliveredCount || 0,
      failedCount: current?.failedCount || 0,
      pendingCount: 0,
      newlySent: 0,
      lastError: "Broadcast is already sending or unavailable.",
    };
  }

  const record = await prisma.bulkMessage.findUnique({
    where: { id: bulkMessageId },
    include: {
      user: { select: { id: true, workspaceName: true, fullName: true, currency: true } },
    },
  });
  if (!record) {
    return {
      ok: false,
      status: "NOT_FOUND",
      deliveredCount: 0,
      failedCount: 0,
      pendingCount: 0,
      newlySent: 0,
      lastError: "Broadcast record disappeared.",
    };
  }

  const meta = decodeBulkMeta(record.audienceFilter);
  const ownerId = record.userId;

  if (meta.recipients.length === 0) {
    const err =
      "No recipient addresses are stored for this broadcast. Create a new broadcast with CRM leads or a contact list.";
    meta.lastError = err;
    await prisma.bulkMessage.update({
      where: { id: record.id },
      data: {
        status: "FAILED",
        audienceFilter: encodeBulkMeta(meta),
      },
    });
    return {
      ok: false,
      status: "FAILED",
      deliveredCount: record.deliveredCount,
      failedCount: record.failedCount,
      pendingCount: 0,
      newlySent: 0,
      lastError: err,
    };
  }

  // Resolve provider credentials strictly for ownerId
  let resolvedProviderLabel = "";
  let cloudCreds: { phoneNumberId: string; accessToken: string } | null = null;
  let qrSessionId: string | null = null;
  let twilioCreds: { accountSid: string; authToken: string; fromPhone: string } | null = null;
  let emailCreds: EmailProviderCreds | null = null;
  let configError: string | null = null;

  if (record.channel === "WHATSAPP") {
    const [waConn, qrList] = await Promise.all([
      prisma.integrationConnection.findFirst({
        where: { userId: ownerId, provider: "WHATSAPP_CLOUD", status: "CONNECTED" },
        select: { providerAccountId: true, encryptedConfig: true },
      }),
      prisma.whatsAppLinkSession.findMany({
        where: { userId: ownerId, status: "CONNECTED", revokedAt: null },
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
      if (meta.deviceSessionId) {
        return qrList.find((q) => q.id === meta.deviceSessionId) || null;
      }
      return qrList[0] || null;
    };

    if (meta.providerMode === "CLOUD_API") {
      if (!hasCloud) {
        configError =
          "WhatsApp Cloud API is not connected. Connect it under Integrations first.";
      } else {
        cloudCreds = { phoneNumberId: waPhoneId!, accessToken: waToken! };
        resolvedProviderLabel = "CLOUD_API";
      }
    } else if (meta.providerMode === "QR_DEVICE") {
      const qr = pickQr();
      if (!qr) {
        configError =
          "Selected WhatsApp QR device is disconnected. Reconnect it under Automation → Connect.";
      } else {
        qrSessionId = qr.id;
        resolvedProviderLabel = `QR:${qr.deviceName || "Linked"}`;
      }
    } else {
      // AUTO: prefer Cloud API when using a template or when no QR device is linked
      const qr = pickQr();
      if (meta.templateName && hasCloud) {
        cloudCreds = { phoneNumberId: waPhoneId!, accessToken: waToken! };
        resolvedProviderLabel = "CLOUD_API";
      } else if (hasCloud) {
        cloudCreds = { phoneNumberId: waPhoneId!, accessToken: waToken! };
        resolvedProviderLabel = "CLOUD_API";
      } else if (qr) {
        qrSessionId = qr.id;
        resolvedProviderLabel = `QR:${qr.deviceName || "Linked"}`;
      } else {
        configError =
          "No WhatsApp channel connected. Connect Cloud API under Integrations or link a QR device under Automation.";
      }
    }
  } else if (record.channel === "SMS") {
    const smsConn = await prisma.integrationConnection.findFirst({
      where: { userId: ownerId, provider: "TWILIO_SMS", status: "CONNECTED" },
      select: { encryptedConfig: true },
    });
    const parsed = parseTwilioCreds(
      readEncryptedJson(smsConn?.encryptedConfig ?? null),
      meta.fromPhone
    );
    if (!smsConn || !parsed.accountSid || !parsed.authToken) {
      configError =
        "Twilio SMS is not connected. Add Account SID (Account ID) and Auth Token under Integrations → Twilio Global SMS.";
    } else if (!parsed.fromPhone) {
      configError =
        "Sender phone number (From E.164) is missing. Enter it in the SMS broadcast settings or save Account ID as SID|+14155550100.";
    } else {
      twilioCreds = {
        accountSid: parsed.accountSid,
        authToken: parsed.authToken,
        fromPhone: parsed.fromPhone,
      };
      resolvedProviderLabel = "TWILIO_SMS";
    }
  } else if (record.channel === "EMAIL") {
    const emailConn = await prisma.integrationConnection.findFirst({
      where: { userId: ownerId, provider: "SENDGRID_SMTP", status: "CONNECTED" },
      select: { encryptedConfig: true },
    });
    const parsed = parseEmailCredentials(
      readEncryptedJson(emailConn?.encryptedConfig ?? null),
      {
        fallbackFrom: meta.fromEmail,
        fallbackName: record.user.workspaceName || record.user.fullName || "Cielora AI",
      }
    );
    if (!emailConn || !parsed) {
      configError =
        "Email provider is not connected (or missing sender email). Add SendGrid, Resend, or Brevo API key + verified From Email under Integrations.";
    } else {
      emailCreds = parsed;
      resolvedProviderLabel = parsed.provider;
    }
  }

  if (configError) {
    meta.lastError = configError;
    await prisma.bulkMessage.update({
      where: { id: record.id },
      data: {
        status: "FAILED",
        audienceFilter: encodeBulkMeta(meta),
      },
    });
    return {
      ok: false,
      status: "FAILED",
      deliveredCount: record.deliveredCount,
      failedCount: record.failedCount,
      pendingCount: meta.recipients.filter((r) => r.status === "PENDING").length,
      newlySent: 0,
      lastError: configError,
    };
  }

  // Wallet balance check & per-delivered-message billing for WhatsApp Cloud API campaigns
  const userCurrency = record.user.currency || "USD";
  const pendingEligibleCount = meta.recipients.filter((r) =>
    retryFailedOnly ? r.status === "FAILED" : r.status === "PENDING"
  ).length;
  const shouldBillWallet = Boolean(record.campaignId && cloudCreds);
  const unitRateCents = shouldBillWallet
    ? typeof meta.chargedUnitRateCents === "number"
      ? meta.chargedUnitRateCents
      : getWhatsAppMessageRateCents(userCurrency, meta.messageCategory || "MARKETING")
    : 0;

  if (
    shouldBillWallet &&
    options?.requireWalletBalance &&
    pendingEligibleCount > 0 &&
    unitRateCents > 0
  ) {
    const wallet = await getOrCreateWallet(ownerId, userCurrency);
    const requiredCents = pendingEligibleCount * unitRateCents;
    if (wallet.balanceCents < requiredCents) {
      const msg = "Insufficient wallet balance for this campaign send. Top up your Wallet to continue.";
      meta.lastError = msg;
      await prisma.bulkMessage.update({
        where: { id: record.id },
        data: {
          status: "PAUSED",
          audienceFilter: encodeBulkMeta(meta),
        },
      });
      return {
        ok: false,
        status: "INSUFFICIENT_BALANCE",
        deliveredCount: record.deliveredCount,
        failedCount: record.failedCount,
        pendingCount: meta.recipients.filter((r) => r.status === "PENDING").length,
        newlySent: 0,
        billedCents: 0,
        lastError: msg,
      };
    }
  }

  const maxBatchSize =
    options?.maxBatchSize ?? (qrSessionId ? 20 : 60);
  const effectiveDelayMs =
    meta.delayMs >= 0
      ? meta.delayMs
      : qrSessionId
        ? DEFAULT_QR_DELAY_MS
        : DEFAULT_CLOUD_DELAY_MS;
  const startedMs = Date.now();
  const TIME_BUDGET_MS = 45_000;

  let processedInRun = 0;
  let newlySent = 0;
  let pausedByUser = false;
  let lastSendError: string | null = null;

  for (let i = 0; i < meta.recipients.length; i++) {
    const r = meta.recipients[i];
    const shouldAttempt = retryFailedOnly
      ? r.status === "FAILED"
      : r.status === "PENDING";
    if (!shouldAttempt) continue;

    if (processedInRun >= maxBatchSize || Date.now() - startedMs >= TIME_BUDGET_MS) {
      break;
    }

    // Check pause/delete control signal periodically
    if (processedInRun > 0 && processedInRun % 3 === 0) {
      const live = await prisma.bulkMessage.findUnique({
        where: { id: record.id },
        select: { status: true },
      });
      if (!live) {
        return {
          ok: false,
          status: "DELETED",
          deliveredCount: 0,
          failedCount: 0,
          pendingCount: 0,
          newlySent,
          lastError: "Broadcast was deleted.",
        };
      }
      if (live.status === "PAUSED") {
        pausedByUser = true;
        break;
      }
    }

    if (processedInRun > 0 && effectiveDelayMs > 0) {
      await sleepMs(effectiveDelayMs);
    }

    const renderedBody = renderBulkTemplate(record.body, r);
    const renderedSubject = renderBulkTemplate(
      record.subject || record.title,
      r
    );

    let sendRes: { ok: boolean; messageId?: string; error?: string } = {
      ok: false,
      error: "No provider configured.",
    };

    if (cloudCreds) {
      sendRes = await sendViaWhatsAppCloud({
        phoneNumberId: cloudCreds.phoneNumberId,
        accessToken: cloudCreds.accessToken,
        recipientPhone: r.target,
        renderedText: renderedBody,
        footerText: meta.footerText,
        links: meta.links,
        templateName: meta.templateName,
        templateLanguage: meta.templateLanguage,
        templateParams: meta.templateParams,
        templateHeaderHasImage: meta.templateHeaderHasImage,
        recipient: r,
        mediaUrl: meta.mediaUrl,
      });
      if (sendRes.ok && renderedBody) {
        const remoteJid = makeCloudScopedJid(cloudCreds.phoneNumberId, r.target);
        await persistBroadcastToChatHistory({
          userId: ownerId,
          remoteJid,
          contactPhone: r.phone || r.target,
          contactName: r.name,
          messageId: sendRes.messageId || `bulk_cloud:${record.id}:${i}`,
          text: meta.templateName
            ? `[Template: ${meta.templateName}] ${renderedBody}`
            : formatBulkTextWithLinksAndFooter(renderedBody, meta.links, meta.footerText),
        });
      }
    } else if (qrSessionId) {
      const qrText = formatBulkTextWithLinksAndFooter(
        renderedBody,
        meta.links,
        meta.footerText
      );
      const qrRes = await sendViaWhatsAppQr({
        userId: ownerId,
        sessionId: qrSessionId,
        recipientPhone: r.target,
        renderedText: qrText,
        mediaUrl: meta.mediaUrl,
      });
      sendRes = qrRes;
      if (qrRes.ok) {
        await persistBroadcastToChatHistory({
          userId: ownerId,
          remoteJid: qrRes.remoteJid,
          contactPhone: r.phone || r.target,
          contactName: r.name,
          messageId: qrRes.messageId || `bulk_qr:${record.id}:${i}`,
          text: qrText,
        });
      }
    } else if (twilioCreds) {
      const smsText = formatBulkTextWithLinksAndFooter(
        renderedBody,
        meta.links,
        meta.footerText
      );
      sendRes = await sendViaTwilioSms({
        accountSid: twilioCreds.accountSid,
        authToken: twilioCreds.authToken,
        fromPhone: twilioCreds.fromPhone,
        toPhone: r.target,
        body: smsText,
      });
    } else if (emailCreds) {
      const safeLinks = (meta.links || []).filter(
        (l) => l && l.url && validateWhatsAppMediaUrl(l.url)
      );
      sendRes = await sendEmailViaProvider({
        creds: emailCreds,
        toEmail: r.target,
        toName: r.name,
        subject: renderedSubject,
        text: formatBulkTextWithLinksAndFooter(renderedBody, safeLinks),
        mediaUrl: meta.mediaUrl,
        links: safeLinks,
      });
    }

    r.provider = resolvedProviderLabel;
    if (sendRes.ok) {
      r.status = "SENT";
      r.messageId = sendRes.messageId ?? null;
      r.error = null;
      r.sentAt = new Date().toISOString();
      newlySent += 1;
    } else {
      r.status = "FAILED";
      r.error = sendRes.error || "Delivery failed.";
      lastSendError = r.error;
    }

    processedInRun += 1;

    // Flush incremental progress
    if (processedInRun % 5 === 0 || meta.recipients.length <= 15) {
      const sentNow = meta.recipients.filter((x) => x.status === "SENT").length;
      const failNow = meta.recipients.filter((x) => x.status === "FAILED").length;
      await prisma.bulkMessage
        .updateMany({
          where: { id: record.id, status: "SENDING" },
          data: {
            deliveredCount: sentNow,
            failedCount: failNow,
            audienceFilter: encodeBulkMeta({ ...meta, lastError: lastSendError }),
          },
        })
        .catch(() => undefined);
    }
  }

  const deliveredCount = meta.recipients.filter((x) => x.status === "SENT").length;
  const failedCount = meta.recipients.filter((x) => x.status === "FAILED").length;
  const pendingCount = meta.recipients.filter((x) => x.status === "PENDING").length;
  const finalStatus = computeBulkStatus({
    sent: deliveredCount,
    failed: failedCount,
    pending: pendingCount,
    pausedByUser,
  });

  meta.lastError =
    finalStatus === "SENT"
      ? null
      : lastSendError ||
        (pendingCount > 0 && !pausedByUser
          ? `${pendingCount} recipients queued for next automatic batch.`
          : meta.lastError ?? null);

  const now = new Date();
  let billedCents = 0;

  if (shouldBillWallet && record.campaignId && newlySent > 0 && unitRateCents > 0) {
    const charge = await chargeWalletForCampaignMessages({
      userId: ownerId,
      currency: userCurrency,
      bulkMessageId: record.id,
      campaignId: record.campaignId,
      campaignName: record.title,
      category: meta.messageCategory || "MARKETING",
      deliveredCount: newlySent,
      unitRateCents,
      batchKey: `d${deliveredCount}_f${failedCount}`,
    });
    billedCents = charge.chargedCents;
    meta.chargedUnitRateCents = unitRateCents;
    meta.totalChargedCents = (meta.totalChargedCents ?? 0) + billedCents;
  }

  await prisma.$transaction(async (tx) => {
    await tx.bulkMessage.update({
      where: { id: record.id },
      data: {
        status: finalStatus,
        deliveredCount,
        failedCount,
        sentAt: deliveredCount > 0 ? record.sentAt ?? now : record.sentAt,
        audienceFilter: encodeBulkMeta(meta),
      },
    });

    if (record.campaignId && newlySent > 0) {
      const day = utcMidnight(now);
      await tx.campaign.update({
        where: { id: record.campaignId },
        data: {
          sentCount: { increment: newlySent },
          deliveredCount: { increment: newlySent },
          status: "ACTIVE",
          startedAt: now,
        },
      });
      await tx.campaignMetricDaily.upsert({
        where: {
          campaignId_date: { campaignId: record.campaignId, date: day },
        },
        update: {
          sentCount: { increment: newlySent },
          deliveredCount: { increment: newlySent },
        },
        create: {
          userId: ownerId,
          campaignId: record.campaignId,
          date: day,
          sentCount: newlySent,
          deliveredCount: newlySent,
        },
      });
    }

    if (finalStatus === "SENT" || finalStatus === "PARTIAL" || finalStatus === "FAILED") {
      await tx.notification.create({
        data: {
          userId: ownerId,
          title:
            finalStatus === "SENT"
              ? "Bulk broadcast sent"
              : finalStatus === "PARTIAL"
                ? "Bulk broadcast partially sent"
                : "Bulk broadcast failed",
          message: `"${record.title}" (${record.channel}): ${deliveredCount} sent, ${failedCount} failed.`,
          category: "CAMPAIGN",
          actionUrl: record.campaignId ? `/campaigns/${record.campaignId}` : "/messaging",
        },
      });
    }
  });

  return {
    ok: deliveredCount > 0 && finalStatus !== "FAILED",
    status: finalStatus,
    deliveredCount,
    failedCount,
    pendingCount,
    newlySent,
    billedCents,
    lastError: meta.lastError ?? null,
  };
}

export async function dispatchDueBulkMessages(limit = 3): Promise<{
  checked: number;
  dispatched: Array<{ id: string; status: string; deliveredCount: number; failedCount: number }>;
}> {
  const now = new Date();
  const due = await prisma.bulkMessage.findMany({
    where: {
      status: "SCHEDULED",
      OR: [{ scheduledAt: null }, { scheduledAt: { lte: now } }],
    },
    orderBy: { scheduledAt: "asc" },
    take: limit,
    select: { id: true, userId: true },
  });

  const results: Array<{
    id: string;
    status: string;
    deliveredCount: number;
    failedCount: number;
  }> = [];
  for (const item of due) {
    const res = await dispatchBulkMessage(item.id, item.userId, {
      maxBatchSize: 25,
    });
    results.push({
      id: item.id,
      status: res.status,
      deliveredCount: res.deliveredCount,
      failedCount: res.failedCount,
    });
  }
  return { checked: due.length, dispatched: results };
}
