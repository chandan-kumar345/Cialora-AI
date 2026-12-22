"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Kanban,
  LayoutList,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useWorkspace } from "@/components/WorkspaceProvider";
import {
  formatCurrency,
  formatDate,
  fromMinorUnits,
  getCurrencyMeta,
  toMinorUnits,
} from "@/lib/format";
import { LEAD_STAGES } from "@/lib/validation";

interface LeadItem {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  country: string | null;
  sourceChannel: string;
  stage: string;
  estimatedValueCents: number;
  tags: string;
  notes: string | null;
  createdAt: string;
}

const COUNTRY_DIALS = [
  { code: "IN", dial: "+91", label: "IN (+91)" },
  { code: "US", dial: "+1", label: "US (+1)" },
  { code: "GB", dial: "+44", label: "UK (+44)" },
  { code: "AE", dial: "+971", label: "UAE (+971)" },
  { code: "SG", dial: "+65", label: "SG (+65)" },
  { code: "AU", dial: "+61", label: "AU (+61)" },
  { code: "CA", dial: "+1", label: "CA (+1)" },
  { code: "DE", dial: "+49", label: "DE (+49)" },
];

const SOURCE_OPTIONS = [
  { value: "WHATSAPP", label: "WhatsApp" },
  { value: "META_ADS", label: "Meta Ads" },
  { value: "GOOGLE_ADS", label: "Google Ads" },
  { value: "INSTAGRAM", label: "Instagram" },
  { value: "FACEBOOK", label: "Facebook" },
  { value: "EMAIL", label: "Email" },
  { value: "DIRECT", label: "Direct" },
];

const STAGE_STYLE: Record<
  string,
  {
    label: string;
    card: string;
    pill: string;
    dot: string;
  }
> = {
  NEW: {
    label: "New",
    card: "jelly-card-sky",
    pill: "bg-sky-100 text-sky-800 border-sky-200",
    dot: "bg-sky-500",
  },
  CONTACTED: {
    label: "Contacted",
    card: "jelly-card-violet",
    pill: "bg-violet-100 text-violet-800 border-violet-200",
    dot: "bg-violet-500",
  },
  QUALIFIED: {
    label: "Qualified",
    card: "jelly-card-amber",
    pill: "bg-amber-100 text-amber-800 border-amber-200",
    dot: "bg-amber-500",
  },
  PROPOSAL: {
    label: "Proposal",
    card: "jelly-card-rose",
    pill: "bg-fuchsia-100 text-fuchsia-800 border-fuchsia-200",
    dot: "bg-fuchsia-500",
  },
  WON: {
    label: "Won",
    card: "jelly-card-mint",
    pill: "bg-emerald-100 text-emerald-800 border-emerald-200",
    dot: "bg-emerald-500",
  },
  LOST: {
    label: "Lost",
    card: "jelly-surface",
    pill: "bg-slate-200 text-slate-700 border-slate-300",
    dot: "bg-slate-400",
  },
};

function formatSourceLabel(source: string): string {
  return SOURCE_OPTIONS.find((s) => s.value === source)?.label ?? source;
}

function normalizePhoneWithDial(raw: string, dial: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const cleaned = trimmed.replace(/[\s().-]/g, "");
  if (!cleaned) return undefined;
  if (cleaned.startsWith("+")) return cleaned;
  const digits = cleaned.replace(/^0+/, "");
  if (!digits) return undefined;
  if (digits.length > 10) return `+${digits}`;
  return `${dial}${digits}`;
}

function toWaHref(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7) return null;
  return `https://wa.me/${digits}`;
}

function visibleTags(raw: string): string[] {
  return String(raw || "")
    .split(",")
    .map((t) => t.trim())
    .filter((t) => t && !t.toLowerCase().startsWith("wa:"));
}

