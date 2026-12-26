"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Coins,
  Download,
  ExternalLink,
  FileText,
  Gift,
  Layers,
  Megaphone,
  MessageSquare,
  Printer,
  RefreshCw,
  Share2,
  Sparkles,
  Target,
  TrendingUp,
  Users,
  Wallet,
  Zap,
} from "lucide-react";
import { ChannelBadge } from "@/components/ChannelBadge";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatCurrency, formatDate, formatNumber } from "@/lib/format";
import { formatMajorMoney } from "@/lib/loyalty-shared";

type ReportTab =
  | "overview"
  | "campaigns"
  | "ads"
  | "social"
  | "messaging"
  | "gamification"
  | "loyalty"
  | "leads"
  | "billing"
  | "wallet"
  | "automation";

type TrendMetric = "sent" | "delivered" | "clicks" | "leads" | "revenueCents";

interface ReportPayload {
  performance: {
    range: string;
    days: number;
    hasData: boolean;
    totals: {
      sent: number;
      delivered: number;
      deliveryRate: number;
      clicks: number;
      leads: number;
      revenueCents: number;
    };
    deltas: {
      sentPct: number | null;
      clicksPct: number | null;
      leadsPct: number | null;
      revenuePct: number | null;
    };
    series: Array<{
      date: string;
      sent: number;
      delivered: number;
      clicks: number;
      leads: number;
      revenueCents: number;
    }>;
  };
  overview: {
    total: number;
    active: number;
    scheduled: number;
    completed: number;
    drafts: number;
    paused: number;
  };
  channelBreakdown: Array<{
    channel: string;
    campaigns: number;
    sent: number;
    delivered: number;
    clicks: number;
    leads: number;
    revenueCents: number;
  }>;
  campaignsDetail: Array<{
    id: string;
    name: string;
    channel: string;
    type: string;
    status: string;
    sent: number;
    delivered: number;
    deliveryRate: number;
    clicks: number;
    leads: number;
    revenueCents: number;
    createdAt: string;
  }>;
  adsSummary: {
    spendCents: number;
    impressions: number;
    clicks: number;
    conversions: number;
    revenueCents: number;
    roas: number;
    ctr: number;
  };
  adsDetail: Array<{
    id: string;
    name: string;
    platform: string;
    objective: string;
    status: string;
    dailyBudgetCents: number;
    spendCents: number;
    impressions: number;
    clicks: number;
    conversions: number;
    revenueCents: number;
    ctr: number;
    roas: number;
  }>;
  leadsPipeline: Array<{ stage: string; count: number; valueCents: number }>;
  leadsBySource: Array<{ source: string; count: number }>;
  leadsDetail: Array<{
    id: string;
    fullName: string;
    phone: string | null;
    email: string | null;
    sourceChannel: string;
    stage: string;
    estimatedValueCents: number;
    tags: string | null;
    createdAt: string;
  }>;
  totalLeads: number;
  pipelineValueCents: number;
  socialSummary: {
    totalPosts: number;
    publishedPosts: number;
    totalReach: number;
    totalEngagements: number;
  };
  socialByPlatform: Array<{
    platform: string;
    posts: number;
    published: number;
    reach: number;
    engagements: number;
  }>;
  socialDetail: Array<{
    id: string;
    title: string;
    platform: string;
    postType: string;
    status: string;
    reach: number;
    likes: number;
    comments: number;
    shares: number;
    publishedAt: string | null;
    createdAt: string;
  }>;
  messagingSummary: {
    totalBroadcasts: number;
    sentBroadcasts: number;
    totalRecipients: number;
    totalDelivered: number;
    totalFailed: number;
  };
  messagingDetail: Array<{
    id: string;
    title: string;
    channel: string;
    status: string;
    recipients: number;
    delivered: number;
    failed: number;
    sentAt: string | null;
    createdAt: string;
  }>;
  gamificationSummary: {
    totalGames: number;
    activeGames: number;
    totalPlays: number;
    rewardsWon: number;
    redeemedCount: number;
    redemptionRate: number;
    waSent: number;
    waFailed: number;
  };
  gamificationGames: Array<{
    id: string;
    name: string;
    slug: string;
    gameType: string;
    status: string;
    plays: number;
    won: number;
    redeemed: number;
    redemptionRate: number;
    waSent: number;
    waFailed: number;
  }>;
  loyaltySummary: {
    totalPrograms: number;
    activePrograms: number;
    members: number;
    outstandingBalance: number;
    totalCashbackIssued: number;
    totalCashbackRedeemed: number;
    redemptionsCount: number;
    revenueTracked: number;
  };
  loyaltyProgramsDetail: Array<{
    id: string;
    name: string;
    isActive: boolean;
    rewardType: string;
    cashbackValue: number;
    members: number;
    issued: number;
    redeemed: number;
    redemptionsCount: number;
    revenue: number;
  }>;
  loyaltyTransactionsDetail: Array<{
    id: string;
    customerName: string;
    customerPhone: string;
    programName: string;
    orderRef: string;
    orderType: string;
    type: string;
    amount: number;
    orderAmount: number;
    balanceAfter: number;
    whatsappStatus: string;
    createdAt: string;
  }>;
  billingSummary: {
    totalDocuments: number;
    totalQuotes: number;
    totalInvoices: number;
    totalBilledCents: number;
    totalPaidCents: number;
    totalPendingCents: number;
    totalLoyaltyDiscount: number;
  };
  billingDocumentsDetail: Array<{
    id: string;
    docType: string;
    docNumber: string;
    status: string;
    clientName: string;
    totalCents: number;
    amountPaidCents: number;
    pendingCents: number;
    loyaltyDiscountAmount: number;
    issueDate: string;
  }>;
  walletSummary: {
    currency: string;
    balanceCents: number;
    reservedCents: number;
    totalToppedUpCents: number;
    totalSpentCents: number;
  };
  walletTransactions: Array<{
    id: string;
    type: string;
    status: string;
    amountCents: number;
    balanceAfterCents: number;
    provider: string;
    description: string;
    createdAt: string;
  }>;
  automationSummary: {
    totalWorkflows: number;
    activeWorkflows: number;
    totalExecutions: number;
    aiRepliesTotal: number;
    aiRepliesSent: number;
    aiRepliesPending: number;
  };
  automationWorkflows: Array<{
    id: string;
    name: string;
    triggerType: string;
    actionChannel: string;
    isActive: boolean;
    executionCount: number;
    lastExecutedAt: string | null;
  }>;
}

