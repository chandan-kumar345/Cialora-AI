"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BarChart2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  MoreHorizontal,
  MousePointerClick,
  Send,
  Sparkles,
  Target,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { BestIcon } from "@/components/landing/BestIcons";
import {
  PALETTES,
  RoleIconKey,
  RolePalette,
} from "@/components/landing/cialoraData";
import { GooSurface } from "@/components/landing/GooSurface";
import { JellyCanvas } from "@/components/landing/JellyCanvas";
import { SplitHeadline } from "@/components/landing/SplitTextReveal";
import {
  CampaignDonutChart,
  PerformanceSeriesPoint,
  PerformanceSplineChart,
} from "@/components/PerformanceCharts";
import {
  CampaignDetailModal,
  CampaignRecord,
  CampaignThumbnail,
  RecordTelemetryModal,
} from "@/components/CampaignModals";
import { ChannelBadge, StatusBadge, TypeBadge } from "@/components/ChannelBadge";
import { useWorkspace } from "@/components/WorkspaceProvider";
import {
  formatCurrency,
  formatDate,
  formatNumber,
  getCurrencyMeta,
} from "@/lib/format";

interface PerformancePayload {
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
  series: PerformanceSeriesPoint[];
}

interface OverviewPayload {
  total: number;
  active: number;
  scheduled: number;
  completed: number;
  drafts: number;
}

interface DashboardModuleCard {
  id: string;
  themeKey: string;
  title: string;
  word: string;
  desc: string;
  href: string;
  ctaLabel: string;
  icon: RoleIconKey;
  palette: RolePalette;
  softJellyA: string;
  softJellyB: string;
  softWordColor: string;
}

const QUICK_MODULES: DashboardModuleCard[] = [
  {
    id: "campaigns",
    themeKey: "rose",
    title: "Campaigns",
    word: "CAMPAIGN",
    desc: "Create & launch omnichannel campaigns",
    href: "/campaigns",
    ctaLabel: "Create Campaign",
    icon: "megaphone",
    palette: PALETTES.rose,
    softJellyA: "#FF5C9D",
    softJellyB: "#DB2777",
    softWordColor: "rgba(190, 24, 93, 0.36)",
  },
  {
    id: "social",
    themeKey: "berry",
    title: "Viral Reels",
    word: "REELS",
    desc: "Script, publish & schedule vertical reels",
    href: "/social",
    ctaLabel: "Open Reels Studio",
    icon: "reels",
    palette: PALETTES.berry,
    softJellyA: "#9D7BFF",
    softJellyB: "#6D28D9",
    softWordColor: "rgba(91, 33, 182, 0.38)",
  },
  {
    id: "ads",
    themeKey: "ice",
    title: "Ads Manager",
    word: "ADS RUN",
    desc: "Run & optimize Meta and Google ad budgets",
    href: "/ads",
    ctaLabel: "Manage Paid Ads",
    icon: "ads",
    palette: PALETTES.ice,
    softJellyA: "#38BDF8",
    softJellyB: "#1D4ED8",
    softWordColor: "rgba(29, 78, 216, 0.36)",
  },
  {
    id: "messaging",
    themeKey: "mint",
    title: "Messaging",
    word: "MESSAGING",
    desc: "Send WhatsApp, SMS & Email broadcasts",
    href: "/messaging",
    ctaLabel: "Open Broadcasts",
    icon: "message",
    palette: PALETTES.mint,
    softJellyA: "#2DD4BF",
    softJellyB: "#059669",
    softWordColor: "rgba(4, 120, 87, 0.36)",
  },
  {
    id: "leads",
    themeKey: "sunshine",
    title: "Leads CRM",
    word: "LEADS",
    desc: "Capture, qualify & convert hot buyers",
    href: "/leads",
    ctaLabel: "View Leads CRM",
    icon: "leads",
    palette: PALETTES.sunshine,
    softJellyA: "#FBBF24",
    softJellyB: "#D97706",
    softWordColor: "rgba(180, 83, 9, 0.36)",
  },
  {
    id: "automation",
    themeKey: "lavender",
    title: "Automation",
    word: "AUTOMATE",
    desc: "Trigger instant 24/7 customer journeys",
    href: "/automation",
    ctaLabel: "Build Flows",
    icon: "automation",
    palette: PALETTES.lavender,
    softJellyA: "#818CF8",
    softJellyB: "#4338CA",
    softWordColor: "rgba(67, 56, 202, 0.36)",
  },
];

