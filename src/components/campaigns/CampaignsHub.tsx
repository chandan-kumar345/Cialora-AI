"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  Copy,
  Eye,
  LayoutGrid,
  List,
  Megaphone,
  MoreHorizontal,
  MousePointerClick,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import {
  AUDIENCE_FILTER_LABEL,
  CHANNEL_LABEL_MAP,
  CampaignHubItem,
  STATUS_CARD_TINT,
} from "@/components/campaigns/types";
import { CampaignThumbnail } from "@/components/CampaignModals";
import {
  CampaignChannelCell,
  CampaignStatusPill,
} from "@/components/ChannelBadge";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatCurrency, formatDate, formatNumber } from "@/lib/format";
import { CAMPAIGN_CHANNELS } from "@/lib/validation";

interface OverviewCounts {
  total: number;
  active: number;
  scheduled: number;
  completed: number;
  drafts: number;
  paused: number;
}

export function CampaignsHub() {
  const router = useRouter();
  const { user } = useWorkspace();

  const [campaigns, setCampaigns] = useState<CampaignHubItem[]>([]);
  const [counts, setCounts] = useState<OverviewCounts>({
    total: 0,
    active: 0,
    scheduled: 0,
    completed: 0,
    drafts: 0,
    paused: 0,
  });
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [channelFilter, setChannelFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadCampaigns = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      if (channelFilter !== "ALL") qs.set("channel", channelFilter);
      if (search.trim()) qs.set("search", search.trim());

      const [campRes, ovRes] = await Promise.all([
        fetch(`/api/campaigns?${qs.toString()}`, { cache: "no-store" }),
        fetch("/api/analytics/overview", { cache: "no-store" }),
      ]);

      if (campRes.ok) {
        const data = await campRes.json();
        setCampaigns((data.campaigns ?? []) as CampaignHubItem[]);
      }
      if (ovRes.ok) {
        const ovData = await ovRes.json();
        setCounts({
          total: ovData.total ?? 0,
          active: ovData.active ?? 0,
          scheduled: ovData.scheduled ?? 0,
          completed: ovData.completed ?? 0,
          drafts: ovData.drafts ?? 0,
          paused: ovData.paused ?? 0,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, channelFilter, search]);

  useEffect(() => {
    const t = window.setTimeout(loadCampaigns, search ? 200 : 0);
    return () => window.clearTimeout(t);
  }, [loadCampaigns, search]);

  const totals = useMemo(() => {
    return campaigns.reduce(
      (acc, c) => {
        acc.sent += c.sentCount || 0;
        acc.delivered += c.deliveredCount || 0;
        acc.clicks += c.clickCount || 0;
        acc.leads += c.leadCount || 0;
        acc.revenueCents += c.revenueCents || 0;
        return acc;
      },
      { sent: 0, delivered: 0, clicks: 0, leads: 0, revenueCents: 0 }
    );
  }, [campaigns]);

  const handleLifecycle = async (
    id: string,
    action: "pause" | "resume" | "complete" | "duplicate"
  ) => {
    setOpenMenuId(null);
    setBusyId(id);
    try {
      const res = await fetch(`/api/campaigns/${id}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        if (action === "duplicate") {
          const data = await res.json();
          if (data.campaign?.id) {
            router.push(`/campaigns/${data.campaign.id}/edit`);
            return;
          }
        }
        await loadCampaigns();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setOpenMenuId(null);
    setBusyId(id);
    try {
      const res = await fetch(`/api/campaigns/${id}`, { method: "DELETE" });
      if (res.ok) await loadCampaigns();
    } finally {
      setBusyId(null);
    }
  };

  const tabs = [
    { key: "ALL", label: "All", count: counts.total },
    { key: "ACTIVE", label: "Active", count: counts.active },
    { key: "SCHEDULED", label: "Scheduled", count: counts.scheduled },
    { key: "DRAFT", label: "Drafts", count: counts.drafts },
    { key: "PAUSED", label: "Paused", count: counts.paused },
    { key: "COMPLETED", label: "Completed", count: counts.completed },
  ].filter((t) => t.key !== "PAUSED" || counts.paused > 0 || statusFilter === "PAUSED");

  return (
    <div className="space-y-5 pb-12">
      {/* Candy Jelly Hero Header + KPI Strip */}
      <div className="jelly-studio-canvas space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span className="flex h-13 w-13 items-center justify-center rounded-[20px] border-2 border-white bg-gradient-to-br from-fuchsia-500 via-violet-600 to-indigo-600 text-white shadow-lg shadow-violet-500/25">
              <Megaphone className="h-6 w-6" strokeWidth={2.2} />
            </span>
            <div>
              <h1 className="jelly-text-display text-[26px] leading-tight text-[#1E103D] sm:text-[32px]">
                Campaigns
              </h1>
              <p className="text-xs font-semibold text-slate-600 sm:text-sm">
                Build, launch &amp; track omnichannel broadcasts in one guided flow.
              </p>
            </div>
          </div>

          <Link
            href="/campaigns/new"
            className="jelly-btn-violet inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm text-white"
          >
            <Plus className="h-4 w-4" strokeWidth={2.8} />
            <span>Create Campaign</span>
            <Sparkles className="h-4 w-4 text-amber-200" />
          </Link>
        </div>

        {/* Live Workspace Summary KPI Cards */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[
            {
              label: "Total Campaigns",
              value: formatNumber(counts.total, user.locale),
              sub: `${counts.active} active · ${counts.drafts} drafts`,
              cls: "jelly-card-violet",
              Icon: Megaphone,
              iconCls: "text-violet-700 bg-white",
            },
            {
              label: "Delivered",
              value: formatNumber(totals.delivered, user.locale),
              sub:
                totals.sent > 0
                  ? `${Math.round((totals.delivered / totals.sent) * 100)}% of ${formatNumber(totals.sent, user.locale)} sent`
                  : "Live broadcast tally",
              cls: "jelly-card-mint",
              Icon: Send,
              iconCls: "text-emerald-700 bg-white",
            },
            {
              label: "Clicks",
              value: formatNumber(totals.clicks, user.locale),
              sub: "Tracked link engagement",
              cls: "jelly-card-sky",
              Icon: MousePointerClick,
              iconCls: "text-sky-700 bg-white",
            },
            {
              label: "Leads",
              value: formatNumber(totals.leads, user.locale),
              sub: "Attributed CRM leads",
              cls: "jelly-card-amber",
              Icon: Users,
              iconCls: "text-amber-700 bg-white",
            },
            {
              label: "Revenue",
              value: formatCurrency(totals.revenueCents, user.currency, user.locale),
              sub: `In ${user.currency}`,
              cls: "jelly-card-rose",
              Icon: Wallet,
              iconCls: "text-rose-600 bg-white",
            },
          ].map((kpi) => {
            const Icon = kpi.Icon;
            return (
              <div
                key={kpi.label}
                className={`${kpi.cls} flex flex-col justify-between gap-2 rounded-[24px] p-4`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                    {kpi.label}
                  </span>
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full shadow-2xs ${kpi.iconCls}`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                </div>
                <div className="text-xl font-black tracking-tight text-slate-900 tabular-nums sm:text-2xl">
                  {kpi.value}
                </div>
                <div className="text-[10.5px] font-semibold text-slate-500">
                  {kpi.sub}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="jelly-surface space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Segmented Status Pills */}
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-0.5">
            {tabs.map((tab) => {
              const active = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs whitespace-nowrap transition ${
                    active ? "jelly-pill-active text-white" : "jelly-pill text-slate-800"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      active
                        ? "bg-white/25 text-white"
                        : "bg-violet-100 text-violet-700"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* View Mode Toggle */}
          <div className="jelly-segmented inline-flex p-1">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                viewMode === "grid"
                  ? "jelly-pill-active text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
              aria-label="Card grid view"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                viewMode === "table"
                  ? "jelly-pill-active text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
              aria-label="Table view"
            >
              <List className="h-3.5 w-3.5" />
              <span>Table</span>
            </button>
          </div>
        </div>

        {/* Search & Channel Filter */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-violet-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search campaigns by name or message..."
              aria-label="Search campaigns"
              className="jelly-input h-11 w-full rounded-full pl-11 pr-4 text-xs sm:text-sm"
            />
          </div>
          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            aria-label="Filter by channel"
            className="jelly-input h-11 rounded-full px-4 text-xs font-bold sm:w-48"
          >
            <option value="ALL">All channels</option>
            {CAMPAIGN_CHANNELS.map((c) => (
              <option key={c} value={c}>
                {CHANNEL_LABEL_MAP[c] ?? c.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Results Area */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="jelly-surface h-64 animate-pulse rounded-[28px] p-5 opacity-70"
            />
          ))}
        </div>
      ) : campaigns.length === 0 ? (
        <div className="jelly-surface flex flex-col items-center justify-center rounded-[32px] px-6 py-16 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-[24px] border-2 border-white bg-gradient-to-br from-violet-100 via-pink-100 to-amber-100 text-violet-600 shadow-md">
            <Megaphone className="h-8 w-8" />
          </span>
          <h2 className="jelly-text-display mt-4 text-2xl text-slate-900">
            No campaigns found
          </h2>
          <p className="mt-1.5 max-w-md text-xs font-medium text-slate-600 sm:text-sm">
            {search.trim() || statusFilter !== "ALL" || channelFilter !== "ALL"
              ? "Try clearing your search or status/channel filters to see all workspace campaigns."
              : "Launch your first guided campaign across WhatsApp, Email, SMS, Social, or Paid Ads."}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            {(search.trim() || statusFilter !== "ALL" || channelFilter !== "ALL") && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("ALL");
                  setChannelFilter("ALL");
                }}
                className="jelly-pill cursor-pointer rounded-full px-5 py-2.5 text-xs"
              >
                Clear Filters
              </button>
            )}
            <Link
              href="/campaigns/new"
              className="jelly-btn-violet inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs sm:text-sm text-white"
            >
              <Plus className="h-4 w-4" />
              <span>Create First Campaign</span>
            </Link>
          </div>
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {campaigns.map((camp) => {
            const cardTint = STATUS_CARD_TINT[camp.status] ?? "jelly-card-violet";
            const delRate =
              camp.sentCount > 0
                ? Math.min(100, Math.round((camp.deliveredCount / camp.sentCount) * 100))
                : 0;
            const bm = camp.latestBroadcast ?? null;
            const isDraft = camp.status === "DRAFT";
            const primaryHref = isDraft
              ? `/campaigns/${camp.id}/edit`
              : `/campaigns/${camp.id}`;
            const primaryLabel = isDraft
              ? "Continue editing"
              : camp.status === "SCHEDULED"
                ? "View schedule"
                : "View results";
            const dateToShow =
              camp.status === "SCHEDULED"
                ? camp.scheduledAt ?? camp.createdAt
                : camp.startedAt ?? camp.createdAt;

            return (
              <article
                key={camp.id}
                className={`${cardTint} relative flex flex-col justify-between gap-4 rounded-[28px] p-4 transition hover:-translate-y-0.5`}
              >
                <div className="space-y-3">
                  {/* Top Row: Thumbnail + Title + Actions Menu */}
                  <div className="flex items-start justify-between gap-3">
                    <Link
                      href={`/campaigns/${camp.id}`}
                      className="flex min-w-0 flex-1 items-center gap-3"
                    >
                      <CampaignThumbnail
                        campaign={camp}
                        className="h-14 w-[76px] rounded-2xl border-2 border-white shadow-sm"
                      />
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-extrabold text-slate-900">
                          {camp.name}
                        </h3>
                        <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
                          {formatDate(dateToShow, user.timezone, user.locale)}
                        </p>
                      </div>
                    </Link>

                    <div className="relative">
                      <button
                        type="button"
                        disabled={busyId === camp.id}
                        onClick={() =>
                          setOpenMenuId((cur) => (cur === camp.id ? null : camp.id))
                        }
                        aria-label={`More actions for ${camp.name}`}
                        className="jelly-btn-icon cursor-pointer rounded-full p-2 text-violet-700"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>

                      {openMenuId === camp.id && (
                        <div className="jelly-surface absolute right-0 top-11 z-30 w-44 rounded-[20px] p-1.5 shadow-xl">
                          <Link
                            href={`/campaigns/${camp.id}`}
                            onClick={() => setOpenMenuId(null)}
                            className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 hover:bg-violet-50 hover:text-violet-700"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>View Results</span>
                          </Link>
                          <Link
                            href={`/campaigns/${camp.id}/edit`}
                            onClick={() => setOpenMenuId(null)}
                            className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 hover:bg-violet-50 hover:text-violet-700"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Edit in Studio</span>
                          </Link>
                          {(camp.status === "ACTIVE" || camp.status === "SCHEDULED") && (
                            <button
                              type="button"
                              onClick={() => handleLifecycle(camp.id, "pause")}
                              className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-amber-700 hover:bg-amber-50"
                            >
                              <Pause className="h-3.5 w-3.5" />
                              <span>Pause</span>
                            </button>
                          )}
                          {camp.status === "PAUSED" && (
                            <button
                              type="button"
                              onClick={() => handleLifecycle(camp.id, "resume")}
                              className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50"
                            >
                              <Play className="h-3.5 w-3.5" />
                              <span>Resume</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleLifecycle(camp.id, "duplicate")}
                            className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 hover:bg-violet-50"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            <span>Duplicate</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(camp.id)}
                            className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Badges Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CampaignChannelCell channel={camp.channel} />
                    <CampaignStatusPill status={camp.status} />
                  </div>

                  {/* Audience / Broadcast Pill */}
                  {bm && (
                    <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-white/90 bg-white/70 px-3 py-1.5 text-[11px] font-bold text-slate-700">
                      <Users className="h-3.5 w-3.5 text-violet-600" />
                      <span>
                        {AUDIENCE_FILTER_LABEL[bm.audienceFilter] ?? bm.audienceFilter}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="tabular-nums">
                        {bm.recipientCount} contacts
                      </span>
                      {bm.failedCount > 0 && (
                        <span className="ml-auto rounded-full bg-rose-100 px-2 py-0.5 text-[10px] text-rose-700">
                          {bm.failedCount} failed
                        </span>
                      )}
                    </div>
                  )}

                  {/* Delivery Progress Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-slate-600">Delivery rate</span>
                      <span className="tabular-nums text-slate-900">
                        {camp.sentCount > 0 ? `${delRate}%` : "Not sent yet"}
                      </span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-white/80 p-0.5 shadow-inner">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-emerald-400 transition-all"
                        style={{ width: `${delRate}%` }}
                      />
                    </div>
                  </div>

                  {/* Mini Metrics */}
                  <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/90 bg-white/65 p-2.5 text-center">
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-500">
                        Delivered
                      </div>
                      <div className="mt-0.5 text-xs font-extrabold text-slate-900 tabular-nums">
                        {camp.deliveredCount > 0
                          ? formatNumber(camp.deliveredCount, user.locale)
                          : "—"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-500">
                        Clicks
                      </div>
                      <div className="mt-0.5 text-xs font-extrabold text-slate-900 tabular-nums">
                        {camp.clickCount > 0
                          ? formatNumber(camp.clickCount, user.locale)
                          : "—"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-500">
                        Leads
                      </div>
                      <div className="mt-0.5 text-xs font-extrabold text-slate-900 tabular-nums">
                        {camp.leadCount > 0
                          ? formatNumber(camp.leadCount, user.locale)
                          : "—"}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Card Footer CTA */}
                <div className="flex items-center gap-2 pt-1">
                  <Link
                    href={primaryHref}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-full py-2.5 text-xs text-white transition ${
                      isDraft ? "jelly-btn-violet" : "jelly-pill-active"
                    }`}
                  >
                    <span>{primaryLabel}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  {!isDraft && (
                    <Link
                      href={`/campaigns/${camp.id}`}
                      aria-label="Open analytics"
                      className="jelly-btn-icon flex h-9 w-9 items-center justify-center rounded-full text-violet-700"
                    >
                      <BarChart3 className="h-4 w-4" />
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="jelly-surface overflow-hidden rounded-[28px] p-3 sm:p-5">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] border-separate border-spacing-0 text-left">
              <thead>
                <tr>
                  <th className="rounded-l-2xl bg-violet-100/80 py-3.5 pl-4 pr-3 text-xs font-extrabold text-slate-800">
                    Campaign
                  </th>
                  <th className="bg-violet-100/80 px-3 py-3.5 text-xs font-extrabold text-slate-800">
                    Channel
                  </th>
                  <th className="bg-violet-100/80 px-3 py-3.5 text-xs font-extrabold text-slate-800">
                    Status
                  </th>
                  <th className="bg-violet-100/80 px-3 py-3.5 text-xs font-extrabold text-slate-800">
                    Scheduled / Sent
                  </th>
                  <th className="bg-violet-100/80 px-3 py-3.5 text-right text-xs font-extrabold text-slate-800">
                    Delivered
                  </th>
                  <th className="bg-violet-100/80 px-3 py-3.5 text-right text-xs font-extrabold text-slate-800">
                    Clicks
                  </th>
                  <th className="bg-violet-100/80 px-3 py-3.5 text-right text-xs font-extrabold text-slate-800">
                    Leads
                  </th>
                  <th className="rounded-r-2xl bg-violet-100/80 py-3.5 pl-3 pr-4 text-right text-xs font-extrabold text-slate-800">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {campaigns.map((camp, idx) => {
                  const border =
                    idx === campaigns.length - 1 ? "" : "border-b border-violet-100/80";
                  const dateToShow =
                    camp.status === "DRAFT"
                      ? null
                      : camp.status === "SCHEDULED"
                        ? camp.scheduledAt ?? camp.createdAt
                        : camp.startedAt ?? camp.scheduledAt ?? camp.createdAt;
                  const isDraft = camp.status === "DRAFT";
                  return (
                    <tr key={camp.id} className="transition hover:bg-violet-50/50">
                      <td className={`${border} py-3.5 pl-4 pr-3`}>
                        <Link
                          href={`/campaigns/${camp.id}`}
                          className="flex items-center gap-3"
                        >
                          <CampaignThumbnail
                            campaign={camp}
                            className="h-11 w-[68px] rounded-xl"
                          />
                          <div>
                            <div className="text-sm font-extrabold text-slate-900">
                              {camp.name}
                            </div>
                            {camp.latestBroadcast && (
                              <div className="text-[11px] font-semibold text-slate-500">
                                {camp.latestBroadcast.recipientCount} recipients ·{" "}
                                {AUDIENCE_FILTER_LABEL[camp.latestBroadcast.audienceFilter] ??
                                  camp.latestBroadcast.audienceFilter}
                              </div>
                            )}
                          </div>
                        </Link>
                      </td>
                      <td className={`${border} px-3 py-3.5`}>
                        <CampaignChannelCell channel={camp.channel} />
                      </td>
                      <td className={`${border} px-3 py-3.5`}>
                        <CampaignStatusPill status={camp.status} />
                      </td>
                      <td
                        className={`${border} px-3 py-3.5 text-xs font-semibold text-slate-600 tabular-nums whitespace-nowrap`}
                      >
                        {dateToShow
                          ? formatDate(dateToShow, user.timezone, user.locale)
                          : "—"}
                      </td>
                      <td
                        className={`${border} px-3 py-3.5 text-right text-xs font-extrabold text-slate-800 tabular-nums`}
                      >
                        {camp.deliveredCount > 0
                          ? formatNumber(camp.deliveredCount, user.locale)
                          : "—"}
                      </td>
                      <td
                        className={`${border} px-3 py-3.5 text-right text-xs font-extrabold text-slate-800 tabular-nums`}
                      >
                        {camp.clickCount > 0
                          ? formatNumber(camp.clickCount, user.locale)
                          : "—"}
                      </td>
                      <td
                        className={`${border} px-3 py-3.5 text-right text-xs font-extrabold text-slate-800 tabular-nums`}
                      >
                        {camp.leadCount > 0
                          ? formatNumber(camp.leadCount, user.locale)
                          : "—"}
                      </td>
                      <td className={`${border} py-3.5 pl-3 pr-4 text-right`}>
                        <Link
                          href={
                            isDraft
                              ? `/campaigns/${camp.id}/edit`
                              : `/campaigns/${camp.id}`
                          }
                          className="jelly-pill inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs whitespace-nowrap"
                        >
                          <span>{isDraft ? "Continue editing" : "View results"}</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