const REPORT_TABS: Array<{ id: ReportTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "overview", label: "Overview", icon: BarChart3 },
  { id: "campaigns", label: "Campaigns", icon: Megaphone },
  { id: "ads", label: "Paid Ads", icon: Target },
  { id: "social", label: "Social", icon: Layers },
  { id: "messaging", label: "Messaging", icon: MessageSquare },
  { id: "gamification", label: "Gamification", icon: Gift },
  { id: "loyalty", label: "Loyalty", icon: Coins },
  { id: "leads", label: "CRM Leads", icon: Users },
  { id: "billing", label: "Billing", icon: FileText },
  { id: "wallet", label: "Wallet", icon: Wallet },
  { id: "automation", label: "Automation", icon: Zap },
];

const RANGES = [
  { id: "7d", label: "7D" },
  { id: "30d", label: "30D" },
  { id: "90d", label: "90D" },
  { id: "1y", label: "1Y" },
] as const;

const METRIC_OPTIONS: Array<{ id: TrendMetric; label: string; color: string }> = [
  { id: "sent", label: "Sent", color: "#7C3AED" },
  { id: "delivered", label: "Delivered", color: "#10B981" },
  { id: "clicks", label: "Clicks", color: "#EC4899" },
  { id: "leads", label: "Leads", color: "#0EA5E9" },
  { id: "revenueCents", label: "Revenue", color: "#F59E0B" },
];

function statusBadge(status: string): string {
  const s = status.toUpperCase();
  if (s === "ACTIVE" || s === "PUBLISHED" || s === "SENT" || s === "PAID" || s === "WON" || s === "COMPLETED" || s === "EARN") {
    return "bg-emerald-100 text-emerald-800";
  }
  if (s === "FAILED" || s === "LOST" || s === "CANCELLED" || s === "OVERDUE" || s === "REDEEM") {
    return "bg-rose-100 text-rose-700";
  }
  if (s === "SCHEDULED" || s === "PENDING" || s === "QUALIFIED" || s === "PROPOSAL") {
    return "bg-sky-100 text-sky-800";
  }
  return "bg-slate-200 text-slate-700";
}

