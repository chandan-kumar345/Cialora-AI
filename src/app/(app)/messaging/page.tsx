"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Mail,
  MessageCircle,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Smartphone,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { ChannelBadge, StatusBadge } from "@/components/ChannelBadge";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatDate, formatNumber } from "@/lib/format";

interface BulkMessageItem {
  id: string;
  title: string;
  channel: "WHATSAPP" | "SMS" | "EMAIL" | string;
  subject: string | null;
  body: string;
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
  CUSTOM_LIST: "Custom Paste / CSV",
};

function sanitizeCsvCell(val: string | number | null | undefined): string {
  const s = String(val ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
}

function renderQuickPreview(text: string, sample?: { name: string; company: string | null; target: string }) {
  const name = sample?.name || "Aarav Mehta";
  const firstName = name.split(/\s+/)[0] || "Aarav";
  const company = sample?.company || "Apex Studio";
  const phone = sample?.target && !sample.target.includes("@") ? sample.target : "+919876543210";
  const email = sample?.target && sample.target.includes("@") ? sample.target : "aarav@example.com";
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
  const [messages, setMessages] = useState<BulkMessageItem[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignOption[]>([]);
  const [caps, setCaps] = useState<CapabilitiesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Composer state
  const [title, setTitle] = useState("");
  const [channel, setChannel] = useState<"WHATSAPP" | "SMS" | "EMAIL">("WHATSAPP");
  const [providerMode, setProviderMode] = useState<"AUTO" | "CLOUD_API" | "QR_DEVICE">("AUTO");
  const [deviceSessionId, setDeviceSessionId] = useState("");
  const [useTemplate, setUseTemplate] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [templateLanguage, setTemplateLanguage] = useState("en_US");
  const [templateParamsText, setTemplateParamsText] = useState("{{first_name}}");
  const [mediaUrl, setMediaUrl] = useState("");
  const [fromPhone, setFromPhone] = useState("");
  const [fromEmail, setFromEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [campaignId, setCampaignId] = useState("");
  const [audienceFilter, setAudienceFilter] = useState("ALL_LEADS");
  const [tagsInput, setTagsInput] = useState("");
  const [customContactsText, setCustomContactsText] = useState("");
  const [skipDuplicates, setSkipDuplicates] = useState(true);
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

  // Report modal
  const [reportDetail, setReportDetail] = useState<BroadcastDetail | null>(null);
  const [reportLoading, setReportLoading] = useState(false);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((cur) => (cur === msg ? null : cur));
    }, 5000);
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
        if (d.channels.whatsappQrDevices.length > 0) {
          setDeviceSessionId((prev) => prev || d.channels.whatsappQrDevices[0].id);
        }
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Adjust default anti-spam pacing when switching delivery mode
  useEffect(() => {
    if (channel === "WHATSAPP" && providerMode === "QR_DEVICE") {
      setDelayMs((cur) => (cur < 1500 ? 2500 : cur));
    } else if (channel === "WHATSAPP" && providerMode === "CLOUD_API") {
      setDelayMs((cur) => (cur > 2000 ? 200 : cur));
    }
  }, [channel, providerMode]);

  // Auto-poll when any broadcast is actively SENDING
  const hasSending = messages.some((m) => m.status === "SENDING");
  useEffect(() => {
    if (!hasSending) return;
    const timer = window.setInterval(() => {
      void loadData({ silent: true });
    }, 4500);
    return () => window.clearInterval(timer);
  }, [hasSending, loadData]);

  const parsedTags = useMemo(
    () =>
      tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
    [tagsInput]
  );

  const selectedChannelReady = useMemo(() => {
    if (!caps) return true;
    if (channel === "WHATSAPP") {
      if (providerMode === "CLOUD_API") return caps.channels.whatsappCloud.connected;
      if (providerMode === "QR_DEVICE") return caps.channels.whatsappQrDevices.length > 0;
      return (
        caps.channels.whatsappCloud.connected ||
        caps.channels.whatsappQrDevices.length > 0
      );
    }
    if (channel === "SMS") return caps.channels.smsTwilio.connected;
    return caps.channels.emailSendgrid.connected;
  }, [caps, channel, providerMode]);

  const stats = useMemo(() => {
    return {
      total: messages.length,
      delivered: messages.reduce((sum, m) => sum + (m.deliveredCount || 0), 0),
      failed: messages.reduce((sum, m) => sum + (m.failedCount || 0), 0),
      pending: messages.reduce((sum, m) => sum + (m.pendingCount || 0), 0),
    };
  }, [messages]);

  const filteredMessages = useMemo(() => {
    if (statusFilter === "ALL") return messages;
    return messages.filter((m) => m.status === statusFilter);
  }, [messages, statusFilter]);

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

  const handleAddTagChip = (tag: string) => {
    if (parsedTags.map((t) => t.toLowerCase()).includes(tag.toLowerCase())) return;
    setTagsInput((prev) => (prev.trim() ? `${prev.trim()}, ${tag}` : tag));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (dispatchMode === "schedule" && !scheduledLocal) {
      setError("Pick a date and time for your scheduled broadcast.");
      return;
    }

    if (channel === "WHATSAPP" && useTemplate && !templateName.trim()) {
      setError("Enter your approved Meta WhatsApp template name.");
      return;
    }

    setSaving(true);
    try {
      const scheduledIso =
        dispatchMode === "schedule" && scheduledLocal
          ? new Date(scheduledLocal).toISOString()
          : null;

      const templateParams =
        channel === "WHATSAPP" && useTemplate && templateParamsText.trim()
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
          subject: channel === "EMAIL" ? subject : undefined,
          body,
          campaignId: campaignId || null,
          audienceFilter,
          tags: parsedTags,
          customContactsText:
            audienceFilter === "CUSTOM_LIST" ? customContactsText : null,
          providerMode: channel === "WHATSAPP" ? providerMode : "AUTO",
          deviceSessionId:
            channel === "WHATSAPP" && providerMode === "QR_DEVICE"
              ? deviceSessionId || null
              : null,
          templateName:
            channel === "WHATSAPP" && useTemplate ? templateName.trim() : null,
          templateLanguage:
            channel === "WHATSAPP" && useTemplate ? templateLanguage : null,
          templateParams,
          mediaUrl:
            channel === "WHATSAPP" && !useTemplate && mediaUrl.trim()
              ? mediaUrl.trim()
              : undefined,
          fromPhone: channel === "SMS" && fromPhone.trim() ? fromPhone.trim() : null,
          fromEmail: channel === "EMAIL" && fromEmail.trim() ? fromEmail.trim() : null,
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
          setError(d.lastError || "Broadcast failed to send. Check delivery report.");
        } else {
          showNotice(
            `Broadcast finished (${d.status}): ${d.deliveredCount} sent, ${d.failedCount} failed${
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
      setBody("");
      setPreview(null);
      if (audienceFilter === "CUSTOM_LIST") setCustomContactsText("");
      await loadData({ silent: true });
    } finally {
      setSaving(false);
    }
  };

  const handleBroadcastAction = async (
    id: string,
    action: "send" | "pause" | "resume" | "retry_failed" | "cancel" | "delete"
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
    const header = ["Name", "Target", "Company", "Status", "Provider", "Message ID", "Error", "Sent At"];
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-violet-600 text-white shadow-sm">
            <MessageSquare className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Bulk Messaging</h1>
            <p className="text-xs text-slate-500">
              Send real personalized broadcasts across WhatsApp Cloud API, Linked QR Devices, SMS, and Email.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Summary KPI + Channel Readiness Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Broadcasts
          </p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
            {formatNumber(stats.total, user.locale)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {caps?.audience.totalLeads ?? 0} total CRM leads
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
            Messages Delivered
          </p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-900 tabular-nums">
            {formatNumber(stats.delivered, user.locale)}
          </p>
          <p className="mt-0.5 text-[11px] text-emerald-700/80">
            Verified provider sends only
          </p>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-700">
            Failed / Pending
          </p>
          <p className="mt-1 text-2xl font-extrabold text-rose-900 tabular-nums">
            {formatNumber(stats.failed, user.locale)}{" "}
            <span className="text-sm font-bold text-slate-500">
              / {formatNumber(stats.pending, user.locale)}
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-rose-700/80">
            Retry failed recipients anytime
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Connected Channels
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[10.5px] font-bold">
            <span
              className={`rounded-full px-2 py-0.5 ${
                caps?.channels.whatsappCloud.connected
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              WA Cloud
            </span>
            <span
              className={`rounded-full px-2 py-0.5 ${
                (caps?.channels.whatsappQrDevices.length ?? 0) > 0
                  ? "bg-violet-100 text-violet-700"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              {caps?.channels.whatsappQrDevices.length ?? 0} QR
            </span>
            <span
              className={`rounded-full px-2 py-0.5 ${
                caps?.channels.smsTwilio.connected
                  ? "bg-sky-100 text-sky-700"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              SMS
            </span>
            <span
              className={`rounded-full px-2 py-0.5 ${
                caps?.channels.emailSendgrid.connected
                  ? "bg-indigo-100 text-indigo-700"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              Email
            </span>
          </div>
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Split Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Composer */}
        <form
          onSubmit={handleSubmit}
          className="h-fit space-y-4 rounded-3xl border border-slate-200 bg-white p-5 text-xs lg:col-span-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Create Broadcast</h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-600">
              Max {caps?.limits.maxRecipients ?? 500} / batch
            </span>
          </div>

          {/* Channel Selector Tabs */}
          <div className="grid grid-cols-3 gap-2">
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
                  label: "SMS",
                  icon: Smartphone,
                  ready: Boolean(caps?.channels.smsTwilio.connected),
                },
                {
                  id: "EMAIL" as const,
                  label: "Email",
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
                  className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl border px-2 py-2.5 font-bold transition ${
                    active
                      ? "border-violet-500 bg-violet-50 text-violet-800 shadow-xs"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-white"
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </div>
                  <span
                    className={`text-[10px] font-semibold ${
                      tab.ready ? "text-emerald-600" : "text-amber-600"
                    }`}
                  >
                    {tab.ready ? "Connected" : "Setup needed"}
                  </span>
                </button>
              );
            })}
          </div>

          {!selectedChannelReady && (
            <div className="flex items-start justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-900">
              <span>
                This channel isn&apos;t connected yet. You can still save a draft or connect it first so messages actually send.
              </span>
              <Link
                href={channel === "WHATSAPP" ? "/automation" : "/integrations"}
                className="shrink-0 font-bold underline"
              >
                Connect →
              </Link>
            </div>
          )}

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Broadcast Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Festive Offer · Qualified Leads"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 focus:border-violet-500 focus:bg-white focus:outline-none"
            />
          </div>

          {/* WhatsApp Provider & Template Options */}
          {channel === "WHATSAPP" && (
            <div className="space-y-3 rounded-2xl border border-emerald-100 bg-emerald-50/40 p-3">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-emerald-950">
                    Send Via
                  </label>
                  <select
                    value={providerMode}
                    onChange={(e) =>
                      setProviderMode(
                        e.target.value as "AUTO" | "CLOUD_API" | "QR_DEVICE"
                      )
                    }
                    className="w-full rounded-xl border border-emerald-200 bg-white px-2.5 py-2"
                  >
                    <option value="AUTO">Auto (Cloud API preferred)</option>
                    <option value="CLOUD_API">Official Cloud API</option>
                    <option value="QR_DEVICE">Linked QR Device</option>
                  </select>
                </div>

                {providerMode === "QR_DEVICE" && (
                  <div>
                    <label className="mb-1 block font-semibold text-emerald-950">
                      QR Device
                    </label>
                    <select
                      value={deviceSessionId}
                      onChange={(e) => setDeviceSessionId(e.target.value)}
                      className="w-full rounded-xl border border-emerald-200 bg-white px-2.5 py-2"
                    >
                      {(caps?.channels.whatsappQrDevices ?? []).length === 0 ? (
                        <option value="">No QR device connected</option>
                      ) : (
                        caps?.channels.whatsappQrDevices.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.label}
                            {d.phoneLabel ? ` (${d.phoneLabel})` : ""}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                )}
              </div>

              {providerMode !== "QR_DEVICE" && (
                <>
                  <label className="flex items-center gap-2 font-semibold text-emerald-950">
                    <input
                      type="checkbox"
                      checked={useTemplate}
                      onChange={(e) => setUseTemplate(e.target.checked)}
                      className="rounded border-emerald-300 text-emerald-600"
                    />
                    <span>Use approved Meta template (recommended outside 24h window)</span>
                  </label>

                  {useTemplate ? (
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={templateName}
                          onChange={(e) => setTemplateName(e.target.value)}
                          placeholder="template_name"
                          className="col-span-2 rounded-xl border border-emerald-200 bg-white px-2.5 py-2 font-mono text-[11px]"
                        />
                        <input
                          type="text"
                          value={templateLanguage}
                          onChange={(e) => setTemplateLanguage(e.target.value)}
                          placeholder="en_US"
                          className="rounded-xl border border-emerald-200 bg-white px-2.5 py-2 font-mono text-[11px]"
                        />
                      </div>
                      <input
                        type="text"
                        value={templateParamsText}
                        onChange={(e) => setTemplateParamsText(e.target.value)}
                        placeholder="Body params CSV e.g. {{first_name}}, {{company}}"
                        className="w-full rounded-xl border border-emerald-200 bg-white px-2.5 py-2 text-[11px]"
                      />
                    </div>
                  ) : (
                    <input
                      type="url"
                      value={mediaUrl}
                      onChange={(e) => setMediaUrl(e.target.value)}
                      placeholder="Optional HTTPS header image URL"
                      className="w-full rounded-xl border border-emerald-200 bg-white px-2.5 py-2 text-[11px]"
                    />
                  )}
                </>
              )}
            </div>
          )}

          {channel === "SMS" && (
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Sender Phone (Twilio From E.164)
              </label>
              <input
                type="text"
                value={fromPhone}
                onChange={(e) => setFromPhone(e.target.value)}
                placeholder="+14155550100"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono"
              />
            </div>
          )}

          {channel === "EMAIL" && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  From Email (verified)
                </label>
                <input
                  type="email"
                  value={fromEmail}
                  onChange={(e) => setFromEmail(e.target.value)}
                  placeholder="hello@yourdomain.com"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Email Subject
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Hi {{first_name}}, exclusive offer!"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                />
              </div>
            </div>
          )}

          {/* Audience Builder */}
          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-bold text-slate-800">
                <Users className="h-3.5 w-3.5 text-violet-600" />
                Audience
              </span>
              <span className="text-[10.5px] font-semibold text-slate-500">
                {channel === "EMAIL"
                  ? `${caps?.audience.withEmail ?? 0} leads w/ email`
                  : `${caps?.audience.withPhone ?? 0} leads w/ phone`}
              </span>
            </div>

            <select
              value={audienceFilter}
              onChange={(e) => {
                setAudienceFilter(e.target.value);
                setPreview(null);
              }}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
            >
              {Object.entries(AUDIENCE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>

            {audienceFilter === "TAG_FILTER" && (
              <div className="space-y-2">
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="Tags separated by comma (e.g. vip, whatsapp)"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                />
                {(caps?.audience.tags ?? []).length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {caps!.audience.tags.slice(0, 12).map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleAddTagChip(tag)}
                        className="cursor-pointer rounded-full border border-violet-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-violet-700 hover:bg-violet-50"
                      >
                        + {tag}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {audienceFilter === "CUSTOM_LIST" && (
              <div>
                <textarea
                  rows={4}
                  value={customContactsText}
                  onChange={(e) => setCustomContactsText(e.target.value)}
                  placeholder={
                    channel === "EMAIL"
                      ? "Aarav Mehta, aarav@acme.com, Acme\npriya@example.com"
                      : "Aarav Mehta, +919876543210, Acme\n+14155550123"
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-[11px]"
                />
                <p className="mt-1 text-[10px] text-slate-500">
                  One contact per line (CSV: Name, {channel === "EMAIL" ? "Email" : "Phone with country code"}, Company). Invalid lines are safely skipped.
                </p>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-slate-700">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                  className="rounded border-slate-300 text-violet-600"
                />
                Skip duplicates
              </label>
              <button
                type="button"
                disabled={previewLoading}
                onClick={() => void handlePreviewAudience()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white px-3 py-1 text-[11px] font-bold text-violet-700 ring-1 ring-violet-200 hover:bg-violet-50"
              >
                <Eye className="h-3 w-3" />
                {previewLoading ? "Checking..." : "Preview Audience"}
              </button>
            </div>

            {preview && (
              <div className="rounded-xl border border-violet-200 bg-white p-2.5 text-[11px]">
                <div className="flex flex-wrap gap-2 font-bold">
                  <span className="text-emerald-700">
                    {preview.recipientCount} valid
                  </span>
                  <span className="text-slate-500">
                    {preview.duplicateCount} dupes skipped
                  </span>
                  <span className="text-amber-700">
                    {preview.invalidCount} invalid skipped
                  </span>
                </div>
                {preview.samples.length > 0 && (
                  <p className="mt-1 truncate text-[10.5px] text-slate-500">
                    Sample: {preview.samples.slice(0, 3).map((s) => s.target).join(", ")}
                    {preview.recipientCount > 3 ? "…" : ""}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Linked Campaign */}
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Link to Campaign (optional)
            </label>
            <select
              value={campaignId}
              onChange={(e) => setCampaignId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
            >
              <option value="">No linked campaign</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Message Editor + Merge Tags + Live Preview */}
          <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <label className="font-semibold text-slate-700">
                Message Body
              </label>
              <span className="text-[10.5px] text-slate-400 tabular-nums">
                {body.length} chars
              </span>
            </div>
            <div className="mb-1.5 flex flex-wrap gap-1">
              {MERGE_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => insertMergeTag(tag)}
                  className="cursor-pointer rounded-full bg-violet-50 px-2 py-0.5 font-mono text-[10px] font-bold text-violet-700 hover:bg-violet-100"
                >
                  {tag}
                </button>
              ))}
            </div>
            <textarea
              rows={4}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Hi {{first_name}}, we have a special update for {{company}}..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 focus:border-violet-500 focus:bg-white focus:outline-none"
            />
            {body.trim() && (
              <div className="mt-2 rounded-2xl border border-emerald-200 bg-[#E7FCEB]/60 p-3">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-emerald-800">
                  Live Personalized Preview
                </p>
                <p className="whitespace-pre-wrap text-xs text-slate-800">
                  {preview?.samples?.[0]?.renderedBody ||
                    renderQuickPreview(body, preview?.samples?.[0])}
                </p>
              </div>
            )}
          </div>

          {/* Pacing + Send Mode */}
          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex items-center justify-between gap-2">
              <label className="font-semibold text-slate-700">
                Pacing delay (anti-spam)
              </label>
              <span className="font-mono text-[11px] font-bold text-slate-800">
                {(delayMs / 1000).toFixed(1)}s / msg
              </span>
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

            <div className="grid grid-cols-3 gap-1.5 pt-1 text-[11px] font-bold">
              {(
                [
                  { id: "now" as const, label: "Send Now" },
                  { id: "schedule" as const, label: "Schedule" },
                  { id: "draft" as const, label: "Save Draft" },
                ]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setDispatchMode(m.id)}
                  className={`cursor-pointer rounded-xl border py-1.5 transition ${
                    dispatchMode === m.id
                      ? "border-violet-600 bg-violet-600 text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {dispatchMode === "schedule" && (
              <div className="pt-1">
                <input
                  type="datetime-local"
                  value={scheduledLocal}
                  onChange={(e) => setScheduledLocal(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="cielora-gradient-btn flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl py-2.5 font-bold text-white disabled:opacity-60"
          >
            {dispatchMode === "schedule" ? (
              <CalendarClock className="h-3.5 w-3.5" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span>
              {saving
                ? "Dispatching..."
                : dispatchMode === "now"
                  ? "Send Broadcast Now"
                  : dispatchMode === "schedule"
                    ? "Schedule Broadcast"
                    : "Save Draft"}
            </span>
          </button>
        </form>

        {/* Right Broadcast History & Queue */}
        <div className="space-y-3 lg:col-span-7">
          <div className="flex flex-wrap items-center gap-1.5">
            {["ALL", "SENDING", "SCHEDULED", "PARTIAL", "SENT", "PAUSED", "FAILED", "DRAFT"].map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold transition ${
                    statusFilter === st
                      ? "bg-violet-600 text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {st === "ALL" ? `All (${messages.length})` : st}
                </button>
              )
            )}
          </div>

          {loading ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-400">
              Loading broadcasts...
            </div>
          ) : filteredMessages.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-200 bg-white p-10 text-center">
              <p className="text-sm font-bold text-slate-800">
                No broadcasts found
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Create a personalized WhatsApp, SMS, or Email broadcast on the left to reach your leads.
              </p>
            </div>
          ) : (
            filteredMessages.map((m) => {
              const total = Math.max(1, m.recipientCount);
              const sentPct = Math.min(100, Math.round((m.deliveredCount / total) * 100));
              const failPct = Math.min(100 - sentPct, Math.round((m.failedCount / total) * 100));
              return (
                <div
                  key={m.id}
                  className="rounded-3xl border border-slate-200 bg-white p-5 transition hover:border-violet-200"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <ChannelBadge channel={m.channel} />
                      <StatusBadge status={m.status} />
                      {m.providerMode && m.channel === "WHATSAPP" && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          {m.providerMode === "CLOUD_API"
                            ? "Cloud API"
                            : m.providerMode === "QR_DEVICE"
                              ? "QR Device"
                              : "Auto"}
                        </span>
                      )}
                      {m.templateName && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                          {m.templateName}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {m.hasRecipientDetails && (
                        <button
                          type="button"
                          onClick={() => void openReport(m.id)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 hover:bg-white"
                        >
                          <FileText className="h-3 w-3" />
                          Report
                        </button>
                      )}
                      {(m.status === "DRAFT" || m.status === "SCHEDULED") && (
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleBroadcastAction(m.id, "send")}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-violet-600 px-3 py-1 font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                        >
                          <Send className="h-3 w-3" />
                          Send Now
                        </button>
                      )}
                      {(m.status === "SENDING" || m.status === "SCHEDULED") && (
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleBroadcastAction(m.id, "pause")}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-200 disabled:opacity-50"
                        >
                          <Pause className="h-3 w-3" />
                          Pause
                        </button>
                      )}
                      {m.status === "PAUSED" && (
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleBroadcastAction(m.id, "resume")}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Play className="h-3 w-3" />
                          Resume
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
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-200 disabled:opacity-50"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Retry Failed
                          </button>
                        )}
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => void handleBroadcastAction(m.id, "delete")}
                        className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <h3 className="mt-2.5 text-sm font-bold text-slate-900">
                    {m.title}
                  </h3>
                  <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600 line-clamp-3">
                    {m.body}
                  </p>

                  {/* Delivery Progress Bar */}
                  <div className="mt-3">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 flex">
                      <div
                        className="h-full bg-emerald-500 transition-all"
                        style={{ width: `${sentPct}%` }}
                      />
                      <div
                        className="h-full bg-rose-500 transition-all"
                        style={{ width: `${failPct}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex flex-wrap justify-between gap-2 text-[11px] text-slate-500">
                      <span>
                        {m.scheduledAt && m.status === "SCHEDULED"
                          ? `Scheduled: ${formatDate(m.scheduledAt, user.timezone, user.locale)}`
                          : formatDate(m.createdAt, user.timezone, user.locale)}
                        {m.campaign ? ` · ${m.campaign.name}` : ""}
                      </span>
                      <span className="font-semibold text-slate-700 tabular-nums">
                        {formatNumber(m.deliveredCount, user.locale)} /{" "}
                        {formatNumber(m.recipientCount, user.locale)} sent
                        {m.failedCount > 0 && (
                          <span className="ml-1.5 text-rose-600">
                            · {formatNumber(m.failedCount, user.locale)} failed
                          </span>
                        )}
                        {m.pendingCount > 0 && (
                          <span className="ml-1.5 text-amber-600">
                            · {formatNumber(m.pendingCount, user.locale)} queued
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
            })
          )}
        </div>
      </div>

      {/* Delivery Report Modal */}
      {(reportDetail || reportLoading) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          onClick={() => setReportDetail(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-3xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {reportDetail?.title || "Loading delivery report..."}
                </h3>
                {reportDetail && (
                  <p className="text-[11px] text-slate-500">
                    {reportDetail.channel} · {reportDetail.deliveredCount} sent ·{" "}
                    {reportDetail.failedCount} failed · {reportDetail.pendingCount} queued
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
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Retry Failed
                  </button>
                )}
                {reportDetail && (
                  <button
                    type="button"
                    onClick={exportReportCsv}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-white"
                  >
                    <Download className="h-3 w-3" />
                    Export CSV
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setReportDetail(null)}
                  className="cursor-pointer rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto p-4">
              {reportLoading && !reportDetail ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  Loading recipient ledger...
                </div>
              ) : (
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
                        <td className="py-2 pr-3 font-semibold text-slate-800">
                          {r.name}
                          {r.company && (
                            <span className="block text-[10px] font-normal text-slate-400">
                              {r.company}
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-3 font-mono text-slate-600">
                          {r.target}
                        </td>
                        <td className="py-2 pr-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              r.status === "SENT"
                                ? "bg-emerald-100 text-emerald-700"
                                : r.status === "FAILED"
                                  ? "bg-rose-100 text-rose-700"
                                  : r.status === "SKIPPED"
                                    ? "bg-slate-200 text-slate-600"
                                    : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="py-2 pr-3 text-slate-500">
                          {r.provider || "—"}
                        </td>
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
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
