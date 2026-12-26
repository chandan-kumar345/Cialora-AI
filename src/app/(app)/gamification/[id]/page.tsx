"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Cake,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Gift,
  Heart,
  MessageCircle,
  Pause,
  Pencil,
  Play,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  TicketCheck,
  TrendingUp,
  Undo2,
  Users,
  X,
} from "lucide-react";
import { formatDate, formatNumber } from "@/lib/format";
import {
  BOOSTER_OPTIONS,
  OBJECTIVE_OPTIONS,
  ORDER_TYPE_OPTIONS,
  TRIGGER_OPTIONS,
  formatFamilyDetailsSummary,
  type RewardRedemptionStatus,
  type SpinCampaignConfig,
  type SpinFamilyDetails,
  type UpcomingSpecialDate,
} from "@/lib/gamification-shared";
import { encodeQrMatrix } from "@/lib/qr-encoder";

interface GameEntryRow {
  campaignId: string;
  campaignName: string;
  entryId: string;
  slug: string;
  name: string;
  phone: string;
  email?: string | null;
  birthday: string | null;
  anniversary: string | null;
  familyDetails: SpinFamilyDetails | null;
  rewardSliceId: string;
  rewardLabel: string;
  couponCode: string;
  isNoPrize: boolean;
  sliceColor: string;
  expiresDays: number;
  expiresAt: string | null;
  redemptionStatus: RewardRedemptionStatus;
  redeemed?: boolean;
  redeemedAt?: string | null;
  waStatus: "SENT" | "FAILED" | "NOT_CONFIGURED";
  waProvider: string | null;
  waError: string | null;
  spunAt: string;
  gameScore?: number | null;
  gameMaxCombo?: number | null;
}

interface SliceBreakdownRow {
  id: string;
  label: string;
  color: string;
  isNoPrize: boolean;
  stockLimit: number | null;
  won: number;
  targetPct: number;
  actualPct: number;
}

interface GameDashboardPayload {
  campaign: {
    id: string;
    name: string;
    slug: string;
    status: string;
    availabilityStatus: "LIVE" | "DRAFT" | "PAUSED" | "SCHEDULED" | "ENDED" | "LIMIT_REACHED";
    leadCount: number;
    createdAt: string;
    updatedAt: string;
    config: SpinCampaignConfig;
  };
  entries: GameEntryRow[];
  sliceBreakdown: SliceBreakdownRow[];
  upcomingDates: UpcomingSpecialDate[];
  stats: {
    totalPlays: number;
    uniqueCustomers: number;
    rewardsWon: number;
    redeemedCount: number;
    redemptionRate: number;
    activeCoupons: number;
    expiredCoupons: number;
    waSent: number;
    waFailed: number;
  };
}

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
  const quiet = 3;
  const size = matrix.length + quiet * 2;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto h-56 w-56" shapeRendering="crispEdges">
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

