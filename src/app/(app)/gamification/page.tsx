"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Cake,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Gift,
  Heart,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import SpinWheelVisual from "@/components/gamification/SpinWheelVisual";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatDate, formatNumber } from "@/lib/format";
import { encodeQrMatrix } from "@/lib/qr-encoder";

interface SpinSlice {
  id: string;
  label: string;
  description?: string;
  color: string;
  weight: number;
  couponPrefix: string;
  isNoPrize?: boolean;
  stockLimit?: number | null;
}

interface SpinCampaignConfig {
  slug: string;
  isActive: boolean;
  businessName: string;
  headline: string;
  subtitle: string;
  buttonLabel: string;
  cooldownHours: number;
  expiresDays: number;
  rewardMessageTemplate: string;
  templateName: string | null;
  templateLanguage: string;
  templateCategory: "MARKETING" | "UTILITY";
  providerMode: "AUTO" | "CLOUD_API" | "QR_DEVICE";
  deviceSessionId: string | null;
  slices: SpinSlice[];
}

interface SpinCampaignRow {
  id: string;
  name: string;
  slug: string;
  status: string;
  leadCount: number;
  entryCount: number;
  waSentCount: number;
  waFailedCount: number;
  config: SpinCampaignConfig;
}

interface SpinEntryRow {
  campaignId: string;
  entryId: string;
  slug: string;
  name: string;
  phone: string;
  birthday: string | null;
  anniversary: string | null;
  familyDetails: {
    spouseName?: string | null;
    kidsCount?: number | null;
    note?: string | null;
  } | null;
  rewardLabel: string;
  couponCode: string;
  isNoPrize: boolean;
  waStatus: "SENT" | "FAILED" | "NOT_CONFIGURED";
  waProvider: string | null;
  waError: string | null;
  spunAt: string;
}

interface MetaTemplate {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  bodyText: string;
  variableCount: number;
}

interface CapabilitiesPayload {
  channels: {
    whatsappCloud: { connected: boolean; displayName: string | null };
    whatsappQrDevices: Array<{ id: string; label: string; phoneLabel: string | null }>;
  };
}

const SLICE_PALETTE = [
  "#7C3AED",
  "#EC4899",
  "#0EA5E9",
  "#10B981",
  "#F59E0B",
  "#F43F5E",
  "#6366F1",
  "#14B8A6",
  "#84CC16",
  "#64748B",
];

function sanitizeCsvCell(val: string | number | null | undefined): string {
  const s = String(val ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
}

function QrSvg({ url }: { url: string }) {
  const matrix = useMemo(() => {
    try {
      return encodeQrMatrix(url);
    } catch {
      return null;
    }
  }, [url]);
  if (!matrix) return null;
  const n = matrix.length;
  const quiet = 3;
  const size = n + quiet * 2;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="h-56 w-56 mx-auto" shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#FFFFFF" rx="2" />
      {matrix.map((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect key={`${r}-${c}`} x={c + quiet} y={r + quiet} width={1} height={1} fill="#240B52" />
          ) : null
        )
      )}
    </svg>
  );
}