function DeltaPill({ value }: { value: number | null }) {
  if (value === null) return null;
  const up = value >= 0;
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[10px] font-black tabular-nums ${
        up ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"
      }`}
    >
      {up ? "+" : ""}
      {value}%
    </span>
  );
}

export default function ReportsPage() {
  const { user } = useWorkspace();
  const [range, setRange] = useState("30d");
  const [tab, setTab] = useState<ReportTab>("overview");
  const [trendMetric, setTrendMetric] = useState<TrendMetric>("sent");
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const heroRef = useRef<HTMLDivElement | null>(null);
  const sheenRafRef = useRef(0);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/reports?range=${range}`, { cache: "no-store" });
      if (res.ok) setReport(await res.json());
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  useEffect(() => {
    return () => {
      if (sheenRafRef.current) window.cancelAnimationFrame(sheenRafRef.current);
    };
  }, []);

  const handleHeroPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = heroRef.current;
    if (!el || e.pointerType === "touch") return;
    const cx = e.clientX;
    const cy = e.clientY;
    if (sheenRafRef.current) return;
    sheenRafRef.current = window.requestAnimationFrame(() => {
      sheenRafRef.current = 0;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--jm-mx", `${(cx - r.left).toFixed(1)}px`);
      el.style.setProperty("--jm-my", `${(cy - r.top).toFixed(1)}px`);
      el.style.setProperty("--jm-sheen-o", "1");
    });
  };

  const handleHeroPointerLeave = () => {
    heroRef.current?.style.setProperty("--jm-sheen-o", "0");
  };

  const activeChartSeries = useMemo(() => {
    if (!report) return [];
    const list = report.performance.series;
    return list.length > 30 ? list.slice(-30) : list;
  }, [report]);

  const maxTrendValue = useMemo(() => {
    if (activeChartSeries.length === 0) return 1;
    return Math.max(1, ...activeChartSeries.map((pt) => pt[trendMetric]));
  }, [activeChartSeries, trendMetric]);

  const activeMetricColor =
    METRIC_OPTIONS.find((m) => m.id === trendMetric)?.color || "#7C3AED";

  const exportSection = tab === "overview" ? "all" : tab;

  return (
    <div className="jelly-studio-canvas space-y-5 pb-10">
      {/* Glossy Hero Header with Pointer-Tracking Sheen */}
      <div
        ref={heroRef}
        onPointerMove={handleHeroPointerMove}
        onPointerLeave={handleHeroPointerLeave}
        className="jelly-surface relative overflow-hidden p-5 sm:p-6"
      >
        <div aria-hidden="true" className="jelly-hero-stage-sheen" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span className="animate-jelly-float flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border-2 border-white bg-gradient-to-br from-[#6366F1] via-[#9333EA] to-[#EC4899] text-white shadow-[0_14px_26px_-8px_rgba(124,58,237,0.48)]">
              <BarChart3 className="h-6 w-6" strokeWidth={2.2} />
            </span>
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-white bg-white/85 px-3 py-0.5 text-[10.5px] font-extrabold text-violet-700 shadow-xs">
                <Sparkles className="h-3 w-3 text-pink-500" /> All-Module Live Analytics
              </div>
              <h1 className="jelly-text-display mt-1 text-[26px] leading-tight text-[#240B52]">
                Reports &amp; Attribution
              </h1>
              <p className="text-xs font-medium text-violet-950/70">
                Complete insights across Campaigns, Paid Ads, Social, Messaging, Gamification, Loyalty, CRM, Billing, Wallet &amp; Automation ({user.currency}).
              </p>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            {/* Range Pills */}
            <div className="jelly-segmented inline-flex items-center gap-1 p-1">
              {RANGES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRange(r.id)}
                  className={`cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-extrabold transition ${
                    range === r.id
                      ? "bg-[#240B52] text-white shadow-sm"
                      : "text-violet-900 hover:bg-white/70"
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void loadReport()}
              aria-label="Refresh report"
              className="jelly-btn-icon flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-violet-700"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>

            <a
              href={`/api/reports/export?format=csv&range=${range}&section=all`}
              className="jelly-pill jelly-pill-sans inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold text-[#240B52]"
            >
              <Download className="h-3.5 w-3.5 text-violet-600" />
              Full CSV
            </a>

            <a
              href={`/api/reports/export?format=json&range=${range}&section=all`}
              className="jelly-pill jelly-pill-sans inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold text-[#240B52]"
            >
              <Download className="h-3.5 w-3.5 text-pink-500" />
              JSON
            </a>

            <button
              type="button"
              onClick={() => window.print()}
              className="jelly-pill-mint jelly-pill-sans jelly-cta-pill jelly-btn-shimmer relative inline-flex cursor-pointer items-center gap-1.5 overflow-hidden rounded-full px-4 py-2 text-xs font-black text-white"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / PDF
            </button>
          </div>
        </div>
      </div>

      {loading && !report ? (
        <div className="jelly-surface flex min-h-[260px] items-center justify-center">
          <div className="jelly-pill jelly-pill-sans inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold text-[#240B52]">
            <RefreshCw className="h-4 w-4 animate-spin text-violet-600" />
            Compiling full workspace report...
          </div>
        </div>
      ) : !report ? (
        <div className="jelly-surface p-10 text-center text-xs font-semibold text-rose-700">
          Could not load workspace report. Please retry.
        </div>
      ) : (
        <>
          {/* 6 Staggered Executive KPI Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            {[
              {
                label: "Campaign Revenue",
                value: formatCurrency(report.performance.totals.revenueCents, user.currency, user.locale),
                sub: `${report.performance.totals.deliveryRate}% delivery`,
                delta: report.performance.deltas.revenuePct,
                cls: "jelly-card-violet",
                icon: TrendingUp,
                tone: "from-violet-500 to-purple-600",
              },
              {
                label: "Ads Spend & ROAS",
                value: formatCurrency(report.adsSummary.spendCents, user.currency, user.locale),
                sub: `ROAS ${report.adsSummary.roas}x · CTR ${report.adsSummary.ctr}%`,
                delta: null,
                cls: "jelly-card-amber",
                icon: Target,
                tone: "from-amber-500 to-orange-500",
              },
              {
                label: "CRM Pipeline",
                value: formatCurrency(report.pipelineValueCents, user.currency, user.locale),
                sub: `${formatNumber(report.totalLeads, user.locale)} leads`,
                delta: report.performance.deltas.leadsPct,
                cls: "jelly-card-sky",
                icon: Users,
                tone: "from-sky-500 to-blue-600",
              },
              {
                label: "Gamification Plays",
                value: formatNumber(report.gamificationSummary.totalPlays, user.locale),
                sub: `${report.gamificationSummary.redeemedCount} redeemed (${report.gamificationSummary.redemptionRate}%)`,
                delta: null,
                cls: "jelly-card-rose",
                icon: Gift,
                tone: "from-pink-500 to-rose-500",
              },
              {
                label: "Loyalty Cashback",
                value: formatMajorMoney(report.loyaltySummary.totalCashbackIssued, user.currency, user.locale),
                sub: `${report.loyaltySummary.members} members`,
                delta: null,
                cls: "jelly-card-mint",
                icon: Coins,
                tone: "from-emerald-500 to-teal-500",
              },
              {
                label: "Invoices Billed",
                value: formatCurrency(report.billingSummary.totalBilledCents, user.currency, user.locale),
                sub: `Paid ${formatCurrency(report.billingSummary.totalPaidCents, user.currency, user.locale)}`,
                delta: null,
                cls: "jelly-card-violet",
                icon: FileText,
                tone: "from-indigo-500 to-violet-600",
              },
            ].map((kpi, idx) => {
              const Icon = kpi.icon;
              return (
                <div
                  key={kpi.label}
                  style={{ "--je-delay": `${Math.min(idx * 50, 260)}ms` } as React.CSSProperties}
                  className={`${kpi.cls} jelly-card-enter jelly-hover-lift rounded-[26px] p-4`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-[10.5px] font-extrabold text-[#240B52]/70">
                      {kpi.label}
                    </span>
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-white bg-gradient-to-br ${kpi.tone} text-white shadow-xs`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <p className="jelly-text-display mt-2 truncate text-[20px] text-[#240B52] tabular-nums">
                    {kpi.value}
                  </p>
                  <div className="mt-1 flex items-center justify-between gap-1">
                    <span className="truncate text-[10px] font-semibold text-slate-600">
                      {kpi.sub}
                    </span>
                    <DeltaPill value={kpi.delta} />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Interactive Module Tabs + Section Download */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div className="no-scrollbar flex max-w-full items-center gap-1.5 overflow-x-auto pb-1">
              {REPORT_TABS.map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-[11.5px] font-extrabold transition ${
                      active
                        ? "jelly-pill-active jelly-pill-sans text-white"
                        : "jelly-pill jelly-pill-sans text-[#240B52]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            <a
              href={`/api/reports/export?format=csv&range=${range}&section=${exportSection}`}
              className="jelly-btn-violet jelly-pill-sans inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white"
            >
              <Download className="h-3.5 w-3.5" />
              Download {tab === "overview" ? "Full" : REPORT_TABS.find((x) => x.id === tab)?.label} CSV
            </a>
          </div>

          {/* TAB CONTENT */}
          <div key={tab} className="jelly-card-enter space-y-5">
            {/* =============== OVERVIEW =============== */}
            {tab === "overview" && (
              <>
                {/* Daily Candy Bar Trend */}
                <div className="jelly-surface space-y-4 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="jelly-text-display text-[20px] text-[#240B52]">
                        Daily Performance Trend ({range.toUpperCase()})
                      </h2>
                      <p className="text-[11.5px] text-slate-500">
                        Switch metrics below to inspect campaign velocity over time.
                      </p>
                    </div>
                    <div className="no-print flex flex-wrap gap-1.5">
                      {METRIC_OPTIONS.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setTrendMetric(m.id)}
                          className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-extrabold transition ${
                            trendMetric === m.id
                              ? "text-white shadow-sm"
                              : "border border-violet-100 bg-white text-slate-600 hover:bg-violet-50"
                          }`}
                          style={
                            trendMetric === m.id ? { backgroundColor: m.color } : undefined
                          }
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex h-44 items-end gap-1 rounded-2xl bg-violet-50/55 px-3 pt-4 pb-2 sm:gap-1.5">
                    {activeChartSeries.map((pt, i) => {
                      const val = pt[trendMetric];
                      const pct = Math.max(val > 0 ? 8 : 3, Math.round((val / maxTrendValue) * 100));
                      return (
                        <div
                          key={pt.date}
                          className="group relative flex h-full flex-1 flex-col items-center justify-end"
                          title={`${pt.date}: ${
                            trendMetric === "revenueCents"
                              ? formatCurrency(val, user.currency, user.locale)
                              : formatNumber(val, user.locale)
                          }`}
                        >
                          <div
                            className="jelly-report-bar w-full max-w-[20px] rounded-t-lg"
                            style={
                              {
                                height: `${pct}%`,
                                backgroundColor: val > 0 ? activeMetricColor : "rgba(196,181,253,0.4)",
                                "--jb-delay": `${Math.min(i * 15, 280)}ms`,
                              } as React.CSSProperties
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-semibold text-slate-400">
                    <span>{activeChartSeries[0]?.date || ""}</span>
                    <span>
                      Peak:{" "}
                      {trendMetric === "revenueCents"
                        ? formatCurrency(maxTrendValue, user.currency, user.locale)
                        : formatNumber(maxTrendValue, user.locale)}
                    </span>
                    <span>{activeChartSeries[activeChartSeries.length - 1]?.date || ""}</span>
                  </div>
                </div>

                {/* Channel Attribution + CRM Pipeline */}
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  <div className="jelly-surface p-5 lg:col-span-7">
                    <h2 className="jelly-text-display text-[19px] text-[#240B52]">
                      Channel Attribution Breakdown
                    </h2>
                    {report.channelBreakdown.length === 0 ? (
                      <p className="py-8 text-center text-xs text-slate-500">
                        No campaign telemetry recorded yet.
                      </p>
                    ) : (
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full min-w-[500px] text-left text-xs">
                          <thead>
                            <tr className="border-b border-violet-100 text-[10.5px] font-extrabold uppercase text-violet-800/70">
                              <th className="py-2">Channel</th>
                              <th className="py-2 text-right">Campaigns</th>
                              <th className="py-2 text-right">Sent</th>
                              <th className="py-2 text-right">Clicks</th>
                              <th className="py-2 text-right">Leads</th>
                              <th className="py-2 text-right">Revenue</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-violet-50">
                            {report.channelBreakdown.map((row) => (
                              <tr key={row.channel} className="hover:bg-violet-50/40">
                                <td className="py-2.5"><ChannelBadge channel={row.channel} /></td>
                                <td className="py-2.5 text-right tabular-nums">{row.campaigns}</td>
                                <td className="py-2.5 text-right tabular-nums">{formatNumber(row.sent, user.locale)}</td>
                                <td className="py-2.5 text-right tabular-nums">{formatNumber(row.clicks, user.locale)}</td>
                                <td className="py-2.5 text-right tabular-nums">{formatNumber(row.leads, user.locale)}</td>
                                <td className="py-2.5 text-right font-black text-emerald-700 tabular-nums">
                                  {formatCurrency(row.revenueCents, user.currency, user.locale)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <div className="jelly-surface p-5 lg:col-span-5">
                    <h2 className="jelly-text-display text-[19px] text-[#240B52]">
                      CRM Pipeline Stages
                    </h2>
                    <div className="mt-3 space-y-2.5 text-xs">
                      {report.leadsPipeline.map((st) => {
                        const pct =
                          report.totalLeads > 0
                            ? Math.round((st.count / report.totalLeads) * 100)
                            : 0;
                        return (
                          <div key={st.stage} className="space-y-1 rounded-2xl bg-violet-50/55 p-3">
                            <div className="flex items-center justify-between">
                              <span className="font-extrabold text-[#240B52]">
                                {st.stage} <span className="font-medium text-slate-500">({st.count})</span>
                              </span>
                              <span className="font-black text-[#240B52] tabular-nums">
                                {formatCurrency(st.valueCents, user.currency, user.locale)}
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-white">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-violet-500 to-pink-500"
                                style={{ width: `${Math.max(st.count > 0 ? 5 : 0, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Cross-Module Quick Cards */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    {
                      title: "Social Marketing",
                      metric: `${report.socialSummary.publishedPosts}/${report.socialSummary.totalPosts} published`,
                      sub: `${formatNumber(report.socialSummary.totalReach, user.locale)} reach · ${formatNumber(report.socialSummary.totalEngagements, user.locale)} engagements`,
                      tab: "social" as ReportTab,
                      cls: "jelly-card-rose",
                      icon: Share2,
                    },
                    {
                      title: "Bulk Messaging",
                      metric: `${report.messagingSummary.sentBroadcasts}/${report.messagingSummary.totalBroadcasts} sent`,
                      sub: `${formatNumber(report.messagingSummary.totalRecipients, user.locale)} recipients`,
                      tab: "messaging" as ReportTab,
                      cls: "jelly-card-sky",
                      icon: MessageSquare,
                    },
                    {
                      title: "Ads Wallet",
                      metric: formatCurrency(report.walletSummary.balanceCents, report.walletSummary.currency, user.locale),
                      sub: `Spent ${formatCurrency(report.walletSummary.totalSpentCents, report.walletSummary.currency, user.locale)}`,
                      tab: "wallet" as ReportTab,
                      cls: "jelly-card-amber",
                      icon: Wallet,
                    },
                    {
                      title: "Automation & AI",
                      metric: `${report.automationSummary.activeWorkflows} active flows`,
                      sub: `${report.automationSummary.totalExecutions} runs · ${report.automationSummary.aiRepliesSent} AI replies`,
                      tab: "automation" as ReportTab,
                      cls: "jelly-card-mint",
                      icon: Zap,
                    },
                  ].map((card) => {
                    const Icon = card.icon;
                    return (
                      <button
                        key={card.title}
                        type="button"
                        onClick={() => setTab(card.tab)}
                        className={`${card.cls} jelly-hover-lift cursor-pointer rounded-[26px] p-4 text-left`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold text-[#240B52]">{card.title}</span>
                          <Icon className="h-4 w-4 text-violet-700" />
                        </div>
                        <p className="jelly-text-display mt-2 text-lg text-[#240B52]">{card.metric}</p>
                        <p className="mt-0.5 text-[11px] font-medium text-slate-600">{card.sub}</p>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {/* =============== CAMPAIGNS =============== */}
            {tab === "campaigns" && (
              <div className="jelly-surface p-5">
                <h2 className="jelly-text-display mb-3 text-[20px] text-[#240B52]">
                  All Campaigns ({report.campaignsDetail.length})
                </h2>
                {report.campaignsDetail.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">No campaigns created yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[740px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-violet-100 text-[10.5px] font-extrabold uppercase text-violet-800/70">
                          <th className="py-2.5">Campaign</th>
                          <th className="py-2.5">Channel</th>
                          <th className="py-2.5">Status</th>
                          <th className="py-2.5 text-right">Sent</th>
                          <th className="py-2.5 text-right">Delivered %</th>
                          <th className="py-2.5 text-right">Clicks</th>
                          <th className="py-2.5 text-right">Leads</th>
                          <th className="py-2.5 text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-violet-50">
                        {report.campaignsDetail.map((c) => (
                          <tr key={c.id} className="hover:bg-violet-50/40">
                            <td className="py-2.5 font-extrabold text-[#240B52]">{c.name}</td>
                            <td className="py-2.5"><ChannelBadge channel={c.channel} /></td>
                            <td className="py-2.5"><span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${statusBadge(c.status)}`}>{c.status}</span></td>
                            <td className="py-2.5 text-right tabular-nums">{formatNumber(c.sent, user.locale)}</td>
                            <td className="py-2.5 text-right tabular-nums">{c.deliveryRate}%</td>
                            <td className="py-2.5 text-right tabular-nums">{formatNumber(c.clicks, user.locale)}</td>
                            <td className="py-2.5 text-right tabular-nums">{formatNumber(c.leads, user.locale)}</td>
                            <td className="py-2.5 text-right font-black text-emerald-700 tabular-nums">{formatCurrency(c.revenueCents, user.currency, user.locale)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* =============== PAID ADS =============== */}
            {tab === "ads" && (
              <div className="jelly-surface p-5">
                <h2 className="jelly-text-display mb-3 text-[20px] text-[#240B52]">
                  Paid Ads Performance ({report.adsDetail.length})
                </h2>
                {report.adsDetail.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">No ad campaigns found.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[780px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-violet-100 text-[10.5px] font-extrabold uppercase text-violet-800/70">
                          <th className="py-2.5">Ad Campaign</th>
                          <th className="py-2.5">Platform</th>
                          <th className="py-2.5">Status</th>
                          <th className="py-2.5 text-right">Spend</th>
                          <th className="py-2.5 text-right">Impressions</th>
                          <th className="py-2.5 text-right">Clicks (CTR)</th>
                          <th className="py-2.5 text-right">Conv.</th>
                          <th className="py-2.5 text-right">ROAS</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-violet-50">
                        {report.adsDetail.map((a) => (
                          <tr key={a.id} className="hover:bg-violet-50/40">
                            <td className="py-2.5 font-extrabold text-[#240B52]">{a.name}</td>
                            <td className="py-2.5">{a.platform}</td>
                            <td className="py-2.5"><span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${statusBadge(a.status)}`}>{a.status}</span></td>
                            <td className="py-2.5 text-right tabular-nums">{formatCurrency(a.spendCents, user.currency, user.locale)}</td>
                            <td className="py-2.5 text-right tabular-nums">{formatNumber(a.impressions, user.locale)}</td>
                            <td className="py-2.5 text-right tabular-nums">{formatNumber(a.clicks, user.locale)} ({a.ctr}%)</td>
                            <td className="py-2.5 text-right tabular-nums">{a.conversions}</td>
                            <td className="py-2.5 text-right font-black text-emerald-700 tabular-nums">{a.roas}x</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* =============== SOCIAL =============== */}
            {tab === "social" && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {report.socialByPlatform.map((p) => (
                    <div key={p.platform} className="jelly-card-rose rounded-2xl p-4">
                      <p className="text-xs font-extrabold text-[#240B52]">{p.platform}</p>
                      <p className="mt-1 text-lg font-black text-[#240B52]">{p.published}/{p.posts} posts</p>
                      <p className="text-[11px] text-slate-600">{formatNumber(p.reach, user.locale)} reach · {formatNumber(p.engagements, user.locale)} eng.</p>
                    </div>
                  ))}
                </div>
                <div className="jelly-surface p-5">
                  <h2 className="jelly-text-display mb-3 text-[20px] text-[#240B52]">Social Posts Detail</h2>
                  {report.socialDetail.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">No social posts recorded yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[680px] text-left text-xs">
                        <thead>
                          <tr className="border-b border-violet-100 text-[10.5px] font-extrabold uppercase text-violet-800/70">
                            <th className="py-2.5">Title</th>
                            <th className="py-2.5">Platform</th>
                            <th className="py-2.5">Status</th>
                            <th className="py-2.5 text-right">Reach</th>
                            <th className="py-2.5 text-right">Likes</th>
                            <th className="py-2.5 text-right">Comments</th>
                            <th className="py-2.5 text-right">Shares</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-violet-50">
                          {report.socialDetail.map((p) => (
                            <tr key={p.id} className="hover:bg-violet-50/40">
                              <td className="py-2.5 font-extrabold text-[#240B52]">{p.title}</td>
                              <td className="py-2.5">{p.platform}</td>
                              <td className="py-2.5"><span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${statusBadge(p.status)}`}>{p.status}</span></td>
                              <td className="py-2.5 text-right tabular-nums">{formatNumber(p.reach, user.locale)}</td>
                              <td className="py-2.5 text-right tabular-nums">{p.likes}</td>
                              <td className="py-2.5 text-right tabular-nums">{p.comments}</td>
                              <td className="py-2.5 text-right tabular-nums">{p.shares}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* =============== MESSAGING =============== */}
            {tab === "messaging" && (
              <div className="jelly-surface p-5">
                <h2 className="jelly-text-display mb-3 text-[20px] text-[#240B52]">
                  Bulk Messaging Broadcasts ({report.messagingDetail.length})
                </h2>
                {report.messagingDetail.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">No broadcasts sent yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-violet-100 text-[10.5px] font-extrabold uppercase text-violet-800/70">
                          <th className="py-2.5">Title</th>
                          <th className="py-2.5">Channel</th>
                          <th className="py-2.5">Status</th>
                          <th className="py-2.5 text-right">Recipients</th>
                          <th className="py-2.5 text-right">Delivered</th>
                          <th className="py-2.5 text-right">Failed</th>
                          <th className="py-2.5 text-right">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-violet-50">
                        {report.messagingDetail.map((m) => (
                          <tr key={m.id} className="hover:bg-violet-50/40">
                            <td className="py-2.5 font-extrabold text-[#240B52]">{m.title}</td>
                            <td className="py-2.5"><ChannelBadge channel={m.channel} /></td>
                            <td className="py-2.5"><span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${statusBadge(m.status)}`}>{m.status}</span></td>
                            <td className="py-2.5 text-right tabular-nums">{m.recipients}</td>
                            <td className="py-2.5 text-right text-emerald-700 font-bold tabular-nums">{m.delivered}</td>
                            <td className="py-2.5 text-right text-rose-600 font-bold tabular-nums">{m.failed}</td>
                            <td className="py-2.5 text-right text-slate-500">{formatDate(m.sentAt || m.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* =============== GAMIFICATION =============== */}
            {tab === "gamification" && (
              <div className="jelly-surface p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="jelly-text-display text-[20px] text-[#240B52]">
                    Gamification Performance ({report.gamificationGames.length} games)
                  </h2>
                  <span className="rounded-full bg-pink-100 px-3 py-1 text-xs font-extrabold text-pink-800">
                    {report.gamificationSummary.totalPlays} plays · {report.gamificationSummary.rewardsWon} won · {report.gamificationSummary.redeemedCount} redeemed ({report.gamificationSummary.redemptionRate}%)
                  </span>
                </div>
                {report.gamificationGames.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">No Spin &amp; Win or Jelly Pop games yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[740px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-violet-100 text-[10.5px] font-extrabold uppercase text-violet-800/70">
                          <th className="py-2.5">Game</th>
                          <th className="py-2.5">Type</th>
                          <th className="py-2.5">Status</th>
                          <th className="py-2.5 text-right">Plays</th>
                          <th className="py-2.5 text-right">Won</th>
                          <th className="py-2.5 text-right">Redeemed</th>
                          <th className="py-2.5 text-right">WA Sent</th>
                          <th className="py-2.5 text-right">Dashboard</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-violet-50">
                        {report.gamificationGames.map((g) => (
                          <tr key={g.id} className="hover:bg-violet-50/40">
                            <td className="py-2.5 font-extrabold text-[#240B52]">{g.name}</td>
                            <td className="py-2.5">{g.gameType === "JELLY_POP" ? "Jelly Pop Rush" : "Spin & Win"}</td>
                            <td className="py-2.5"><span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${statusBadge(g.status)}`}>{g.status}</span></td>
                            <td className="py-2.5 text-right tabular-nums">{g.plays}</td>
                            <td className="py-2.5 text-right tabular-nums">{g.won}</td>
                            <td className="py-2.5 text-right font-bold text-emerald-700 tabular-nums">{g.redeemed} ({g.redemptionRate}%)</td>
                            <td className="py-2.5 text-right tabular-nums">{g.waSent}</td>
                            <td className="py-2.5 text-right">
                              <Link href={`/gamification/${g.id}`} className="inline-flex items-center gap-1 font-bold text-violet-700 hover:underline">
                                Open <ExternalLink className="h-3 w-3" />
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* =============== LOYALTY =============== */}
            {tab === "loyalty" && (
              <div className="space-y-4">
                <div className="jelly-surface p-5">
                  <h2 className="jelly-text-display mb-3 text-[20px] text-[#240B52]">
                    Cashback Programs ({report.loyaltyProgramsDetail.length})
                  </h2>
                  {report.loyaltyProgramsDetail.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500">No loyalty programs yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[640px] text-left text-xs">
                        <thead>
                          <tr className="border-b border-violet-100 text-[10.5px] font-extrabold uppercase text-violet-800/70">
                            <th className="py-2.5">Program</th>
                            <th className="py-2.5">Status</th>
                            <th className="py-2.5 text-right">Members</th>
                            <th className="py-2.5 text-right">Issued</th>
                            <th className="py-2.5 text-right">Redeemed</th>
                            <th className="py-2.5 text-right">Revenue</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-violet-50">
                          {report.loyaltyProgramsDetail.map((p) => (
                            <tr key={p.id} className="hover:bg-violet-50/40">
                              <td className="py-2.5 font-extrabold text-[#240B52]">{p.name}</td>
                              <td className="py-2.5"><span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${statusBadge(p.isActive ? "ACTIVE" : "PAUSED")}`}>{p.isActive ? "ACTIVE" : "PAUSED"}</span></td>
                              <td className="py-2.5 text-right tabular-nums">{p.members}</td>
                              <td className="py-2.5 text-right font-bold text-emerald-700 tabular-nums">{formatMajorMoney(p.issued, user.currency, user.locale)}</td>
                              <td className="py-2.5 text-right font-bold text-pink-600 tabular-nums">{formatMajorMoney(p.redeemed, user.currency, user.locale)}</td>
                              <td className="py-2.5 text-right font-black text-[#240B52] tabular-nums">{formatMajorMoney(p.revenue, user.currency, user.locale)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="jelly-surface p-5">
                  <h2 className="jelly-text-display mb-3 text-[18px] text-[#240B52]">Recent Cashback Ledger</h2>
                  {report.loyaltyTransactionsDetail.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500">No cashback transactions yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[700px] text-left text-xs">
                        <thead>
                          <tr className="border-b border-violet-100 text-[10.5px] font-extrabold uppercase text-violet-800/70">
                            <th className="py-2.5">Customer</th>
                            <th className="py-2.5">Order</th>
                            <th className="py-2.5">Type</th>
                            <th className="py-2.5 text-right">Cashback</th>
                            <th className="py-2.5 text-right">Balance</th>
                            <th className="py-2.5">WhatsApp</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-violet-50">
                          {report.loyaltyTransactionsDetail.slice(0, 25).map((t) => (
                            <tr key={t.id} className="hover:bg-violet-50/40">
                              <td className="py-2.5"><p className="font-bold text-[#240B52]">{t.customerName}</p><p className="text-[10.5px] text-slate-500">{t.customerPhone}</p></td>
                              <td className="py-2.5">{t.orderRef}</td>
                              <td className="py-2.5"><span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${statusBadge(t.type)}`}>{t.type}</span></td>
                              <td className="py-2.5 text-right font-bold tabular-nums">{t.type === "EARN" ? "+" : "-"}{formatMajorMoney(t.amount, user.currency, user.locale)}</td>
                              <td className="py-2.5 text-right tabular-nums">{formatMajorMoney(t.balanceAfter, user.currency, user.locale)}</td>
                              <td className="py-2.5"><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${statusBadge(t.whatsappStatus)}`}>{t.whatsappStatus}</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* =============== CRM LEADS =============== */}
            {tab === "leads" && (
              <div className="jelly-surface p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="jelly-text-display text-[20px] text-[#240B52]">
                    CRM Leads ({report.totalLeads})
                  </h2>
                  <div className="flex flex-wrap gap-1.5">
                    {report.leadsBySource.map((s) => (
                      <span key={s.source} className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[10.5px] font-bold text-violet-800">
                        {s.source}: {s.count}
                      </span>
                    ))}
                  </div>
                </div>
                {report.leadsDetail.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">No leads captured yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-violet-100 text-[10.5px] font-extrabold uppercase text-violet-800/70">
                          <th className="py-2.5">Lead</th>
                          <th className="py-2.5">Source</th>
                          <th className="py-2.5">Stage</th>
                          <th className="py-2.5 text-right">Est. Value</th>
                          <th className="py-2.5 text-right">Created</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-violet-50">
                        {report.leadsDetail.map((l) => (
                          <tr key={l.id} className="hover:bg-violet-50/40">
                            <td className="py-2.5"><p className="font-extrabold text-[#240B52]">{l.fullName}</p><p className="text-[10.5px] text-slate-500">{l.phone || l.email || "-"}</p></td>
                            <td className="py-2.5">{l.sourceChannel}</td>
                            <td className="py-2.5"><span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${statusBadge(l.stage)}`}>{l.stage}</span></td>
                            <td className="py-2.5 text-right font-bold tabular-nums">{formatCurrency(l.estimatedValueCents, user.currency, user.locale)}</td>
                            <td className="py-2.5 text-right text-slate-500">{formatDate(l.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* =============== BILLING =============== */}
            {tab === "billing" && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="jelly-card-violet rounded-2xl p-4"><p className="text-[10.5px] font-bold text-slate-500">Quotes / Invoices</p><p className="mt-1 text-xl font-black text-[#240B52]">{report.billingSummary.totalQuotes} / {report.billingSummary.totalInvoices}</p></div>
                  <div className="jelly-card-sky rounded-2xl p-4"><p className="text-[10.5px] font-bold text-slate-500">Total Billed</p><p className="mt-1 text-xl font-black text-[#240B52]">{formatCurrency(report.billingSummary.totalBilledCents, user.currency, user.locale)}</p></div>
                  <div className="jelly-card-mint rounded-2xl p-4"><p className="text-[10.5px] font-bold text-emerald-700">Paid</p><p className="mt-1 text-xl font-black text-emerald-700">{formatCurrency(report.billingSummary.totalPaidCents, user.currency, user.locale)}</p></div>
                  <div className="jelly-card-amber rounded-2xl p-4"><p className="text-[10.5px] font-bold text-amber-800">Pending</p><p className="mt-1 text-xl font-black text-amber-800">{formatCurrency(report.billingSummary.totalPendingCents, user.currency, user.locale)}</p></div>
                </div>
                <div className="jelly-surface p-5">
                  <h2 className="jelly-text-display mb-3 text-[20px] text-[#240B52]">Quotes &amp; Invoices</h2>
                  {report.billingDocumentsDetail.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">No billing documents yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[720px] text-left text-xs">
                        <thead>
                          <tr className="border-b border-violet-100 text-[10.5px] font-extrabold uppercase text-violet-800/70">
                            <th className="py-2.5">Doc #</th>
                            <th className="py-2.5">Client</th>
                            <th className="py-2.5">Type / Status</th>
                            <th className="py-2.5 text-right">Total</th>
                            <th className="py-2.5 text-right">Paid</th>
                            <th className="py-2.5 text-right">Pending</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-violet-50">
                          {report.billingDocumentsDetail.map((d) => (
                            <tr key={d.id} className="hover:bg-violet-50/40">
                              <td className="py-2.5 font-mono font-bold text-[#240B52]">{d.docNumber}</td>
                              <td className="py-2.5 font-bold">{d.clientName}</td>
                              <td className="py-2.5"><span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${statusBadge(d.status)}`}>{d.docType} · {d.status}</span></td>
                              <td className="py-2.5 text-right font-bold tabular-nums">{formatCurrency(d.totalCents, user.currency, user.locale)}</td>
                              <td className="py-2.5 text-right text-emerald-700 font-bold tabular-nums">{formatCurrency(d.amountPaidCents, user.currency, user.locale)}</td>
                              <td className="py-2.5 text-right text-amber-700 font-bold tabular-nums">{formatCurrency(d.pendingCents, user.currency, user.locale)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* =============== WALLET =============== */}
            {tab === "wallet" && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="jelly-card-mint rounded-2xl p-4"><p className="text-[10.5px] font-bold text-emerald-700">Available Balance</p><p className="mt-1 text-xl font-black text-emerald-800">{formatCurrency(report.walletSummary.balanceCents, report.walletSummary.currency, user.locale)}</p></div>
                  <div className="jelly-card-amber rounded-2xl p-4"><p className="text-[10.5px] font-bold text-amber-800">Reserved</p><p className="mt-1 text-xl font-black text-amber-800">{formatCurrency(report.walletSummary.reservedCents, report.walletSummary.currency, user.locale)}</p></div>
                  <div className="jelly-card-sky rounded-2xl p-4"><p className="text-[10.5px] font-bold text-sky-800">Total Top-Ups</p><p className="mt-1 text-xl font-black text-[#240B52]">{formatCurrency(report.walletSummary.totalToppedUpCents, report.walletSummary.currency, user.locale)}</p></div>
                  <div className="jelly-card-rose rounded-2xl p-4"><p className="text-[10.5px] font-bold text-pink-700">Total Spent</p><p className="mt-1 text-xl font-black text-pink-700">{formatCurrency(report.walletSummary.totalSpentCents, report.walletSummary.currency, user.locale)}</p></div>
                </div>
                <div className="jelly-surface p-5">
                  <h2 className="jelly-text-display mb-3 text-[20px] text-[#240B52]">Wallet Transactions</h2>
                  {report.walletTransactions.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">No wallet transactions yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[680px] text-left text-xs">
                        <thead>
                          <tr className="border-b border-violet-100 text-[10.5px] font-extrabold uppercase text-violet-800/70">
                            <th className="py-2.5">Description</th>
                            <th className="py-2.5">Type</th>
                            <th className="py-2.5">Status</th>
                            <th className="py-2.5 text-right">Amount</th>
                            <th className="py-2.5 text-right">Balance After</th>
                            <th className="py-2.5 text-right">Date</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-violet-50">
                          {report.walletTransactions.map((w) => (
                            <tr key={w.id} className="hover:bg-violet-50/40">
                              <td className="py-2.5 font-bold text-[#240B52]">{w.description}</td>
                              <td className="py-2.5">{w.type}</td>
                              <td className="py-2.5"><span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${statusBadge(w.status)}`}>{w.status}</span></td>
                              <td className="py-2.5 text-right font-bold tabular-nums">{formatCurrency(w.amountCents, report.walletSummary.currency, user.locale)}</td>
                              <td className="py-2.5 text-right tabular-nums">{formatCurrency(w.balanceAfterCents, report.walletSummary.currency, user.locale)}</td>
                              <td className="py-2.5 text-right text-slate-500">{formatDate(w.createdAt)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* =============== AUTOMATION =============== */}
            {tab === "automation" && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="jelly-card-violet rounded-2xl p-4"><p className="text-[10.5px] font-bold text-slate-500">Active Workflows</p><p className="mt-1 text-xl font-black text-[#240B52]">{report.automationSummary.activeWorkflows}/{report.automationSummary.totalWorkflows}</p></div>
                  <div className="jelly-card-mint rounded-2xl p-4"><p className="text-[10.5px] font-bold text-emerald-700">Total Runs</p><p className="mt-1 text-xl font-black text-emerald-700">{report.automationSummary.totalExecutions}</p></div>
                  <div className="jelly-card-sky rounded-2xl p-4"><p className="text-[10.5px] font-bold text-sky-800">AI Replies Sent</p><p className="mt-1 text-xl font-black text-[#240B52]">{report.automationSummary.aiRepliesSent}</p></div>
                  <div className="jelly-card-amber rounded-2xl p-4"><p className="text-[10.5px] font-bold text-amber-800">Pending Review</p><p className="mt-1 text-xl font-black text-amber-800">{report.automationSummary.aiRepliesPending}</p></div>
                </div>
                <div className="jelly-surface p-5">
                  <h2 className="jelly-text-display mb-3 text-[20px] text-[#240B52]">Automation Workflows</h2>
                  {report.automationWorkflows.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">No automation workflows yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[640px] text-left text-xs">
                        <thead>
                          <tr className="border-b border-violet-100 text-[10.5px] font-extrabold uppercase text-violet-800/70">
                            <th className="py-2.5">Workflow</th>
                            <th className="py-2.5">Trigger</th>
                            <th className="py-2.5">Channel</th>
                            <th className="py-2.5">Status</th>
                            <th className="py-2.5 text-right">Runs</th>
                            <th className="py-2.5 text-right">Last Run</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-violet-50">
                          {report.automationWorkflows.map((w) => (
                            <tr key={w.id} className="hover:bg-violet-50/40">
                              <td className="py-2.5 font-extrabold text-[#240B52]">{w.name}</td>
                              <td className="py-2.5">{w.triggerType}</td>
                              <td className="py-2.5">{w.actionChannel}</td>
                              <td className="py-2.5"><span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${statusBadge(w.isActive ? "ACTIVE" : "PAUSED")}`}>{w.isActive ? "ACTIVE" : "PAUSED"}</span></td>
                              <td className="py-2.5 text-right font-bold tabular-nums">{w.executionCount}</td>
                              <td className="py-2.5 text-right text-slate-500">{w.lastExecutedAt ? formatDate(w.lastExecutedAt) : "-"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
