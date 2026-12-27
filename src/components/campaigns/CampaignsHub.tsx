"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Copy,
  Eye,
  Heart,
  LayoutGrid,
  List,
  Loader2,
  Megaphone,
  MessageCircle,
  MoreHorizontal,
  MousePointerClick,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { SendCampaignModal } from "@/components/campaigns/SendCampaignModal";
import {
  AD_SYNC_BADGE,
  CampaignHubItem,
  CHANNEL_LABEL_MAP,
  META_STATUS_BADGE,
  SOCIAL_STATUS_BADGE,
  STATUS_CARD_TINT,
  isAdChannel,
  isSocialChannel,
} from "@/components/campaigns/types";
import { CampaignThumbnail } from "@/components/CampaignModals";
import {
  CampaignChannelCell,
  CampaignStatusPill,
} from "@/components/ChannelBadge";
import { useToast } from "@/components/ToastProvider";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatCurrency, formatDate, formatNumber } from "@/lib/format";
import { CAMPAIGN_CHANNELS } from "@/lib/validation";

type HubTab =
  | "ALL"
  | "PENDING_META"
  | "APPROVED"
  | "REJECTED"
  | "DRAFT"
  | "ACTIVE"
  | "COMPLETED";

export function CampaignsHub() {
  const router = useRouter();
  const { user } = useWorkspace();
  const { toast } = useToast();

  const [allCampaigns, setAllCampaigns] = useState<CampaignHubItem[]>([]);
  const [walletBalanceCents, setWalletBalanceCents] = useState<number | null>(null);
  const [walletCurrency, setWalletCurrency] = useState(user.currency);
  const [loading, setLoading] = useState(true);
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncingSocial, setSyncingSocial] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (!notice) return;
    if (notice.type === "ok") toast.success(notice.text);
    else toast.error(notice.text);
  }, [notice, toast]);

  const [activeTab, setActiveTab] = useState<HubTab>("ALL");
  const [channelFilter, setChannelFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sendModalCampaign, setSendModalCampaign] = useState<CampaignHubItem | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (channelFilter !== "ALL") qs.set("channel", channelFilter);
      if (search.trim()) qs.set("search", search.trim());
      qs.set("limit", "100");

      const [campRes, walRes] = await Promise.all([
        fetch(`/api/campaigns?${qs.toString()}`, { cache: "no-store" }),
        fetch("/api/wallet", { cache: "no-store" }),
      ]);
      if (campRes.ok) {
        const data = await campRes.json();
        setAllCampaigns((data.campaigns ?? []) as CampaignHubItem[]);
      }
      if (walRes.ok) {
        const wData = await walRes.json();
        setWalletBalanceCents(wData.wallet?.balanceCents ?? 0);
        setWalletCurrency(wData.wallet?.currency || user.currency);
      }
    } finally {
      setLoading(false);
    }
  }, [channelFilter, search, user.currency]);

  useEffect(() => {
    const t = window.setTimeout(loadData, search ? 200 : 0);
    return () => window.clearTimeout(t);
  }, [loadData, search]);

  useEffect(() => {
    if (!openMenuId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenuId(null);
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-campaign-menu]")) {
        setOpenMenuId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [openMenuId]);

  const counts = useMemo(() => {
    const c = {
      ALL: allCampaigns.length,
      PENDING_META: 0,
      APPROVED: 0,
      REJECTED: 0,
      DRAFT: 0,
      ACTIVE: 0,
      COMPLETED: 0,
    };
    for (const camp of allCampaigns) {
      const metaSt = camp.metaTemplate?.status?.toUpperCase() || "";
      if (metaSt === "PENDING" || metaSt === "IN_APPEAL") c.PENDING_META += 1;
      if (metaSt === "APPROVED") c.APPROVED += 1;
      if (metaSt === "REJECTED" || metaSt === "SUBMIT_ERROR") c.REJECTED += 1;
      if (camp.status === "DRAFT") c.DRAFT += 1;
      if (camp.status === "ACTIVE") c.ACTIVE += 1;
      if (camp.status === "COMPLETED") c.COMPLETED += 1;
    }
    return c;
  }, [allCampaigns]);

  const filtered = useMemo(() => {
    return allCampaigns.filter((camp) => {
      const metaSt = camp.metaTemplate?.status?.toUpperCase() || "";
      if (activeTab === "ALL") return true;
      if (activeTab === "PENDING_META") return metaSt === "PENDING" || metaSt === "IN_APPEAL";
      if (activeTab === "APPROVED") return metaSt === "APPROVED";
      if (activeTab === "REJECTED") return metaSt === "REJECTED" || metaSt === "SUBMIT_ERROR";
      return camp.status === activeTab;
    });
  }, [allCampaigns, activeTab]);

  const totals = useMemo(() => {
    return allCampaigns.reduce(
      (acc, c) => {
        acc.sent += c.sentCount || 0;
        acc.delivered += c.deliveredCount || 0;
        acc.clicks += c.clickCount || 0;
        acc.leads += c.leadCount || 0;
        acc.charged += c.totalChargedCents || 0;
        return acc;
      },
      { sent: 0, delivered: 0, clicks: 0, leads: 0, charged: 0 }
    );
  }, [allCampaigns]);

  const handleSyncAllSocial = async () => {
    setSyncingSocial(true);
    setNotice(null);
    try {
      const res = await fetch("/api/social/sync-metrics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ type: "err", text: data.error ?? "Could not sync social stats." });
        return;
      }
      const warnings = Array.isArray(data.warnings) ? (data.warnings as string[]) : [];
      setNotice({
        type: "ok",
        text:
          (data.totalChecked ?? 0) === 0
            ? "No live published social posts with an external Post ID yet."
            : `Synced ${data.synced ?? 0}/${data.totalChecked ?? 0} social post(s).${
                warnings.length > 0 ? ` ${warnings.join(" ")}` : ""
              }`,
      });
      await loadData();
    } catch {
      setNotice({ type: "err", text: "Network error syncing social stats." });
    } finally {
      setSyncingSocial(false);
    }
  };

  const hasPublishedSocial = useMemo(
    () =>
      allCampaigns.some(
        (c) =>
          isSocialChannel(c.channel) &&
          c.linkedSocialPost?.status === "PUBLISHED" &&
          Boolean(c.linkedSocialPost?.externalPostId)
      ),
    [allCampaigns]
  );

  const handleSyncAllMeta = async () => {
    setSyncingAll(true);
    setNotice(null);
    try {
      const res = await fetch("/api/campaigns/sync-all-meta", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: data.error ?? "Could not sync Meta templates." });
        return;
      }
      setNotice({
        type: "ok",
        text: `Checked ${data.checkedTemplates ?? 0} Meta templates · ${data.updatedCount ?? 0} campaign(s) synced${data.newlyApproved ? ` · ${data.newlyApproved} newly approved!` : "."}`,
      });
      await loadData();
    } catch {
      setNotice({ type: "err", text: "Network error checking Meta status." });
    } finally {
      setSyncingAll(false);
    }
  };

  const handleSyncOneMeta = async (id: string) => {
    setSyncingId(id);
    setNotice(null);
    try {
      const res = await fetch(`/api/campaigns/${id}/sync-meta`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: data.error ?? "Could not check Meta status." });
        return;
      }
      const st = data.metaTemplate?.status || "UNKNOWN";
      setNotice({
        type: st === "REJECTED" ? "err" : "ok",
        text: `Meta status updated: ${st}${data.metaTemplate?.rejectionReason ? ` — ${data.metaTemplate.rejectionReason}` : ""}`,
      });
      await loadData();
    } finally {
      setSyncingId(null);
    }
  };

  const handlePublishSocial = async (camp: CampaignHubItem) => {
    const postId = camp.linkedSocialPost?.id;
    if (!postId) {
      router.push(`/campaigns/${camp.id}/edit`);
      return;
    }
    setSyncingId(camp.id);
    setNotice(null);
    try {
      const res = await fetch("/api/social/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId }),
      });
      const data = await res.json();
      const detail = data.details?.[0];
      if (!res.ok) {
        setNotice({ type: "err", text: data.error ?? "Could not publish post." });
      } else if (detail?.outcome === "published") {
        setNotice({ type: "ok", text: `Published "${camp.name}" to ${CHANNEL_LABEL_MAP[camp.channel] ?? camp.channel}!` });
      } else if (detail?.outcome === "processing") {
        setNotice({ type: "ok", text: detail.reason || "Media processing — will go live shortly." });
      } else {
        setNotice({ type: "err", text: detail?.reason || "Could not publish — check account connection in Integrations." });
      }
      await loadData();
    } finally {
      setSyncingId(null);
    }
  };

  const handleSyncAd = async (camp: CampaignHubItem) => {
    setSyncingId(camp.id);
    setNotice(null);
    try {
      const res = await fetch("/api/ads/sync", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: data.error ?? "Could not sync ad insights." });
      } else {
        setNotice({
          type: "ok",
          text: `Synced ${data.synced ?? 0} live ad(s)${data.google?.message ? ` · ${data.google.message}` : "."}`,
        });
      }
      await loadData();
    } finally {
      setSyncingId(null);
    }
  };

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
            const target = isSocialChannel(data.campaign.channel ?? "")
              ? `/campaigns/${data.campaign.id}`
              : `/campaigns/${data.campaign.id}/edit`;
            router.push(target);
            return;
          }
        }
        await loadData();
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
      if (res.ok) await loadData();
    } finally {
      setBusyId(null);
    }
  };

  const tabs: Array<{ key: HubTab; label: string; count: number }> = [
    { key: "ALL", label: "All", count: counts.ALL },
    { key: "PENDING_META", label: "Pending Meta", count: counts.PENDING_META },
    { key: "APPROVED", label: "Approved", count: counts.APPROVED },
    { key: "REJECTED", label: "Rejected", count: counts.REJECTED },
    { key: "DRAFT", label: "Drafts", count: counts.DRAFT },
    { key: "ACTIVE", label: "Active", count: counts.ACTIVE },
    { key: "COMPLETED", label: "Completed", count: counts.COMPLETED },
  ];

  const getPrimaryAction = (camp: CampaignHubItem) => {
    const isWa = camp.channel === "WHATSAPP";
    const metaSt = camp.metaTemplate?.status?.toUpperCase() || "NOT_SUBMITTED";
    if (isWa && metaSt === "APPROVED") {
      return (
        <button
          type="button"
          onClick={() => setSendModalCampaign(camp)}
          className="jelly-pill-mint inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full py-2.5 text-xs"
        >
          <Send className="h-3.5 w-3.5" />
          <span>Send Campaign</span>
        </button>
      );
    }
    if (isWa && (metaSt === "PENDING" || metaSt === "IN_APPEAL")) {
      return (
        <button
          type="button"
          disabled={syncingId === camp.id}
          onClick={() => handleSyncOneMeta(camp.id)}
          className="jelly-pill inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full py-2.5 text-xs"
        >
          {syncingId === camp.id ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5 text-amber-600" />
          )}
          <span>Check Meta Status</span>
        </button>
      );
    }
    if (isWa && (metaSt === "REJECTED" || metaSt === "SUBMIT_ERROR")) {
      return (
        <Link
          href={`/campaigns/${camp.id}/edit`}
          className="jelly-btn-rose inline-flex flex-1 items-center justify-center gap-1.5 rounded-full py-2.5 text-xs"
        >
          <span>Edit &amp; Resubmit</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      );
    }
    if (isSocialChannel(camp.channel)) {
      const sp = camp.linkedSocialPost;
      if (!sp || sp.status === "DRAFT" || sp.status === "FAILED") {
        return (
          <button
            type="button"
            disabled={syncingId === camp.id}
            onClick={() => handlePublishSocial(camp)}
            className="jelly-pill-mint inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full py-2.5 text-xs"
          >
            {syncingId === camp.id ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span>{sp ? (sp.status === "FAILED" ? "Retry Publish" : "Publish Now") : "Setup Post"}</span>
          </button>
        );
      }
      return (
        <Link
          href={`/campaigns/${camp.id}`}
          className="jelly-pill-active inline-flex flex-1 items-center justify-center gap-1.5 rounded-full py-2.5 text-xs text-white"
        >
          <span>{sp.status === "SCHEDULED" ? "Manage Schedule" : "View Post Stats"}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      );
    }
    if (isAdChannel(camp.channel)) {
      const ad = camp.linkedAd;
      if (ad?.metaCampaignId) {
        return (
          <button
            type="button"
            disabled={syncingId === camp.id}
            onClick={() => handleSyncAd(camp)}
            className="jelly-pill inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full py-2.5 text-xs"
          >
            {syncingId === camp.id ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5 text-violet-600" />
            )}
            <span>Sync Insights</span>
          </button>
        );
      }
      return (
        <Link
          href={`/campaigns/${camp.id}`}
          className="jelly-btn-violet inline-flex flex-1 items-center justify-center gap-1.5 rounded-full py-2.5 text-xs text-white"
        >
          <span>Manage Ad ROI</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      );
    }
    if (camp.status === "DRAFT") {
      return (
        <Link
          href={`/campaigns/${camp.id}/edit`}
          className="jelly-btn-violet inline-flex flex-1 items-center justify-center gap-1.5 rounded-full py-2.5 text-xs text-white"
        >
          <span>Continue editing</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      );
    }
    return (
      <Link
        href={`/campaigns/${camp.id}`}
        className="jelly-pill-active inline-flex flex-1 items-center justify-center gap-1.5 rounded-full py-2.5 text-xs text-white"
      >
        <span>View results</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    );
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Candy Jelly Hero */}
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
                Submit to Meta for approval, then send via Cloud API or QR phone using Wallet billing.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/wallet"
              className="jelly-card-mint inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-extrabold text-emerald-950 transition hover:-translate-y-0.5"
            >
              <Wallet className="h-4 w-4 text-emerald-700" />
              <span className="tabular-nums">
                {walletBalanceCents === null
                  ? "Wallet"
                  : formatCurrency(walletBalanceCents, walletCurrency, user.locale)}
              </span>
              <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] text-white">
                + Add
              </span>
            </Link>

            {hasPublishedSocial && (
              <button
                type="button"
                disabled={syncingSocial}
                onClick={handleSyncAllSocial}
                className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2.5 text-xs disabled:opacity-60"
              >
                {syncingSocial ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5 text-sky-600" />
                )}
                <span>Sync Social Stats</span>
              </button>
            )}

            <button
              type="button"
              disabled={syncingAll}
              onClick={handleSyncAllMeta}
              className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2.5 text-xs disabled:opacity-60"
            >
              {syncingAll ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-600" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 text-violet-600" />
              )}
              <span>Refresh Meta Status</span>
            </button>

            <Link
              href="/campaigns/new"
              className="jelly-btn-violet inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm text-white"
            >
              <Plus className="h-4 w-4" strokeWidth={2.8} />
              <span>Create Campaign</span>
              <Sparkles className="h-4 w-4 text-amber-200" />
            </Link>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[
            {
              label: "Approved",
              value: formatNumber(counts.APPROVED, user.locale),
              sub: `${counts.PENDING_META} pending Meta review`,
              cls: "jelly-card-mint",
              Icon: CheckCircle2,
              iconCls: "text-emerald-700 bg-white",
            },
            {
              label: "Delivered",
              value: formatNumber(totals.delivered, user.locale),
              sub:
                totals.sent > 0
                  ? `${Math.round((totals.delivered / totals.sent) * 100)}% of ${formatNumber(totals.sent, user.locale)} sent`
                  : "Live message delivery",
              cls: "jelly-card-sky",
              Icon: Send,
              iconCls: "text-sky-700 bg-white",
            },
            {
              label: "Clicks",
              value: formatNumber(totals.clicks, user.locale),
              sub: "Tracked link clicks",
              cls: "jelly-card-violet",
              Icon: MousePointerClick,
              iconCls: "text-violet-700 bg-white",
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
              label: "Wallet Billed",
              value: formatCurrency(totals.charged, walletCurrency, user.locale),
              sub: "Delivered Cloud API msgs",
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
                  <span className={`flex h-7 w-7 items-center justify-center rounded-full shadow-2xs ${kpi.iconCls}`}>
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                </div>
                <div className="text-xl font-black tracking-tight text-slate-900 tabular-nums sm:text-2xl">
                  {kpi.value}
                </div>
                <div className="text-[10.5px] font-semibold text-slate-500">{kpi.sub}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="jelly-surface space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-0.5">
            {tabs.map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs whitespace-nowrap transition ${
                    active ? "jelly-pill-active text-white" : "jelly-pill text-slate-800"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      active ? "bg-white/25 text-white" : "bg-violet-100 text-violet-700"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="jelly-segmented inline-flex p-1">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${
                viewMode === "grid" ? "jelly-pill-active text-white" : "text-slate-600"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${
                viewMode === "table" ? "jelly-pill-active text-white" : "text-slate-600"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>Table</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-violet-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search campaigns by name or copy..."
              className="jelly-input h-11 w-full rounded-full pl-11 pr-4 text-xs sm:text-sm"
            />
          </div>
          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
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

      {/* Results */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="jelly-surface h-64 animate-pulse rounded-[28px] p-5 opacity-70" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="jelly-surface flex flex-col items-center justify-center rounded-[32px] px-6 py-16 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-[24px] border-2 border-white bg-gradient-to-br from-violet-100 via-pink-100 to-amber-100 text-violet-600 shadow-md">
            <Megaphone className="h-8 w-8" />
          </span>
          <h2 className="jelly-text-display mt-4 text-2xl text-slate-900">No campaigns found</h2>
          <p className="mt-1.5 max-w-md text-xs font-medium text-slate-600 sm:text-sm">
            Create a campaign with AI copy, submit it to Meta for approval, and send once approved.
          </p>
          <Link
            href="/campaigns/new"
            className="jelly-btn-violet mt-5 inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs sm:text-sm text-white"
          >
            <Plus className="h-4 w-4" />
            <span>Create First Campaign</span>
          </Link>
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((camp) => {
            const isSocial = isSocialChannel(camp.channel);
            const isAd = isAdChannel(camp.channel);
            const sp = camp.linkedSocialPost;
            const ad = camp.linkedAd;
            const cardTint =
              isSocial && sp?.status === "PUBLISHED"
                ? "jelly-card-mint"
                : isSocial && sp?.status === "SCHEDULED"
                  ? "jelly-card-amber"
                  : isSocial && sp?.status === "FAILED"
                    ? "jelly-card-rose"
                    : isAd && ad?.syncStatus === "LIVE"
                      ? "jelly-card-mint"
                      : isAd && ad?.syncStatus === "ERROR"
                        ? "jelly-card-rose"
                        : camp.metaTemplate?.status === "APPROVED"
                          ? "jelly-card-mint"
                          : camp.metaTemplate?.status === "PENDING"
                            ? "jelly-card-amber"
                            : camp.metaTemplate?.status === "REJECTED"
                              ? "jelly-card-rose"
                              : STATUS_CARD_TINT[camp.status] ?? "jelly-card-violet";
            const metaBadge =
              camp.channel === "WHATSAPP"
                ? META_STATUS_BADGE[camp.metaTemplate?.status || "NOT_SUBMITTED"] ??
                  META_STATUS_BADGE.NOT_SUBMITTED
                : isSocial && sp
                  ? SOCIAL_STATUS_BADGE[sp.status] ?? SOCIAL_STATUS_BADGE.DRAFT
                  : isAd && ad
                    ? AD_SYNC_BADGE[ad.syncStatus] ?? AD_SYNC_BADGE.LOCAL
                    : null;
            const dateToShow = camp.startedAt ?? camp.createdAt;
            const adRoas =
              ad && ad.spendCents > 0
                ? `${(Math.round((ad.revenueCents / ad.spendCents) * 100) / 100)}x`
                : "—";

            return (
              <article
                key={camp.id}
                className={`${cardTint} relative flex flex-col justify-between gap-4 rounded-[28px] p-4 transition hover:-translate-y-0.5 ${
                  openMenuId === camp.id ? "z-30" : ""
                }`}
              >
                <div className="space-y-3">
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

                    <div className="relative shrink-0" data-campaign-menu>
                      <button
                        type="button"
                        aria-label="Campaign actions"
                        aria-expanded={openMenuId === camp.id}
                        disabled={busyId === camp.id}
                        onClick={() => setOpenMenuId((cur) => (cur === camp.id ? null : camp.id))}
                        className="jelly-btn-icon cursor-pointer rounded-full p-2 text-violet-700"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                      {openMenuId === camp.id && (
                        <div className="absolute right-0 top-11 z-40 w-44 rounded-2xl border-2 border-white bg-white/95 p-1.5 shadow-[0_18px_38px_-12px_rgba(91,33,182,0.28)] backdrop-blur-md">
                          <Link
                            href={`/campaigns/${camp.id}`}
                            onClick={() => setOpenMenuId(null)}
                            className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 hover:bg-violet-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>View Details</span>
                          </Link>
                          {!isSocial && (
                            <Link
                              href={`/campaigns/${camp.id}/edit`}
                              onClick={() => setOpenMenuId(null)}
                              className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 hover:bg-violet-50"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Edit Template</span>
                            </Link>
                          )}
                          {camp.channel === "WHATSAPP" && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setSendModalCampaign(camp);
                              }}
                              className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>Send Campaign</span>
                            </button>
                          )}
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

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <CampaignChannelCell channel={camp.channel} />
                      {isSocial && sp?.postType && (
                        <span className="rounded-full bg-white/85 px-2 py-0.5 text-[10px] font-extrabold text-violet-700 ring-1 ring-violet-200/80">
                          {sp.postType}
                        </span>
                      )}
                    </div>
                    {metaBadge ? (
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${metaBadge.cls}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${metaBadge.dot}`} />
                        <span>{metaBadge.label}</span>
                      </span>
                    ) : (
                      <CampaignStatusPill status={camp.status} />
                    )}
                  </div>

                  {(camp.metaTemplate?.rejectionReason || sp?.lastError || ad?.lastError) && (
                    <p className="rounded-xl bg-white/80 px-3 py-1.5 text-[11px] font-semibold text-rose-700">
                      {camp.metaTemplate?.rejectionReason || sp?.lastError || ad?.lastError}
                    </p>
                  )}

                  {isSocial ? (() => {
                    const socialLeads = Math.max(camp.leadCount ?? 0, camp.linkedLeadsCount ?? 0);
                    const isPublished = sp?.status === "PUBLISHED";
                    const showStat = (val: number) =>
                      isPublished || val > 0 ? formatNumber(val, user.locale) : "—";
                    return (
                      <div className="rounded-2xl border border-white/90 bg-white/70 p-2.5 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]">
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <div className="inline-flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-sky-700">
                              <Eye className="h-3 w-3" />
                              <span>Reach</span>
                            </div>
                            <div className="mt-0.5 text-xs font-extrabold text-slate-900 tabular-nums">
                              {showStat(sp?.reachCount ?? 0)}
                            </div>
                          </div>
                          <div>
                            <div className="inline-flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-rose-600">
                              <Heart className="h-3 w-3" />
                              <span>Likes</span>
                            </div>
                            <div className="mt-0.5 text-xs font-extrabold text-slate-900 tabular-nums">
                              {showStat(sp?.likesCount ?? 0)}
                            </div>
                          </div>
                          <div>
                            <div className="inline-flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-violet-700">
                              <MessageCircle className="h-3 w-3" />
                              <span>Comments</span>
                            </div>
                            <div className="mt-0.5 text-xs font-extrabold text-slate-900 tabular-nums">
                              {showStat(sp?.commentsCount ?? 0)}
                            </div>
                          </div>
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-2 border-t border-violet-100/80 pt-2">
                          <div>
                            <div className="inline-flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-emerald-700">
                              <Share2 className="h-3 w-3" />
                              <span>Shares</span>
                            </div>
                            <div className="mt-0.5 text-xs font-extrabold text-slate-900 tabular-nums">
                              {showStat(sp?.sharesCount ?? 0)}
                            </div>
                          </div>
                          <div>
                            <div className="inline-flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-amber-700">
                              <Users className="h-3 w-3" />
                              <span>Leads</span>
                            </div>
                            <div className="mt-0.5 text-xs font-extrabold text-slate-900 tabular-nums">
                              {showStat(socialLeads)}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })() : isAd ? (
                    <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/90 bg-white/65 p-2.5 text-center">
                      <div>
                        <div className="text-[10px] font-bold uppercase text-slate-500">Spend</div>
                        <div className="mt-0.5 text-xs font-extrabold text-slate-900 tabular-nums">
                          {(ad?.spendCents ?? 0) > 0 ? formatCurrency(ad!.spendCents, user.currency, user.locale) : "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold uppercase text-slate-500">Clicks</div>
                        <div className="mt-0.5 text-xs font-extrabold text-slate-900 tabular-nums">
                          {(ad?.clicksCount ?? 0) > 0 ? formatNumber(ad!.clicksCount, user.locale) : "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold uppercase text-slate-500">ROAS</div>
                        <div className="mt-0.5 text-xs font-extrabold text-emerald-700 tabular-nums">
                          {adRoas}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/90 bg-white/65 p-2.5 text-center">
                      <div>
                        <div className="text-[10px] font-bold uppercase text-slate-500">Delivered</div>
                        <div className="mt-0.5 text-xs font-extrabold text-slate-900 tabular-nums">
                          {camp.deliveredCount > 0 ? formatNumber(camp.deliveredCount, user.locale) : "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold uppercase text-slate-500">Clicks</div>
                        <div className="mt-0.5 text-xs font-extrabold text-slate-900 tabular-nums">
                          {camp.clickCount > 0 ? formatNumber(camp.clickCount, user.locale) : "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold uppercase text-slate-500">Billed</div>
                        <div className="mt-0.5 text-xs font-extrabold text-slate-900 tabular-nums">
                          {(camp.totalChargedCents ?? 0) > 0
                            ? formatCurrency(camp.totalChargedCents!, walletCurrency, user.locale)
                            : "—"}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  {getPrimaryAction(camp)}
                  <Link
                    href={`/campaigns/${camp.id}`}
                    aria-label="Open campaign details"
                    className="jelly-btn-icon flex h-9 w-9 items-center justify-center rounded-full text-violet-700"
                  >
                    <BarChart3 className="h-4 w-4" />
                  </Link>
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
                  <th className="rounded-l-2xl bg-violet-100/80 py-3.5 pl-4 pr-3 text-xs font-extrabold text-slate-800">Campaign</th>
                  <th className="bg-violet-100/80 px-3 py-3.5 text-xs font-extrabold text-slate-800">Channel</th>
                  <th className="bg-violet-100/80 px-3 py-3.5 text-xs font-extrabold text-slate-800">Status</th>
                  <th className="bg-violet-100/80 px-3 py-3.5 text-right text-xs font-extrabold text-slate-800">Stats</th>
                  <th className="bg-violet-100/80 px-3 py-3.5 text-right text-xs font-extrabold text-slate-800">Leads / Billing</th>
                  <th className="rounded-r-2xl bg-violet-100/80 py-3.5 pl-3 pr-4 text-right text-xs font-extrabold text-slate-800">Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((camp, idx) => {
                  const border = idx === filtered.length - 1 ? "" : "border-b border-violet-100/80";
                  const isSocial = isSocialChannel(camp.channel);
                  const isAd = isAdChannel(camp.channel);
                  const sp = camp.linkedSocialPost;
                  const ad = camp.linkedAd;
                  const totalLeads = Math.max(camp.leadCount ?? 0, camp.linkedLeadsCount ?? 0);
                  const metaBadge =
                    camp.channel === "WHATSAPP"
                      ? META_STATUS_BADGE[camp.metaTemplate?.status || "NOT_SUBMITTED"] ??
                        META_STATUS_BADGE.NOT_SUBMITTED
                      : isSocial && sp
                        ? SOCIAL_STATUS_BADGE[sp.status] ?? SOCIAL_STATUS_BADGE.DRAFT
                        : isAd && ad
                          ? AD_SYNC_BADGE[ad.syncStatus] ?? AD_SYNC_BADGE.LOCAL
                          : null;
                  const adRoas =
                    ad && ad.spendCents > 0
                      ? `${Math.round((ad.revenueCents / ad.spendCents) * 100) / 100}x`
                      : "—";
                  return (
                    <tr key={camp.id} className="hover:bg-violet-50/50">
                      <td className={`${border} py-3.5 pl-4 pr-3`}>
                        <Link href={`/campaigns/${camp.id}`} className="flex items-center gap-3">
                          <CampaignThumbnail campaign={camp} className="h-11 w-[68px] rounded-xl" />
                          <div>
                            <div className="text-sm font-extrabold text-slate-900">{camp.name}</div>
                            {camp.metaTemplate?.name && (
                              <div className="font-mono text-[10.5px] text-slate-500">{camp.metaTemplate.name}</div>
                            )}
                          </div>
                        </Link>
                      </td>
                      <td className={`${border} px-3 py-3.5`}>
                        <CampaignChannelCell channel={camp.channel} />
                      </td>
                      <td className={`${border} px-3 py-3.5`}>
                        {metaBadge ? (
                          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${metaBadge.cls}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${metaBadge.dot}`} />
                            <span>{metaBadge.label}</span>
                          </span>
                        ) : (
                          <CampaignStatusPill status={camp.status} />
                        )}
                      </td>
                      <td className={`${border} px-3 py-3.5 text-right text-xs font-extrabold text-slate-800 tabular-nums`}>
                        {isSocial ? (
                          <div className="flex flex-col items-end gap-0.5 text-[11px] font-bold">
                            <span>
                              Reach {formatNumber(sp?.reachCount ?? 0, user.locale)} · Likes{" "}
                              {formatNumber(sp?.likesCount ?? 0, user.locale)}
                            </span>
                            <span className="text-slate-500">
                              Comments {formatNumber(sp?.commentsCount ?? 0, user.locale)} · Shares{" "}
                              {formatNumber(sp?.sharesCount ?? 0, user.locale)}
                            </span>
                          </div>
                        ) : isAd ? (
                          <div className="flex flex-col items-end gap-0.5 text-[11px] font-bold">
                            <span>{formatCurrency(ad?.spendCents ?? 0, user.currency, user.locale)}</span>
                            <span className="text-slate-500">
                              {formatNumber(ad?.clicksCount ?? 0, user.locale)} clicks · {adRoas}
                            </span>
                          </div>
                        ) : camp.deliveredCount > 0 ? (
                          formatNumber(camp.deliveredCount, user.locale)
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className={`${border} px-3 py-3.5 text-right text-xs font-extrabold text-slate-800 tabular-nums`}>
                        {isSocial ? (
                          <span>{formatNumber(totalLeads, user.locale)} leads</span>
                        ) : isAd ? (
                          <span>{formatNumber(totalLeads, user.locale)} leads</span>
                        ) : (camp.totalChargedCents ?? 0) > 0 ? (
                          <div className="flex flex-col items-end gap-0.5">
                            <span>{formatCurrency(camp.totalChargedCents!, walletCurrency, user.locale)}</span>
                            {totalLeads > 0 && (
                              <span className="text-[10.5px] font-bold text-amber-700">
                                {formatNumber(totalLeads, user.locale)} leads
                              </span>
                            )}
                          </div>
                        ) : totalLeads > 0 ? (
                          <span>{formatNumber(totalLeads, user.locale)} leads</span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className={`${border} py-3.5 pl-3 pr-4 text-right`}>
                        <div className="inline-flex min-w-[160px] justify-end">
                          {getPrimaryAction(camp)}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <SendCampaignModal
        campaign={sendModalCampaign}
        onClose={() => setSendModalCampaign(null)}
        onSent={(msg) => {
          setNotice({ type: "ok", text: msg });
          loadData();
        }}
      />
    </div>
  );
}