export default function LeadsCrmPage() {
  const { user } = useWorkspace();
  const currencyMeta = getCurrencyMeta(user.currency);
  const defaultDial = useMemo(
    () => COUNTRY_DIALS.find((c) => c.code === user.country)?.dial ?? "+91",
    [user.country]
  );

  const [leads, setLeads] = useState<LeadItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [stageCounts, setStageCounts] = useState<Record<string, number>>({});
  const [stageValues, setStageValues] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [stageFilter, setStageFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "board">("list");

  // Connection capture status
  const [waLinked, setWaLinked] = useState(false);
  const [waPhoneLabel, setWaPhoneLabel] = useState<string | null>(null);
  const [cloudConnected, setCloudConnected] = useState(false);
  const [importingChats, setImportingChats] = useState(false);

  // Toast / status banner
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(
    null
  );

  // Quick Add Lead Form
  const [fullName, setFullName] = useState("");
  const [dialCode, setDialCode] = useState(defaultDial);
  const [phone, setPhone] = useState("");
  const [sourceChannel, setSourceChannel] = useState("WHATSAPP");
  const [stage, setStage] = useState<(typeof LEAD_STAGES)[number]>("NEW");
  const [valueMajor, setValueMajor] = useState("0");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [tags, setTags] = useState("");
  const [notes, setNotes] = useState("");
  const [showMoreAddFields, setShowMoreAddFields] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Edit Lead Modal
  const [editingLead, setEditingLead] = useState<LeadItem | null>(null);
  const [editForm, setEditForm] = useState({
    fullName: "",
    phone: "",
    email: "",
    company: "",
    country: "",
    sourceChannel: "WHATSAPP",
    stage: "NEW",
    valueMajor: "0",
    tags: "",
    notes: "",
  });
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    setDialCode(defaultDial);
  }, [defaultDial]);

  const showToast = (tone: "ok" | "err", text: string) => {
    setNotice({ tone, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const loadLeads = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (stageFilter !== "ALL") qs.set("stage", stageFilter);
        if (sourceFilter !== "ALL") qs.set("source", sourceFilter);
        if (search.trim()) qs.set("search", search.trim());
        const res = await fetch(`/api/leads?${qs.toString()}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const d = await res.json();
          setLeads(d.leads ?? []);
          setTotalCount(d.totalCount ?? (d.leads?.length ?? 0));
          setStageCounts(d.stageCounts ?? {});
          setStageValues(d.stageValues ?? {});
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [stageFilter, sourceFilter, search]
  );

  const loadConnectionStatus = useCallback(async () => {
    try {
      const [waRes, intRes] = await Promise.all([
        fetch("/api/whatsapp-link/session", { cache: "no-store" }),
        fetch("/api/integrations", { cache: "no-store" }),
      ]);
      if (waRes.ok) {
        const waData = await waRes.json();
        const session = waData.session;
        setWaLinked(session?.status === "CONNECTED");
        setWaPhoneLabel(session?.phoneLabel || session?.deviceName || null);
      }
      if (intRes.ok) {
        const intData = await intRes.json();
        const conns: Array<{ provider: string; status: string }> =
          intData.integrations ?? intData.connections ?? [];
        setCloudConnected(
          conns.some(
            (c) => c.provider === "WHATSAPP_CLOUD" && c.status === "CONNECTED"
          )
        );
      }
    } catch {
      // Ignore transient status fetch failure
    }
  }, []);

  useEffect(() => {
    void loadLeads();
  }, [loadLeads]);

  useEffect(() => {
    void loadConnectionStatus();
  }, [loadConnectionStatus]);

  // Live refresh every 15s while not editing so new ad enquiries appear automatically
  useEffect(() => {
    if (editingLead) return;
    const id = window.setInterval(() => {
      void loadLeads(true);
    }, 15_000);
    return () => window.clearInterval(id);
  }, [editingLead, loadLeads]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const normalizedPhone = normalizePhoneWithDial(phone, dialCode);
    if (!fullName.trim()) {
      setError("Please enter the lead's name.");
      return;
    }

    setSaving(true);
    try {
      const estimatedValueCents = toMinorUnits(
        Math.max(0, Number(valueMajor || "0")),
        user.currency
      );
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: normalizedPhone,
          email: email.trim() || undefined,
          company: company.trim() || undefined,
          country: user.country,
          sourceChannel,
          stage,
          estimatedValueCents,
          tags: tags.trim(),
          notes: notes.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Failed to add lead.");
        return;
      }
      setFullName("");
      setPhone("");
      setEmail("");
      setCompany("");
      setTags("");
      setNotes("");
      setValueMajor("0");
      setStage("NEW");
      showToast("ok", `Added "${data.lead?.fullName || fullName.trim()}" to Leads CRM.`);
      await loadLeads(true);
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (lead: LeadItem) => {
    setEditError(null);
    setEditingLead(lead);
    setEditForm({
      fullName: lead.fullName,
      phone: lead.phone ?? "",
      email: lead.email ?? "",
      company: lead.company ?? "",
      country: lead.country ?? "",
      sourceChannel: lead.sourceChannel || "WHATSAPP",
      stage: lead.stage || "NEW",
      valueMajor: String(fromMinorUnits(lead.estimatedValueCents || 0, user.currency)),
      tags: lead.tags ?? "",
      notes: lead.notes ?? "",
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLead) return;
    setEditError(null);
    setEditSaving(true);
    try {
      const normalizedPhone = editForm.phone.trim()
        ? normalizePhoneWithDial(editForm.phone, dialCode) ?? null
        : null;
      const estimatedValueCents = toMinorUnits(
        Math.max(0, Number(editForm.valueMajor || "0")),
        user.currency
      );
      const res = await fetch(`/api/leads/${editingLead.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: editForm.fullName.trim(),
          phone: normalizedPhone,
          email: editForm.email.trim() || null,
          company: editForm.company.trim() || null,
          country: editForm.country.trim() || null,
          sourceChannel: editForm.sourceChannel,
          stage: editForm.stage,
          estimatedValueCents,
          tags: editForm.tags.trim(),
          notes: editForm.notes.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditError(data.error ?? "Unable to update lead.");
        return;
      }
      setEditingLead(null);
      showToast("ok", `Updated "${data.lead?.fullName || editForm.fullName}".`);
      await loadLeads(true);
    } finally {
      setEditSaving(false);
    }
  };

  const handleStageChange = async (id: string, nextStage: string) => {
    const res = await fetch(`/api/leads/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage: nextStage }),
    });
    if (res.ok) {
      showToast("ok", `Moved lead to ${STAGE_STYLE[nextStage]?.label ?? nextStage}.`);
      await loadLeads(true);
    } else {
      showToast("err", "Could not update lead stage.");
    }
  };

  const handleDelete = async (lead: LeadItem) => {
    const confirmed = window.confirm(`Delete lead "${lead.fullName}"?`);
    if (!confirmed) return;
    const res = await fetch(`/api/leads/${lead.id}`, { method: "DELETE" });
    if (res.ok) {
      showToast("ok", `Removed "${lead.fullName}".`);
      await loadLeads(true);
    } else {
      showToast("err", "Failed to delete lead.");
    }
  };

  const handleImportChats = async () => {
    setImportingChats(true);
    try {
      const res = await fetch("/api/leads/import-chats", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast("err", data.error ?? "Could not import WhatsApp contacts.");
        return;
      }
      showToast(
        "ok",
        data.imported > 0
          ? `Imported ${data.imported} WhatsApp contact${data.imported > 1 ? "s" : ""} into Leads CRM.`
          : "All connected WhatsApp contacts are already in your CRM."
      );
      await loadLeads(true);
    } finally {
      setImportingChats(false);
    }
  };

  const totalPipeline = leads.reduce((s, l) => s + (l.estimatedValueCents || 0), 0);
  const overallPipeline = Object.values(stageValues).reduce((s, v) => s + v, 0);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="jelly-surface flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[18px] border-2 border-white bg-[radial-gradient(ellipse_70%_42%_at_26%_14%,rgba(255,255,255,0.65)_0%,transparent_70%),linear-gradient(135deg,#fbbf24,#ea580c)] text-white shadow-[inset_0_2px_2px_rgba(255,255,255,0.6),0_8px_18px_-6px_rgba(245,158,11,0.45)]">
            <Users className="h-5 w-5" strokeWidth={2.4} />
          </span>
          <div>
            <h1 className="jelly-text-display text-[22px] text-[#240B52] sm:text-[26px]">
              Leads CRM
            </h1>
            <p className="text-xs font-semibold text-[#4C2C82]">
              Pipeline:{" "}
              <span className="font-display text-[#240B52]">
                {formatCurrency(overallPipeline || totalPipeline, user.currency, user.locale)}
              </span>{" "}
              across <strong className="text-[#240B52]">{totalCount}</strong> leads
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={importingChats}
            onClick={() => void handleImportChats()}
            className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs text-violet-800 disabled:opacity-50"
          >
            {importingChats ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
            )}
            <span>Import WhatsApp Chats</span>
          </button>
          <a
            href="/api/leads/export"
            className="jelly-pill inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs text-[#240B52]"
          >
            <Download className="h-3.5 w-3.5 text-violet-600" />
            <span>Export CSV</span>
          </a>
        </div>
      </div>

      {/* Live Auto-Capture Connection Strip */}
      <div className="jelly-card-mint flex flex-wrap items-center justify-between gap-3 rounded-[24px] px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white bg-white/90 px-3 py-1 font-bold text-[#240B52] shadow-2xs">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                waLinked ? "bg-emerald-500 animate-pulse" : "bg-amber-400"
              }`}
            />
            <span>
              WhatsApp Link:{" "}
              {waLinked
                ? `Connected${waPhoneLabel ? ` (${waPhoneLabel})` : ""} · Auto-capturing ad & chat leads`
                : "Not connected"}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white bg-white/90 px-3 py-1 font-bold text-[#240B52] shadow-2xs">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                cloudConnected ? "bg-emerald-500" : "bg-slate-300"
              }`}
            />
            <span>
              Meta Cloud API: {cloudConnected ? "Connected · CTWA ads active" : "Optional"}
            </span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!waLinked && (
            <Link
              href="/automation"
              className="jelly-pill-mint inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px]"
            >
              <Sparkles className="h-3 w-3" />
              <span>Connect WhatsApp</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => void loadLeads()}
            className="jelly-btn-icon inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold text-violet-800"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-full border-2 border-white px-4 py-2 text-xs font-bold shadow-sm ${
            notice.tone === "ok"
              ? "bg-emerald-100/95 text-emerald-900"
              : "bg-rose-100/95 text-rose-900"
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice.text}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="cursor-pointer rounded-full p-0.5 hover:bg-white/60"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Quick Add Lead Form */}
      <form onSubmit={handleCreate} className="jelly-surface space-y-3 p-4 sm:p-5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="jelly-text-display flex items-center gap-2 text-[17px] text-[#240B52]">
            <Plus className="h-4 w-4 text-fuchsia-600" />
            <span>Add Lead</span>
          </div>
          <button
            type="button"
            onClick={() => setShowMoreAddFields((v) => !v)}
            className="jelly-pill cursor-pointer rounded-full px-3 py-1 text-[11px] text-violet-800"
          >
            {showMoreAddFields ? "Hide Extra Fields" : "+ Email, Company, Notes"}
          </button>
        </div>

        {error && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2 font-semibold text-rose-700">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Lead full name *"
            className="jelly-input rounded-full px-4 py-2.5 lg:col-span-3"
          />

          <div className="flex min-w-0 gap-1.5 lg:col-span-3">
            <select
              aria-label="Country code"
              value={dialCode}
              onChange={(e) => setDialCode(e.target.value)}
              className="jelly-input w-[96px] shrink-0 rounded-full px-2.5 py-2.5 text-[11px]"
            >
              {COUNTRY_DIALS.map((c) => (
                <option key={c.code} value={c.dial}>
                  {c.label}
                </option>
              ))}
            </select>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone number (e.g. 9876543210)"
              className="jelly-input min-w-0 flex-1 rounded-full px-3.5 py-2.5"
            />
          </div>

          <select
            aria-label="Lead source"
            value={sourceChannel}
            onChange={(e) => setSourceChannel(e.target.value)}
            className="jelly-input rounded-full px-3.5 py-2.5 lg:col-span-2"
          >
            {SOURCE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Lead stage"
            value={stage}
            onChange={(e) =>
              setStage(e.target.value as (typeof LEAD_STAGES)[number])
            }
            className="jelly-input rounded-full px-3.5 py-2.5 lg:col-span-2"
          >
            {LEAD_STAGES.map((st) => (
              <option key={st} value={st}>
                {STAGE_STYLE[st]?.label ?? st}
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={saving}
            className="jelly-pill-active inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-xs disabled:opacity-60 lg:col-span-2"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{saving ? "Saving..." : "Add Lead"}</span>
          </button>
        </div>

        {showMoreAddFields && (
          <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2 lg:grid-cols-4">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              className="jelly-input rounded-full px-4 py-2"
            />
            <input
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="Company"
              className="jelly-input rounded-full px-4 py-2"
            />
            <input
              type="number"
              min="0"
              step={currencyMeta.decimals === 0 ? "1" : "0.01"}
              value={valueMajor}
              onChange={(e) => setValueMajor(e.target.value)}
              placeholder={`Deal value (${currencyMeta.symbol})`}
              className="jelly-input rounded-full px-4 py-2"
            />
            <input
              type="text"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="Tags (comma-separated)"
              className="jelly-input rounded-full px-4 py-2"
            />
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notes / ad enquiry details..."
              className="jelly-input rounded-[20px] px-4 py-2 sm:col-span-2 lg:col-span-4"
            />
          </div>
        )}
      </form>

      {/* Pipeline Stage Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setStageFilter("ALL")}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs transition ${
            stageFilter === "ALL" ? "jelly-pill-active" : "jelly-pill text-[#240B52]"
          }`}
        >
          <span>All Stages</span>
          <span className="rounded-full bg-white/25 px-1.5 py-0.5 text-[10px]">
            {totalCount}
          </span>
        </button>

        {LEAD_STAGES.map((st) => {
          const meta = STAGE_STYLE[st] ?? STAGE_STYLE.NEW;
          const active = stageFilter === st;
          const count = stageCounts[st] ?? 0;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setStageFilter(st)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-xs transition ${
                active ? "jelly-pill-active" : "jelly-pill text-[#240B52]"
              }`}
            >
              <span className={`h-2.5 w-2.5 rounded-full ${meta.dot}`} />
              <span>{meta.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                  active ? "bg-white/25 text-white" : "bg-violet-100 text-violet-800"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filters + List / Board View */}
      <div className="jelly-surface space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-[220px] flex-1 flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-violet-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, number, email, tags, notes..."
                className="jelly-input w-full rounded-full py-2 pl-10 pr-4 text-xs"
              />
            </div>
            <select
              aria-label="Filter by source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="jelly-input rounded-full px-3.5 py-2 text-xs"
            >
              <option value="ALL">All Sources</option>
              {SOURCE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="jelly-segmented inline-flex gap-1 p-1 text-xs">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 font-extrabold transition ${
                viewMode === "list"
                  ? "jelly-pill-active"
                  : "text-violet-800/80 hover:text-[#240B52]"
              }`}
            >
              <LayoutList className="h-3.5 w-3.5" />
              <span>List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("board")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 font-extrabold transition ${
                viewMode === "board"
                  ? "jelly-pill-active"
                  : "text-violet-800/80 hover:text-[#240B52]"
              }`}
            >
              <Kanban className="h-3.5 w-3.5" />
              <span>Stages</span>
            </button>
          </div>
        </div>

        {loading ? (
          <p className="py-10 text-center text-xs font-semibold text-violet-700">
            Loading leads...
          </p>
        ) : leads.length === 0 ? (
          <div className="jelly-card-violet rounded-[24px] px-6 py-10 text-center">
            <p className="jelly-text-display text-[17px] text-[#240B52]">
              No matching leads yet
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs font-medium text-[#4C2C82]">
              Add a lead above with just a name and phone number, import your
              existing WhatsApp chats, or connect WhatsApp so new ad enquiries
              appear here automatically.
            </p>
          </div>
        ) : viewMode === "board" ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {LEAD_STAGES.filter((st) => stageFilter === "ALL" || stageFilter === st).map(
              (st) => {
                const meta = STAGE_STYLE[st] ?? STAGE_STYLE.NEW;
                const colLeads = leads.filter((l) => l.stage === st);
                return (
                  <div
                    key={st}
                    className={`${meta.card} flex flex-col gap-2.5 rounded-[24px] p-3.5`}
                  >
                    <div className="flex items-center justify-between gap-2 px-1">
                      <span className="inline-flex items-center gap-2 font-display text-sm text-[#240B52]">
                        <span className={`h-2.5 w-2.5 rounded-full ${meta.dot}`} />
                        {meta.label}
                      </span>
                      <span className="rounded-full border border-white bg-white/85 px-2.5 py-0.5 text-[10px] font-extrabold text-[#240B52]">
                        {colLeads.length}
                      </span>
                    </div>

                    {colLeads.length === 0 ? (
                      <p className="rounded-2xl border border-dashed border-violet-200 bg-white/45 py-4 text-center text-[11px] font-medium text-violet-700/70">
                        No leads in {meta.label}
                      </p>
                    ) : (
                      colLeads.map((lead) => {
                        const waHref = toWaHref(lead.phone);
                        return (
                          <div
                            key={lead.id}
                            className="space-y-2 rounded-[20px] border-2 border-white bg-white/90 p-3 shadow-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(lead)}
                                  className="cursor-pointer text-left text-xs font-extrabold text-[#240B52] hover:underline"
                                >
                                  {lead.fullName}
                                </button>
                                <p className="text-[11px] font-semibold text-violet-700">
                                  {lead.phone || lead.email || "No phone"}
                                </p>
                              </div>
                              <span className="shrink-0 rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                                {formatSourceLabel(lead.sourceChannel)}
                              </span>
                            </div>

                            {lead.notes && (
                              <p className="line-clamp-2 text-[11px] text-slate-600">
                                {lead.notes}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-violet-100 pt-2">
                              <select
                                aria-label={`Stage for ${lead.fullName}`}
                                value={lead.stage}
                                onChange={(e) =>
                                  void handleStageChange(lead.id, e.target.value)
                                }
                                className={`rounded-full border px-2 py-1 text-[10.5px] font-bold ${meta.pill}`}
                              >
                                {LEAD_STAGES.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {STAGE_STYLE[opt]?.label ?? opt}
                                  </option>
                                ))}
                              </select>

                              <div className="flex items-center gap-1">
                                <Link
                                  href={`/quotes?leadId=${encodeURIComponent(lead.id)}`}
                                  title="Create Quotation / Invoice"
                                  className="jelly-btn-icon rounded-full p-1.5 text-fuchsia-700"
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                </Link>
                                {waHref && (
                                  <a
                                    href={waHref}
                                    target="_blank"
                                    rel="noreferrer"
                                    title="Chat on WhatsApp"
                                    className="jelly-btn-icon rounded-full p-1.5 text-emerald-600"
                                  >
                                    <MessageCircle className="h-3.5 w-3.5" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  title="Edit lead"
                                  onClick={() => openEditModal(lead)}
                                  className="jelly-btn-icon cursor-pointer rounded-full p-1.5 text-violet-700"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Delete lead"
                                  onClick={() => void handleDelete(lead)}
                                  className="jelly-btn-rose cursor-pointer rounded-full p-1.5"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                );
              }
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead>
                <tr className="border-b border-violet-100 text-[11px] font-bold text-[#5B438E]">
                  <th className="py-3 pr-2">Lead</th>
                  <th className="py-3 px-2">Phone / Email</th>
                  <th className="py-3 px-2">Source</th>
                  <th className="py-3 px-2 text-right">Value</th>
                  <th className="py-3 px-2">Stage</th>
                  <th className="py-3 px-2 text-right">Added</th>
                  <th className="py-3 pl-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-violet-100/70">
                {leads.map((lead) => {
                  const meta = STAGE_STYLE[lead.stage] ?? STAGE_STYLE.NEW;
                  const waHref = toWaHref(lead.phone);
                  const cleanTags = visibleTags(lead.tags);
                  return (
                    <tr key={lead.id} className="hover:bg-white/65">
                      <td className="py-3 pr-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(lead)}
                          className="cursor-pointer text-left font-extrabold text-[#240B52] hover:underline"
                        >
                          {lead.fullName}
                        </button>
                        {lead.company && (
                          <div className="text-[11px] text-slate-500">
                            {lead.company}
                          </div>
                        )}
                        {cleanTags.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {cleanTags.slice(0, 3).map((tag) => (
                              <span
                                key={tag}
                                className="rounded-full bg-violet-100/80 px-2 py-0.5 text-[9.5px] font-bold text-violet-700"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                        {lead.notes && (
                          <p className="mt-0.5 max-w-[240px] truncate text-[10.5px] text-slate-500">
                            {lead.notes}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-2 text-slate-700">
                        {lead.phone ? (
                          <div className="flex items-center gap-1.5 font-semibold">
                            <span>{lead.phone}</span>
                            <a
                              href={`tel:${lead.phone}`}
                              title="Call"
                              className="text-violet-600 hover:text-violet-900"
                            >
                              <Phone className="h-3 w-3" />
                            </a>
                            {waHref && (
                              <a
                                href={waHref}
                                target="_blank"
                                rel="noreferrer"
                                title="Open in WhatsApp"
                                className="text-emerald-600 hover:text-emerald-800"
                              >
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">No phone</span>
                        )}
                        {lead.email && (
                          <div className="text-[11px] text-slate-500">
                            {lead.email}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-2">
                        <span
                          className={`inline-flex rounded-full border border-white px-2.5 py-0.5 text-[10.5px] font-bold shadow-2xs ${
                            lead.sourceChannel === "META_ADS"
                              ? "bg-fuchsia-100 text-fuchsia-800"
                              : lead.sourceChannel === "WHATSAPP"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-violet-100 text-violet-800"
                          }`}
                        >
                          {formatSourceLabel(lead.sourceChannel)}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-right font-display text-[13px] text-[#240B52] tabular-nums">
                        {formatCurrency(
                          lead.estimatedValueCents,
                          user.currency,
                          user.locale
                        )}
                      </td>
                      <td className="py-3 px-2">
                        <select
                          aria-label={`Stage for ${lead.fullName}`}
                          value={lead.stage}
                          onChange={(e) =>
                            void handleStageChange(lead.id, e.target.value)
                          }
                          className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-extrabold ${meta.pill}`}
                        >
                          {LEAD_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {STAGE_STYLE[st]?.label ?? st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-2 text-right text-[11px] text-slate-500">
                        {formatDate(lead.createdAt, user.timezone, user.locale)}
                      </td>
                      <td className="py-3 pl-2 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            href={`/quotes?leadId=${encodeURIComponent(lead.id)}`}
                            title="Create Quotation / Invoice"
                            className="jelly-btn-icon rounded-full p-1.5 text-fuchsia-700"
                          >
                            <FileText className="h-3.5 w-3.5" />
                          </Link>
                          <button
                            type="button"
                            title="Edit lead"
                            onClick={() => openEditModal(lead)}
                            className="jelly-btn-icon cursor-pointer rounded-full p-1.5 text-violet-700"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Delete lead"
                            onClick={() => void handleDelete(lead)}
                            className="jelly-btn-rose cursor-pointer rounded-full p-1.5"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Lead Modal */}
      {editingLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setEditingLead(null)}
          />
          <form
            onSubmit={handleSaveEdit}
            className="jelly-surface relative z-10 w-full max-w-xl max-h-[90dvh] overflow-y-auto space-y-3.5 p-5 sm:p-6 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="jelly-text-display text-[20px] text-[#240B52]">
                Edit Lead
              </h2>
              <button
                type="button"
                aria-label="Close edit modal"
                onClick={() => setEditingLead(null)}
                className="jelly-btn-icon cursor-pointer rounded-full p-1.5 text-violet-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editError && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2 font-semibold text-rose-700">
                {editError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="font-bold text-[#4C1D95]">Full Name *</span>
                <input
                  type="text"
                  required
                  value={editForm.fullName}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, fullName: e.target.value }))
                  }
                  className="jelly-input w-full rounded-full px-4 py-2"
                />
              </label>

              <label className="space-y-1">
                <span className="font-bold text-[#4C1D95]">Phone Number</span>
                <input
                  type="tel"
                  value={editForm.phone}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, phone: e.target.value }))
                  }
                  placeholder="+919876543210"
                  className="jelly-input w-full rounded-full px-4 py-2"
                />
              </label>

              <label className="space-y-1">
                <span className="font-bold text-[#4C1D95]">Stage</span>
                <select
                  value={editForm.stage}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, stage: e.target.value }))
                  }
                  className="jelly-input w-full rounded-full px-4 py-2"
                >
                  {LEAD_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {STAGE_STYLE[st]?.label ?? st}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-bold text-[#4C1D95]">Source Channel</span>
                <select
                  value={editForm.sourceChannel}
                  onChange={(e) =>
                    setEditForm((f) => ({
                      ...f,
                      sourceChannel: e.target.value,
                    }))
                  }
                  className="jelly-input w-full rounded-full px-4 py-2"
                >
                  {SOURCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-bold text-[#4C1D95]">Email</span>
                <input
                  type="email"
                  value={editForm.email}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, email: e.target.value }))
                  }
                  className="jelly-input w-full rounded-full px-4 py-2"
                />
              </label>

              <label className="space-y-1">
                <span className="font-bold text-[#4C1D95]">
                  Deal Value ({currencyMeta.symbol})
                </span>
                <input
                  type="number"
                  min="0"
                  step={currencyMeta.decimals === 0 ? "1" : "0.01"}
                  value={editForm.valueMajor}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, valueMajor: e.target.value }))
                  }
                  className="jelly-input w-full rounded-full px-4 py-2"
                />
              </label>

              <label className="space-y-1">
                <span className="font-bold text-[#4C1D95]">Company</span>
                <input
                  type="text"
                  value={editForm.company}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, company: e.target.value }))
                  }
                  className="jelly-input w-full rounded-full px-4 py-2"
                />
              </label>

              <label className="space-y-1">
                <span className="font-bold text-[#4C1D95]">Country</span>
                <input
                  type="text"
                  value={editForm.country}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, country: e.target.value }))
                  }
                  className="jelly-input w-full rounded-full px-4 py-2"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-bold text-[#4C1D95]">
                Tags (comma-separated)
              </span>
              <input
                type="text"
                value={editForm.tags}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, tags: e.target.value }))
                }
                placeholder="hot-lead, ad-enquiry, whatsapp"
                className="jelly-input w-full rounded-full px-4 py-2"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-bold text-[#4C1D95]">Notes</span>
              <textarea
                rows={3}
                value={editForm.notes}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, notes: e.target.value }))
                }
                placeholder="Call notes, enquiry details, follow-up plan..."
                className="jelly-input w-full rounded-[20px] px-4 py-2.5"
              />
            </label>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingLead(null)}
                className="jelly-pill cursor-pointer rounded-full px-4 py-2 text-xs text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editSaving}
                className="jelly-pill-active cursor-pointer rounded-full px-5 py-2 text-xs disabled:opacity-60"
              >
                {editSaving ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