export default function GamificationPage() {
  const { user } = useWorkspace();
  const [tab, setTab] = useState<"wheel" | "whatsapp" | "entries">("wheel");
  const [campaigns, setCampaigns] = useState<SpinCampaignRow[]>([]);
  const [entries, setEntries] = useState<SpinEntryRow[]>([]);
  const [stats, setStats] = useState({
    activeWheels: 0,
    totalSpins: 0,
    rewardsWon: 0,
    waSent: 0,
    waFailed: 0,
  });
  const [caps, setCaps] = useState<CapabilitiesPayload | null>(null);
  const [templates, setTemplates] = useState<MetaTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [origin, setOrigin] = useState("https://cielora-ai.vercel.app");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftConfig, setDraftConfig] = useState<SpinCampaignConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newWheelName, setNewWheelName] = useState("");
  const [showNewModal, setShowNewModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [previewRot, setPreviewRot] = useState(0);
  const [previewSpinning, setPreviewSpinning] = useState(false);
  const [tplSubmitting, setTplSubmitting] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") setOrigin(window.location.origin);
  }, []);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? null : c)), 5000);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [gRes, capRes, tRes] = await Promise.all([
        fetch("/api/gamification", { cache: "no-store" }),
        fetch("/api/messaging/capabilities", { cache: "no-store" }),
        fetch("/api/messaging/whatsapp-templates", { cache: "no-store" }),
      ]);
      if (gRes.ok) {
        const d = await gRes.json();
        const list = (d.campaigns ?? []) as SpinCampaignRow[];
        setCampaigns(list);
        setEntries((d.entries ?? []) as SpinEntryRow[]);
        setStats(d.stats ?? { activeWheels: 0, totalSpins: 0, rewardsWon: 0, waSent: 0, waFailed: 0 });
        setSelectedId((prev) => {
          const still = prev && list.some((c) => c.id === prev);
          return still ? prev : list[0]?.id ?? null;
        });
      }
      if (capRes.ok) setCaps((await capRes.json()) as CapabilitiesPayload);
      if (tRes.ok) {
        const td = await tRes.json();
        setTemplates(Array.isArray(td.templates) ? td.templates : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const selectedCampaign = useMemo(
    () => campaigns.find((c) => c.id === selectedId) ?? null,
    [campaigns, selectedId]
  );

  useEffect(() => {
    if (selectedCampaign) {
      setDraftName(selectedCampaign.name);
      setDraftConfig(structuredClone(selectedCampaign.config));
    } else {
      setDraftConfig(null);
    }
  }, [selectedCampaign?.id]);

  const shareUrl = draftConfig ? `${origin}/spin/${draftConfig.slug}` : "";

  const campaignEntries = useMemo(
    () =>
      selectedCampaign
        ? entries.filter((e) => e.campaignId === selectedCampaign.id)
        : entries,
    [entries, selectedCampaign]
  );

  const handleCreateWheel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newWheelName.trim().length < 2) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/gamification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newWheelName.trim(),
          businessName: user.workspaceName || "Cielora AI",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create Spin & Win wheel.");
        return;
      }
      setNewWheelName("");
      setShowNewModal(false);
      await loadAll();
      setSelectedId(data.id);
      showNotice(`Created "${data.name}"! Share /spin/${data.slug} with customers.`);
    } finally {
      setCreating(false);
    }
  };

  const handleSaveConfig = async () => {
    if (!selectedCampaign || !draftConfig) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/gamification", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selectedCampaign.id,
          name: draftName.trim() || selectedCampaign.name,
          ...draftConfig,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save wheel configuration.");
        return;
      }
      showNotice("Spin & Win configuration saved!");
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteWheel = async (id: string) => {
    setError(null);
    const res = await fetch(`/api/gamification/${id}`, { method: "DELETE" });
    if (!res.ok) {
      setError("Could not delete wheel.");
      return;
    }
    showNotice("Spin & Win wheel deleted.");
    await loadAll();
  };

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
      showNotice("Share link copied to clipboard!");
    } catch {
      // Ignore
    }
  };

  const handleCreateRewardMetaTemplate = async () => {
    if (!draftConfig) return;
    setTplSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/messaging/whatsapp-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `spin_reward_${draftConfig.slug.replace(/-/g, "_").slice(0, 24)}`,
          language: draftConfig.templateLanguage || "en_US",
          category: draftConfig.templateCategory || "UTILITY",
          bodyText:
            "Hi {{1}}! Congrats! You spun our Spin & Win wheel and won: {{2}}. Your coupon code is {{3}}. Valid for {{4}} days. Show this message to redeem!",
          footerText: draftConfig.businessName || user.workspaceName || "Cielora AI",
          sampleValues: ["Aarav", "10% OFF", "WIN10-7K4M", String(draftConfig.expiresDays)],
          links: [],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Meta rejected the reward template.");
        return;
      }
      setDraftConfig((prev) =>
        prev
          ? {
              ...prev,
              templateName: data.template.name,
              templateLanguage: data.template.language,
              providerMode: "CLOUD_API",
            }
          : prev
      );
      showNotice(
        `Meta template "${data.template.name}" submitted (${data.template.status}). Click Save Settings to bind it!`
      );
      await loadAll();
    } finally {
      setTplSubmitting(false);
    }
  };

  const handleResendWa = async (entry: SpinEntryRow) => {
    setResendingId(entry.entryId);
    setError(null);
    try {
      const res = await fetch(`/api/gamification/${entry.campaignId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryId: entry.entryId }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data?.waResult?.error || data.error || "WhatsApp resend failed.");
        return;
      }
      showNotice(`WhatsApp reward resent to ${entry.phone}!`);
      await loadAll();
    } finally {
      setResendingId(null);
    }
  };

  const exportEntriesCsv = () => {
    const header = [
      "Name",
      "Phone",
      "Birthday",
      "Anniversary",
      "Spouse",
      "Kids",
      "Family Note",
      "Reward",
      "Coupon",
      "WhatsApp Status",
      "Spun At",
    ];
    const rows = campaignEntries.map((e) => [
      sanitizeCsvCell(e.name),
      sanitizeCsvCell(e.phone),
      sanitizeCsvCell(e.birthday ?? ""),
      sanitizeCsvCell(e.anniversary ?? ""),
      sanitizeCsvCell(e.familyDetails?.spouseName ?? ""),
      sanitizeCsvCell(e.familyDetails?.kidsCount ?? ""),
      sanitizeCsvCell(e.familyDetails?.note ?? ""),
      sanitizeCsvCell(e.rewardLabel),
      sanitizeCsvCell(e.couponCode),
      sanitizeCsvCell(e.waStatus),
      sanitizeCsvCell(e.spunAt),
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `spin-win-leads.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const triggerPreviewSpin = () => {
    if (previewSpinning) return;
    setPreviewSpinning(true);
    setPreviewRot((r) => r + 360 * 5 + Math.floor(Math.random() * 360));
    setTimeout(() => setPreviewSpinning(false), 4650);
  };

  const addSlice = () => {
    if (!draftConfig || draftConfig.slices.length >= 10) return;
    const idx = draftConfig.slices.length;
    setDraftConfig({
      ...draftConfig,
      slices: [
        ...draftConfig.slices,
        {
          id: `s${Date.now().toString(36)}`,
          label: "5% OFF",
          description: "Special bonus reward!",
          color: SLICE_PALETTE[idx % SLICE_PALETTE.length],
          weight: 10,
          couponPrefix: "BONUS",
          isNoPrize: false,
        },
      ],
    });
  };

  const updateSlice = (idx: number, patch: Partial<SpinSlice>) => {
    if (!draftConfig) return;
    setDraftConfig({
      ...draftConfig,
      slices: draftConfig.slices.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    });
  };

  const removeSlice = (idx: number) => {
    if (!draftConfig || draftConfig.slices.length <= 2) return;
    setDraftConfig({
      ...draftConfig,
      slices: draftConfig.slices.filter((_, i) => i !== idx),
    });
  };

  const waPreviewText = useMemo(() => {
    if (!draftConfig) return "";
    return draftConfig.rewardMessageTemplate
      .replace(/\{\{\s*first_?name\s*\}\}/gi, "Aarav")
      .replace(/\{\{\s*name\s*\}\}/gi, "Aarav Mehta")
      .replace(/\{\{\s*reward\s*\}\}/gi, draftConfig.slices[0]?.label || "10% OFF")
      .replace(/\{\{\s*coupon\s*\}\}/gi, `${draftConfig.slices[0]?.couponPrefix || "WIN"}-7K4M`)
      .replace(/\{\{\s*business\s*\}\}/gi, draftConfig.businessName || "Cielora AI")
      .replace(/\{\{\s*validity\s*\}\}/gi, String(draftConfig.expiresDays));
  }, [draftConfig]);

  return (
    <div className="jelly-studio-canvas space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EC4899] via-[#7C3AED] to-[#F59E0B] text-white shadow-[0_10px_24px_-6px_rgba(236,72,153,0.45)]">
            <Gift className="h-6 w-6" strokeWidth={2.2} />
          </span>
          <div>
            <h1 className="jelly-text-display text-[26px] leading-tight text-[#240B52]">
              Gamification · Spin &amp; Win
            </h1>
            <p className="text-xs font-medium text-violet-900/70">
              Collect Name, Phone, Birthday, Anniversary &amp; Family details → Spin Wheel → Auto-send Reward on WhatsApp.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowNewModal(true)}
          className="cielora-gradient-btn jelly-cta-pill jelly-text-btn inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2.5 text-xs text-white shadow-md"
        >
          <Plus className="h-4 w-4" />
          <span>New Spin Wheel</span>
        </button>
      </div>

      {/* Glossy KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="jelly-card-violet rounded-[24px] p-4">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-violet-700">Active Wheels</p>
          <p className="jelly-text-display mt-1 text-2xl text-[#240B52] tabular-nums">
            {formatNumber(stats.activeWheels, user.locale)}
          </p>
        </div>
        <div className="jelly-card-rose rounded-[24px] p-4">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-rose-700">Total Spins / Leads</p>
          <p className="jelly-text-display mt-1 text-2xl text-rose-950 tabular-nums">
            {formatNumber(stats.totalSpins, user.locale)}
          </p>
        </div>
        <div className="jelly-card-amber rounded-[24px] p-4">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-amber-800">Rewards Won</p>
          <p className="jelly-text-display mt-1 text-2xl text-amber-950 tabular-nums">
            {formatNumber(stats.rewardsWon, user.locale)}
          </p>
        </div>
        <div className="jelly-card-mint rounded-[24px] p-4">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-700">WhatsApp Delivered</p>
          <p className="jelly-text-display mt-1 text-2xl text-emerald-950 tabular-nums">
            {formatNumber(stats.waSent, user.locale)}
            {stats.waFailed > 0 && (
              <span className="ml-2 text-xs font-bold text-rose-600">({stats.waFailed} failed)</span>
            )}
          </p>
        </div>
      </div>

      {notice && (
        <div className="jelly-card-mint flex items-center gap-2 rounded-2xl px-4 py-3 text-xs font-bold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div role="alert" className="jelly-card-rose flex items-start gap-2 rounded-2xl px-4 py-3 text-xs font-semibold text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="jelly-surface p-12 text-center text-xs text-slate-500">
          Loading Spin &amp; Win wheels...
        </div>
      ) : campaigns.length === 0 ? (
        <div className="jelly-surface flex flex-col items-center justify-center gap-4 p-12 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-pink-500 to-violet-600 text-white shadow-lg">
            <Gift className="h-8 w-8" />
          </span>
          <div>
            <h2 className="jelly-text-display text-2xl text-[#240B52]">
              Launch Your First Spin &amp; Win Wheel
            </h2>
            <p className="mt-1 max-w-md text-xs text-slate-600">
              Share one link or QR code on Instagram, WhatsApp, or in-store. Customers enter their Name, Phone, Birthday, Anniversary &amp; Family details, spin the jelly wheel, and instantly get their coupon on WhatsApp!
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="cielora-gradient-btn jelly-cta-pill jelly-text-btn cursor-pointer rounded-full px-7 py-3 text-sm text-white shadow-lg"
          >
            + Create Spin &amp; Win Wheel
          </button>
        </div>
      ) : (
        <>
          {/* Wheel Switcher + Share Link Bar */}
          <div className="jelly-surface flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              {campaigns.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`cursor-pointer rounded-full px-4 py-1.5 text-xs font-bold ${
                    selectedId === c.id ? "jelly-pill-active" : "jelly-pill"
                  }`}
                >
                  {c.name}
                  <span className="ml-1.5 opacity-75">({c.entryCount})</span>
                </button>
              ))}
            </div>

            {draftConfig && (
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="rounded-full bg-white px-3 py-1.5 font-mono text-violet-800 ring-1 ring-violet-200 max-w-[260px] truncate">
                  {shareUrl}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyShareUrl()}
                  className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 font-bold"
                >
                  {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedUrl ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowQrModal(true)}
                  className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 font-bold"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  QR
                </button>
                <a
                  href={`/spin/${draftConfig.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="jelly-pill-active inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 font-bold"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open
                </a>
              </div>
            )}
          </div>

          {/* Studio Sub-Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: "wheel" as const, label: "Wheel & Rewards", icon: Sparkles },
                  { id: "whatsapp" as const, label: "WhatsApp Template", icon: MessageCircle },
                  { id: "entries" as const, label: `Customer Entries (${campaignEntries.length})`, icon: Users },
                ]
              ).map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold ${
                      tab === t.id ? "jelly-pill-active" : "jelly-pill"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {draftConfig && selectedCampaign && tab !== "entries" && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleDeleteWheel(selectedCampaign.id)}
                  className="cursor-pointer rounded-full bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100"
                >
                  Delete
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveConfig()}
                  className="cielora-gradient-btn jelly-cta-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2 text-xs font-bold text-white shadow-md disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{saving ? "Saving..." : "Save Settings"}</span>
                </button>
              </div>
            )}
          </div>

          {/* TAB 1: WHEEL & REWARDS */}
          {tab === "wheel" && draftConfig && (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="space-y-4 xl:col-span-7">
                <div className="jelly-surface space-y-3.5 p-5 text-xs">
                  <div className="flex items-center justify-between">
                    <h2 className="jelly-text-display text-[18px] text-[#240B52]">Wheel Details</h2>
                    <label className="flex items-center gap-2 font-bold text-emerald-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draftConfig.isActive}
                        onChange={(e) =>
                          setDraftConfig({ ...draftConfig, isActive: e.target.checked })
                        }
                        className="rounded border-emerald-300 text-emerald-600"
                      />
                      <span>{draftConfig.isActive ? "Active (Live)" : "Paused"}</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Campaign Name</label>
                      <input
                        type="text"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Public URL Slug</label>
                      <input
                        type="text"
                        value={draftConfig.slug}
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"),
                          })
                        }
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2 font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Business Name</label>
                      <input
                        type="text"
                        value={draftConfig.businessName}
                        onChange={(e) =>
                          setDraftConfig({ ...draftConfig, businessName: e.target.value })
                        }
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Spin Button Text</label>
                      <input
                        type="text"
                        maxLength={24}
                        value={draftConfig.buttonLabel}
                        onChange={(e) =>
                          setDraftConfig({ ...draftConfig, buttonLabel: e.target.value })
                        }
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Headline</label>
                    <input
                      type="text"
                      value={draftConfig.headline}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, headline: e.target.value })
                      }
                      className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Subtitle</label>
                    <input
                      type="text"
                      value={draftConfig.subtitle}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, subtitle: e.target.value })
                      }
                      className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Cooldown per Phone (hours)</label>
                      <input
                        type="number"
                        min={0}
                        max={8760}
                        value={draftConfig.cooldownHours}
                        onChange={(e) =>
                          setDraftConfig({ ...draftConfig, cooldownHours: Math.max(0, Number(e.target.value)) })
                        }
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Coupon Validity (days)</label>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={draftConfig.expiresDays}
                        onChange={(e) =>
                          setDraftConfig({ ...draftConfig, expiresDays: Math.max(1, Number(e.target.value)) })
                        }
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                      />
                    </div>
                  </div>
                </div>

                {/* Slices Editor */}
                <div className="jelly-surface space-y-3 p-5 text-xs">
                  <div className="flex items-center justify-between">
                    <h2 className="jelly-text-display text-[18px] text-[#240B52]">
                      Reward Slices ({draftConfig.slices.length}/10)
                    </h2>
                    <button
                      type="button"
                      disabled={draftConfig.slices.length >= 10}
                      onClick={addSlice}
                      className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-[11px] font-bold disabled:opacity-45"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Slice
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {draftConfig.slices.map((s, idx) => (
                      <div key={s.id} className="rounded-2xl border border-white bg-white/85 p-3 shadow-xs space-y-2">
                        <div className="grid grid-cols-12 gap-2 items-center">
                          <input
                            type="color"
                            value={s.color}
                            onChange={(e) => updateSlice(idx, { color: e.target.value })}
                            className="col-span-2 sm:col-span-1 h-8 w-full cursor-pointer rounded-lg border-0 bg-transparent p-0"
                            title="Slice color"
                          />
                          <input
                            type="text"
                            value={s.label}
                            onChange={(e) => updateSlice(idx, { label: e.target.value })}
                            placeholder="Reward label"
                            className="col-span-6 sm:col-span-4 rounded-xl border border-violet-100 bg-slate-50 px-2.5 py-1.5 font-bold"
                          />
                          <input
                            type="text"
                            maxLength={10}
                            value={s.couponPrefix}
                            onChange={(e) => updateSlice(idx, { couponPrefix: e.target.value.toUpperCase() })}
                            placeholder="Prefix"
                            className="col-span-4 sm:col-span-3 rounded-xl border border-violet-100 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px]"
                          />
                          <div className="col-span-6 sm:col-span-3 flex items-center gap-1">
                            <span className="text-[10px] font-semibold text-slate-500">Wt:</span>
                            <input
                              type="number"
                              min={0}
                              max={1000}
                              value={s.weight}
                              onChange={(e) => updateSlice(idx, { weight: Math.max(0, Number(e.target.value)) })}
                              className="w-full rounded-xl border border-violet-100 bg-slate-50 px-2 py-1.5 tabular-nums"
                            />
                          </div>
                          <button
                            type="button"
                            disabled={draftConfig.slices.length <= 2}
                            onClick={() => removeSlice(idx)}
                            className="col-span-6 sm:col-span-1 flex cursor-pointer items-center justify-center rounded-xl bg-rose-50 py-1.5 text-rose-600 hover:bg-rose-100 disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <input
                            type="text"
                            value={s.description || ""}
                            onChange={(e) => updateSlice(idx, { description: e.target.value })}
                            placeholder="Short reward description"
                            className="flex-1 min-w-[160px] rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1 text-[11px]"
                          />
                          <label className="flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-600 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(s.isNoPrize)}
                              onChange={(e) => updateSlice(idx, { isNoPrize: e.target.checked })}
                            />
                            No prize slice
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Sticky Live Wheel Preview */}
              <aside className="xl:col-span-5">
                <div className="sticky top-24 jelly-surface space-y-4 p-6 text-center">
                  <span className="jelly-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10.5px] font-bold text-violet-800">
                    <Sparkles className="h-3 w-3 text-pink-500" />
                    Interactive Wheel Preview
                  </span>
                  <h3 className="jelly-text-display text-xl text-[#240B52]">
                    {draftConfig.headline}
                  </h3>
                  <SpinWheelVisual
                    slices={draftConfig.slices}
                    rotationDeg={previewRot}
                    spinning={previewSpinning}
                    buttonLabel={draftConfig.buttonLabel}
                    onSpinClick={triggerPreviewSpin}
                    size={300}
                  />
                  <button
                    type="button"
                    disabled={previewSpinning}
                    onClick={triggerPreviewSpin}
                    className="jelly-pill-active cursor-pointer rounded-full px-6 py-2 text-xs font-bold"
                  >
                    {previewSpinning ? "Spinning..." : "Test Spin Animation"}
                  </button>
                  <p className="text-[11px] text-slate-500">
                    Preview only — does not record leads or send WhatsApp messages.
                  </p>
                </div>
              </aside>
            </div>
          )}

          {/* TAB 2: WHATSAPP REWARD TEMPLATE */}
          {tab === "whatsapp" && draftConfig && (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="jelly-surface space-y-4 p-5 text-xs xl:col-span-7">
                <h2 className="jelly-text-display text-[19px] text-[#240B52]">
                  WhatsApp Reward Message &amp; Meta Template
                </h2>

                {/* Sender Mode */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {(
                    [
                      { id: "AUTO" as const, title: "Auto", desc: "Cloud API preferred, else QR" },
                      {
                        id: "CLOUD_API" as const,
                        title: "Meta Cloud API",
                        desc: caps?.channels.whatsappCloud.connected ? "Connected" : "Not connected",
                      },
                      {
                        id: "QR_DEVICE" as const,
                        title: "QR Device",
                        desc: `${caps?.channels.whatsappQrDevices.length ?? 0} linked`,
                      },
                    ]
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setDraftConfig({ ...draftConfig, providerMode: m.id })}
                      className={`flex cursor-pointer flex-col items-start gap-0.5 rounded-2xl border-2 p-3 text-left transition ${
                        draftConfig.providerMode === m.id
                          ? "border-emerald-500 bg-emerald-50 shadow-xs"
                          : "border-white bg-white/85 hover:border-emerald-200"
                      }`}
                    >
                      <span className="font-extrabold text-[#140D33]">{m.title}</span>
                      <span className="text-[10.5px] text-slate-500">{m.desc}</span>
                    </button>
                  ))}
                </div>

                {draftConfig.providerMode === "QR_DEVICE" &&
                  (caps?.channels.whatsappQrDevices.length ?? 0) > 0 && (
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Linked QR Device</label>
                      <select
                        value={draftConfig.deviceSessionId || caps!.channels.whatsappQrDevices[0].id}
                        onChange={(e) =>
                          setDraftConfig({ ...draftConfig, deviceSessionId: e.target.value })
                        }
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                      >
                        {caps!.channels.whatsappQrDevices.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                {/* Meta Template Generator */}
                <div className="jelly-card-violet space-y-3 rounded-2xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-emerald-600" />
                      <span className="font-extrabold text-[#240B52]">Meta Approved Template</span>
                    </div>
                    <select
                      value={draftConfig.templateCategory}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          templateCategory: e.target.value as "MARKETING" | "UTILITY",
                        })
                      }
                      className="rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-[11px] font-bold"
                    >
                      <option value="UTILITY">Utility</option>
                      <option value="MARKETING">Marketing</option>
                    </select>
                  </div>

                  <p className="text-[11px] leading-relaxed text-violet-900/75">
                    Submit a dedicated Meta template with <code>&#123;&#123;1&#125;&#125;</code> Name,{" "}
                    <code>&#123;&#123;2&#125;&#125;</code> Reward, <code>&#123;&#123;3&#125;&#125;</code> Coupon Code,{" "}
                    <code>&#123;&#123;4&#125;&#125;</code> Validity days so new customers reliably receive their reward outside the 24h window.
                  </p>

                  <div className="flex flex-wrap gap-2">
                    <select
                      value={draftConfig.templateName || ""}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, templateName: e.target.value || null })
                      }
                      className="flex-1 min-w-[200px] rounded-xl border border-violet-200 bg-white px-3 py-2 font-mono text-[11px]"
                    >
                      <option value="">No template (Direct / QR text)</option>
                      {templates.map((t) => (
                        <option key={`${t.id}-${t.language}`} value={t.name}>
                          {t.name} ({t.status} · {t.category})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={tplSubmitting || !caps?.channels.whatsappCloud.connected}
                      onClick={() => void handleCreateRewardMetaTemplate()}
                      className="jelly-pill-active inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-[11px] font-bold disabled:opacity-50"
                    >
                      <Send className="h-3 w-3" />
                      {tplSubmitting ? "Submitting..." : "Create on Meta"}
                    </button>
                  </div>
                </div>

                {/* Custom Reward Message Body */}
                <div>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <label className="font-bold text-slate-700">Reward Message Body (Direct / QR)</label>
                    <div className="flex flex-wrap gap-1">
                      {["{{first_name}}", "{{reward}}", "{{coupon}}", "{{business}}", "{{validity}}"].map(
                        (tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() =>
                              setDraftConfig({
                                ...draftConfig,
                                rewardMessageTemplate: `${draftConfig.rewardMessageTemplate} ${tag}`,
                              })
                            }
                            className="cursor-pointer rounded-full bg-violet-100 px-2 py-0.5 font-mono text-[10px] font-bold text-violet-700 hover:bg-violet-200"
                          >
                            {tag}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                  <textarea
                    rows={4}
                    value={draftConfig.rewardMessageTemplate}
                    onChange={(e) =>
                      setDraftConfig({ ...draftConfig, rewardMessageTemplate: e.target.value })
                    }
                    className="w-full rounded-2xl border border-violet-200 bg-white px-3.5 py-2.5"
                  />
                </div>
              </div>

              <aside className="xl:col-span-5">
                <div className="sticky top-24 jelly-surface p-5">
                  <p className="jelly-text-display mb-3 text-[17px] text-[#240B52]">
                    WhatsApp Reward Preview
                  </p>
                  <div className="overflow-hidden rounded-[24px] border-4 border-slate-900 bg-[#ECE5DD] shadow-xl">
                    <div className="flex items-center gap-2 bg-[#075E54] px-3.5 py-2.5 text-white">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-xs font-black">
                        {(draftConfig.businessName || "C")[0]}
                      </span>
                      <span className="text-xs font-bold">{draftConfig.businessName}</span>
                    </div>
                    <div className="p-4">
                      <div className="max-w-[92%] rounded-2xl rounded-tl-sm bg-white p-3.5 text-xs leading-relaxed text-slate-900 shadow-sm">
                        <p className="whitespace-pre-wrap">{waPreviewText}</p>
                        <p className="mt-1.5 text-right text-[9.5px] text-slate-400">Just now</p>
                      </div>
                    </div>
                  </div>
                </div>
              </aside>
            </div>
          )}

          {/* TAB 3: ENTRIES & LEADS */}
          {tab === "entries" && (
            <div className="jelly-surface p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="jelly-text-display text-[19px] text-[#240B52]">
                  Customer Entries &amp; Family Details
                </h2>
                <button
                  type="button"
                  disabled={campaignEntries.length === 0}
                  onClick={exportEntriesCsv}
                  className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold disabled:opacity-45"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
              </div>

              {campaignEntries.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-violet-200 bg-white/60 p-10 text-center text-xs text-slate-600">
                  No customers have spun this wheel yet. Copy the share link or QR code above to start collecting leads!
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11.5px]">
                    <thead className="border-b border-violet-100 text-slate-500">
                      <tr>
                        <th className="py-2 pr-3 font-bold">Customer</th>
                        <th className="py-2 pr-3 font-bold">Special Dates</th>
                        <th className="py-2 pr-3 font-bold">Family Details</th>
                        <th className="py-2 pr-3 font-bold">Reward / Coupon</th>
                        <th className="py-2 pr-3 font-bold">WhatsApp</th>
                        <th className="py-2 font-bold">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-violet-100/70">
                      {campaignEntries.map((e) => (
                        <tr key={e.entryId}>
                          <td className="py-2.5 pr-3">
                            <p className="font-bold text-[#140D33]">{e.name}</p>
                            <p className="font-mono text-[10.5px] text-slate-500">{e.phone}</p>
                          </td>
                          <td className="py-2.5 pr-3 text-[10.5px] text-slate-600">
                            {e.birthday && (
                              <span className="flex items-center gap-1">
                                <Cake className="h-3 w-3 text-pink-500" />
                                {e.birthday}
                              </span>
                            )}
                            {e.anniversary && (
                              <span className="flex items-center gap-1">
                                <Heart className="h-3 w-3 text-rose-500" />
                                {e.anniversary}
                              </span>
                            )}
                            {!e.birthday && !e.anniversary && "—"}
                          </td>
                          <td className="py-2.5 pr-3 text-[10.5px] text-slate-600">
                            {e.familyDetails
                              ? [
                                  e.familyDetails.spouseName && `Spouse: ${e.familyDetails.spouseName}`,
                                  typeof e.familyDetails.kidsCount === "number" && `Kids: ${e.familyDetails.kidsCount}`,
                                  e.familyDetails.note,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")
                              : "—"}
                          </td>
                          <td className="py-2.5 pr-3">
                            <p className="font-bold text-violet-800">{e.rewardLabel}</p>
                            <p className="font-mono text-[10.5px] text-slate-600">{e.couponCode}</p>
                          </td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                e.waStatus === "SENT"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : e.waStatus === "FAILED"
                                    ? "bg-rose-100 text-rose-700"
                                    : "bg-slate-200 text-slate-600"
                              }`}
                            >
                              {e.waStatus}
                            </span>
                            {e.waError && (
                              <p className="mt-0.5 max-w-[180px] truncate text-[10px] text-rose-600" title={e.waError}>
                                {e.waError}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5">
                            {!e.isNoPrize && e.waStatus !== "SENT" && (
                              <button
                                type="button"
                                disabled={resendingId === e.entryId}
                                onClick={() => void handleResendWa(e)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-[10.5px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                {resendingId === e.entryId ? (
                                  <RefreshCw className="h-3 w-3 animate-spin" />
                                ) : (
                                  <RotateCcw className="h-3 w-3" />
                                )}
                                Send WA
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* New Wheel Modal */}
      {showNewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          onClick={() => setShowNewModal(false)}
        >
          <form
            onSubmit={handleCreateWheel}
            onClick={(e) => e.stopPropagation()}
            className="jelly-surface jelly-reward-pop w-full max-w-md space-y-4 p-6 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="jelly-text-display text-xl text-[#240B52]">
                Create Spin &amp; Win Wheel
              </h3>
              <button type="button" onClick={() => setShowNewModal(false)} className="cursor-pointer rounded-full p-1 text-slate-500">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block font-bold text-slate-700">Campaign Name</label>
              <input
                type="text"
                required
                value={newWheelName}
                onChange={(e) => setNewWheelName(e.target.value)}
                placeholder="e.g., Festive Spin & Win Offer"
                className="w-full rounded-xl border border-violet-200 bg-white px-3.5 py-2.5 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowNewModal(false)} className="jelly-pill cursor-pointer rounded-full px-4 py-2 font-bold">
                Cancel
              </button>
              <button type="submit" disabled={creating} className="cielora-gradient-btn jelly-cta-pill cursor-pointer rounded-full px-5 py-2 font-bold text-white disabled:opacity-60">
                {creating ? "Creating..." : "Create Wheel"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* QR Share Modal */}
      {showQrModal && draftConfig && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          onClick={() => setShowQrModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="jelly-surface jelly-reward-pop w-full max-w-sm space-y-4 p-6 text-center"
          >
            <h3 className="jelly-text-display text-xl text-[#240B52]">Scan to Spin &amp; Win</h3>
            <div className="rounded-2xl border border-violet-100 bg-white p-3">
              <QrSvg url={shareUrl} />
            </div>
            <p className="break-all font-mono text-[11px] text-violet-800">{shareUrl}</p>
            <button
              type="button"
              onClick={() => setShowQrModal(false)}
              className="jelly-pill-active cursor-pointer rounded-full px-6 py-2 text-xs font-bold"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
