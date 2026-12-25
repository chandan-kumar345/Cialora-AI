"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Cake,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Gift,
  Heart,
  Mail,
  MessageCircle,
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
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatDate, formatNumber } from "@/lib/format";
import {
  formatFamilyDetailsSummary,
  getUpcomingSpecialDates,
  type RewardRedemptionStatus,
} from "@/lib/gamification-shared";

interface RewardEntryRow {
  campaignId: string;
  campaignName: string;
  entryId: string;
  slug: string;
  name: string;
  phone: string;
  email?: string | null;
  birthday: string | null;
  anniversary: string | null;
  familyDetails: {
    spouseName?: string | null;
    kidsCount?: number | null;
    note?: string | null;
  } | null;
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
  redeemedNote?: string | null;
  redeemedBy?: string | null;
  waStatus: "SENT" | "FAILED" | "NOT_CONFIGURED";
  waProvider: string | null;
  waMessageId?: string | null;
  waError: string | null;
  spunAt: string;
  gameType?: "SPIN_WHEEL" | "JELLY_POP";
  gameScore?: number | null;
  gameMaxCombo?: number | null;
}

interface WheelSummaryRow {
  id: string;
  name: string;
  slug: string;
  availabilityStatus?: string;
  entryCount: number;
  redeemedCount?: number;
  waSentCount: number;
  waFailedCount: number;
}

function sanitizeCsvCell(val: string | number | null | undefined): string {
  const s = String(val ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
}

function statusBadgeClass(status: RewardRedemptionStatus): string {
  switch (status) {
    case "REDEEMED":
      return "bg-emerald-100 text-emerald-800 ring-1 ring-emerald-200";
    case "ACTIVE":
      return "bg-violet-100 text-violet-800 ring-1 ring-violet-200";
    case "EXPIRED":
      return "bg-amber-100 text-amber-800 ring-1 ring-amber-200";
    case "NO_PRIZE":
    default:
      return "bg-slate-200 text-slate-600";
  }
}

function statusLabel(status: RewardRedemptionStatus): string {
  switch (status) {
    case "REDEEMED":
      return "Redeemed";
    case "ACTIVE":
      return "Unredeemed";
    case "EXPIRED":
      return "Expired";
    case "NO_PRIZE":
    default:
      return "No Prize";
  }
}

function buildWaMeHref(phone: string, text?: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7) return null;
  return text
    ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
    : `https://wa.me/${digits}`;
}

