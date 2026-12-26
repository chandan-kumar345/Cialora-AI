"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { upload } from "@vercel/blob/client";
import {
  AlertCircle,
  Bell,
  CalendarClock,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Image as ImageIcon,
  Link2,
  Mail,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { AiMessageWriter } from "@/components/messaging/AiMessageWriter";
import { ChannelBadge, StatusBadge } from "@/components/ChannelBadge";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatDate, formatNumber } from "@/lib/format";

interface ActionLink {
  label: string;
  url: string;
}

interface BulkMessageItem {
  id: string;
  title: string;
  channel: "WHATSAPP" | "SMS" | "EMAIL" | string;
  messageCategory?: "MARKETING" | "UTILITY" | string;
  subject: string | null;
  body: string;
  footerText?: string | null;
  links?: ActionLink[];
  audienceFilter: string;
  recipientCount: number;
  deliveredCount: number;
  failedCount: number;
  pendingCount: number;
  status: string;
  scheduledAt: string | null;
  sentAt: string | null;
  createdAt: string;
  providerMode?: string;
  deviceSessionId?: string | null;
  templateName?: string | null;
  templateLanguage?: string | null;
  mediaUrl?: string | null;
  delayMs?: number;
  lastError?: string | null;
  invalidCount?: number;
  duplicateCount?: number;
  hasRecipientDetails?: boolean;
  campaign: { id: string; name: string } | null;
}

interface RecipientRow {
  key: string;
  name: string;
  target: string;
  company?: string | null;
  status: string;
  provider?: string | null;
  messageId?: string | null;
  error?: string | null;
  sentAt?: string | null;
}

interface BroadcastDetail extends BulkMessageItem {
  recipients: RecipientRow[];
}

interface MetaTemplate {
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

interface CapabilitiesPayload {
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

interface AudiencePreviewPayload {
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

interface CampaignOption {
  id: string;
  name: string;
}

const MERGE_TAGS = ["{{name}}", "{{first_name}}", "{{company}}", "{{phone}}", "{{email}}"];

const AUDIENCE_LABELS: Record<string, string> = {
  ALL_LEADS: "All CRM Leads",
  NEW_LEADS: "New Leads",
  CONTACTED_LEADS: "Contacted Leads",
  QUALIFIED_LEADS: "Qualified Leads",
  PROPOSAL_LEADS: "Proposal Stage",
  WON_LEADS: "Won Customers",
  TAG_FILTER: "Filter by Tag",
  CUSTOM_LIST: "Add Numbers / Emails",
};

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

function normalizeClientPhone(raw: string): string | null {
  const digits = raw.trim().replace(/[\s().-]/g, "").replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15 || /^0+$/.test(digits)) return null;
  return `+${digits}`;
}

function normalizeClientEmail(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned.length > 254 || !SIMPLE_EMAIL_RE.test(cleaned)) return null;
  return cleaned;
}

function parseClientCustomContacts(
  rawText: string,
  channel: "WHATSAPP" | "SMS" | "EMAIL"
) {
  const valid: Array<{ key: string; name: string; target: string; line: string }> = [];
  const seen = new Set<string>();
  let duplicateCount = 0;
  let invalidCount = 0;

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    if (
      idx === 0 &&
      /(?:^|[,;\t])\s*(name|full[_\s]?name|phone|mobile|email|number|company)\s*(?:$|[,;\t])/i.test(line) &&
      !/\d{7,}/.test(line) &&
      !line.includes("@")
    ) {
      continue;
    }
    const parts = line
      .split(/[,;\t]/)
      .map((p) => p.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean);

    if (channel === "EMAIL") {
      const emailIndices = parts
        .map((p, i) => (normalizeClientEmail(p) ? i : -1))
        .filter((i) => i >= 0);
      if (emailIndices.length > 1) {
        for (const ei of emailIndices) {
          const email = normalizeClientEmail(parts[ei])!;
          if (seen.has(email)) {
            duplicateCount += 1;
            continue;
          }
          seen.add(email);
          valid.push({ key: email, name: email.split("@")[0], target: email, line: email });
        }
        continue;
      }
      if (emailIndices.length === 1) {
        const email = normalizeClientEmail(parts[emailIndices[0]])!;
        const others = parts.filter((_, i) => i !== emailIndices[0]);
        if (seen.has(email)) {
          duplicateCount += 1;
          continue;
        }
        seen.add(email);
        valid.push({
          key: email,
          name: others[0] || email.split("@")[0],
          target: email,
          line,
        });
      } else {
        invalidCount += 1;
      }
    } else {
      const phoneIndices = parts
        .map((p, i) => (!p.includes("@") && normalizeClientPhone(p) ? i : -1))
        .filter((i) => i >= 0);
      if (phoneIndices.length > 1) {
        for (const pi of phoneIndices) {
          const phone = normalizeClientPhone(parts[pi])!;
          const key = phone.replace(/\D/g, "");
          if (seen.has(key)) {
            duplicateCount += 1;
            continue;
          }
          seen.add(key);
          valid.push({ key, name: phone, target: phone, line: phone });
        }
        continue;
      }
      if (phoneIndices.length === 1) {
        const phone = normalizeClientPhone(parts[phoneIndices[0]])!;
        const key = phone.replace(/\D/g, "");
        const others = parts.filter((_, i) => i !== phoneIndices[0] && !parts[i].includes("@"));
        if (seen.has(key)) {
          duplicateCount += 1;
          continue;
        }
        seen.add(key);
        valid.push({ key, name: others[0] || phone, target: phone, line });
      } else {
        invalidCount += 1;
      }
    }
  }
  return { valid, duplicateCount, invalidCount };
}