export function DashboardClient({
  initialPerformance,
  initialOverview,
  initialCampaigns,
}: {
  initialPerformance: PerformancePayload;
  initialOverview: OverviewPayload;
  initialCampaigns: CampaignRecord[];
}) {
  const { user, openAiAssistant } = useWorkspace();
  const [range, setRange] = useState(initialPerformance.range || "30d");
  const [performance, setPerformance] =
    useState<PerformancePayload>(initialPerformance);
  const [overview, setOverview] = useState<OverviewPayload>(initialOverview);
  const [campaigns, setCampaigns] =
    useState<CampaignRecord[]>(initialCampaigns);
  const [loadingPerf, setLoadingPerf] = useState(false);

  const [activeModIdx, setActiveModIdx] = useState(0);
  const [morphSignal, setMorphSignal] = useState(0);
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [rangeMenuOpen, setRangeMenuOpen] = useState(false);
  const [detailCampaign, setDetailCampaign] =
    useState<CampaignRecord | null>(null);
  const [telemetryCampaign, setTelemetryCampaign] =
    useState<CampaignRecord | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const activeMod = QUICK_MODULES[activeModIdx];
  // Calm Pearl-Glass dashboard chrome; only the 3D Hero jelly morphs smoothly across pastel module tints
  const palette = {
    bg: "#F6F3FF",
    spot: "#ECE4FF",
    wall: "#FAF8FF",
    ink: "#160A36",
    muted: "#4A337D",
    jellyA: activeMod.softJellyA,
    jellyB: activeMod.softJellyB,
    jellyRim: "#EDE9FE",
    darkPill: "#1A0D3D",
    darkPillEdge: "#351A73",
    accent: "#6D28D9",
    wordColor: activeMod.softWordColor,
    wordStrokeColor: "rgba(255, 255, 255, 0.85)",
  };

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setActiveModIdx((prev) => (prev + 1) % QUICK_MODULES.length);
      setMorphSignal((s) => s + 1);
    }, 10000);

    return () => window.clearInterval(timer);
  }, []);

  const refreshAll = useCallback(
    async (selectedRange = range) => {
      setLoadingPerf(true);
      try {
        const [perfRes, ovRes, campRes] = await Promise.all([
          fetch(`/api/analytics/performance?range=${selectedRange}`, {
            cache: "no-store",
          }),
          fetch("/api/analytics/overview", { cache: "no-store" }),
          fetch("/api/campaigns?limit=5", { cache: "no-store" }),
        ]);

        if (perfRes.ok) setPerformance(await perfRes.json());
        if (ovRes.ok) setOverview(await ovRes.json());
        if (campRes.ok) {
          const cData = await campRes.json();
          setCampaigns(cData.campaigns ?? []);
        }
      } finally {
        setLoadingPerf(false);
      }
    },
    [range]
  );

  useEffect(() => {
    refreshAll(range);
  }, [range, refreshAll]);

  const handleDeleteCampaign = async (id: string) => {
    setOpenMenuId(null);
    const res = await fetch(`/api/campaigns/${id}`, { method: "DELETE" });
    if (res.ok) {
      refreshAll(range);
    }
  };

  const currencyMeta = getCurrencyMeta(user.currency);

  const formatDelta = (delta: number | null) => {
    if (delta === null) return "0%";
    const prefix = delta > 0 ? "↑ +" : delta < 0 ? "↓ " : "";
    return `${prefix}${Math.abs(delta)}%`;
  };

  const kpiCards = [
    {
      label: "Messages Sent",
      value: formatNumber(performance.totals.sent, user.locale),
      sub: formatDelta(performance.deltas.sentPct),
      subTone:
        (performance.deltas.sentPct ?? 0) >= 0
          ? "text-emerald-600"
          : "text-rose-600",
      cardBg: "from-[#F5F0FF]/90 to-white/90 border-white",
      iconBg: "bg-gradient-to-br from-[#8B5CF6] to-[#6D28D9] text-white",
      icon: Send,
    },
    {
      label: "Delivered",
      value: formatNumber(performance.totals.delivered, user.locale),
      sub: `${performance.totals.deliveryRate}%`,
      subTone: "text-emerald-600",
      cardBg: "from-[#E8FCF1]/90 to-white/90 border-white",
      iconBg: "bg-gradient-to-br from-[#10B981] to-[#059669] text-white",
      icon: CheckCircle2,
    },
    {
      label: "Clicks",
      value: formatNumber(performance.totals.clicks, user.locale),
      sub: formatDelta(performance.deltas.clicksPct),
      subTone:
        (performance.deltas.clicksPct ?? 0) >= 0
          ? "text-emerald-600"
          : "text-rose-600",
      cardBg: "from-[#EAF3FF]/90 to-white/90 border-white",
      iconBg: "bg-gradient-to-br from-[#0EA5E9] to-[#2563EB] text-white",
      icon: MousePointerClick,
    },
    {
      label: "Leads",
      value: formatNumber(performance.totals.leads, user.locale),
      sub: formatDelta(performance.deltas.leadsPct),
      subTone:
        (performance.deltas.leadsPct ?? 0) >= 0
          ? "text-emerald-600"
          : "text-rose-600",
      cardBg: "from-[#FFF6DB]/90 to-white/90 border-white",
      iconBg: "bg-gradient-to-br from-[#F59E0B] to-[#EA580C] text-white",
      icon: Users,
    },
    {
      label: "Revenue",
      value: formatCurrency(
        performance.totals.revenueCents,
        user.currency,
        user.locale
      ),
      sub: formatDelta(performance.deltas.revenuePct),
      subTone:
        (performance.deltas.revenuePct ?? 0) >= 0
          ? "text-emerald-600"
          : "text-rose-600",
      cardBg: "from-[#FFE8F2]/90 to-white/90 border-white",
      iconBg: "bg-gradient-to-br from-[#FF3B8E] to-[#C026D3] text-white",
      currencyBadge: currencyMeta.symbol,
    },
  ];

  return (
    <div className="space-y-4">
      {/* 1. Interactive Jelly-Morphism AI Command Hero Banner */}
      <GooSurface
        variant="tinted"
        shape="card"
        tintColor={`${palette.wall}F2`}
        accentColor={`${palette.bg}D8`}
        bulge={2.4}
        className="backdrop-blur-xl transition-colors duration-700"
        contentClassName="px-5 py-5 sm:px-8 sm:py-6"
      >
        <div className="grid grid-cols-1 items-center gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <SplitHeadline
              as="h2"
              text="Run Smarter Campaigns, Grow Your Business"
              className="font-display text-[clamp(1.6rem,3vw,2.45rem)] font-black leading-[1.06] tracking-[-0.03em]"
            />

            <p
              className="mt-2.5 max-w-[540px] text-xs font-medium leading-relaxed sm:text-[13.5px]"
              style={{ color: palette.muted }}
            >
              {activeMod.desc} &mdash; Cielora orchestrates every campaign channel automatically.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link href="/campaigns/new" className="focus:outline-none">
                <GooSurface
                  variant="dark"
                  shape="pill"
                  interactive
                  tintColor={palette.darkPillEdge}
                  accentColor={palette.darkPill}
                  contentClassName="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-black text-white"
                >
                  <span className="font-display">Create Campaign</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={2.2} />
                </GooSurface>
              </Link>

              {activeMod.href !== "/campaigns" && (
                <Link href={activeMod.href} className="focus:outline-none">
                  <GooSurface
                    variant="light"
                    shape="pill"
                    interactive
                    contentClassName="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-extrabold"
                  >
                    <span style={{ color: palette.ink }}>{activeMod.ctaLabel}</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </GooSurface>
                </Link>
              )}

              <button
                type="button"
                onClick={() => setFeaturesOpen(true)}
                className="cursor-pointer focus:outline-none"
              >
                <GooSurface
                  variant="light"
                  shape="pill"
                  interactive
                  contentClassName="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold"
                >
                  <span style={{ color: palette.ink }}>Explore Features</span>
                </GooSurface>
              </button>
            </div>
          </div>

          {/* Right Live Interactive 3D Sculpted Jelly Showcase */}
          <div className="relative h-[240px] w-full sm:h-[275px] lg:col-span-5">
            <JellyCanvas
              mode="companion"
              colorA={palette.jellyA}
              colorB={palette.jellyB}
              bgWord={activeMod.word}
              bgWordColor={palette.wordColor}
              bgWordStrokeColor={palette.wordStrokeColor}
              icon={activeMod.icon}
              roleLabel={activeMod.title}
              morphSignal={morphSignal}
              showFluidBackdrop={false}
              enableColorWave={false}
              fluidColor={palette.spot}
              showEyes
              interactive
            />
          </div>
        </div>
      </GooSurface>

      {/* 2. 6 Wet-Glass Quick Module Shortcut Cards */}
      <section aria-label="Quick module shortcuts">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {QUICK_MODULES.map((mod) => (
            <Link
              key={mod.id}
              href={mod.href}
              className="group relative overflow-hidden rounded-[24px] border border-white/90 bg-white/75 p-4 shadow-[0_10px_28px_-14px_rgba(31,15,66,0.14)] backdrop-blur-md transition-all duration-300 hover:-translate-y-1 hover:bg-white/90 hover:shadow-[0_18px_36px_-14px_rgba(31,15,66,0.2)]"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-5 -top-5 h-20 w-20 rounded-full opacity-45 blur-xl transition-opacity group-hover:opacity-75"
                style={{ backgroundColor: mod.palette.spot }}
              />
              <div className="relative flex items-center justify-between">
                <span
                  className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/90 shadow-sm transition-transform duration-300 group-hover:scale-110"
                  style={{
                    background: `linear-gradient(145deg, ${mod.palette.wall}, ${mod.palette.spot})`,
                  }}
                >
                  <BestIcon
                    icon={mod.icon}
                    className="h-6 w-6"
                    accentA={mod.palette.jellyA}
                    accentB={mod.palette.jellyB}
                  />
                </span>
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/90 bg-white/85 text-slate-500 transition-colors group-hover:bg-slate-900 group-hover:text-white">
                  <ChevronRight className="h-4 w-4" strokeWidth={2.2} />
                </span>
              </div>
              <h3 className="relative mt-3 font-display text-sm font-black tracking-tight text-slate-900">
                {mod.title}
              </h3>
              <p className="relative mt-0.5 text-[11px] leading-snug text-slate-600">
                {mod.desc}
              </p>
            </Link>
          ))}
        </div>
      </section>

      {/* 3. Row 1: Marketing Performance (8 cols) + Campaign Overview (4 cols) */}
      <section className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
        {/* Marketing Performance Glass Card */}
        <div className="xl:col-span-8 rounded-[28px] border border-white/90 bg-white/80 p-5 shadow-[0_14px_34px_-16px_rgba(31,15,66,0.14)] backdrop-blur-lg">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span
                className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white shadow-xs"
                style={{
                  background: `linear-gradient(145deg, ${palette.wall}, ${palette.spot})`,
                  color: palette.accent,
                }}
              >
                <BarChart2 className="h-5 w-5" strokeWidth={2} />
              </span>
              <h2 className="font-display text-base font-black text-slate-900 sm:text-lg">
                Marketing Performance
              </h2>
              {loadingPerf && (
                <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-bold text-violet-600 shadow-2xs">
                  Syncing...
                </span>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                aria-label="Analytics time range"
                aria-expanded={rangeMenuOpen}
                onClick={() => setRangeMenuOpen((v) => !v)}
                className="inline-flex items-center gap-2 rounded-full border border-white/90 bg-white/90 px-4 py-2 text-xs font-bold text-slate-700 shadow-xs transition hover:bg-white focus:outline-none"
              >
                <Calendar className="h-4 w-4 text-slate-500" />
                <span>
                  {range === "7d"
                    ? "Last 7 Days"
                    : range === "90d"
                      ? "Last 90 Days"
                      : range === "1y"
                        ? "This Year"
                        : "Last 30 Days"}
                </span>
                <ChevronDown className="h-4 w-4 text-slate-500" />
              </button>
              {rangeMenuOpen && (
                <div className="absolute right-0 top-11 z-20 w-40 rounded-2xl border border-white/90 bg-white/95 p-1.5 shadow-xl backdrop-blur-md">
                  {[
                    { value: "7d", label: "Last 7 Days" },
                    { value: "30d", label: "Last 30 Days" },
                    { value: "90d", label: "Last 90 Days" },
                    { value: "1y", label: "This Year" },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setRange(opt.value);
                        setRangeMenuOpen(false);
                      }}
                      className={`block w-full rounded-xl px-3 py-1.5 text-left text-xs font-bold ${
                        range === opt.value
                          ? "bg-slate-900 text-white"
                          : "text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 5 Wet-Glass KPI Capsules */}
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {kpiCards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className={`flex flex-col justify-between rounded-2xl border bg-gradient-to-br ${card.cardBg} px-3 py-2.5 shadow-xs`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black shadow-sm ${card.iconBg}`}
                    >
                      {card.currencyBadge ? (
                        card.currencyBadge
                      ) : Icon ? (
                        <Icon className="h-3.5 w-3.5" strokeWidth={2.3} />
                      ) : null}
                    </span>
                    <span className={`text-[10.5px] font-extrabold ${card.subTone}`}>
                      {card.sub}
                    </span>
                  </div>
                  <div className="mt-2 font-display text-lg font-black leading-none tracking-tight text-slate-900 tabular-nums">
                    {card.value}
                  </div>
                  <div className="mt-1 text-[11px] font-bold leading-tight text-slate-600">
                    {card.label}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-2">
            <PerformanceSplineChart
              series={performance.series}
              hasData={performance.hasData}
              locale={user.locale}
              timezone={user.timezone}
            />
          </div>
        </div>

        {/* Campaign Overview Donut Glass Card */}
        <div className="xl:col-span-4 flex flex-col justify-center rounded-[28px] border border-white/90 bg-white/80 p-5 shadow-[0_14px_34px_-16px_rgba(31,15,66,0.14)] backdrop-blur-lg">
          <div className="flex items-center gap-3">
            <span
              className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white shadow-xs"
              style={{
                background: `linear-gradient(145deg, ${palette.wall}, ${palette.spot})`,
                color: palette.accent,
              }}
            >
              <Target className="h-5 w-5" strokeWidth={2} />
            </span>
            <h2 className="font-display text-base font-black text-slate-900 sm:text-lg">
              Campaign Overview
            </h2>
          </div>

          <div className="my-auto py-3">
            <CampaignDonutChart overview={overview} locale={user.locale} />
          </div>
        </div>
      </section>

      {/* 4. Row 2: Recent Campaigns (8 cols) + Cielora Jelly AI Assistant (4 cols) */}
      <section className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
        {/* Recent Campaigns Glass Table */}
        <div className="xl:col-span-8 rounded-[28px] border border-white/90 bg-white/80 p-5 shadow-[0_14px_34px_-16px_rgba(31,15,66,0.14)] backdrop-blur-lg">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span
                className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white shadow-xs"
                style={{
                  background: `linear-gradient(145deg, ${palette.wall}, ${palette.spot})`,
                  color: palette.accent,
                }}
              >
                <BestIcon
                  icon="megaphone"
                  className="h-5 w-5"
                  accentA={palette.jellyA}
                  accentB={palette.jellyB}
                />
              </span>
              <h2 className="font-display text-base font-black text-slate-900 sm:text-lg">
                Recent Campaigns
              </h2>
            </div>

            <Link
              href="/campaigns"
              className="inline-flex items-center gap-1 rounded-full bg-white/90 px-3 py-1.5 text-xs font-extrabold shadow-2xs transition hover:bg-white"
              style={{ color: palette.accent }}
            >
              <span>View All</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {campaigns.length === 0 ? (
            <div className="mt-4 rounded-3xl border border-dashed border-slate-300/80 bg-white/60 px-6 py-7 text-center">
              <p className="font-display text-base font-black text-slate-800">
                Your workspace has no campaigns yet
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-600">
                No dummy data is preloaded into your account. Create your first
                real campaign to track deliveries, clicks, leads, and revenue in{" "}
                {user.currency}.
              </p>
              <Link
                href="/campaigns/new"
                className="mt-4 inline-block focus:outline-none"
              >
                <GooSurface
                  variant="dark"
                  shape="pill"
                  interactive
                  tintColor={palette.darkPillEdge}
                  accentColor={palette.darkPill}
                  contentClassName="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-black text-white"
                >
                  <span className="font-display">Create First Campaign</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </GooSurface>
              </Link>
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-[11px]">
                <thead>
                  <tr className="border-b border-slate-200/70 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-2 pr-1.5">Campaign Name</th>
                    <th className="px-1 py-2">Channel</th>
                    <th className="px-1 py-2">Type</th>
                    <th className="px-1 py-2 text-right">Sent</th>
                    <th className="px-1 py-2 text-right">Delivered</th>
                    <th className="px-1 py-2 text-right">Clicks</th>
                    <th className="px-1 py-2 text-right">Leads</th>
                    <th className="px-1 py-2">Status</th>
                    <th className="py-2 pl-1 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50">
                  {campaigns.map((camp) => {
                    const delPct =
                      camp.sentCount > 0
                        ? Math.round(
                            (camp.deliveredCount / camp.sentCount) * 1000
                          ) / 10
                        : 0;
                    return (
                      <tr key={camp.id} className="hover:bg-white/65">
                        <td className="py-2 pr-1.5">
                          <div className="flex items-center gap-2">
                            <CampaignThumbnail
                              campaign={camp}
                              className="h-7 w-9 rounded-lg"
                            />
                            <div className="min-w-0">
                              <div className="max-w-[126px] truncate font-bold text-slate-900">
                                {camp.name}
                              </div>
                              <div className="whitespace-nowrap text-[9.5px] text-slate-500">
                                {formatDate(
                                  camp.createdAt,
                                  user.timezone,
                                  user.locale
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-1 py-2">
                          <ChannelBadge channel={camp.channel} />
                        </td>
                        <td className="px-1 py-2">
                          <TypeBadge type={camp.type} />
                        </td>
                        <td className="whitespace-nowrap px-1 py-2 text-right font-semibold tabular-nums text-slate-800">
                          {camp.sentCount > 0
                            ? formatNumber(camp.sentCount, user.locale)
                            : "—"}
                        </td>
                        <td className="whitespace-nowrap px-1 py-2 text-right tabular-nums">
                          {camp.deliveredCount > 0 ? (
                            <div>
                              <div className="font-semibold text-slate-800">
                                {formatNumber(camp.deliveredCount, user.locale)}
                              </div>
                              <div className="text-[9px] text-slate-500">
                                ({delPct}%)
                              </div>
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="whitespace-nowrap px-1 py-2 text-right font-semibold tabular-nums text-slate-800">
                          {formatNumber(camp.clickCount, user.locale)}
                        </td>
                        <td className="whitespace-nowrap px-1 py-2 text-right font-semibold tabular-nums text-slate-800">
                          {formatNumber(camp.leadCount, user.locale)}
                        </td>
                        <td className="px-1 py-2">
                          <StatusBadge status={camp.status} />
                        </td>
                        <td className="relative whitespace-nowrap py-2 pl-1 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              title="View campaign details"
                              onClick={() => setDetailCampaign(camp)}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-900"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              title="More actions"
                              onClick={() =>
                                setOpenMenuId((cur) =>
                                  cur === camp.id ? null : camp.id
                                )
                              }
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-900"
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </button>
                          </div>
                          {openMenuId === camp.id && (
                            <div className="absolute right-0 top-10 z-20 w-40 rounded-2xl border border-white/90 bg-white/95 p-1.5 text-left shadow-xl backdrop-blur-md">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setTelemetryCampaign(camp);
                                }}
                                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-violet-50 hover:text-violet-700"
                              >
                                <Activity className="h-3.5 w-3.5" />
                                <span>Record Telemetry</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteCampaign(camp.id)}
                                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Delete Campaign</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Cielora Jelly AI Assistant Card */}
        <GooSurface
          variant="tinted"
          shape="card"
          tintColor={`${palette.wall}EE`}
          accentColor={`${palette.bg}E6`}
          bulge={2}
          className="xl:col-span-4 backdrop-blur-xl transition-colors duration-700"
          contentClassName="flex h-full flex-col justify-between p-5"
        >
          <div className="flex items-center gap-3.5">
            <div className="h-[84px] w-[84px] shrink-0">
              <JellyCanvas
                mode="companion"
                colorA={palette.jellyA}
                colorB={palette.jellyB}
                icon="crown"
                showEyes
                interactive
              />
            </div>
            <div>
              <h2 className="font-display text-lg font-black text-slate-900">
                Cielora AI{" "}
                <span style={{ color: palette.accent }}>Assistant</span>
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-700">
                Ask for live ROI analysis, WhatsApp reply scripts, or ad budget
                optimization across your isolated data.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openAiAssistant()}
            className="mt-4 w-full cursor-pointer focus:outline-none"
          >
            <GooSurface
              variant="dark"
              shape="pill"
              interactive
              tintColor={palette.darkPillEdge}
              accentColor={palette.darkPill}
              contentClassName="flex items-center justify-center gap-2 py-2.5 text-xs font-black text-white"
            >
              <span className="font-display">Ask Cielora AI</span>
              <Sparkles className="h-4 w-4 text-amber-300" />
            </GooSurface>
          </button>
        </GooSurface>
      </section>

      <RecordTelemetryModal
        campaign={telemetryCampaign}
        currency={user.currency}
        onClose={() => setTelemetryCampaign(null)}
        onRecorded={() => refreshAll(range)}
      />

      <CampaignDetailModal
        campaign={detailCampaign}
        currency={user.currency}
        locale={user.locale}
        timezone={user.timezone}
        onClose={() => setDetailCampaign(null)}
      />

      {featuresOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setFeaturesOpen(false)}
          />
          <div className="relative z-10 w-full max-w-2xl rounded-3xl border border-white/90 bg-white/95 p-6 shadow-2xl backdrop-blur-xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-black text-slate-900">
                  Cielora AI Global Suite Modules
                </h2>
                <p className="text-xs text-slate-600">
                  Every module below operates on live APIs isolated to{" "}
                  <span className="font-bold text-violet-700">
                    {user.workspaceName}
                  </span>
                  .
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFeaturesOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {QUICK_MODULES.map((mod) => (
                <Link
                  key={mod.id}
                  href={mod.href}
                  onClick={() => setFeaturesOpen(false)}
                  className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 transition hover:border-violet-300 hover:bg-violet-50/40"
                >
                  <span
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white shadow-xs"
                    style={{
                      background: `linear-gradient(145deg, ${mod.palette.wall}, ${mod.palette.spot})`,
                    }}
                  >
                    <BestIcon
                      icon={mod.icon}
                      className="h-6 w-6"
                      accentA={mod.palette.jellyA}
                      accentB={mod.palette.jellyB}
                    />
                  </span>
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      {mod.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {mod.desc}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