export default function RewardsDashboardPage() {
  const { user } = useWorkspace();
  const [campaigns, setCampaigns] = useState<WheelSummaryRow[]>([]);
  const [entries, setEntries] = useState<RewardEntryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState("");
  const [wheelFilter, setWheelFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | RewardRedemptionStatus>("ALL");
  const [waFilter, setWaFilter] = useState<"ALL" | "SENT" | "FAILED" | "NOT_CONFIGURED">("ALL");
  const [profileFilter, setProfileFilter] = useState<
    "ALL" | "BIRTHDAY" | "ANNIVERSARY" | "FAMILY" | "EMAIL"
  >("ALL");
  const [dateRange, setDateRange] = useState<"ALL" | "TODAY" | "7D" | "30D">("ALL");
  const [sortBy, setSortBy] = useState<"NEWEST" | "OLDEST" | "NAME" | "REWARD">("NEWEST");

  const [selectedEntry, setSelectedEntry] = useState<RewardEntryRow | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? null : c)), 4500);
  }, []);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setError(null);
    try {
      const res = await fetch("/api/gamification", { cache: "no-store" });
      if (!res.ok) {
        setError("Could not load Spin & Win rewards.");
        return;
      }
      const data = await res.json();
      const loadedCampaigns = (data.campaigns ?? []) as WheelSummaryRow[];
      const loadedEntries = (data.entries ?? []) as RewardEntryRow[];
      setCampaigns(loadedCampaigns);
      setEntries(loadedEntries);
      setSelectedEntry((prev) =>
        prev ? (loadedEntries.find((e) => e.entryId === prev.entryId) ?? null) : null
      );
    } catch {
      setError("Network error while loading rewards.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    setNoteDraft(selectedEntry?.redeemedNote || "");
  }, [selectedEntry?.entryId, selectedEntry?.redeemedNote]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const list = entries.filter((e) => {
      if (wheelFilter !== "ALL" && e.campaignId !== wheelFilter) return false;
      if (statusFilter !== "ALL" && e.redemptionStatus !== statusFilter) return false;
      if (waFilter !== "ALL" && e.waStatus !== waFilter) return false;

      if (profileFilter === "BIRTHDAY" && !e.birthday) return false;
      if (profileFilter === "ANNIVERSARY" && !e.anniversary) return false;
      if (
        profileFilter === "FAMILY" &&
        !formatFamilyDetailsSummary(e.familyDetails)
      ) {
        return false;
      }
      if (profileFilter === "EMAIL" && !e.email) return false;

      if (dateRange !== "ALL") {
        const ms = Date.parse(e.spunAt);
        if (!Number.isFinite(ms)) return false;
        if (dateRange === "TODAY" && ms < startOfToday.getTime()) return false;
        if (dateRange === "7D" && now - ms > 7 * 86_400_000) return false;
        if (dateRange === "30D" && now - ms > 30 * 86_400_000) return false;
      }

      if (q) {
        const hay = [
          e.name,
          e.phone,
          e.email ?? "",
          e.couponCode,
          e.rewardLabel,
          e.campaignName,
          e.redeemedNote ?? "",
          e.familyDetails?.spouseName ?? "",
          e.familyDetails?.note ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "OLDEST") return Date.parse(a.spunAt) - Date.parse(b.spunAt);
      if (sortBy === "NAME") return a.name.localeCompare(b.name);
      if (sortBy === "REWARD") return a.rewardLabel.localeCompare(b.rewardLabel);
      return Date.parse(b.spunAt) - Date.parse(a.spunAt);
    });
  }, [entries, search, wheelFilter, statusFilter, waFilter, profileFilter, dateRange, sortBy]);

  // Fast exact coupon lookup match for counter/cashier verification
  const exactCouponMatch = useMemo(() => {
    const q = search.trim().toUpperCase();
    if (q.length < 4) return null;
    return entries.find((e) => e.couponCode.toUpperCase() === q && !e.isNoPrize) ?? null;
  }, [entries, search]);

  const kpis = useMemo(() => {
    const total = filteredEntries.length;
    const won = filteredEntries.filter((e) => !e.isNoPrize).length;
    const redeemed = filteredEntries.filter((e) => e.redemptionStatus === "REDEEMED").length;
    const active = filteredEntries.filter((e) => e.redemptionStatus === "ACTIVE").length;
    const expired = filteredEntries.filter((e) => e.redemptionStatus === "EXPIRED").length;
    const waSent = filteredEntries.filter((e) => e.waStatus === "SENT").length;
    const waFailed = filteredEntries.filter((e) => e.waStatus === "FAILED").length;
    const profiles = filteredEntries.filter(
      (e) =>
        Boolean(e.birthday) ||
        Boolean(e.anniversary) ||
        Boolean(formatFamilyDetailsSummary(e.familyDetails))
    ).length;

    return {
      total,
      won,
      winRate: total > 0 ? Math.round((won / total) * 100) : 0,
      redeemed,
      redeemRate: won > 0 ? Math.round((redeemed / won) * 100) : 0,
      active,
      expired,
      waSent,
      waFailed,
      profiles,
    };
  }, [filteredEntries]);

  const rewardBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { label: string; color: string; count: number; redeemed: number }
    >();
    for (const e of filteredEntries) {
      if (e.isNoPrize) continue;
      const cur = map.get(e.rewardLabel) ?? {
        label: e.rewardLabel,
        color: e.sliceColor || "#7C3AED",
        count: 0,
        redeemed: 0,
      };
      cur.count += 1;
      if (e.redeemed) cur.redeemed += 1;
      map.set(e.rewardLabel, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [filteredEntries]);

  const trend14Days = useMemo(() => {
    const days: Array<{ key: string; label: string; spins: number; wins: number }> = [];
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86_400_000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const label = d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
      days.push({ key, label, spins: 0, wins: 0 });
    }
    const bucket = new Map(days.map((d) => [d.key, d]));
    for (const e of filteredEntries) {
      const d = new Date(e.spunAt);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const row = bucket.get(key);
      if (row) {
        row.spins += 1;
        if (!e.isNoPrize) row.wins += 1;
      }
    }
    const maxVal = Math.max(1, ...days.map((d) => d.spins));
    return { days, maxVal };
  }, [filteredEntries]);

  const upcomingDates = useMemo(
    () => getUpcomingSpecialDates(entries, 30),
    [entries]
  );

  const customerHistory = useMemo(() => {
    if (!selectedEntry) return [];
    const digits = selectedEntry.phone.replace(/\D/g, "");
    return entries.filter((e) => e.phone.replace(/\D/g, "") === digits);
  }, [entries, selectedEntry]);

  const handleToggleRedeem = async (
    entry: RewardEntryRow,
    redeemed: boolean,
    note?: string | null
  ) => {
    setBusyId(entry.entryId);
    setError(null);
    try {
      const res = await fetch(`/api/gamification/${entry.campaignId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entryId: entry.entryId,
          redeemed,
          ...(note !== undefined ? { note } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not update redemption status.");
        return;
      }
      showNotice(
        redeemed
          ? `Marked ${entry.couponCode} (${entry.name}) as Redeemed!`
          : `Reverted ${entry.couponCode} back to Unredeemed.`
      );
      await loadData();
    } finally {
      setBusyId(null);
    }
  };

  const handleResendWa = async (entry: RewardEntryRow) => {
    setResendingId(entry.entryId);
    setError(null);
    try {
      const res = await fetch(`/api/gamification/${entry.campaignId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryId: entry.entryId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data?.waResult?.error || data.error || "WhatsApp resend failed.");
        return;
      }
      showNotice(`WhatsApp reward resent to ${entry.phone}!`);
      await loadData();
    } finally {
      setResendingId(null);
    }
  };

  const copyText = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const exportCsv = () => {
    const header = [
      "Customer Name",
      "Phone",
      "Email",
      "Wheel",
      "Reward",
      "Coupon Code",
      "Reward Status",
      "Valid Until",
      "Redeemed At",
      "Redeemed By",
      "Redemption Note",
      "WhatsApp Status",
      "WhatsApp Provider",
      "WhatsApp Error",
      "Birthday",
      "Anniversary",
      "Spouse",
      "Kids",
      "Family Note",
      "Spun At",
    ];
    const rows = filteredEntries.map((e) => [
      sanitizeCsvCell(e.name),
      sanitizeCsvCell(e.phone),
      sanitizeCsvCell(e.email ?? ""),
      sanitizeCsvCell(e.campaignName),
      sanitizeCsvCell(e.rewardLabel),
      sanitizeCsvCell(e.couponCode),
      sanitizeCsvCell(statusLabel(e.redemptionStatus)),
      sanitizeCsvCell(e.expiresAt ?? ""),
      sanitizeCsvCell(e.redeemedAt ?? ""),
      sanitizeCsvCell(e.redeemedBy ?? ""),
      sanitizeCsvCell(e.redeemedNote ?? ""),
      sanitizeCsvCell(e.waStatus),
      sanitizeCsvCell(e.waProvider ?? ""),
      sanitizeCsvCell(e.waError ?? ""),
      sanitizeCsvCell(e.birthday ?? ""),
      sanitizeCsvCell(e.anniversary ?? ""),
      sanitizeCsvCell(e.familyDetails?.spouseName ?? ""),
      sanitizeCsvCell(e.familyDetails?.kidsCount ?? ""),
      sanitizeCsvCell(e.familyDetails?.note ?? ""),
      sanitizeCsvCell(e.spunAt),
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "spin-win-rewards-report.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasFilters =
    search.trim() !== "" ||
    wheelFilter !== "ALL" ||
    statusFilter !== "ALL" ||
    waFilter !== "ALL" ||
    profileFilter !== "ALL" ||
    dateRange !== "ALL";

  const clearFilters = () => {
    setSearch("");
    setWheelFilter("ALL");
    setStatusFilter("ALL");
    setWaFilter("ALL");
    setProfileFilter("ALL");
    setDateRange("ALL");
  };

  return (
    <div className="jelly-studio-canvas space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#7C3AED] via-[#EC4899] to-[#10B981] text-white shadow-[0_10px_24px_-6px_rgba(124,58,237,0.45)]">
            <TicketCheck className="h-6 w-6" strokeWidth={2.2} />
          </span>
          <div>
            <h1 className="jelly-text-display text-[26px] leading-tight text-[#240B52]">
              Rewards Dashboard
            </h1>
            <p className="text-xs font-medium text-violet-900/70">
              See which customer won each reward, verify &amp; redeem coupons, resend WhatsApp messages, and track birthdays &amp; anniversaries.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/gamification"
            className="jelly-pill inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Spin &amp; Win Studio</span>
          </Link>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadData(true)}
            className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            disabled={filteredEntries.length === 0}
            onClick={exportCsv}
            className="cielora-gradient-btn jelly-cta-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white shadow-md disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <div className="jelly-card-violet rounded-[24px] p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-violet-700">Total Spins</p>
          <p className="jelly-text-display mt-1 text-2xl text-[#240B52] tabular-nums">
            {formatNumber(kpis.total, user.locale)}
          </p>
          <p className="mt-0.5 text-[10px] font-semibold text-violet-800/70">
            {campaigns.length} {campaigns.length === 1 ? "wheel" : "wheels"}
          </p>
        </div>
        <div className="jelly-card-rose rounded-[24px] p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-rose-700">Rewards Won</p>
          <p className="jelly-text-display mt-1 text-2xl text-rose-950 tabular-nums">
            {formatNumber(kpis.won, user.locale)}
          </p>
          <p className="mt-0.5 text-[10px] font-semibold text-rose-800/75">
            {kpis.winRate}% win rate
          </p>
        </div>
        <div className="jelly-card-mint rounded-[24px] p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Redeemed</p>
          <p className="jelly-text-display mt-1 text-2xl text-emerald-950 tabular-nums">
            {formatNumber(kpis.redeemed, user.locale)}
          </p>
          <p className="mt-0.5 text-[10px] font-semibold text-emerald-800/80">
            {kpis.redeemRate}% of winners
          </p>
        </div>
        <div className="jelly-card-amber rounded-[24px] p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Unredeemed</p>
          <p className="jelly-text-display mt-1 text-2xl text-amber-950 tabular-nums">
            {formatNumber(kpis.active, user.locale)}
          </p>
          <p className="mt-0.5 text-[10px] font-semibold text-amber-900/75">
            {kpis.expired} expired
          </p>
        </div>
        <div className="jelly-card-sky rounded-[24px] p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-sky-700">WA Delivered</p>
          <p className="jelly-text-display mt-1 text-2xl text-sky-950 tabular-nums">
            {formatNumber(kpis.waSent, user.locale)}
          </p>
          <p className="mt-0.5 text-[10px] font-semibold text-rose-600">
            {kpis.waFailed > 0 ? `${kpis.waFailed} failed` : "0 failed"}
          </p>
        </div>
        <div className="jelly-card-violet rounded-[24px] p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-pink-700">Rich Profiles</p>
          <p className="jelly-text-display mt-1 text-2xl text-[#240B52] tabular-nums">
            {formatNumber(kpis.profiles, user.locale)}
          </p>
          <p className="mt-0.5 text-[10px] font-semibold text-pink-800/75">
            {upcomingDates.length} dates soon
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
        <div
          role="alert"
          className="jelly-card-rose flex items-start gap-2 rounded-2xl px-4 py-3 text-xs font-semibold text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="jelly-surface p-12 text-center text-xs text-slate-500">
          Loading rewards dashboard...
        </div>
      ) : (
        <>
          {/* Analytics Row */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            {/* Reward Breakdown */}
            <div className="jelly-surface space-y-3 p-5 xl:col-span-5">
              <div className="flex items-center justify-between">
                <h2 className="jelly-text-display flex items-center gap-1.5 text-[17px] text-[#240B52]">
                  <Gift className="h-4 w-4 text-pink-500" />
                  Rewards Breakdown
                </h2>
                <span className="text-[10.5px] font-bold text-slate-500">
                  {kpis.won} prizes won
                </span>
              </div>
              {rewardBreakdown.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  No rewards won in this filter yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {rewardBreakdown.slice(0, 7).map((r) => {
                    const share = kpis.won > 0 ? r.count / kpis.won : 0;
                    return (
                      <div key={r.label} className="space-y-1 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5 font-bold text-[#240B52]">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: r.color }}
                            />
                            <span className="truncate">{r.label}</span>
                          </span>
                          <span className="shrink-0 font-semibold text-slate-600 tabular-nums">
                            {r.count} won ·{" "}
                            <span className="text-emerald-700">{r.redeemed} redeemed</span>
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-violet-100/80">
                          <div
                            className="h-full origin-left rounded-full transition-transform duration-300"
                            style={{
                              backgroundColor: r.color,
                              transform: `scaleX(${Math.max(0.04, share)})`,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 14-Day Spin & Win Trend */}
            <div className="jelly-surface flex flex-col justify-between space-y-3 p-5 xl:col-span-4">
              <div className="flex items-center justify-between">
                <h2 className="jelly-text-display flex items-center gap-1.5 text-[17px] text-[#240B52]">
                  <TrendingUp className="h-4 w-4 text-violet-600" />
                  Last 14 Days
                </h2>
                <div className="flex items-center gap-2 text-[9.5px] font-bold text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-violet-300" /> Spins
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-pink-500" /> Wins
                  </span>
                </div>
              </div>
              <div className="flex h-36 items-end justify-between gap-1 pt-2">
                {trend14Days.days.map((d) => {
                  const spinScale = d.spins > 0 ? Math.max(0.08, d.spins / trend14Days.maxVal) : 0.03;
                  const winScale = d.wins > 0 ? Math.max(0.08, d.wins / trend14Days.maxVal) : 0;
                  return (
                    <div
                      key={d.key}
                      title={`${d.label}: ${d.spins} spins, ${d.wins} wins`}
                      className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                    >
                      <div className="relative flex h-full w-full items-end justify-center">
                        <div
                          className="w-full origin-bottom rounded-t-md bg-violet-200 transition-transform duration-300"
                          style={{ height: "100%", transform: `scaleY(${spinScale})` }}
                        />
                        {winScale > 0 && (
                          <div
                            className="absolute bottom-0 w-2/3 origin-bottom rounded-t-md bg-gradient-to-t from-pink-500 to-violet-500 transition-transform duration-300"
                            style={{ height: "100%", transform: `scaleY(${winScale})` }}
                          />
                        )}
                      </div>
                      <span className="text-[8.5px] font-semibold text-slate-400">
                        {d.label.split(" ")[0]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Upcoming Birthdays & Anniversaries */}
            <div className="jelly-surface space-y-3 p-5 xl:col-span-3">
              <div className="flex items-center justify-between">
                <h2 className="jelly-text-display flex items-center gap-1.5 text-[16px] text-[#240B52]">
                  <CalendarDays className="h-4 w-4 text-pink-500" />
                  Upcoming Dates
                </h2>
                <span className="text-[10px] font-bold text-slate-500">30 days</span>
              </div>
              {upcomingDates.length === 0 ? (
                <p className="py-6 text-center text-[11px] text-slate-500">
                  No customer birthdays or anniversaries in the next 30 days.
                </p>
              ) : (
                <div className="max-h-40 space-y-2 overflow-y-auto pr-1">
                  {upcomingDates.slice(0, 8).map((u) => {
                    const wishText =
                      u.kind === "BIRTHDAY"
                        ? `Happy Birthday ${u.name.split(/\s+/)[0]}! Celebrate with a special treat from us.`
                        : `Happy Anniversary ${u.name.split(/\s+/)[0]}! Enjoy a special celebration offer from us.`;
                    const waHref = buildWaMeHref(u.phone, wishText);
                    return (
                      <div
                        key={`${u.entryId}-${u.kind}`}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-white bg-white/85 px-3 py-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <p className="flex items-center gap-1 truncate font-bold text-[#240B52]">
                            {u.kind === "BIRTHDAY" ? (
                              <Cake className="h-3 w-3 shrink-0 text-pink-500" />
                            ) : (
                              <Heart className="h-3 w-3 shrink-0 text-rose-500" />
                            )}
                            <span className="truncate">{u.name}</span>
                          </p>
                          <p className="text-[9.5px] font-semibold text-slate-500">
                            {u.daysAway === 0 ? "Today!" : `In ${u.daysAway}d`} · {u.dateStr.slice(5)}
                          </p>
                        </div>
                        {waHref && (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-1 text-[9.5px] font-extrabold text-emerald-800 hover:bg-emerald-200"
                          >
                            Wish
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Per-Wheel Quick Switcher Pills */}
          {campaigns.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setWheelFilter("ALL")}
                className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[11px] font-bold ${
                  wheelFilter === "ALL" ? "jelly-pill-active" : "jelly-pill"
                }`}
              >
                All Wheels ({entries.length})
              </button>
              {campaigns.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setWheelFilter(c.id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-bold ${
                    wheelFilter === c.id ? "jelly-pill-active" : "jelly-pill"
                  }`}
                >
                  <span>{c.name}</span>
                  <span className="opacity-75">
                    ({c.entryCount} · {c.redeemedCount ?? 0} redeemed)
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Cashier Exact Coupon Match Banner */}
          {exactCouponMatch && (
            <div className="jelly-card-mint flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs">
              <div className="flex items-center gap-2.5">
                <BadgeCheck className="h-5 w-5 shrink-0 text-emerald-600" />
                <div>
                  <p className="font-extrabold text-emerald-950">
                    Exact Coupon Match: <span className="font-mono">{exactCouponMatch.couponCode}</span>
                  </p>
                  <p className="text-[11px] text-emerald-900/80">
                    {exactCouponMatch.name} ({exactCouponMatch.phone}) won{" "}
                    <strong>{exactCouponMatch.rewardLabel}</strong> ·{" "}
                    <strong>{statusLabel(exactCouponMatch.redemptionStatus)}</strong>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedEntry(exactCouponMatch)}
                  className="jelly-pill cursor-pointer rounded-full px-3.5 py-1.5 text-[11px] font-bold"
                >
                  Details
                </button>
                {exactCouponMatch.redemptionStatus !== "REDEEMED" && (
                  <button
                    type="button"
                    disabled={busyId === exactCouponMatch.entryId}
                    onClick={() => void handleToggleRedeem(exactCouponMatch, true)}
                    className="cursor-pointer rounded-full bg-emerald-600 px-4 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Mark Redeemed
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Filters & Search Toolbar */}
          <div className="jelly-surface space-y-3 p-4 text-xs">
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
              <div className="relative md:col-span-4">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-violet-500" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, phone, email, coupon code..."
                  className="w-full rounded-xl border border-violet-200 bg-white py-2 pr-3 pl-9 text-xs"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="rounded-xl border border-violet-200 bg-white px-2.5 py-2 font-semibold md:col-span-2"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Unredeemed (Active)</option>
                <option value="REDEEMED">Redeemed</option>
                <option value="EXPIRED">Expired</option>
                <option value="NO_PRIZE">No Prize</option>
              </select>

              <select
                value={waFilter}
                onChange={(e) => setWaFilter(e.target.value as typeof waFilter)}
                className="rounded-xl border border-violet-200 bg-white px-2.5 py-2 font-semibold md:col-span-2"
              >
                <option value="ALL">All WhatsApp</option>
                <option value="SENT">WA Sent</option>
                <option value="FAILED">WA Failed</option>
                <option value="NOT_CONFIGURED">Not Sent</option>
              </select>

              <select
                value={profileFilter}
                onChange={(e) => setProfileFilter(e.target.value as typeof profileFilter)}
                className="rounded-xl border border-violet-200 bg-white px-2.5 py-2 font-semibold md:col-span-2"
              >
                <option value="ALL">All Profiles</option>
                <option value="BIRTHDAY">Has Birthday</option>
                <option value="ANNIVERSARY">Has Anniversary</option>
                <option value="FAMILY">Has Family Details</option>
                <option value="EMAIL">Has Email</option>
              </select>

              <div className="flex gap-1.5 md:col-span-2">
                <select
                  value={dateRange}
                  onChange={(e) => setDateRange(e.target.value as typeof dateRange)}
                  className="min-w-0 flex-1 rounded-xl border border-violet-200 bg-white px-2 py-2 font-semibold"
                >
                  <option value="ALL">All Time</option>
                  <option value="TODAY">Today</option>
                  <option value="7D">Last 7d</option>
                  <option value="30D">Last 30d</option>
                </select>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  className="min-w-0 flex-1 rounded-xl border border-violet-200 bg-white px-2 py-2 font-semibold"
                >
                  <option value="NEWEST">Newest</option>
                  <option value="OLDEST">Oldest</option>
                  <option value="NAME">Name</option>
                  <option value="REWARD">Reward</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
              <span>
                Showing <strong className="text-[#240B52]">{filteredEntries.length}</strong> of{" "}
                {entries.length} entries
              </span>
              {hasFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="cursor-pointer font-bold text-violet-700 underline underline-offset-2"
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>

          {/* Customer Rewards Table */}
          <div className="jelly-surface p-5">
            {filteredEntries.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-violet-200 bg-white/60 p-10 text-center text-xs text-slate-600">
                <Sparkles className="mx-auto mb-2 h-6 w-6 text-violet-400" />
                {entries.length === 0
                  ? "No customer rewards yet. Share your Spin & Win wheel link or QR code to start collecting winners!"
                  : "No customer rewards match your current filters."}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] text-left text-[11.5px]">
                  <thead className="border-b border-violet-100 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3 font-bold">Customer</th>
                      <th className="py-2 pr-3 font-bold">Wheel</th>
                      <th className="py-2 pr-3 font-bold">Reward &amp; Coupon</th>
                      <th className="py-2 pr-3 font-bold">Status / Expiry</th>
                      <th className="py-2 pr-3 font-bold">WhatsApp</th>
                      <th className="py-2 pr-3 font-bold">Dates &amp; Family</th>
                      <th className="py-2 font-bold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-violet-100/70">
                    {filteredEntries.map((e) => {
                      const familyText = formatFamilyDetailsSummary(e.familyDetails);
                      return (
                        <tr
                          key={e.entryId}
                          onClick={() => setSelectedEntry(e)}
                          className="cursor-pointer transition-colors hover:bg-violet-50/60"
                        >
                          <td className="py-3 pr-3">
                            <p className="font-bold text-[#140D33]">{e.name}</p>
                            <p className="font-mono text-[10.5px] text-slate-500">{e.phone}</p>
                            {e.email && (
                              <p className="flex items-center gap-1 text-[10px] text-slate-500">
                                <Mail className="h-2.5 w-2.5 text-sky-500" />
                                {e.email}
                              </p>
                            )}
                          </td>
                          <td className="py-3 pr-3">
                            <span className="inline-block max-w-[140px] truncate rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-violet-800 ring-1 ring-violet-200">
                              {e.campaignName}
                            </span>
                            {e.gameType === "JELLY_POP" && (
                              <p className="mt-0.5 text-[9.5px] font-extrabold text-pink-600">
                                Jelly Pop{typeof e.gameScore === "number" ? ` · ${e.gameScore} pts` : ""}
                              </p>
                            )}
                            <p className="mt-0.5 text-[10px] text-slate-400">
                              {formatDate(e.spunAt, user.locale)}
                            </p>
                          </td>
                          <td className="py-3 pr-3">
                            <p className="flex items-center gap-1.5 font-extrabold text-[#240B52]">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: e.sliceColor }}
                              />
                              <span>{e.rewardLabel}</span>
                            </p>
                            <div className="mt-0.5 flex items-center gap-1">
                              <span className="font-mono text-[10.5px] font-semibold text-slate-600">
                                {e.couponCode}
                              </span>
                              {!e.isNoPrize && (
                                <button
                                  type="button"
                                  title="Copy coupon code"
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    void copyText(e.couponCode, e.entryId);
                                  }}
                                  className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-violet-100 hover:text-violet-700"
                                >
                                  {copiedKey === e.entryId ? (
                                    <Check className="h-3 w-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="h-3 w-3" />
                                  )}
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-3 pr-3">
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(e.redemptionStatus)}`}
                            >
                              {statusLabel(e.redemptionStatus)}
                            </span>
                            {e.redeemed && e.redeemedAt ? (
                              <p className="mt-0.5 text-[9.5px] text-emerald-700">
                                {formatDate(e.redeemedAt, user.locale)}
                              </p>
                            ) : (
                              e.expiresAt && (
                                <p className="mt-0.5 flex items-center gap-0.5 text-[9.5px] text-slate-500">
                                  <Clock className="h-2.5 w-2.5" />
                                  Exp {formatDate(e.expiresAt, user.locale)}
                                </p>
                              )
                            )}
                          </td>
                          <td className="py-3 pr-3">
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
                            {e.waProvider && (
                              <p className="mt-0.5 text-[9.5px] text-slate-400">{e.waProvider}</p>
                            )}
                            {e.waError && (
                              <p
                                className="mt-0.5 max-w-[150px] truncate text-[9.5px] text-rose-600"
                                title={e.waError}
                              >
                                {e.waError}
                              </p>
                            )}
                          </td>
                          <td className="py-3 pr-3 text-[10.5px] text-slate-600">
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
                            {familyText && (
                              <span className="flex max-w-[190px] items-start gap-1 truncate" title={familyText}>
                                <Users className="mt-0.5 h-3 w-3 shrink-0 text-violet-500" />
                                <span className="truncate">{familyText}</span>
                              </span>
                            )}
                            {!e.birthday && !e.anniversary && !familyText && "—"}
                          </td>
                          <td className="py-3" onClick={(ev) => ev.stopPropagation()}>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {!e.isNoPrize && (
                                <button
                                  type="button"
                                  disabled={busyId === e.entryId}
                                  onClick={() => void handleToggleRedeem(e, !e.redeemed)}
                                  className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold disabled:opacity-50 ${
                                    e.redeemed
                                      ? "bg-slate-100 text-slate-700 hover:bg-slate-200"
                                      : "bg-emerald-600 text-white hover:bg-emerald-700"
                                  }`}
                                >
                                  {e.redeemed ? (
                                    <>
                                      <Undo2 className="h-3 w-3" /> Undo
                                    </>
                                  ) : (
                                    <>
                                      <Check className="h-3 w-3" /> Redeem
                                    </>
                                  )}
                                </button>
                              )}
                              {!e.isNoPrize && e.waStatus !== "SENT" && (
                                <button
                                  type="button"
                                  disabled={resendingId === e.entryId}
                                  onClick={() => void handleResendWa(e)}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-violet-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-violet-700 disabled:opacity-50"
                                >
                                  {resendingId === e.entryId ? (
                                    <RefreshCw className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <RotateCcw className="h-3 w-3" />
                                  )}
                                  WA
                                </button>
                              )}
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
        </>
      )}

      {/* Portaled Customer Reward Detail Drawer — sits cleanly above AppShell header */}
      {typeof document !== "undefined" &&
        selectedEntry &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] flex justify-end bg-slate-900/45 backdrop-blur-xs"
            onClick={() => setSelectedEntry(null)}
          >
          <div
            onClick={(e) => e.stopPropagation()}
            className="jelly-surface jelly-reward-pop flex h-full w-full max-w-md flex-col overflow-hidden rounded-none border-l-2 border-white sm:rounded-l-[30px]"
          >
            <div className="flex items-center justify-between border-b border-violet-100 px-5 py-4">
              <div>
                <h3 className="jelly-text-display text-lg text-[#240B52]">
                  {selectedEntry.name}
                </h3>
                <p className="font-mono text-[11px] text-slate-500">{selectedEntry.phone}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntry(null)}
                className="cursor-pointer rounded-full p-1.5 text-slate-500 hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
              {/* Reward & Redemption Card */}
              <div className="jelly-card-violet space-y-3 rounded-2xl p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-violet-700">
                    {selectedEntry.campaignName}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${statusBadgeClass(selectedEntry.redemptionStatus)}`}
                  >
                    {statusLabel(selectedEntry.redemptionStatus)}
                  </span>
                </div>
                <div>
                  <p className="jelly-text-display text-2xl text-[#240B52]">
                    {selectedEntry.rewardLabel}
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="rounded-lg bg-white px-2.5 py-1 font-mono text-sm font-black tracking-wider text-violet-900 ring-1 ring-violet-200">
                      {selectedEntry.couponCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyText(selectedEntry.couponCode, "drawer-coupon")}
                      className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-bold"
                    >
                      {copiedKey === "drawer-coupon" ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" /> Copy
                        </>
                      )}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[10.5px] text-slate-600">
                  <div>
                    <p className="font-bold text-slate-500">Spun On</p>
                    <p>{formatDate(selectedEntry.spunAt, user.locale)}</p>
                  </div>
                  <div>
                    <p className="font-bold text-slate-500">Valid Until</p>
                    <p>
                      {selectedEntry.expiresAt
                        ? formatDate(selectedEntry.expiresAt, user.locale)
                        : "—"}
                    </p>
                  </div>
                </div>

                {!selectedEntry.isNoPrize && (
                  <div className="space-y-2 border-t border-violet-200/70 pt-3">
                    <label className="block text-[10.5px] font-bold text-slate-700">
                      Redemption Note / Bill # (optional)
                    </label>
                    <input
                      type="text"
                      maxLength={240}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="e.g., Bill #INV-1042 redeemed at front desk"
                      className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2 text-xs"
                    />
                    {selectedEntry.redeemed && selectedEntry.redeemedBy && (
                      <p className="text-[10px] text-emerald-700">
                        Redeemed by {selectedEntry.redeemedBy}
                        {selectedEntry.redeemedAt
                          ? ` on ${formatDate(selectedEntry.redeemedAt, user.locale)}`
                          : ""}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {!selectedEntry.redeemed ? (
                        <button
                          type="button"
                          disabled={busyId === selectedEntry.entryId}
                          onClick={() => void handleToggleRedeem(selectedEntry, true, noteDraft)}
                          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Mark Redeemed
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={busyId === selectedEntry.entryId}
                            onClick={() => void handleToggleRedeem(selectedEntry, true, noteDraft)}
                            className="jelly-pill flex-1 cursor-pointer rounded-full px-3 py-2 text-xs font-bold"
                          >
                            Save Note
                          </button>
                          <button
                            type="button"
                            disabled={busyId === selectedEntry.entryId}
                            onClick={() => void handleToggleRedeem(selectedEntry, false, null)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 ring-1 ring-rose-200"
                          >
                            <Undo2 className="h-3.5 w-3.5" /> Undo
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Customer Profile Details */}
              <div className="rounded-2xl border border-white bg-white/85 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="font-extrabold text-[#240B52]">Customer Profile</p>
                  <div className="flex items-center gap-2">
                    <Link
                      href="/leads"
                      className="text-[10.5px] font-bold text-violet-700 underline underline-offset-2"
                    >
                      Leads CRM
                    </Link>
                    {buildWaMeHref(selectedEntry.phone) && (
                      <a
                        href={buildWaMeHref(selectedEntry.phone)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800"
                      >
                        Chat <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <dt className="text-slate-500">Email</dt>
                    <dd className="font-semibold text-slate-800">
                      {selectedEntry.email || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Birthday</dt>
                    <dd className="font-semibold text-slate-800">
                      {selectedEntry.birthday || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Anniversary</dt>
                    <dd className="font-semibold text-slate-800">
                      {selectedEntry.anniversary || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Spouse</dt>
                    <dd className="font-semibold text-slate-800">
                      {selectedEntry.familyDetails?.spouseName || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Kids</dt>
                    <dd className="font-semibold text-slate-800">
                      {typeof selectedEntry.familyDetails?.kidsCount === "number"
                        ? selectedEntry.familyDetails.kidsCount
                        : "—"}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-slate-500">Family Note</dt>
                    <dd className="font-semibold text-slate-800">
                      {selectedEntry.familyDetails?.note || "—"}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* WhatsApp Delivery Telemetry */}
              <div className="rounded-2xl border border-white bg-white/85 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-1.5 font-extrabold text-[#240B52]">
                    <MessageCircle className="h-4 w-4 text-emerald-600" />
                    WhatsApp Delivery
                  </p>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      selectedEntry.waStatus === "SENT"
                        ? "bg-emerald-100 text-emerald-700"
                        : selectedEntry.waStatus === "FAILED"
                          ? "bg-rose-100 text-rose-700"
                          : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {selectedEntry.waStatus}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600">
                  Provider: <strong>{selectedEntry.waProvider || "—"}</strong>
                </p>
                {selectedEntry.waMessageId && (
                  <p className="truncate font-mono text-[10px] text-slate-500">
                    ID: {selectedEntry.waMessageId}
                  </p>
                )}
                {selectedEntry.waError && (
                  <p className="rounded-xl bg-rose-50 px-3 py-2 text-[10.5px] font-semibold text-rose-700">
                    {selectedEntry.waError}
                  </p>
                )}
                {!selectedEntry.isNoPrize && (
                  <button
                    type="button"
                    disabled={resendingId === selectedEntry.entryId}
                    onClick={() => void handleResendWa(selectedEntry)}
                    className="jelly-pill-active inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold disabled:opacity-50"
                  >
                    {resendingId === selectedEntry.entryId ? (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="h-3.5 w-3.5" />
                    )}
                    {selectedEntry.waStatus === "SENT"
                      ? "Send Reward Again"
                      : "Resend Reward on WhatsApp"}
                  </button>
                )}
              </div>

              {/* Customer Spin History */}
              <div className="rounded-2xl border border-white bg-white/85 p-4 space-y-2">
                <p className="font-extrabold text-[#240B52]">
                  Spin History ({customerHistory.length})
                </p>
                <div className="space-y-1.5">
                  {customerHistory.map((h) => (
                    <div
                      key={h.entryId}
                      className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-[10.5px] ${
                        h.entryId === selectedEntry.entryId
                          ? "bg-violet-100/80 font-bold text-[#240B52]"
                          : "bg-slate-50 text-slate-600"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate">
                          {h.rewardLabel} · <span className="font-mono">{h.couponCode}</span>
                        </p>
                        <p className="text-[9.5px] opacity-75">
                          {h.campaignName} · {formatDate(h.spunAt, user.locale)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ${statusBadgeClass(h.redemptionStatus)}`}
                      >
                        {statusLabel(h.redemptionStatus)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-violet-100 bg-white/70 px-5 py-3">
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    `${selectedEntry.name} (${selectedEntry.phone}) | ${selectedEntry.campaignName} | Reward: ${selectedEntry.rewardLabel} | Coupon: ${selectedEntry.couponCode} | Status: ${statusLabel(selectedEntry.redemptionStatus)}`,
                    "summary"
                  )
                }
                className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-[11px] font-bold"
              >
                {copiedKey === "summary" ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" /> Summary Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Copy Summary
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setSelectedEntry(null)}
                className="jelly-pill-active cursor-pointer rounded-full px-5 py-1.5 text-[11px] font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