function statusPillClass(status: string): string {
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

export default function GamificationDetailDashboardPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;

  const [data, setData] = useState<GameDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [origin, setOrigin] = useState("https://cielora-ai.vercel.app");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | RewardRedemptionStatus>("ALL");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [busyEntryId, setBusyEntryId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") setOrigin(window.location.origin);
  }, []);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? null : c)), 4000);
  }, []);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/gamification/${encodeURIComponent(id)}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.campaign) {
        setError(json.error || "Could not load this game dashboard.");
        return;
      }
      setData(json as GameDashboardPayload);
      setError(null);
    } catch {
      setError("Network error while loading dashboard.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredEntries = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.entries.filter((e) => {
      if (statusFilter !== "ALL" && e.redemptionStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        e.name.toLowerCase().includes(q) ||
        e.phone.toLowerCase().includes(q) ||
        e.couponCode.toLowerCase().includes(q) ||
        e.rewardLabel.toLowerCase().includes(q)
      );
    });
  }, [data, search, statusFilter]);

  const handleToggleLive = async () => {
    if (!data) return;
    setTogglingStatus(true);
    setError(null);
    try {
      const makeLive = data.campaign.availabilityStatus !== "LIVE";
      const res = await fetch("/api/gamification", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: data.campaign.id,
          isDraft: false,
          isActive: makeLive,
        }),
      });
      if (!res.ok) {
        setError("Could not update game status.");
        return;
      }
      showNotice(makeLive ? "Game is now LIVE!" : "Game paused.");
      await load();
    } finally {
      setTogglingStatus(false);
    }
  };

  const handleToggleRedeemed = async (entry: GameEntryRow) => {
    if (!data) return;
    setBusyEntryId(entry.entryId);
    setError(null);
    try {
      const next = !entry.redeemed;
      const res = await fetch(`/api/gamification/${data.campaign.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryId: entry.entryId, redeemed: next }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.error || "Could not update redemption status.");
        return;
      }
      showNotice(next ? `Marked ${entry.couponCode} redeemed!` : "Reverted coupon to active.");
      await load();
    } finally {
      setBusyEntryId(null);
    }
  };

  const handleResendWa = async (entry: GameEntryRow) => {
    if (!data) return;
    setBusyEntryId(entry.entryId);
    setError(null);
    try {
      const res = await fetch(`/api/gamification/${data.campaign.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryId: entry.entryId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        setError(json?.waResult?.error || json.error || "WhatsApp resend failed.");
        return;
      }
      showNotice(`Resent WhatsApp reward to ${entry.phone}.`);
      await load();
    } finally {
      setBusyEntryId(null);
    }
  };

  const exportCsv = () => {
    if (!data) return;
    const header = [
      "Name",
      "Phone",
      "Email",
      "Birthday",
      "Anniversary",
      "Family Details",
      "Reward",
      "Coupon",
      "Redemption Status",
      "WhatsApp Status",
      "Played At",
    ];
    const rows = filteredEntries.map((e) => [
      sanitizeCsvCell(e.name),
      sanitizeCsvCell(e.phone),
      sanitizeCsvCell(e.email ?? ""),
      sanitizeCsvCell(e.birthday ?? ""),
      sanitizeCsvCell(e.anniversary ?? ""),
      sanitizeCsvCell(formatFamilyDetailsSummary(e.familyDetails)),
      sanitizeCsvCell(e.rewardLabel),
      sanitizeCsvCell(e.couponCode),
      sanitizeCsvCell(e.redemptionStatus),
      sanitizeCsvCell(e.waStatus),
      sanitizeCsvCell(e.spunAt),
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${data.campaign.slug}-dashboard.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !data) {
    return (
      <div className="jelly-studio-canvas flex min-h-[320px] items-center justify-center">
        <div className="jelly-pill jelly-pill-sans inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold text-[#240B52]">
          <RefreshCw className="h-4 w-4 animate-spin text-violet-600" />
          Loading dedicated dashboard...
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="jelly-studio-canvas space-y-4">
        <div className="jelly-card-rose flex items-center gap-2 rounded-2xl p-4 text-xs font-bold text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error || "Gamification campaign not found."}
        </div>
        <Link
          href="/gamification"
          className="jelly-pill jelly-pill-sans inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to All Games
        </Link>
      </div>
    );
  }

  const { campaign, stats, sliceBreakdown, upcomingDates } = data;
  const cfg = campaign.config;
  const shareUrl = `${origin}/spin/${cfg.slug}`;
  const heroPrimary = cfg.primaryColor || "#e43f84";
  const heroSecondary = cfg.secondaryColor || "#ff7f50";
  const objectiveLabel =
    OBJECTIVE_OPTIONS.find((o) => o.id === cfg.objective)?.title || "Drive Repeat Visits";
  const triggerLabel =
    TRIGGER_OPTIONS.find((t) => t.id === cfg.triggerMode)?.title || "After Bill";
  const boosterLabel =
    BOOSTER_OPTIONS.find((b) => b.id === cfg.boosterRule)?.title || "Always On";
  const orderTypesLabel = (cfg.orderTypes ?? ["DELIVERY", "TAKE_AWAY", "DINE_IN"])
    .map((id) => ORDER_TYPE_OPTIONS.find((o) => o.id === id)?.label || id)
    .join(", ");

  return (
    <div className="jelly-studio-canvas space-y-5">
      {/* Themed Dedicated Hero Header */}
      <div
        className="relative overflow-hidden rounded-[32px] border-[3px] border-white p-5 text-white shadow-[0_24px_50px_-20px_rgba(36,11,82,0.38)] sm:p-6"
        style={{
          background: `radial-gradient(ellipse 70% 45% at 15% 0%, rgba(255,255,255,0.42) 0%, transparent 65%), linear-gradient(135deg, ${heroPrimary} 0%, ${heroPrimary} 30%, ${heroSecondary} 100%)`,
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-[3px] border-white bg-white/95 text-[#240B52] shadow-lg">
              {cfg.logoUrl ? (
                <img src={cfg.logoUrl} alt={campaign.name} className="h-full w-full object-cover" />
              ) : (
                <Gift className="h-8 w-8 text-pink-500" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/gamification"
                  className="inline-flex items-center gap-1 rounded-full bg-white/25 px-2.5 py-0.5 text-[10.5px] font-bold text-white backdrop-blur-sm hover:bg-white/35"
                >
                  <ArrowLeft className="h-3 w-3" />
                  All Games
                </Link>
                <span className="rounded-full bg-white/25 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider">
                  {cfg.gameType === "JELLY_POP" ? "Jelly Pop Rush" : "Spin & Win"}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${statusPillClass(
                    campaign.availabilityStatus
                  )}`}
                >
                  {campaign.availabilityStatus}
                </span>
              </div>
              <h1 className="jelly-text-display mt-1.5 text-[26px] leading-tight text-white sm:text-[30px]">
                {campaign.name}
              </h1>
              <p className="text-xs font-medium text-white/90">
                {objectiveLabel} · {triggerLabel} + {boosterLabel} · /spin/{cfg.slug}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={togglingStatus}
              onClick={() => void handleToggleLive()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-extrabold text-[#240B52] shadow-md hover:bg-white/95 disabled:opacity-60"
            >
              {campaign.availabilityStatus === "LIVE" ? (
                <>
                  <Pause className="h-3.5 w-3.5 text-amber-600" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 text-emerald-600" />
                  Go Live
                </>
              )}
            </button>
            <Link
              href={`/gamification/${campaign.id}/edit`}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/25 px-4 py-2 text-xs font-extrabold text-white ring-1 ring-white/40 backdrop-blur-sm hover:bg-white/35"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit Wizard
            </Link>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(shareUrl);
                setCopiedUrl(true);
                setTimeout(() => setCopiedUrl(false), 1800);
                showNotice("Share link copied!");
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/25 px-3.5 py-2 text-xs font-bold text-white ring-1 ring-white/40 backdrop-blur-sm hover:bg-white/35"
            >
              {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedUrl ? "Copied" : "Copy Link"}
            </button>
            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/25 px-3.5 py-2 text-xs font-bold text-white ring-1 ring-white/40 backdrop-blur-sm hover:bg-white/35"
            >
              <QrCode className="h-3.5 w-3.5" />
              QR
            </button>
            <a
              href={shareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#240B52]/80 px-4 py-2 text-xs font-extrabold text-white hover:bg-[#240B52]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open Game
            </a>
          </div>
        </div>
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

      {/* Scoped KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "Total Plays", value: formatNumber(stats.totalPlays), cls: "jelly-card-violet", icon: Sparkles },
          { label: "Unique Players", value: formatNumber(stats.uniqueCustomers), cls: "jelly-card-sky", icon: Users },
          { label: "Rewards Won", value: formatNumber(stats.rewardsWon), cls: "jelly-card-rose", icon: Gift },
          { label: "Redeemed", value: formatNumber(stats.redeemedCount), cls: "jelly-card-mint", icon: TicketCheck },
          { label: "Redemption Rate", value: `${stats.redemptionRate}%`, cls: "jelly-card-amber", icon: TrendingUp },
          { label: "WA Delivered", value: formatNumber(stats.waSent), cls: "jelly-card-mint", icon: MessageCircle },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className={`${kpi.cls} rounded-3xl p-4`}>
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                <span>{kpi.label}</span>
                <Icon className="h-4 w-4 text-violet-700" />
              </div>
              <p className="mt-1.5 text-2xl font-black text-[#240B52] tabular-nums">{kpi.value}</p>
            </div>
          );
        })}
      </div>

      {/* Breakdown + Config Snapshot + Upcoming Dates */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Slice / Reward Breakdown */}
        <section className="jelly-surface space-y-4 p-5 lg:col-span-6">
          <div className="flex items-center justify-between">
            <h2 className="jelly-text-display text-[19px] text-[#240B52]">
              Reward Distribution
            </h2>
            <span className="text-[11px] font-bold text-slate-500">
              {sliceBreakdown.length} segments
            </span>
          </div>
          <div className="space-y-3">
            {sliceBreakdown.map((s) => (
              <div key={s.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 font-extrabold text-[#240B52]">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: s.color }}
                    />
                    {s.label}
                    {s.isNoPrize && (
                      <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[9px] text-slate-600">
                        No Win
                      </span>
                    )}
                  </span>
                  <span className="font-bold text-slate-600 tabular-nums">
                    {s.won} wins ({s.actualPct}% actual · {s.targetPct}% target)
                    {s.stockLimit ? ` · ${s.won}/${s.stockLimit} stock` : ""}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-violet-100">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.max(s.won > 0 ? 4 : 0, s.actualPct)}%`,
                      backgroundColor: s.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Rules & Config Snapshot */}
        <section className="jelly-surface space-y-3 p-5 lg:col-span-3">
          <h2 className="jelly-text-display text-[19px] text-[#240B52]">Game Rules</h2>
          <div className="divide-y divide-violet-100 text-xs">
            <div className="flex justify-between py-2">
              <span className="text-slate-500">Order Types</span>
              <span className="text-right font-bold text-[#240B52]">{orderTypesLabel}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-slate-500">Redeem Mode</span>
              <span className="font-bold text-[#240B52]">
                {cfg.redeemMode === "SAME_VISIT" ? "Same Visit" : "Next Visit"}
              </span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-slate-500">Bill Tiers</span>
              <span className="font-bold text-[#240B52]">
                {(cfg.billRules ?? []).length} tiers
              </span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-slate-500">Bonus Spins</span>
              <span className="font-bold text-[#240B52]">
                {(cfg.bonusSpins ?? []).filter((b) => b.enabled).length} active
              </span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-slate-500">Expiry</span>
              <span className="font-bold text-[#240B52]">
                {cfg.expiresDays} {(cfg.expiryUnit || "DAYS").toLowerCase()}
              </span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-slate-500">Cooldown</span>
              <span className="font-bold text-[#240B52]">
                {cfg.oneTimePerPhone ? "1x Lifetime" : `${cfg.cooldownHours}h`}
              </span>
            </div>
          </div>
        </section>

        {/* Upcoming Special Dates from THIS Game */}
        <section className="jelly-surface space-y-3 p-5 lg:col-span-3">
          <h2 className="jelly-text-display text-[19px] text-[#240B52]">
            Upcoming Occasions
          </h2>
          {upcomingDates.length === 0 ? (
            <p className="rounded-2xl bg-violet-50/70 p-4 text-center text-[11.5px] text-slate-500">
              No birthdays or anniversaries in the next 30 days for this game yet.
            </p>
          ) : (
            <div className="max-h-56 space-y-2 overflow-y-auto">
              {upcomingDates.slice(0, 8).map((d) => (
                <div
                  key={`${d.entryId}-${d.kind}`}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-violet-100 bg-white px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {d.kind === "BIRTHDAY" ? (
                      <Cake className="h-4 w-4 shrink-0 text-pink-500" />
                    ) : (
                      <Heart className="h-4 w-4 shrink-0 text-rose-500" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-bold text-[#240B52]">{d.name}</p>
                      <p className="truncate text-[10px] text-slate-500">{d.phone}</p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-800">
                    {d.daysAway === 0 ? "Today!" : `${d.daysAway}d`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Scoped Player Entries & Coupon Redemption Table */}
      <section className="jelly-surface space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="jelly-text-display text-[20px] text-[#240B52]">
              Player Entries &amp; Redemptions
            </h2>
            <p className="text-[11.5px] text-slate-500">
              Showing leads and coupons strictly from <strong>{campaign.name}</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, phone, coupon..."
                className="jelly-input w-56 rounded-full py-2 pr-3 pl-9 text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "ALL" | RewardRedemptionStatus)}
              className="jelly-input rounded-full px-3.5 py-2 text-xs"
            >
              <option value="ALL">All Status</option>
              <option value="ACTIVE">Unredeemed</option>
              <option value="REDEEMED">Redeemed</option>
              <option value="EXPIRED">Expired</option>
              <option value="NO_PRIZE">No Prize</option>
            </select>
            <button
              type="button"
              onClick={exportCsv}
              className="jelly-pill jelly-pill-sans inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold"
            >
              <Download className="h-3.5 w-3.5 text-violet-600" />
              Export CSV
            </button>
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-violet-200 bg-violet-50/40 p-10 text-center text-xs font-semibold text-slate-500">
            No plays yet matching your filters. Share <span className="font-mono font-bold text-violet-700">/spin/{cfg.slug}</span> to start collecting leads!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead>
                <tr className="border-b border-violet-100 text-[10.5px] font-extrabold uppercase tracking-wider text-violet-800/70">
                  <th className="py-2.5 pr-3">Customer</th>
                  <th className="py-2.5 pr-3">Reward &amp; Coupon</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 pr-3">WhatsApp</th>
                  <th className="py-2.5 pr-3">Played At</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-violet-50">
                {filteredEntries.map((e) => (
                  <tr key={e.entryId} className="hover:bg-violet-50/40">
                    <td className="py-3 pr-3">
                      <p className="font-extrabold text-[#240B52]">{e.name}</p>
                      <p className="text-[10.5px] text-slate-500">{e.phone}</p>
                      {(e.birthday || e.anniversary) && (
                        <p className="mt-0.5 text-[10px] text-pink-600">
                          {e.birthday ? `🎂 ${e.birthday}` : ""}
                          {e.birthday && e.anniversary ? " · " : ""}
                          {e.anniversary ? `❤ ${e.anniversary}` : ""}
                        </p>
                      )}
                    </td>
                    <td className="py-3 pr-3">
                      <span className="inline-flex items-center gap-1.5 font-extrabold text-[#240B52]">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: e.sliceColor }}
                        />
                        {e.rewardLabel}
                      </span>
                      <p className="font-mono text-[10.5px] font-bold text-violet-700">
                        {e.couponCode}
                      </p>
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                          e.redemptionStatus === "REDEEMED"
                            ? "bg-emerald-100 text-emerald-800"
                            : e.redemptionStatus === "ACTIVE"
                              ? "bg-violet-100 text-violet-800"
                              : e.redemptionStatus === "EXPIRED"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {e.redemptionStatus === "ACTIVE" ? "Unredeemed" : e.redemptionStatus}
                      </span>
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          e.waStatus === "SENT"
                            ? "bg-emerald-100 text-emerald-800"
                            : e.waStatus === "FAILED"
                              ? "bg-rose-100 text-rose-700"
                              : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {e.waStatus}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-[11px] text-slate-600">
                      {formatDate(e.spunAt)}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {!e.isNoPrize && (
                          <button
                            type="button"
                            disabled={busyEntryId === e.entryId}
                            onClick={() => void handleToggleRedeemed(e)}
                            className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[10.5px] font-bold disabled:opacity-50 ${
                              e.redeemed
                                ? "bg-slate-100 text-slate-700 hover:bg-slate-200"
                                : "bg-emerald-500 text-white hover:bg-emerald-600"
                            }`}
                          >
                            {e.redeemed ? (
                              <>
                                <Undo2 className="h-3 w-3" />
                                Undo
                              </>
                            ) : (
                              <>
                                <BadgeCheck className="h-3 w-3" />
                                Redeem
                              </>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyEntryId === e.entryId}
                          onClick={() => void handleResendWa(e)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-violet-200 bg-white px-2.5 py-1 text-[10.5px] font-bold text-violet-700 hover:bg-violet-50 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Resend
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* QR Code Modal */}
      {showQrModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A0B3E]/50 p-4 backdrop-blur-sm"
          onClick={() => setShowQrModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="jelly-surface jelly-modal-sheet w-full max-w-xs space-y-4 p-6 text-center"
          >
            <h3 className="jelly-text-display text-xl text-[#240B52]">{campaign.name}</h3>
            <div className="rounded-2xl bg-white p-3 shadow-inner">
              <QrSvg url={shareUrl} />
            </div>
            <p className="break-all font-mono text-[10.5px] text-slate-600">{shareUrl}</p>
            <button
              type="button"
              onClick={() => setShowQrModal(false)}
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