function sanitizeCsvCell(val: string | number | null | undefined): string {
  const s = String(val ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
}

function renderQuickPreview(
  text: string,
  sample?: { name: string; company: string | null; target: string }
) {
  const name = sample?.name || "Aarav Mehta";
  const firstName = name.split(/\s+/)[0] || "Aarav";
  const company = sample?.company || "Apex Studio";
  const phone =
    sample?.target && !sample.target.includes("@") ? sample.target : "+919876543210";
  const email =
    sample?.target && sample.target.includes("@") ? sample.target : "aarav@example.com";
  return text
    .replace(/\{\{\s*first_?name\s*\}\}/gi, firstName)
    .replace(/\{\{\s*name\s*\}\}/gi, name)
    .replace(/\{\{\s*full_?name\s*\}\}/gi, name)
    .replace(/\{\{\s*company\s*\}\}/gi, company)
    .replace(/\{\{\s*phone\s*\}\}/gi, phone)
    .replace(/\{\{\s*email\s*\}\}/gi, email);
}

export default function BulkMessagingPage() {
  const { user } = useWorkspace();
  const [studioTab, setStudioTab] = useState<"compose" | "history">("compose");
  const [messages, setMessages] = useState<BulkMessageItem[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignOption[]>([]);
  const [caps, setCaps] = useState<CapabilitiesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Meta Templates
  const [templates, setTemplates] = useState<MetaTemplate[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [templatesError, setTemplatesError] = useState<string | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<MetaTemplate | null>(null);
  const [showCreateTemplate, setShowCreateTemplate] = useState(false);
  const [tplName, setTplName] = useState("");
  const [tplLang, setTplLang] = useState("en_US");
  const [tplCategory, setTplCategory] = useState<"MARKETING" | "UTILITY">("MARKETING");
  const [tplBody, setTplBody] = useState("");
  const [tplFooter, setTplFooter] = useState("");
  const [tplSamples, setTplSamples] = useState("Aarav");
  const [tplHeaderUrl, setTplHeaderUrl] = useState("");
  const [tplUploadingImage, setTplUploadingImage] = useState(false);
  const [tplLinks, setTplLinks] = useState<ActionLink[]>([]);
  const [tplCreating, setTplCreating] = useState(false);
  const tplFileInputRef = useRef<HTMLInputElement | null>(null);

  // Explicit Sender Selection ("CLOUD_API" | "QR_DEVICE" | "")
  const [channel, setChannel] = useState<"WHATSAPP" | "SMS" | "EMAIL">("WHATSAPP");
  const [waSenderMode, setWaSenderMode] = useState<"CLOUD_API" | "QR_DEVICE" | "">("");
  const [deviceSessionId, setDeviceSessionId] = useState("");
  const [cloudSendMode, setCloudSendMode] = useState<"TEMPLATE" | "DIRECT">("TEMPLATE");

  // Message details
  const [title, setTitle] = useState("");
  const [messageCategory, setMessageCategory] = useState<"MARKETING" | "UTILITY">("MARKETING");
  const [templateParamsText, setTemplateParamsText] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [links, setLinks] = useState<ActionLink[]>([]);
  const [footerText, setFooterText] = useState("");
  const [fromPhone, setFromPhone] = useState("");
  const [fromEmail, setFromEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [campaignId, setCampaignId] = useState("");
  const [audienceFilter, setAudienceFilter] = useState("ALL_LEADS");
  const [tagsInput, setTagsInput] = useState("");
  const [customContactsText, setCustomContactsText] = useState("");
  const [quickContactName, setQuickContactName] = useState("");
  const [quickContactValue, setQuickContactValue] = useState("");
  const [quickContactError, setQuickContactError] = useState<string | null>(null);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const contactsFileInputRef = useRef<HTMLInputElement | null>(null);
  const [delayMs, setDelayMs] = useState(200);
  const [dispatchMode, setDispatchMode] = useState<"now" | "schedule" | "draft">("now");
  const [scheduledLocal, setScheduledLocal] = useState("");

  const [preview, setPreview] = useState<AudiencePreviewPayload | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [reportDetail, setReportDetail] = useState<BroadcastDetail | null>(null);
  const [reportLoading, setReportLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((cur) => (cur === msg ? null : cur));
    }, 5500);
  }, []);

  const fetchTemplates = useCallback(async () => {
    setTemplatesLoading(true);
    setTemplatesError(null);
    try {
      const res = await fetch("/api/messaging/whatsapp-templates", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTemplatesError(data.error || "Could not load Meta templates.");
        return;
      }
      setTemplates(Array.isArray(data.templates) ? data.templates : []);
      if (data.error) setTemplatesError(String(data.error));
    } catch {
      setTemplatesError("Could not reach Meta templates endpoint.");
    } finally {
      setTemplatesLoading(false);
    }
  }, []);

  const loadData = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setRefreshing(true);
    try {
      const [msgRes, campRes, capRes] = await Promise.all([
        fetch("/api/messaging", { cache: "no-store" }),
        fetch("/api/campaigns?limit=50", { cache: "no-store" }),
        fetch("/api/messaging/capabilities", { cache: "no-store" }),
      ]);
      if (msgRes.ok) {
        const d = await msgRes.json();
        setMessages(d.messages ?? []);
      }
      if (campRes.ok) {
        const d = await campRes.json();
        setCampaigns(d.campaigns ?? []);
      }
      if (capRes.ok) {
        const d = (await capRes.json()) as CapabilitiesPayload;
        setCaps(d);
        if (d.channels.smsTwilio.fromPhone) {
          setFromPhone((prev) => prev || d.channels.smsTwilio.fromPhone || "");
        }
        if (d.channels.emailSendgrid.fromEmail) {
          setFromEmail((prev) => prev || d.channels.emailSendgrid.fromEmail || "");
        }
        const hasCloud = d.channels.whatsappCloud.connected;
        const qrCount = d.channels.whatsappQrDevices.length;
        if (qrCount > 0) {
          setDeviceSessionId((prev) => prev || d.channels.whatsappQrDevices[0].id);
        }
        // Only auto-select when exactly one WhatsApp sender type exists;
        // when BOTH Cloud API and QR Device are connected, user picks explicitly!
        setWaSenderMode((prev) => {
          if (prev) return prev;
          if (hasCloud && qrCount === 0) return "CLOUD_API";
          if (!hasCloud && qrCount > 0) return "QR_DEVICE";
          return "";
        });
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Fetch Meta templates automatically whenever Cloud API is connected
  useEffect(() => {
    if (caps?.channels.whatsappCloud.connected && channel === "WHATSAPP") {
      void fetchTemplates();
    }
  }, [caps?.channels.whatsappCloud.connected, channel, fetchTemplates]);

  // Safe default anti-spam pacing
  useEffect(() => {
    if (channel === "WHATSAPP" && waSenderMode === "QR_DEVICE") {
      setDelayMs((cur) => (cur < 1500 ? 2500 : cur));
    } else if (channel === "WHATSAPP" && waSenderMode === "CLOUD_API") {
      setDelayMs((cur) => (cur > 2000 ? 200 : cur));
    }
  }, [channel, waSenderMode]);

  const hasSending = messages.some((m) => m.status === "SENDING");
  useEffect(() => {
    if (!hasSending) return;
    const timer = window.setInterval(() => {
      void loadData({ silent: true });
    }, 4500);
    return () => window.clearInterval(timer);
  }, [hasSending, loadData]);

  const bothWaConnected =
    Boolean(caps?.channels.whatsappCloud.connected) &&
    (caps?.channels.whatsappQrDevices.length ?? 0) > 0;

  const selectedSenderLabel = useMemo(() => {
    if (channel === "SMS") return caps?.channels.smsTwilio.displayName || "Twilio SMS";
    if (channel === "EMAIL") return caps?.channels.emailSendgrid.displayName || "SendGrid Email";
    if (waSenderMode === "CLOUD_API") {
      return caps?.channels.whatsappCloud.displayName || "Official Meta Cloud API";
    }
    if (waSenderMode === "QR_DEVICE") {
      const d = caps?.channels.whatsappQrDevices.find((q) => q.id === deviceSessionId);
      return d ? `${d.label}${d.phoneLabel ? ` (${d.phoneLabel})` : ""}` : "Linked QR Device";
    }
    return "Select Sender";
  }, [caps, channel, deviceSessionId, waSenderMode]);

  const selectedChannelReady = useMemo(() => {
    if (!caps) return true;
    if (channel === "WHATSAPP") {
      if (waSenderMode === "CLOUD_API") return caps.channels.whatsappCloud.connected;
      if (waSenderMode === "QR_DEVICE") return caps.channels.whatsappQrDevices.length > 0;
      return false;
    }
    if (channel === "SMS") return caps.channels.smsTwilio.connected;
    return caps.channels.emailSendgrid.connected;
  }, [caps, channel, waSenderMode]);

  const parsedTags = useMemo(
    () =>
      tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
    [tagsInput]
  );

  const parsedCustomContacts = useMemo(
    () => parseClientCustomContacts(customContactsText, channel),
    [customContactsText, channel]
  );

  const handleQuickAddContact = () => {
    setQuickContactError(null);
    const rawVal = quickContactValue.trim();
    const rawName = quickContactName.trim();
    if (!rawVal) {
      setQuickContactError(
        channel === "EMAIL"
          ? "Enter an email address first."
          : "Enter a mobile number with country code (e.g. +919876543210)."
      );
      return;
    }

    // Allow pasting multiple comma/semicolon-separated items into Quick Add too
    const multiTokens = rawVal
      .split(/[,;\n]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const existingKeys = new Set(parsedCustomContacts.valid.map((c) => c.key));
    const linesToAdd: string[] = [];
    let invalidHit = 0;
    let dupHit = 0;

    for (const token of multiTokens) {
      if (channel === "EMAIL") {
        const email = normalizeClientEmail(token);
        if (!email) {
          invalidHit += 1;
          continue;
        }
        if (existingKeys.has(email)) {
          dupHit += 1;
          continue;
        }
        existingKeys.add(email);
        linesToAdd.push(rawName && multiTokens.length === 1 ? `${rawName}, ${email}` : email);
      } else {
        const phone = normalizeClientPhone(token);
        if (!phone) {
          invalidHit += 1;
          continue;
        }
        const key = phone.replace(/\D/g, "");
        if (existingKeys.has(key)) {
          dupHit += 1;
          continue;
        }
        existingKeys.add(key);
        linesToAdd.push(rawName && multiTokens.length === 1 ? `${rawName}, ${phone}` : phone);
      }
    }

    if (linesToAdd.length === 0) {
      setQuickContactError(
        dupHit > 0 && invalidHit === 0
          ? "Already added in this list."
          : channel === "EMAIL"
            ? "Please enter a valid email address (e.g. name@example.com)."
            : "Please enter a valid number with country code (e.g. +919876543210)."
      );
      return;
    }

    setCustomContactsText((prev) =>
      prev.trim() ? `${prev.trim()}\n${linesToAdd.join("\n")}` : linesToAdd.join("\n")
    );
    setQuickContactName("");
    setQuickContactValue("");
    setPreview(null);
    if (invalidHit > 0) {
      setQuickContactError(`Added ${linesToAdd.length}, skipped ${invalidHit} invalid.`);
    }
  };

  const handleRemoveCustomContact = (targetKey: string) => {
    const remaining = parsedCustomContacts.valid
      .filter((c) => c.key !== targetKey)
      .map((c) => c.line);
    setCustomContactsText(remaining.join("\n"));
    setPreview(null);
  };

  const handleContactsFileUpload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError("Contacts file must be under 2 MB.");
      return;
    }
    try {
      const text = await file.text();
      setAudienceFilter("CUSTOM_LIST");
      setCustomContactsText((prev) => (prev.trim() ? `${prev.trim()}\n${text.trim()}` : text.trim()));
      setPreview(null);
      showNotice(`Loaded contacts from "${file.name}".`);
    } catch {
      setError("Could not read contacts file.");
    } finally {
      if (contactsFileInputRef.current) contactsFileInputRef.current.value = "";
    }
  };

  const stats = useMemo(
    () => ({
      total: messages.length,
      delivered: messages.reduce((sum, m) => sum + (m.deliveredCount || 0), 0),
      failed: messages.reduce((sum, m) => sum + (m.failedCount || 0), 0),
      pending: messages.reduce((sum, m) => sum + (m.pendingCount || 0), 0),
    }),
    [messages]
  );

  const filteredMessages = useMemo(() => {
    if (statusFilter === "ALL") return messages;
    return messages.filter((m) => m.status === statusFilter);
  }, [messages, statusFilter]);

  const handleSelectMetaTemplate = (tpl: MetaTemplate) => {
    setSelectedTemplate(tpl);
    setCloudSendMode("TEMPLATE");
    setMessageCategory(tpl.category === "UTILITY" ? "UTILITY" : "MARKETING");
    setBody(tpl.bodyText || tpl.name);
    setFooterText(tpl.footerText || "");
    if (tpl.buttons.length > 0) {
      setLinks(
        tpl.buttons
          .filter((b) => b.url)
          .slice(0, 2)
          .map((b) => ({ label: b.text || "Open Link", url: b.url || "" }))
      );
    }
    if (tpl.variableCount > 0) {
      const defaults = Array.from({ length: tpl.variableCount }, (_, i) =>
        i === 0 ? "{{first_name}}" : i === 1 ? "{{company}}" : "{{name}}"
      );
      setTemplateParamsText(defaults.join(", "));
    } else {
      setTemplateParamsText("");
    }
    showNotice(`Selected Meta template "${tpl.name}" (${tpl.status}).`);
  };

  const tplSanitizedName = useMemo(
    () =>
      tplName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 60),
    [tplName]
  );

  const tplVarNumbers = useMemo(() => {
    const matches = tplBody.match(/\{\{\d+\}\}/g) || [];
    return Array.from(
      new Set(matches.map((m) => Number(m.replace(/\D/g, ""))).filter((n) => n > 0))
    ).sort((a, b) => a - b);
  }, [tplBody]);

  const handleTplImageUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(jpeg|jpg|png)$/i.test(file.type)) {
      setError("Meta template headers require a PNG or JPEG image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Header image must be under 5 MB.");
      return;
    }
    setError(null);
    setTplUploadingImage(true);
    try {
      const blob = await upload(file.name, file, {
        access: "public",
        handleUploadUrl: "/api/social/upload",
      });
      setTplHeaderUrl(blob.url);
      showNotice("Template header image uploaded.");
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} (You can also paste a public HTTPS JPEG/PNG URL.)`
          : "Header image upload failed. Paste a public HTTPS JPEG/PNG URL instead."
      );
    } finally {
      setTplUploadingImage(false);
      if (tplFileInputRef.current) tplFileInputRef.current.value = "";
    }
  };

  const handleCreateMetaTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanLinks = tplLinks
      .map((l) => ({ label: l.label.trim(), url: l.url.trim() }))
      .filter((l) => l.label || l.url)
      .slice(0, 2);
    for (const l of cleanLinks) {
      if (!l.label || !/^https:\/\/[^\s]+$/i.test(l.url)) {
        setError('Each template link needs a short button label and a valid "https://" URL.');
        return;
      }
    }
    setTplCreating(true);
    try {
      const resolvedHeader = tplHeaderUrl.trim() || null;
      const res = await fetch("/api/messaging/whatsapp-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: tplName,
          language: tplLang,
          category: tplCategory,
          bodyText: tplBody,
          footerText: tplFooter || null,
          headerImageUrl: resolvedHeader,
          sampleValues: tplSamples
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          links: cleanLinks,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Meta rejected template creation.");
        return;
      }
      showNotice(
        `Template "${data.template.name}" submitted to Meta (${data.template.status}). Once approved, select it to send!`
      );
      setMessageCategory(tplCategory);
      setBody(tplBody);
      setFooterText(tplFooter);
      if (resolvedHeader) setMediaUrl(resolvedHeader);
      if (cleanLinks.length > 0) setLinks(cleanLinks);
      setShowCreateTemplate(false);
      setTplName("");
      setTplBody("");
      setTplFooter("");
      setTplHeaderUrl("");
      setTplLinks([]);
      await fetchTemplates();
      if (data.template) {
        setSelectedTemplate(data.template as MetaTemplate);
      }
    } finally {
      setTplCreating(false);
    }
  };

  const handleImageUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
      setError("Choose a PNG, JPG, WebP, or GIF image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Image must be under 5 MB.");
      return;
    }
    setError(null);
    setUploadingImage(true);
    try {
      const blob = await upload(file.name, file, {
        access: "public",
        handleUploadUrl: "/api/social/upload",
      });
      setMediaUrl(blob.url);
      if (showCreateTemplate && !tplHeaderUrl) {
        setTplHeaderUrl(blob.url);
      }
      showNotice("Image uploaded and attached.");
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} (You can also paste a public HTTPS image URL below.)`
          : "Image upload failed. Paste a public HTTPS image URL instead."
      );
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const addLinkRow = () => {
    if (links.length >= 3) return;
    setLinks((prev) => [...prev, { label: "", url: "" }]);
  };

  const updateLinkRow = (idx: number, key: "label" | "url", val: string) => {
    setLinks((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [key]: val } : item))
    );
  };

  const removeLinkRow = (idx: number) => {
    setLinks((prev) => prev.filter((_, i) => i !== idx));
  };

  const handlePreviewAudience = async () => {
    setError(null);
    setPreviewLoading(true);
    try {
      const res = await fetch("/api/messaging/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel,
          audienceFilter,
          tags: parsedTags,
          customContactsText:
            audienceFilter === "CUSTOM_LIST" ? customContactsText : null,
          skipDuplicates,
          body,
          subject,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not preview audience.");
      setPreview(data as AudiencePreviewPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not preview audience.");
    } finally {
      setPreviewLoading(false);
    }
  };

  const insertMergeTag = (tag: string) => {
    setBody((prev) => (prev ? `${prev}${prev.endsWith(" ") ? "" : " "}${tag}` : tag));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (channel === "WHATSAPP" && !waSenderMode) {
      setError(
        "Please select who should send this WhatsApp broadcast (Official Meta Cloud API or a connected QR Device)."
      );
      return;
    }

    if (
      channel === "WHATSAPP" &&
      waSenderMode === "CLOUD_API" &&
      cloudSendMode === "TEMPLATE" &&
      !selectedTemplate
    ) {
      setError(
        "Select a Meta Template first (or switch to Free-form for contacts inside the 24h window)."
      );
      return;
    }

    if (dispatchMode === "schedule" && !scheduledLocal) {
      setError("Pick a date and time for your scheduled broadcast.");
      return;
    }

    const cleanLinks = links
      .map((l) => ({ label: l.label.trim(), url: l.url.trim() }))
      .filter((l) => l.label || l.url);
    for (const l of cleanLinks) {
      if (!l.label || !/^https:\/\/[^\s]+$/i.test(l.url)) {
        setError('Each link needs a short button label and a valid "https://" URL.');
        return;
      }
    }

    setSaving(true);
    try {
      const scheduledIso =
        dispatchMode === "schedule" && scheduledLocal
          ? new Date(scheduledLocal).toISOString()
          : null;
      const isCloudTemplate =
        channel === "WHATSAPP" &&
        waSenderMode === "CLOUD_API" &&
        cloudSendMode === "TEMPLATE" &&
        Boolean(selectedTemplate);

      const templateParams =
        isCloudTemplate && templateParamsText.trim()
          ? templateParamsText
              .split(",")
              .map((p) => p.trim())
              .filter(Boolean)
          : [];

      const res = await fetch("/api/messaging", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          channel,
          messageCategory,
          subject: channel === "EMAIL" ? subject : undefined,
          body: body.trim() || selectedTemplate?.bodyText || title,
          footerText: footerText.trim() || null,
          links: cleanLinks,
          campaignId: campaignId || null,
          audienceFilter,
          tags: parsedTags,
          customContactsText:
            audienceFilter === "CUSTOM_LIST" ? customContactsText : null,
          providerMode:
            channel === "WHATSAPP" ? waSenderMode || "AUTO" : "AUTO",
          deviceSessionId:
            channel === "WHATSAPP" && waSenderMode === "QR_DEVICE"
              ? deviceSessionId || null
              : null,
          templateName: isCloudTemplate ? selectedTemplate!.name : null,
          templateLanguage: isCloudTemplate ? selectedTemplate!.language : null,
          templateParams,
          templateHeaderHasImage: isCloudTemplate
            ? selectedTemplate!.hasImageHeader
            : false,
          mediaUrl: mediaUrl.trim() || undefined,
          fromPhone:
            channel === "SMS" && fromPhone.trim() ? fromPhone.trim() : null,
          fromEmail:
            channel === "EMAIL" && fromEmail.trim() ? fromEmail.trim() : null,
          delayMs,
          skipDuplicates,
          sendImmediately: dispatchMode === "now",
          scheduledAt: scheduledIso,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to create broadcast.");
        return;
      }

      if (dispatchMode === "now" && data.dispatch) {
        const d = data.dispatch;
        if (d.status === "FAILED") {
          setError(d.lastError || "Broadcast failed. Open Delivery Report for details.");
        } else {
          showNotice(
            `Broadcast ${d.status}: ${d.deliveredCount} sent, ${d.failedCount} failed${
              d.pendingCount > 0 ? `, ${d.pendingCount} queued` : ""
            }.`
          );
        }
      } else if (dispatchMode === "schedule") {
        showNotice("Broadcast scheduled for automatic dispatch.");
      } else {
        showNotice("Broadcast saved as draft.");
      }

      setTitle("");
      setSubject("");
      setPreview(null);
      if (audienceFilter === "CUSTOM_LIST") setCustomContactsText("");
      setStudioTab("history");
      await loadData({ silent: true });
    } finally {
      setSaving(false);
    }
  };

  const handleBroadcastAction = async (
    id: string,
    action: "send" | "pause" | "resume" | "retry_failed" | "delete"
  ) => {
    setBusyId(`${action}:${id}`);
    setError(null);
    try {
      let res: Response;
      if (action === "send") {
        res = await fetch(`/api/messaging/${id}/send`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
      } else if (action === "delete") {
        res = await fetch(`/api/messaging/${id}`, { method: "DELETE" });
      } else {
        res = await fetch(`/api/messaging/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Action failed.");
        return;
      }
      if (data.dispatch) {
        showNotice(
          `Status: ${data.dispatch.status} · ${data.dispatch.deliveredCount} sent, ${data.dispatch.failedCount} failed.`
        );
      } else if (action === "pause") {
        showNotice("Broadcast paused.");
      } else if (action === "delete") {
        showNotice("Broadcast deleted.");
      }
      await loadData({ silent: true });
      if (reportDetail?.id === id && action !== "delete") {
        await openReport(id);
      }
    } finally {
      setBusyId(null);
    }
  };

  const openReport = async (id: string) => {
    setReportLoading(true);
    try {
      const res = await fetch(`/api/messaging/${id}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not load delivery report.");
        return;
      }
      setReportDetail(data.message as BroadcastDetail);
    } finally {
      setReportLoading(false);
    }
  };

  const exportReportCsv = () => {
    if (!reportDetail) return;
    const header = [
      "Name",
      "Target",
      "Company",
      "Status",
      "Provider",
      "Message ID",
      "Error",
      "Sent At",
    ];
    const rows = reportDetail.recipients.map((r) => [
      sanitizeCsvCell(r.name),
      sanitizeCsvCell(r.target),
      sanitizeCsvCell(r.company ?? ""),
      sanitizeCsvCell(r.status),
      sanitizeCsvCell(r.provider ?? ""),
      sanitizeCsvCell(r.messageId ?? ""),
      sanitizeCsvCell(r.error ?? ""),
      sanitizeCsvCell(r.sentAt ?? ""),
    ]);
    const csv = [header.join(","), ...rows.map((row) => row.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `broadcast-${reportDetail.id.slice(0, 8)}-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderedPreviewText =
    preview?.samples?.[0]?.renderedBody ||
    renderQuickPreview(body || selectedTemplate?.bodyText || "", preview?.samples?.[0]);

  return (
    <div className="jelly-studio-canvas space-y-5">
      {/* Studio Hero Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#22C55E] via-[#0EA5E9] to-[#7C3AED] text-white shadow-[0_10px_24px_-6px_rgba(124,58,237,0.45)]">
            <MessageSquare className="h-6 w-6" strokeWidth={2.2} />
          </span>
          <div>
            <h1 className="jelly-text-display text-[26px] leading-tight text-[#240B52]">
              Bulk Messaging Studio
            </h1>
            <p className="text-xs font-medium text-violet-900/70">
              Send Marketing &amp; Utility broadcasts with Meta Templates, images, CTA links, or Multi-Device QR.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setStudioTab("compose")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold ${
              studioTab === "compose" ? "jelly-pill-active" : "jelly-pill"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Compose Broadcast</span>
          </button>
          <button
            type="button"
            onClick={() => setStudioTab("history")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold ${
              studioTab === "history" ? "jelly-pill-active" : "jelly-pill"
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>History ({messages.length})</span>
          </button>
          <button
            type="button"
            onClick={() => void loadData()}
            className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-2 text-xs"
            title="Refresh data"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Glossy KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="jelly-card-violet rounded-[24px] p-4">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-violet-700/80">
            Total Broadcasts
          </p>
          <p className="jelly-text-display mt-1 text-2xl text-[#240B52] tabular-nums">
            {formatNumber(stats.total, user.locale)}
          </p>
          <p className="text-[11px] font-medium text-violet-900/65">
            {caps?.audience.totalLeads ?? 0} CRM leads synced
          </p>
        </div>
        <div className="jelly-card-mint rounded-[24px] p-4">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-700">
            Delivered
          </p>
          <p className="jelly-text-display mt-1 text-2xl text-emerald-950 tabular-nums">
            {formatNumber(stats.delivered, user.locale)}
          </p>
          <p className="text-[11px] font-medium text-emerald-800/75">
            Real provider confirmations
          </p>
        </div>
        <div className="jelly-card-rose rounded-[24px] p-4">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-rose-700">
            Failed / Queued
          </p>
          <p className="jelly-text-display mt-1 text-2xl text-rose-950 tabular-nums">
            {formatNumber(stats.failed, user.locale)}{" "}
            <span className="text-base text-rose-700/70">
              / {formatNumber(stats.pending, user.locale)}
            </span>
          </p>
          <p className="text-[11px] font-medium text-rose-800/75">
            One-click retry available
          </p>
        </div>
        <div className="jelly-card-sky rounded-[24px] p-4">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-sky-700">
            Active Senders
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[10.5px] font-bold">
            <span
              className={`rounded-full px-2 py-0.5 ${
                caps?.channels.whatsappCloud.connected
                  ? "bg-emerald-500 text-white"
                  : "bg-white/70 text-slate-500"
              }`}
            >
              Meta Cloud
            </span>
            <span
              className={`rounded-full px-2 py-0.5 ${
                (caps?.channels.whatsappQrDevices.length ?? 0) > 0
                  ? "bg-violet-600 text-white"
                  : "bg-white/70 text-slate-500"
              }`}
            >
              {caps?.channels.whatsappQrDevices.length ?? 0} QR
            </span>
            <span
              className={`rounded-full px-2 py-0.5 ${
                caps?.channels.smsTwilio.connected
                  ? "bg-sky-600 text-white"
                  : "bg-white/70 text-slate-500"
              }`}
            >
              SMS
            </span>
            <span
              className={`rounded-full px-2 py-0.5 ${
                caps?.channels.emailSendgrid.connected
                  ? "bg-indigo-600 text-white"
                  : "bg-white/70 text-slate-500"
              }`}
            >
              Email
            </span>
          </div>
        </div>
      </div>

      {notice && (
        <div className="jelly-card-mint flex items-center gap-2 rounded-2xl px-4 py-3 text-xs font-bold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="jelly-card-rose flex items-start gap-2 rounded-2xl px-4 py-3 text-xs font-semibold text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {studioTab === "compose" ? (
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* LEFT: Guided Composer */}
          <div className="space-y-4 xl:col-span-8">
            {/* STEP 1: Channel & Explicit Sender Picker */}
            <section className="jelly-surface p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-[#7C3AED] to-[#EC4899] text-[11px] font-black text-white">
                    1
                  </span>
                  <h2 className="jelly-text-display text-[17px] text-[#240B52]">
                    Select Channel &amp; Sender
                  </h2>
                </div>
                {bothWaConnected && channel === "WHATSAPP" && !waSenderMode && (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10.5px] font-bold text-amber-800">
                    Both connected — choose sender
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                {(
                  [
                    {
                      id: "WHATSAPP" as const,
                      label: "WhatsApp",
                      icon: MessageCircle,
                      ready:
                        Boolean(caps?.channels.whatsappCloud.connected) ||
                        (caps?.channels.whatsappQrDevices.length ?? 0) > 0,
                    },
                    {
                      id: "SMS" as const,
                      label: "SMS (Twilio)",
                      icon: Smartphone,
                      ready: Boolean(caps?.channels.smsTwilio.connected),
                    },
                    {
                      id: "EMAIL" as const,
                      label: "Email (SendGrid)",
                      icon: Mail,
                      ready: Boolean(caps?.channels.emailSendgrid.connected),
                    },
                  ]
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = channel === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setChannel(tab.id);
                        setPreview(null);
                      }}
                      className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl px-3 py-3 text-center transition ${
                        active ? "jelly-pill-active" : "jelly-pill"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span className="text-[11.5px] font-bold">{tab.label}</span>
                      <span
                        className={`text-[9.5px] font-bold ${
                          active
                            ? "text-white/85"
                            : tab.ready
                              ? "text-emerald-600"
                              : "text-amber-600"
                        }`}
                      >
                        {tab.ready ? "● Ready" : "Setup needed"}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Explicit WhatsApp Sender Cards (Cloud API vs each QR device) */}
              {channel === "WHATSAPP" && (
                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {/* Meta Cloud API Card */}
                  <button
                    type="button"
                    disabled={!caps?.channels.whatsappCloud.connected}
                    onClick={() => {
                      setWaSenderMode("CLOUD_API");
                      setCloudSendMode("TEMPLATE");
                    }}
                    className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-3.5 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                      waSenderMode === "CLOUD_API"
                        ? "border-emerald-500 bg-emerald-50 shadow-md"
                        : "border-white bg-white/80 hover:border-emerald-200"
                    }`}
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#22C55E] text-white shadow-xs">
                      <ShieldCheck className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-extrabold text-[#140D33]">
                          Official Meta Cloud API
                        </p>
                        {waSenderMode === "CLOUD_API" && (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[10.5px] text-slate-600">
                        {caps?.channels.whatsappCloud.connected
                          ? caps.channels.whatsappCloud.displayName ||
                            `Phone ID ${caps.channels.whatsappCloud.phoneNumberId}`
                          : "Not connected — connect in Integrations"}
                      </p>
                      <span className="mt-1 inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[9.5px] font-bold text-emerald-800">
                        Meta Templates · Marketing &amp; Utility
                      </span>
                    </div>
                  </button>

                  {/* Each Connected QR Device Card */}
                  {(caps?.channels.whatsappQrDevices ?? []).length > 0 ? (
                    caps!.channels.whatsappQrDevices.map((dev) => {
                      const active =
                        waSenderMode === "QR_DEVICE" && deviceSessionId === dev.id;
                      return (
                        <button
                          key={dev.id}
                          type="button"
                          onClick={() => {
                            setWaSenderMode("QR_DEVICE");
                            setDeviceSessionId(dev.id);
                          }}
                          className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-3.5 text-left transition ${
                            active
                              ? "border-violet-600 bg-violet-50 shadow-md"
                              : "border-white bg-white/80 hover:border-violet-200"
                          }`}
                        >
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#7C3AED] to-[#EC4899] text-white shadow-xs">
                            <Smartphone className="h-5 w-5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-xs font-extrabold text-[#140D33]">
                                {dev.label}
                              </p>
                              {active && (
                                <CheckCircle2 className="h-4 w-4 shrink-0 text-violet-600" />
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-[10.5px] text-slate-600">
                              {dev.phoneLabel || "Linked WhatsApp QR Device"}
                            </p>
                            <span className="mt-1 inline-block rounded-full bg-violet-100 px-2 py-0.5 text-[9.5px] font-bold text-violet-800">
                              Direct Send · Anti-ban pacing
                            </span>
                          </div>
                        </button>
                      );
                    })
                  ) : (
                    <Link
                      href="/automation"
                      className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-violet-200 bg-white/60 p-3.5 text-left text-xs text-slate-500 hover:bg-white"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-600">
                        <Smartphone className="h-5 w-5" />
                      </span>
                      <div>
                        <p className="font-bold text-slate-700">No QR Device Linked</p>
                        <p className="text-[10.5px]">Link a phone in Automation →</p>
                      </div>
                    </Link>
                  )}
                </div>
              )}

              {!selectedChannelReady && channel !== "WHATSAPP" && (
                <div className="jelly-card-amber mt-3 flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-xs text-amber-950">
                  <span>Connect {channel} credentials in Integrations to send real messages.</span>
                  <Link href="/integrations" className="shrink-0 font-bold underline">
                    Open Integrations →
                  </Link>
                </div>
              )}
            </section>

            {/* STEP 2 (Cloud API FIRST): Meta Template Picker & Creator */}
            {channel === "WHATSAPP" && waSenderMode === "CLOUD_API" && (
              <section className="jelly-surface p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-[#22C55E] to-[#10B981] text-[11px] font-black text-white">
                      2
                    </span>
                    <h2 className="jelly-text-display text-[17px] text-[#240B52]">
                      Meta WhatsApp Template
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCloudSendMode("TEMPLATE")}
                      className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold ${
                        cloudSendMode === "TEMPLATE"
                          ? "bg-emerald-600 text-white"
                          : "bg-white text-slate-600"
                      }`}
                    >
                      Use Meta Template
                    </button>
                    <button
                      type="button"
                      onClick={() => setCloudSendMode("DIRECT")}
                      className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold ${
                        cloudSendMode === "DIRECT"
                          ? "bg-slate-800 text-white"
                          : "bg-white text-slate-600"
                      }`}
                    >
                      Direct (24h window)
                    </button>
                    <button
                      type="button"
                      onClick={() => void fetchTemplates()}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${templatesLoading ? "animate-spin" : ""}`}
                      />
                      Sync
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCreateTemplate((v) => !v)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-3 py-1 text-[11px] font-bold text-white shadow-xs"
                    >
                      <Plus className="h-3 w-3" />
                      New Template
                    </button>
                  </div>
                </div>

                {templatesError && (
                  <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                    {templatesError}
                  </div>
                )}

                {showCreateTemplate && (
                  <div className="jelly-card-violet mb-4 space-y-3.5 rounded-2xl p-4 text-xs">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-extrabold text-[#240B52]">
                          Submit New Template to Meta
                        </p>
                        <p className="text-[10.5px] text-violet-900/65">
                          Create a Marketing or Utility template with optional image header &amp; clickable link buttons.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowCreateTemplate(false)}
                        className="cursor-pointer rounded-full p-1.5 text-slate-500 hover:bg-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block font-bold text-slate-700">
                          Template Name
                        </label>
                        <input
                          type="text"
                          value={tplName}
                          onChange={(e) => setTplName(e.target.value)}
                          placeholder="e.g. promo_sale"
                          className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2 font-mono text-[11px]"
                        />
                        {tplName.trim() && (
                          <p className="mt-1 font-mono text-[10px] text-violet-700">
                            Meta key: {tplSanitizedName || "invalid"}
                          </p>
                        )}
                      </div>
                      <div>
                        <label className="mb-1 block font-bold text-slate-700">
                          Message Type
                        </label>
                        <select
                          value={tplCategory}
                          onChange={(e) =>
                            setTplCategory(e.target.value as "MARKETING" | "UTILITY")
                          }
                          className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2 font-bold"
                        >
                          <option value="MARKETING">Marketing</option>
                          <option value="UTILITY">Utility</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block font-bold text-slate-700">
                          Language
                        </label>
                        <input
                          type="text"
                          value={tplLang}
                          onChange={(e) => setTplLang(e.target.value)}
                          placeholder="en_US"
                          className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2 font-mono text-[11px]"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                        <label className="font-bold text-slate-700">
                          Template Message Body
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const nextIdx = tplVarNumbers.length + 1;
                              setTplBody((prev) =>
                                `${prev}${prev && !prev.endsWith(" ") ? " " : ""}{{${nextIdx}}}`
                              );
                            }}
                            className="cursor-pointer rounded-full bg-white px-2.5 py-0.5 font-mono text-[10px] font-bold text-violet-700 ring-1 ring-violet-200 hover:bg-violet-50"
                          >
                            + Variable &#123;&#123;{tplVarNumbers.length + 1}&#125;&#125;
                          </button>
                          <span className="text-[10px] text-slate-400 tabular-nums">
                            {tplBody.length}/1024
                          </span>
                        </div>
                      </div>
                      <textarea
                        rows={3}
                        maxLength={1024}
                        value={tplBody}
                        onChange={(e) => setTplBody(e.target.value)}
                        placeholder="Hi {{1}}, your order/offer update is ready..."
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2 focus:border-violet-500 focus:outline-none"
                      />
                    </div>

                    {tplVarNumbers.length > 0 && (
                      <div>
                        <label className="mb-1 block font-bold text-slate-700">
                          Sample Values for {tplVarNumbers.map((n) => `{{${n}}}`).join(", ")} (required by Meta)
                        </label>
                        <input
                          type="text"
                          value={tplSamples}
                          onChange={(e) => setTplSamples(e.target.value)}
                          placeholder="Comma-separated e.g. Aarav, Apex Studio"
                          className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2 text-[11px]"
                        />
                      </div>
                    )}

                    {/* Template Header Image (Upload OR HTTPS URL) */}
                    <div className="space-y-2 rounded-2xl border border-sky-200 bg-sky-50/70 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-extrabold text-sky-950">
                          <ImageIcon className="h-3.5 w-3.5 text-sky-600" />
                          Header Image (Optional · PNG/JPEG)
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            ref={tplFileInputRef}
                            type="file"
                            accept="image/png,image/jpeg"
                            className="hidden"
                            onChange={(e) => void handleTplImageUpload(e.target.files?.[0])}
                          />
                          <button
                            type="button"
                            disabled={tplUploadingImage}
                            onClick={() => tplFileInputRef.current?.click()}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white px-3 py-1 text-[10.5px] font-bold text-sky-700 ring-1 ring-sky-200 hover:bg-sky-100 disabled:opacity-50"
                          >
                            <Upload className="h-3 w-3" />
                            {tplUploadingImage ? "Uploading..." : "Upload Image"}
                          </button>
                          {tplHeaderUrl && (
                            <button
                              type="button"
                              onClick={() => setTplHeaderUrl("")}
                              className="cursor-pointer rounded-full bg-rose-100 px-2.5 py-1 text-[10.5px] font-bold text-rose-700"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </div>
                      <input
                        type="url"
                        value={tplHeaderUrl}
                        onChange={(e) => setTplHeaderUrl(e.target.value)}
                        placeholder="Or paste public HTTPS image URL (https://...)"
                        className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-[11px]"
                      />
                      {tplHeaderUrl && /^https:\/\//i.test(tplHeaderUrl) && (
                        <img
                          src={tplHeaderUrl}
                          alt="Template header preview"
                          className="h-24 w-auto rounded-xl border border-white object-cover shadow-xs"
                        />
                      )}
                    </div>

                    {/* Template Action Links (up to 2 native URL buttons) */}
                    <div className="space-y-2 rounded-2xl border border-violet-200 bg-white/80 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-extrabold text-[#240B52]">
                          <Link2 className="h-3.5 w-3.5 text-violet-600" />
                          CTA Link Buttons (Optional · up to 2)
                        </span>
                        <button
                          type="button"
                          disabled={tplLinks.length >= 2}
                          onClick={() =>
                            setTplLinks((prev) =>
                              prev.length >= 2 ? prev : [...prev, { label: "", url: "" }]
                            )
                          }
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-violet-50 px-3 py-1 text-[10.5px] font-bold text-violet-700 ring-1 ring-violet-200 hover:bg-violet-100 disabled:opacity-45"
                        >
                          <Plus className="h-3 w-3" />
                          Add Link
                        </button>
                      </div>
                      {tplLinks.length === 0 ? (
                        <p className="text-[10.5px] text-slate-500">
                          Click <strong>+ Add Link</strong> to attach clickable website, offer, or tracking buttons directly to this Meta template.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {tplLinks.map((link, idx) => (
                            <div key={idx} className="grid grid-cols-12 gap-2">
                              <input
                                type="text"
                                maxLength={25}
                                value={link.label}
                                onChange={(e) =>
                                  setTplLinks((prev) =>
                                    prev.map((it, i) =>
                                      i === idx ? { ...it, label: e.target.value } : it
                                    )
                                  )
                                }
                                placeholder="Button label (e.g. Shop Now)"
                                className="col-span-4 rounded-xl border border-violet-200 bg-white px-2.5 py-2 text-[11px]"
                              />
                              <input
                                type="url"
                                value={link.url}
                                onChange={(e) =>
                                  setTplLinks((prev) =>
                                    prev.map((it, i) =>
                                      i === idx ? { ...it, url: e.target.value } : it
                                    )
                                  )
                                }
                                placeholder="https://example.com/offer"
                                className="col-span-7 rounded-xl border border-violet-200 bg-white px-2.5 py-2 text-[11px]"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setTplLinks((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="col-span-1 flex cursor-pointer items-center justify-center rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Footer Text (Optional)
                      </label>
                      <input
                        type="text"
                        maxLength={60}
                        value={tplFooter}
                        onChange={(e) => setTplFooter(e.target.value)}
                        placeholder="e.g. Reply STOP to opt out"
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2 text-[11px]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowCreateTemplate(false)}
                        className="cursor-pointer rounded-full bg-white px-4 py-1.5 text-xs font-bold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={tplCreating || !tplName.trim() || !tplBody.trim()}
                        onClick={(e) => void handleCreateMetaTemplate(e)}
                        className="jelly-pill-active inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2 text-xs disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {tplCreating ? "Submitting to Meta..." : "Submit to Meta"}
                      </button>
                    </div>
                  </div>
                )}

                {cloudSendMode === "TEMPLATE" ? (
                  templatesLoading ? (
                    <p className="py-4 text-center text-xs text-slate-500">
                      Fetching templates from Meta Graph API...
                    </p>
                  ) : templates.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-emerald-200 bg-white/70 p-4 text-center text-xs text-slate-600">
                      No Meta templates found yet. Click <strong>+ New Template</strong> above to submit a Marketing or Utility template directly to Meta!
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 max-h-56 overflow-y-auto pr-1">
                      {templates.map((tpl) => {
                        const isSelected = selectedTemplate?.id === tpl.id;
                        return (
                          <button
                            key={`${tpl.id}-${tpl.language}`}
                            type="button"
                            onClick={() => handleSelectMetaTemplate(tpl)}
                            className={`flex cursor-pointer flex-col gap-1 rounded-2xl border-2 p-3 text-left transition ${
                              isSelected
                                ? "border-emerald-500 bg-emerald-50 shadow-sm"
                                : "border-white bg-white/85 hover:border-emerald-200"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span className="truncate font-mono text-[11px] font-bold text-[#140D33]">
                                {tpl.name}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                                  tpl.status === "APPROVED"
                                    ? "bg-emerald-100 text-emerald-700"
                                    : tpl.status === "REJECTED"
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                {tpl.status}
                              </span>
                            </div>
                            <p className="line-clamp-2 text-[10.5px] text-slate-600">
                              {tpl.bodyText}
                            </p>
                            <div className="mt-0.5 flex flex-wrap gap-1 text-[9.5px] font-bold">
                              <span className="rounded-full bg-violet-100 px-1.5 py-0.5 text-violet-700">
                                {tpl.category}
                              </span>
                              <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-slate-600">
                                {tpl.language}
                              </span>
                              {tpl.hasImageHeader && (
                                <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-sky-700">
                                  Image Header
                                </span>
                              )}
                              {tpl.buttons.length > 0 && (
                                <span className="rounded-full bg-pink-100 px-1.5 py-0.5 text-pink-700">
                                  {tpl.buttons.length} Link{tpl.buttons.length > 1 ? "s" : ""}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )
                ) : (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-[11px] text-amber-950">
                    Direct Cloud API messages only deliver to contacts who messaged you in the last <strong>24 hours</strong>. For cold broadcasts, switch back to <strong>Use Meta Template</strong>.
                  </div>
                )}

                {cloudSendMode === "TEMPLATE" &&
                  selectedTemplate &&
                  selectedTemplate.variableCount > 0 && (
                    <div className="mt-3">
                      <label className="mb-1 block text-[11px] font-bold text-slate-700">
                        Template Variable Values ({selectedTemplate.variableCount} placeholder
                        {selectedTemplate.variableCount > 1 ? "s" : ""}, comma-separated)
                      </label>
                      <input
                        type="text"
                        value={templateParamsText}
                        onChange={(e) => setTemplateParamsText(e.target.value)}
                        placeholder="{{first_name}}, {{company}}"
                        className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                  )}
              </section>
            )}

            {/* STEP 3: Message Type (Marketing / Utility), Content, Image & Links */}
            <section className="jelly-surface space-y-4 p-5 text-xs">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-[#0EA5E9] to-[#7C3AED] text-[11px] font-black text-white">
                  {channel === "WHATSAPP" && waSenderMode === "CLOUD_API" ? 3 : 2}
                </span>
                <h2 className="jelly-text-display text-[17px] text-[#240B52]">
                  Message Type, Content, Image &amp; Links
                </h2>
              </div>

              {/* Message Type: Marketing vs Utility */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setMessageCategory("MARKETING")}
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-3 text-left transition ${
                    messageCategory === "MARKETING"
                      ? "border-pink-500 bg-pink-50 shadow-sm"
                      : "border-white bg-white/80 hover:border-pink-200"
                  }`}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-pink-500 to-violet-600 text-white">
                    <Megaphone className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="font-extrabold text-[#140D33]">Marketing</p>
                    <p className="text-[10.5px] text-slate-500">
                      Offers, promos, launches &amp; ads
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setMessageCategory("UTILITY")}
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-3 text-left transition ${
                    messageCategory === "UTILITY"
                      ? "border-sky-500 bg-sky-50 shadow-sm"
                      : "border-white bg-white/80 hover:border-sky-200"
                  }`}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-emerald-500 text-white">
                    <Bell className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="font-extrabold text-[#140D33]">Utility</p>
                    <p className="text-[10.5px] text-slate-500">
                      Reminders, alerts &amp; order updates
                    </p>
                  </div>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Broadcast Title
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., New Year Offer Broadcast"
                    className="w-full rounded-xl border border-violet-100 bg-white px-3 py-2 focus:border-violet-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Link to Campaign (optional)
                  </label>
                  <select
                    value={campaignId}
                    onChange={(e) => setCampaignId(e.target.value)}
                    className="w-full rounded-xl border border-violet-100 bg-white px-3 py-2"
                  >
                    <option value="">No linked campaign</option>
                    {campaigns.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {channel === "SMS" && (
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Sender Phone (Twilio From E.164)
                  </label>
                  <input
                    type="text"
                    value={fromPhone}
                    onChange={(e) => setFromPhone(e.target.value)}
                    placeholder="+14155550100"
                    className="w-full rounded-xl border border-violet-100 bg-white px-3 py-2 font-mono"
                  />
                </div>
              )}

              {channel === "EMAIL" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      From Email (verified)
                    </label>
                    <input
                      type="email"
                      value={fromEmail}
                      onChange={(e) => setFromEmail(e.target.value)}
                      placeholder="hello@yourdomain.com"
                      className="w-full rounded-xl border border-violet-100 bg-white px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      Email Subject
                    </label>
                    <input
                      type="text"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Hi {{first_name}}, exclusive offer!"
                      className="w-full rounded-xl border border-violet-100 bg-white px-3 py-2"
                    />
                  </div>
                </div>
              )}

              {/* AI Copywriter for WhatsApp, SMS & Email */}
              <AiMessageWriter
                channel={channel}
                category={messageCategory}
                broadcastTitle={title}
                currentSubject={subject}
                currentBody={body}
                currentFooter={footerText}
                onApply={(draft) => {
                  if (draft.subject !== undefined && channel === "EMAIL") {
                    setSubject(draft.subject);
                  }
                  setBody(draft.body);
                  if (draft.footerText !== undefined) {
                    setFooterText(draft.footerText);
                  }
                  showNotice(
                    channel === "EMAIL"
                      ? "AI draft applied to Email Subject & Body."
                      : "AI draft applied to Message Body."
                  );
                }}
              />

              {/* Message Body + Merge Tags */}
              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label className="font-bold text-slate-700">Message Body</label>
                  <div className="flex flex-wrap gap-1">
                    {MERGE_TAGS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => insertMergeTag(tag)}
                        className="cursor-pointer rounded-full bg-violet-100 px-2 py-0.5 font-mono text-[10px] font-bold text-violet-700 hover:bg-violet-200"
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  rows={4}
                  required
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Hi {{first_name}}, check out our special offer for {{company}}..."
                  className="w-full rounded-2xl border border-violet-100 bg-white px-3.5 py-2.5 focus:border-violet-500 focus:outline-none"
                />
              </div>

              {/* Add Image Attachment (Upload OR HTTPS URL) */}
              <div className="rounded-2xl border border-sky-100 bg-sky-50/50 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-extrabold text-sky-950">
                    <ImageIcon className="h-4 w-4 text-sky-600" />
                    Add Image (optional)
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      onChange={(e) => void handleImageUpload(e.target.files?.[0])}
                    />
                    <button
                      type="button"
                      disabled={uploadingImage}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-bold text-sky-700 ring-1 ring-sky-200 hover:bg-sky-100 disabled:opacity-50"
                    >
                      <Upload className="h-3 w-3" />
                      {uploadingImage ? "Uploading..." : "Upload Image"}
                    </button>
                    {mediaUrl && (
                      <button
                        type="button"
                        onClick={() => setMediaUrl("")}
                        className="cursor-pointer rounded-full bg-rose-100 px-2.5 py-1 text-[10.5px] font-bold text-rose-700"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="url"
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  placeholder="Or paste public HTTPS image URL (https://...)"
                  className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-[11px]"
                />
                {mediaUrl && /^https:\/\//i.test(mediaUrl) && (
                  <img
                    src={mediaUrl}
                    alt="Broadcast media preview"
                    className="h-24 w-auto rounded-xl border border-white object-cover shadow-xs"
                  />
                )}
              </div>

              {/* Add Links / CTA Buttons */}
              <div className="rounded-2xl border border-violet-100 bg-violet-50/50 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-extrabold text-[#240B52]">
                    <Link2 className="h-4 w-4 text-violet-600" />
                    Add Action Links (optional, up to 3)
                  </span>
                  <button
                    type="button"
                    disabled={links.length >= 3}
                    onClick={addLinkRow}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white px-3 py-1 text-[11px] font-bold text-violet-700 ring-1 ring-violet-200 hover:bg-violet-100 disabled:opacity-45"
                  >
                    <Plus className="h-3 w-3" />
                    Add Link
                  </button>
                </div>

                {links.length === 0 ? (
                  <p className="text-[11px] text-slate-500">
                    Add clickable website, catalog, payment, or booking links (sent as native CTA buttons on WhatsApp &amp; Email).
                  </p>
                ) : (
                  <div className="space-y-2">
                    {links.map((link, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2">
                        <input
                          type="text"
                          maxLength={25}
                          value={link.label}
                          onChange={(e) => updateLinkRow(idx, "label", e.target.value)}
                          placeholder="Button label (e.g. Shop Now)"
                          className="col-span-4 rounded-xl border border-violet-200 bg-white px-2.5 py-2 text-[11px]"
                        />
                        <input
                          type="url"
                          value={link.url}
                          onChange={(e) => updateLinkRow(idx, "url", e.target.value)}
                          placeholder="https://example.com/offer"
                          className="col-span-7 rounded-xl border border-violet-200 bg-white px-2.5 py-2 text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => removeLinkRow(idx)}
                          className="col-span-1 flex cursor-pointer items-center justify-center rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <input
                  type="text"
                  maxLength={60}
                  value={footerText}
                  onChange={(e) => setFooterText(e.target.value)}
                  placeholder="Optional footer note (e.g. Reply STOP to opt out)"
                  className="w-full rounded-xl border border-violet-100 bg-white px-3 py-2 text-[11px]"
                />
              </div>
            </section>

            {/* STEP 4: Audience & Delivery Controls */}
            <section className="jelly-surface space-y-3.5 p-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-[#EC4899] to-[#F59E0B] text-[11px] font-black text-white">
                    {channel === "WHATSAPP" && waSenderMode === "CLOUD_API" ? 4 : 3}
                  </span>
                  <h2 className="jelly-text-display text-[17px] text-[#240B52]">
                    Audience &amp; Dispatch Settings
                  </h2>
                </div>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-[10.5px] font-bold text-slate-600">
                  {channel === "EMAIL"
                    ? `${caps?.audience.withEmail ?? 0} leads w/ email`
                    : `${caps?.audience.withPhone ?? 0} leads w/ phone`}
                </span>
              </div>

              {/* Big Source Toggle: CRM Leads vs Add Numbers / Emails Manually */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    if (audienceFilter === "CUSTOM_LIST") {
                      setAudienceFilter("ALL_LEADS");
                      setPreview(null);
                    }
                  }}
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-3 text-left transition ${
                    audienceFilter !== "CUSTOM_LIST"
                      ? "border-violet-500 bg-violet-50 shadow-sm"
                      : "border-white bg-white/80 hover:border-violet-200"
                  }`}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white">
                    <Users className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-extrabold text-[#140D33]">CRM Leads</p>
                    <p className="truncate text-[10.5px] text-slate-500">
                      {channel === "EMAIL"
                        ? `${caps?.audience.withEmail ?? 0} saved w/ email`
                        : `${caps?.audience.withPhone ?? 0} saved w/ phone`}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAudienceFilter("CUSTOM_LIST");
                    setQuickContactError(null);
                    setPreview(null);
                  }}
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-3 text-left transition ${
                    audienceFilter === "CUSTOM_LIST"
                      ? "border-emerald-500 bg-emerald-50 shadow-sm"
                      : "border-white bg-white/80 hover:border-emerald-200"
                  }`}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white">
                    <Plus className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-extrabold text-[#140D33]">
                      {channel === "EMAIL"
                        ? "Add Email Addresses"
                        : channel === "WHATSAPP"
                          ? "Add WhatsApp Numbers"
                          : "Add Phone Numbers"}
                    </p>
                    <p className="truncate text-[10.5px] text-slate-500">
                      {parsedCustomContacts.valid.length > 0
                        ? `${parsedCustomContacts.valid.length} ready to send`
                        : "Type, paste list, or upload CSV"}
                    </p>
                  </div>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {audienceFilter !== "CUSTOM_LIST" ? (
                  <select
                    value={audienceFilter}
                    onChange={(e) => {
                      setAudienceFilter(e.target.value);
                      setPreview(null);
                    }}
                    className="rounded-xl border border-violet-100 bg-white px-3 py-2 font-semibold"
                  >
                    {Object.entries(AUDIENCE_LABELS)
                      .filter(([k]) => k !== "CUSTOM_LIST")
                      .map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                  </select>
                ) : (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 font-bold text-emerald-900">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span className="truncate">
                      {parsedCustomContacts.valid.length}{" "}
                      {channel === "EMAIL" ? "email(s)" : "number(s)"} added
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 rounded-xl border border-violet-100 bg-white px-3 py-2">
                  <label className="flex items-center gap-1.5 font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={skipDuplicates}
                      onChange={(e) => setSkipDuplicates(e.target.checked)}
                      className="rounded border-slate-300 text-violet-600"
                    />
                    Skip dupes
                  </label>
                  <button
                    type="button"
                    disabled={previewLoading}
                    onClick={() => void handlePreviewAudience()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-violet-100 px-3 py-1 text-[10.5px] font-bold text-violet-800 hover:bg-violet-200"
                  >
                    <Eye className="h-3 w-3" />
                    {previewLoading ? "Checking..." : "Preview"}
                  </button>
                </div>
              </div>

              {audienceFilter === "TAG_FILTER" && (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="Tags separated by comma (e.g. vip, whatsapp)"
                    className="w-full rounded-xl border border-violet-100 bg-white px-3 py-2"
                  />
                  {(caps?.audience.tags ?? []).length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {caps!.audience.tags.slice(0, 12).map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() =>
                            setTagsInput((prev) =>
                              prev.trim() ? `${prev.trim()}, ${tag}` : tag
                            )
                          }
                          className="cursor-pointer rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-violet-700 ring-1 ring-violet-200"
                        >
                          + {tag}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {audienceFilter === "CUSTOM_LIST" && (
                <div className="space-y-3 rounded-2xl border-2 border-emerald-100 bg-emerald-50/45 p-3.5">
                  {/* 1. Quick Add One-by-One */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                    <input
                      type="text"
                      value={quickContactName}
                      onChange={(e) => setQuickContactName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleQuickAddContact();
                        }
                      }}
                      placeholder="Name (optional)"
                      className="rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs sm:col-span-4"
                    />
                    <input
                      type={channel === "EMAIL" ? "text" : "tel"}
                      value={quickContactValue}
                      onChange={(e) => {
                        setQuickContactValue(e.target.value);
                        if (quickContactError) setQuickContactError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleQuickAddContact();
                        }
                      }}
                      placeholder={
                        channel === "EMAIL"
                          ? "name@example.com (or comma-separated)"
                          : "+919876543210 (include country code)"
                      }
                      className="rounded-xl border border-emerald-200 bg-white px-3 py-2 font-mono text-xs sm:col-span-6"
                    />
                    <button
                      type="button"
                      onClick={handleQuickAddContact}
                      className="jelly-pill-mint inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl px-3 py-2 text-xs font-extrabold text-white sm:col-span-2"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                  {quickContactError && (
                    <p className="text-[11px] font-bold text-rose-600">{quickContactError}</p>
                  )}

                  {/* 2. Paste Bulk List + Upload CSV */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10.5px] font-bold text-emerald-950/75">
                        Or paste multiple (one per line, comma-separated, or CSV)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          ref={contactsFileInputRef}
                          type="file"
                          accept=".csv,.txt,text/csv,text/plain"
                          className="hidden"
                          onChange={(e) => void handleContactsFileUpload(e.target.files?.[0])}
                        />
                        <button
                          type="button"
                          onClick={() => contactsFileInputRef.current?.click()}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10.5px] font-bold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100"
                        >
                          <Upload className="h-3 w-3" />
                          Upload CSV / TXT
                        </button>
                        {customContactsText.trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              setCustomContactsText("");
                              setPreview(null);
                              setQuickContactError(null);
                            }}
                            className="cursor-pointer rounded-full bg-rose-100 px-2.5 py-1 text-[10.5px] font-bold text-rose-700 hover:bg-rose-200"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                    <textarea
                      rows={3}
                      value={customContactsText}
                      onChange={(e) => {
                        setCustomContactsText(e.target.value);
                        setPreview(null);
                      }}
                      placeholder={
                        channel === "EMAIL"
                          ? "Aarav Mehta, aarav@acme.com, Acme\npriya@example.com, rahul@example.com"
                          : "Aarav Mehta, +919876543210, Acme\n+919123456789, +14155550123"
                      }
                      className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 font-mono text-[11px]"
                    />
                  </div>

                  {/* 3. Live Count & Removable Chips */}
                  {customContactsText.trim() && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-1.5 text-[10.5px] font-bold">
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">
                          {parsedCustomContacts.valid.length} valid
                        </span>
                        {parsedCustomContacts.duplicateCount > 0 && (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-800">
                            {parsedCustomContacts.duplicateCount} duplicate(s) skipped
                          </span>
                        )}
                        {parsedCustomContacts.invalidCount > 0 && (
                          <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-rose-700">
                            {parsedCustomContacts.invalidCount} invalid skipped
                          </span>
                        )}
                      </div>

                      {parsedCustomContacts.valid.length > 0 && (
                        <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto pr-1">
                          {parsedCustomContacts.valid.slice(0, 40).map((c) => (
                            <span
                              key={c.key}
                              className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-[#140D33]"
                            >
                              <span className="max-w-[180px] truncate">
                                {c.name !== c.target && c.name !== c.target.split("@")[0]
                                  ? `${c.name} · ${c.target}`
                                  : c.target}
                              </span>
                              <button
                                type="button"
                                aria-label={`Remove ${c.target}`}
                                onClick={() => handleRemoveCustomContact(c.key)}
                                className="cursor-pointer rounded-full p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <X className="h-2.5 w-2.5" />
                              </button>
                            </span>
                          ))}
                          {parsedCustomContacts.valid.length > 40 && (
                            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10.5px] font-bold text-emerald-800">
                              +{parsedCustomContacts.valid.length - 40} more
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {preview && (
                <div className="jelly-card-mint rounded-2xl px-3.5 py-2.5 text-[11px] font-semibold text-emerald-950">
                  {preview.recipientCount} valid · {preview.duplicateCount} dupes skipped ·{" "}
                  {preview.invalidCount} invalid skipped
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 items-center">
                <div>
                  <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-700">
                    <span>Pacing Delay</span>
                    <span className="font-mono font-bold">{(delayMs / 1000).toFixed(1)}s / msg</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={6000}
                    step={200}
                    value={delayMs}
                    onChange={(e) => setDelayMs(Number(e.target.value))}
                    className="w-full accent-violet-600"
                  />
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-[11px] font-bold">
                  {(
                    [
                      { id: "now" as const, label: "Send Now" },
                      { id: "schedule" as const, label: "Schedule" },
                      { id: "draft" as const, label: "Draft" },
                    ]
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setDispatchMode(m.id)}
                      className={`cursor-pointer rounded-xl py-2 transition ${
                        dispatchMode === m.id
                          ? "jelly-pill-active"
                          : "bg-white text-slate-600 ring-1 ring-slate-200"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {dispatchMode === "schedule" && (
                <input
                  type="datetime-local"
                  value={scheduledLocal}
                  onChange={(e) => setScheduledLocal(e.target.value)}
                  className="w-full rounded-xl border border-violet-100 bg-white px-3 py-2"
                />
              )}
            </section>
          </div>

          {/* RIGHT: Sticky Live Phone Mockup Preview & Launch */}
          <aside className="xl:col-span-4">
            <div className="sticky top-24 space-y-4">
              <div className="jelly-surface p-5">
                {(() => {
                  const previewingNewTpl =
                    showCreateTemplate &&
                    channel === "WHATSAPP" &&
                    waSenderMode === "CLOUD_API";
                  const pvCategory = previewingNewTpl ? tplCategory : messageCategory;
                  const pvImage = previewingNewTpl ? tplHeaderUrl : mediaUrl;
                  const pvFooter = previewingNewTpl ? tplFooter : footerText;
                  const pvLinks = (previewingNewTpl ? tplLinks : links).filter(
                    (l) => l.label.trim() && l.url.trim()
                  );
                  const pvSamplesArr = tplSamples.split(",").map((s) => s.trim());
                  const pvText = previewingNewTpl
                    ? tplBody.replace(/\{\{(\d+)\}\}/g, (_, n) => {
                        const idx = Math.max(0, Number(n) - 1);
                        return pvSamplesArr[idx] || `Sample${n}`;
                      })
                    : renderedPreviewText;

                  return (
                    <>
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="jelly-text-display text-[17px] text-[#240B52]">
                          {previewingNewTpl ? "Template Preview" : "Live Preview"}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                            pvCategory === "UTILITY"
                              ? "bg-sky-100 text-sky-700"
                              : "bg-pink-100 text-pink-700"
                          }`}
                        >
                          {pvCategory}
                        </span>
                      </div>

                      {/* WhatsApp / Message Phone Bubble Mockup */}
                      <div className="overflow-hidden rounded-[26px] border-4 border-slate-900 bg-[#ECE5DD] shadow-xl">
                        <div className="flex items-center gap-2 bg-[#075E54] px-3.5 py-2.5 text-white">
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-xs font-black">
                            {(user.workspaceName || "C")[0]}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[11.5px] font-bold">
                              {user.workspaceName || "Cielora AI"}
                            </p>
                            <p className="truncate text-[9.5px] text-white/80">
                              via {selectedSenderLabel}
                            </p>
                          </div>
                        </div>

                        <div className="min-h-[260px] p-3.5">
                          <div className="max-w-[92%] overflow-hidden rounded-2xl rounded-tl-sm bg-white shadow-sm">
                            {pvImage && /^https:\/\//i.test(pvImage) && (
                              <img
                                src={pvImage}
                                alt="Preview attachment"
                                className="max-h-40 w-full object-cover"
                              />
                            )}
                            <div className="space-y-1.5 p-3">
                              {previewingNewTpl && tplSanitizedName && (
                                <p className="font-mono text-[9.5px] font-bold text-emerald-700">
                                  NEW TEMPLATE: {tplSanitizedName}
                                </p>
                              )}
                              {!previewingNewTpl &&
                                selectedTemplate &&
                                cloudSendMode === "TEMPLATE" &&
                                waSenderMode === "CLOUD_API" && (
                                  <p className="font-mono text-[9.5px] font-bold text-emerald-700">
                                    TEMPLATE: {selectedTemplate.name}
                                  </p>
                                )}
                              <p className="whitespace-pre-wrap text-[12px] leading-relaxed text-slate-900">
                                {pvText ||
                                  "Your message preview appears here with live {{name}}, image, and CTA link buttons..."}
                              </p>
                              {pvFooter.trim() && (
                                <p className="text-[10px] text-slate-400">
                                  {pvFooter.trim()}
                                </p>
                              )}
                              <p className="text-right text-[9.5px] text-slate-400">
                                12:00 PM
                              </p>
                            </div>

                            {pvLinks.length > 0 && (
                              <div className="divide-y divide-slate-100 border-t border-slate-100">
                                {pvLinks.map((l, i) => (
                                  <div
                                    key={i}
                                    className="flex items-center justify-center gap-1.5 py-2 text-[11.5px] font-bold text-[#00A5F4]"
                                  >
                                    <ExternalLink className="h-3 w-3" />
                                    <span>{l.label}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </>
                  );
                })()}

                <div className="mt-4 space-y-2 rounded-2xl bg-white/80 p-3 text-[11px] text-slate-700">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Sender</span>
                    <span className="truncate font-bold">{selectedSenderLabel}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Type</span>
                    <span className="font-bold">{messageCategory}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Audience</span>
                    <span className="font-bold">
                      {preview
                        ? `${preview.recipientCount} recipients`
                        : audienceFilter === "CUSTOM_LIST"
                          ? `${parsedCustomContacts.valid.length} ${channel === "EMAIL" ? "email(s)" : "number(s)"}`
                          : AUDIENCE_LABELS[audienceFilter]}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="cielora-gradient-btn jelly-text-btn mt-4 flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl py-3 text-sm text-white shadow-lg disabled:opacity-60"
                >
                  {dispatchMode === "schedule" ? (
                    <CalendarClock className="h-4 w-4" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span>
                    {saving
                      ? "Dispatching..."
                      : dispatchMode === "now"
                        ? `Send via ${channel === "WHATSAPP" && waSenderMode ? (waSenderMode === "CLOUD_API" ? "Meta API" : "QR Device") : channel}`
                        : dispatchMode === "schedule"
                          ? "Schedule Broadcast"
                          : "Save Draft"}
                  </span>
                </button>
              </div>
            </div>
          </aside>
        </form>
      ) : (
        /* HISTORY & DELIVERY REPORTS TAB */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {["ALL", "SENDING", "SCHEDULED", "PARTIAL", "SENT", "PAUSED", "FAILED", "DRAFT"].map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[11px] font-bold transition ${
                    statusFilter === st ? "jelly-pill-active" : "jelly-pill"
                  }`}
                >
                  {st === "ALL" ? `All (${messages.length})` : st}
                </button>
              )
            )}
          </div>

          {loading ? (
            <div className="jelly-surface p-10 text-center text-xs text-slate-500">
              Loading broadcasts...
            </div>
          ) : filteredMessages.length === 0 ? (
            <div className="jelly-surface p-10 text-center">
              <p className="jelly-text-display text-lg text-[#240B52]">No broadcasts yet</p>
              <p className="mt-1 text-xs text-slate-600">
                Switch to Compose Broadcast to launch your first campaign.
              </p>
              <button
                type="button"
                onClick={() => setStudioTab("compose")}
                className="jelly-pill-active mt-4 cursor-pointer rounded-full px-5 py-2 text-xs font-bold"
              >
                + Compose Broadcast
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filteredMessages.map((m) => {
                const total = Math.max(1, m.recipientCount);
                const sentPct = Math.min(
                  100,
                  Math.round((m.deliveredCount / total) * 100)
                );
                const failPct = Math.min(
                  100 - sentPct,
                  Math.round((m.failedCount / total) * 100)
                );
                return (
                  <div key={m.id} className="jelly-surface p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ChannelBadge channel={m.channel} />
                        <StatusBadge status={m.status} />
                        {m.messageCategory && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                              m.messageCategory === "UTILITY"
                                ? "bg-sky-100 text-sky-700"
                                : "bg-pink-100 text-pink-700"
                            }`}
                          >
                            {m.messageCategory}
                          </span>
                        )}
                        {m.templateName && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[9.5px] font-bold text-emerald-800">
                            {m.templateName}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1 text-[11px]">
                        {m.hasRecipientDetails && (
                          <button
                            type="button"
                            onClick={() => void openReport(m.id)}
                            className="cursor-pointer rounded-full bg-white px-2.5 py-1 font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
                          >
                            Report
                          </button>
                        )}
                        {(m.status === "DRAFT" || m.status === "SCHEDULED") && (
                          <button
                            type="button"
                            disabled={busyId !== null}
                            onClick={() => void handleBroadcastAction(m.id, "send")}
                            className="cursor-pointer rounded-full bg-violet-600 px-2.5 py-1 font-bold text-white disabled:opacity-50"
                          >
                            Send
                          </button>
                        )}
                        {(m.status === "SENDING" || m.status === "SCHEDULED") && (
                          <button
                            type="button"
                            disabled={busyId !== null}
                            onClick={() => void handleBroadcastAction(m.id, "pause")}
                            className="cursor-pointer rounded-full bg-amber-100 px-2.5 py-1 font-bold text-amber-800"
                          >
                            <Pause className="h-3 w-3" />
                          </button>
                        )}
                        {m.status === "PAUSED" && (
                          <button
                            type="button"
                            disabled={busyId !== null}
                            onClick={() => void handleBroadcastAction(m.id, "resume")}
                            className="cursor-pointer rounded-full bg-emerald-600 px-2.5 py-1 font-bold text-white"
                          >
                            <Play className="h-3 w-3" />
                          </button>
                        )}
                        {(m.status === "PARTIAL" || m.status === "FAILED") &&
                          m.failedCount > 0 && (
                            <button
                              type="button"
                              disabled={busyId !== null}
                              onClick={() =>
                                void handleBroadcastAction(m.id, "retry_failed")
                              }
                              className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 font-bold text-rose-700"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Retry
                            </button>
                          )}
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleBroadcastAction(m.id, "delete")}
                          className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 flex gap-3">
                      {m.mediaUrl && /^https:\/\//i.test(m.mediaUrl) && (
                        <img
                          src={m.mediaUrl}
                          alt=""
                          className="h-14 w-14 shrink-0 rounded-xl border border-white object-cover shadow-xs"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-sm font-bold text-[#180C3D]">
                          {m.title}
                        </h3>
                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">
                          {m.body}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3">
                      <div className="flex h-2 w-full overflow-hidden rounded-full bg-white">
                        <div
                          className="h-full bg-emerald-500 transition-all"
                          style={{ width: `${sentPct}%` }}
                        />
                        <div
                          className="h-full bg-rose-500 transition-all"
                          style={{ width: `${failPct}%` }}
                        />
                      </div>
                      <div className="mt-1.5 flex flex-wrap justify-between gap-2 text-[11px] text-slate-600">
                        <span>{formatDate(m.createdAt, user.timezone, user.locale)}</span>
                        <span className="font-bold tabular-nums">
                          {formatNumber(m.deliveredCount, user.locale)} /{" "}
                          {formatNumber(m.recipientCount, user.locale)} sent
                          {m.failedCount > 0 && (
                            <span className="ml-1.5 text-rose-600">
                              · {m.failedCount} failed
                            </span>
                          )}
                        </span>
                      </div>
                    </div>

                    {m.lastError && (
                      <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{m.lastError}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Delivery Report Modal */}
      {(reportDetail || reportLoading) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          onClick={() => setReportDetail(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-white bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {reportDetail?.title || "Loading delivery report..."}
                </h3>
                {reportDetail && (
                  <p className="text-[11px] text-slate-500">
                    {reportDetail.channel} · {reportDetail.messageCategory || "MARKETING"} ·{" "}
                    {reportDetail.deliveredCount} sent · {reportDetail.failedCount} failed ·{" "}
                    {reportDetail.pendingCount} queued
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {reportDetail && reportDetail.failedCount > 0 && (
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() =>
                      void handleBroadcastAction(reportDetail.id, "retry_failed")
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Retry Failed
                  </button>
                )}
                {reportDetail && (
                  <button
                    type="button"
                    onClick={exportReportCsv}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-700"
                  >
                    <Download className="h-3 w-3" />
                    CSV
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setReportDetail(null)}
                  className="cursor-pointer rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="overflow-y-auto p-4">
              <table className="w-full text-left text-[11px]">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-bold">Recipient</th>
                    <th className="py-2 pr-3 font-bold">Contact</th>
                    <th className="py-2 pr-3 font-bold">Status</th>
                    <th className="py-2 pr-3 font-bold">Provider</th>
                    <th className="py-2 font-bold">Details / Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(reportDetail?.recipients ?? []).map((r) => (
                    <tr key={r.key}>
                      <td className="py-2 pr-3 font-semibold text-slate-800">{r.name}</td>
                      <td className="py-2 pr-3 font-mono text-slate-600">{r.target}</td>
                      <td className="py-2 pr-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            r.status === "SENT"
                              ? "bg-emerald-100 text-emerald-700"
                              : r.status === "FAILED"
                                ? "bg-rose-100 text-rose-700"
                                : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-slate-500">{r.provider || "—"}</td>
                      <td className="py-2 text-slate-600">
                        {r.error ? (
                          <span className="text-rose-600">{r.error}</span>
                        ) : r.sentAt ? (
                          formatDate(r.sentAt, user.timezone, user.locale)
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
