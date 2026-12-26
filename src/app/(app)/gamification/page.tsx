"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Gift,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Sparkles,
  TicketCheck,
  Trash2,
  Users,
} from "lucide-react";
import { formatNumber } from "@/lib/format";
import {
  OBJECTIVE_OPTIONS,
  ORDER_TYPE_OPTIONS,
  type SpinCampaignConfig,
} from "@/lib/gamification-shared";
import { encodeQrMatrix } from "@/lib/qr-encoder";

interface CampaignSummary {
  id: string;
  name: string;
  slug: string;
  status: string;
  availabilityStatus?: "LIVE" | "DRAFT" | "PAUSED" | "SCHEDULED" | "ENDED" | "LIMIT_REACHED";
  entryCount: number;
  rewardsWonCount?: number;
  redeemedCount?: number;
  waSentCount: number;
  waFailedCount: number;
  config: SpinCampaignConfig;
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
  const quiet = 3;
  const size = matrix.length + quiet * 2;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto h-52 w-52" shapeRendering="crispEdges">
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

function statusClass(status?: string): string {
  switch (status) {
    case "LIVE":
      return "bg-emerald-100 text-emerald-800";
    case "DRAFT":
      return "bg-amber-100 text-amber-800";
    case "SCHEDULED":
      return "bg-sky-100 text-sky-800";
    case "ENDED":
    case "LIMIT_REACHED":
      return "bg-rose-100 text-rose-800";
    default:
      return "bg-slate-200 text-slate-700";
  }
}

export default function GamificationHubPage() {
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [stats, setStats] = useState({
    activeWheels: 0,
    totalSpins: 0,
    rewardsWon: 0,
    redeemedCount: 0,
    waSent: 0,
    waFailed: 0,
  });
  const [loading, setLoading] = useState(true);
  const [origin, setOrigin] = useState("https://cielora-ai.vercel.app");

  const [filter, setFilter] = useState<"ALL" | "SPIN_WHEEL" | "JELLY_POP" | "LIVE" | "DRAFT">("ALL");
  const [search, setSearch] = useState("");
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [qrCampaign, setQrCampaign] = useState<CampaignSummary | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") setOrigin(window.location.origin);
  }, []);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? null : c)), 4000);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/gamification", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setCampaigns((d.campaigns ?? []) as CampaignSummary[]);
        setStats(
          d.stats ?? {
            activeWheels: 0,
            totalSpins: 0,
            rewardsWon: 0,
            redeemedCount: 0,
            waSent: 0,
            waFailed: 0,
          }
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredCampaigns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (filter === "SPIN_WHEEL" && c.config.gameType !== "SPIN_WHEEL") return false;
      if (filter === "JELLY_POP" && c.config.gameType !== "JELLY_POP") return false;
      if (filter === "LIVE" && c.availabilityStatus !== "LIVE") return false;
      if (filter === "DRAFT" && c.availabilityStatus !== "DRAFT") return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        c.config.headline.toLowerCase().includes(q)
      );
    });
  }, [campaigns, filter, search]);

  const handleDuplicate = async (c: CampaignSummary) => {
    setError(null);
    const res = await fetch("/api/gamification", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...c.config,
        name: `${c.name} Copy`.slice(0, 100),
        slug: undefined,
        isDraft: true,
        isActive: false,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d.error || "Could not duplicate game.");
      return;
    }
    showNotice(`Duplicated as "${d.name}" (Draft).`);
    await loadAll();
  };

  const handleDelete = async (c: CampaignSummary) => {
    if (!window.confirm(`Delete "${c.name}"? This cannot be undone.`)) return;
    setError(null);
    const res = await fetch(`/api/gamification/${encodeURIComponent(c.id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setError("Could not delete game.");
      return;
    }
    showNotice(`Deleted "${c.name}".`);
    await loadAll();
  };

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
              Gamification Studio
            </h1>
            <p className="text-xs font-medium text-violet-900/70">
              Launch Spin &amp; Win wheels and Jelly Pop games — each with its own dedicated dashboard, rules, branding &amp; WhatsApp automation.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/gamification/rewards"
            className="jelly-pill jelly-pill-sans inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-bold text-[#240B52]"
          >
            <BarChart3 className="h-4 w-4 text-violet-600" />
            All Rewards Rollup
          </Link>
          <Link
            href="/gamification/new"
            className="cielora-gradient-btn jelly-cta-pill inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 font-sans text-xs font-extrabold text-white shadow-lg"
          >
            <Plus className="h-4 w-4" />
            Create Game
          </Link>
        </div>
      </div>

      {/* Global KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Active Games", value: formatNumber(stats.activeWheels), cls: "jelly-card-violet", icon: Sparkles },
          { label: "Total Plays", value: formatNumber(stats.totalSpins), cls: "jelly-card-sky", icon: Users },
          { label: "Rewards Won", value: formatNumber(stats.rewardsWon), cls: "jelly-card-rose", icon: Gift },
          { label: "Redeemed", value: formatNumber(stats.redeemedCount), cls: "jelly-card-mint", icon: TicketCheck },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className={`${kpi.cls} rounded-3xl p-4`}>
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                <span>{kpi.label}</span>
                <Icon className="h-4 w-4 text-violet-700" />
              </div>
              <p className="mt-1 text-2xl font-black text-[#240B52] tabular-nums">{kpi.value}</p>
            </div>
          );
        })}
      </div>

      {error && (
        <div role="alert" className="jelly-card-rose flex items-center gap-2 rounded-2xl px-4 py-3 text-xs font-bold text-rose-800">
          <AlertCircle className="h-4 w-4 text-rose-600" />
          {error}
        </div>
      )}
      {notice && (
        <div className="jelly-card-mint flex items-center gap-2 rounded-2xl px-4 py-3 text-xs font-bold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          {notice}
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["ALL", "All Games"],
              ["SPIN_WHEEL", "Spin & Win"],
              ["JELLY_POP", "Jelly Pop"],
              ["LIVE", "Live"],
              ["DRAFT", "Drafts"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-extrabold transition ${
                filter === key
                  ? "bg-[#240B52] text-white shadow-sm"
                  : "border border-violet-200 bg-white/90 text-violet-900 hover:bg-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search games..."
            className="jelly-input w-56 rounded-full py-2 pr-3 pl-9 text-xs"
          />
        </div>
      </div>

      {/* Games Grid — each card opens its own dedicated dashboard */}
      {loading ? (
        <div className="jelly-surface flex min-h-[240px] items-center justify-center">
          <div className="jelly-pill jelly-pill-sans inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold">
            <RefreshCw className="h-4 w-4 animate-spin text-violet-600" />
            Loading your games...
          </div>
        </div>
      ) : filteredCampaigns.length === 0 ? (
        <div className="jelly-surface flex flex-col items-center justify-center gap-3 p-12 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-pink-500 to-violet-600 text-white shadow-lg">
            <Gift className="h-8 w-8" />
          </span>
          <h2 className="jelly-text-display text-2xl text-[#240B52]">
            {campaigns.length === 0 ? "Create your first game!" : "No games match your filter"}
          </h2>
          <p className="max-w-md text-xs text-slate-600">
            Use the 6-step builder to configure objectives, triggers, wheel prizes, bill rules, WhatsApp templates, and launch with a dedicated dashboard for every game.
          </p>
          <Link
            href="/gamification/new"
            className="cielora-gradient-btn jelly-cta-pill inline-flex items-center gap-2 rounded-full px-6 py-3 font-sans text-sm font-extrabold text-white shadow-lg"
          >
            <Plus className="h-4 w-4" />
            Create Gamification
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredCampaigns.map((c) => {
            const pColor = c.config.primaryColor || "#e43f84";
            const sColor = c.config.secondaryColor || "#ff7f50";
            const objLabel =
              OBJECTIVE_OPTIONS.find((o) => o.id === c.config.objective)?.title || "Repeat Visits";
            const shareUrl = `${origin}/spin/${c.slug}`;
            return (
              <div
                key={c.id}
                className="jelly-surface flex flex-col overflow-hidden transition hover:-translate-y-0.5"
              >
                {/* Themed Card Header */}
                <div
                  className="relative flex items-center justify-between gap-3 p-4 text-white"
                  style={{
                    background: `linear-gradient(135deg, ${pColor} 0%, ${sColor} 100%)`,
                  }}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-white bg-white shadow-sm">
                      {c.config.logoUrl ? (
                        <img src={c.config.logoUrl} alt={c.name} className="h-full w-full object-cover" />
                      ) : (
                        <Gift className="h-6 w-6 text-pink-500" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-extrabold">{c.name}</h3>
                      <p className="truncate text-[10.5px] font-medium text-white/90">
                        {c.config.gameType === "JELLY_POP" ? "Jelly Pop Rush" : "Spin & Win"} · {objLabel}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[9.5px] font-black uppercase ${statusClass(
                      c.availabilityStatus
                    )}`}
                  >
                    {c.availabilityStatus || c.status}
                  </span>
                </div>

                {/* Card Body */}
                <div className="flex flex-1 flex-col justify-between gap-4 p-4">
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-2xl bg-violet-50/80 py-2">
                        <p className="text-[10px] font-bold text-slate-500">Plays</p>
                        <p className="text-base font-black text-[#240B52] tabular-nums">
                          {formatNumber(c.entryCount)}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-pink-50/80 py-2">
                        <p className="text-[10px] font-bold text-slate-500">Won</p>
                        <p className="text-base font-black text-[#240B52] tabular-nums">
                          {formatNumber(c.rewardsWonCount ?? 0)}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-emerald-50/80 py-2">
                        <p className="text-[10px] font-bold text-slate-500">Redeemed</p>
                        <p className="text-base font-black text-emerald-700 tabular-nums">
                          {formatNumber(c.redeemedCount ?? 0)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {(c.config.orderTypes ?? []).map((ot) => (
                        <span
                          key={ot}
                          className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-violet-700 ring-1 ring-violet-200/80"
                        >
                          {ORDER_TYPE_OPTIONS.find((o) => o.id === ot)?.label || ot}
                        </span>
                      ))}
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        {c.config.slices.length} prizes
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-violet-100 pt-3">
                    <Link
                      href={`/gamification/${c.id}`}
                      className="cielora-gradient-btn jelly-cta-pill flex w-full items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-extrabold text-white"
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                      <span>Open Dashboard</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <Link
                        href={`/gamification/${c.id}/edit`}
                        className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-1 text-[10.5px] font-bold text-violet-800 hover:bg-violet-100"
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(shareUrl);
                          setCopiedSlug(c.slug);
                          setTimeout(() => setCopiedSlug(null), 1600);
                          showNotice("Copied share link!");
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[10.5px] font-bold text-slate-700 hover:bg-slate-200"
                      >
                        {copiedSlug === c.slug ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                        Link
                      </button>
                      <button
                        type="button"
                        onClick={() => setQrCampaign(c)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[10.5px] font-bold text-slate-700 hover:bg-slate-200"
                      >
                        <QrCode className="h-3 w-3" />
                        QR
                      </button>
                      <a
                        href={`/spin/${c.slug}?preview=1`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[10.5px] font-bold text-emerald-700 hover:bg-emerald-100"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Preview
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleDuplicate(c)}
                        className="cursor-pointer rounded-full bg-slate-100 px-2.5 py-1 text-[10.5px] font-bold text-slate-700 hover:bg-slate-200"
                      >
                        Copy
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${c.name}`}
                        onClick={() => void handleDelete(c)}
                        className="cursor-pointer rounded-full bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* QR Modal */}
      {qrCampaign && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A0B3E]/50 p-4 backdrop-blur-sm"
          onClick={() => setQrCampaign(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="jelly-surface jelly-modal-sheet w-full max-w-xs space-y-4 p-6 text-center"
          >
            <h3 className="jelly-text-display text-xl text-[#240B52]">{qrCampaign.name}</h3>
            <div className="rounded-2xl bg-white p-3 shadow-inner">
              <QrSvg url={`${origin}/spin/${qrCampaign.slug}`} />
            </div>
            <p className="break-all font-mono text-[10.5px] text-slate-600">
              {origin}/spin/{qrCampaign.slug}
            </p>
            <button
              type="button"
              onClick={() => setQrCampaign(null)}
              className="jelly-pill jelly-pill-sans w-full cursor-pointer rounded-full py-2.5 text-xs font-bold"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
