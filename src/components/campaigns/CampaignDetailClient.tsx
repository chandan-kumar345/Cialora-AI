"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  Heart,
  Loader2,
  MessageCircle,
  MousePointerClick,
  Pencil,
  RefreshCw,
  Rocket,
  RotateCcw,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { CampaignPreviewPhone } from "@/components/campaigns/CampaignPreviewPhone";
import { SendCampaignModal } from "@/components/campaigns/SendCampaignModal";
import {
  AD_SYNC_BADGE,
  AUDIENCE_FILTER_LABEL,
  CHANNEL_LABEL_MAP,
  CampaignDetailRecord,
  META_STATUS_BADGE,
  SOCIAL_STATUS_BADGE,
  buildClientUtmUrl,
  isAdChannel,
  isSocialChannel,
  parseCampaignActions,
} from "@/components/campaigns/types";
import { CampaignThumbnail, RecordTelemetryModal } from "@/components/CampaignModals";
import {
  CampaignChannelCell,
  CampaignStatusPill,
  StatusBadge,
  TypeBadge,
} from "@/components/ChannelBadge";
import { PerformanceSplineChart } from "@/components/PerformanceCharts";
import { useToast } from "@/components/ToastProvider";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatCurrency, formatDate, formatNumber } from "@/lib/format";

interface BroadcastRecipientRow {
  key: string;
  name: string;
  target: string;
  status: string;
  provider?: string | null;
  error?: string | null;
  sentAt?: string | null;
}

export function CampaignDetailClient({ campaignId }: { campaignId: string }) {
  const router = useRouter();
  const { user } = useWorkspace();
  const { toast } = useToast();

  const [campaign, setCampaign] = useState<CampaignDetailRecord | null>(null);
  const [walletBalanceCents, setWalletBalanceCents] = useState<number | null>(null);
  const [walletCurrency, setWalletCurrency] = useState(user.currency);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [statsModalOpen, setStatsModalOpen] = useState(false);
  const [statsDraft, setStatsDraft] = useState({
    reachCount: "0",
    likesCount: "0",
    commentsCount: "0",
    sharesCount: "0",
  });
  const [savingStats, setSavingStats] = useState(false);
  const autoSyncedSocialRef = useRef<string | null>(null);

  useEffect(() => {
    if (error) toast.error(error);
  }, [error, toast]);

  useEffect(() => {
    if (!actionNotice) return;
    if (/restricts|needs|unavailable|failed|error/i.test(actionNotice)) {
      toast.warning(actionNotice);
    } else {
      toast.success(actionNotice);
    }
  }, [actionNotice, toast]);

  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [recipients, setRecipients] = useState<BroadcastRecipientRow[]>([]);
  const [loadingRecipients, setLoadingRecipients] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, walRes] = await Promise.all([
        fetch(`/api/campaigns/${campaignId}`, { cache: "no-store" }),
        fetch("/api/wallet", { cache: "no-store" }),
      ]);
      const data = await res.json();
      if (!res.ok || !data.campaign) {
        setError(data.error ?? "Campaign not found.");
        return;
      }
      const detail = data.campaign as CampaignDetailRecord;
      setCampaign(detail);
      if (walRes.ok) {
        const wData = await walRes.json();
        setWalletBalanceCents(wData.wallet?.balanceCents ?? 0);
        setWalletCurrency(wData.wallet?.currency || user.currency);
      }

      const runs = detail.sendRuns ?? [];
      const targetRunId = selectedRunId || runs[0]?.id || null;
      if (targetRunId) {
        setSelectedRunId(targetRunId);
        setLoadingRecipients(true);
        try {
          const bmRes = await fetch(`/api/messaging/${targetRunId}`, { cache: "no-store" });
          if (bmRes.ok) {
            const bmJson = await bmRes.json();
            setRecipients((bmJson.message?.recipients ?? []) as BroadcastRecipientRow[]);
          }
        } finally {
          setLoadingRecipients(false);
        }
      } else {
        setRecipients([]);
      }
    } catch {
      setError("Failed to load campaign details.");
    } finally {
      setLoading(false);
    }
  }, [campaignId, selectedRunId, user.currency]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const noticeParam = new URLSearchParams(window.location.search).get("notice");
    if (noticeParam) {
      setActionNotice(noticeParam);
      window.history.replaceState({}, "", `/campaigns/${campaignId}`);
    }
  }, [campaignId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleDispatchSocialPost = async (postId: string) => {
    setBusyAction("dispatch_social");
    setError(null);
    setActionNotice(null);
    try {
      const res = await fetch("/api/social/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId }),
      });
      const data = await res.json();
      const detail = data.details?.[0];
      if (!res.ok) {
        setError(data.error ?? "Could not publish post.");
      } else if (detail?.outcome === "published") {
        setActionNotice(
          `Published live to ${detail.platform}${detail.externalPostId ? ` (ID: ${detail.externalPostId})` : ""}!`
        );
      } else if (detail?.outcome === "processing") {
        setActionNotice(detail.reason || "Media processing — will publish automatically.");
      } else {
        setError(detail?.reason || "Post could not publish. Check Integrations.");
      }
      await loadDetail();
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncSocialMetrics = useCallback(
    async (postId: string, silent = false) => {
      if (!silent) {
        setBusyAction("sync_social_metrics");
        setError(null);
        setActionNotice(null);
      }
      try {
        const res = await fetch("/api/social/sync-metrics", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ postId }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (!silent) setError(data.error ?? "Could not sync social metrics.");
          return;
        }
        if (silent) {
          if ((data.synced ?? 0) > 0) await loadDetail();
          return;
        }
        if (Array.isArray(data.warnings) && data.warnings.length > 0) {
          setActionNotice(`Synced ${data.synced ?? 0} post(s). ${data.warnings.join(" ")}`);
        } else {
          setActionNotice(`Synced live engagement metrics (${data.synced ?? 0} updated).`);
        }
        await loadDetail();
      } catch {
        if (!silent) setError("Network error while syncing live metrics.");
      } finally {
        if (!silent) setBusyAction(null);
      }
    },
    [loadDetail]
  );

  const openStatsEditor = (post: {
    reachCount?: number;
    likesCount?: number;
    commentsCount?: number;
    sharesCount?: number;
  }) => {
    setStatsDraft({
      reachCount: String(post.reachCount ?? 0),
      likesCount: String(post.likesCount ?? 0),
      commentsCount: String(post.commentsCount ?? 0),
      sharesCount: String(post.sharesCount ?? 0),
    });
    setStatsModalOpen(true);
  };

  const handleSaveSocialStats = async (postId: string, e: React.FormEvent) => {
    e.preventDefault();
    setSavingStats(true);
    setError(null);
    setActionNotice(null);
    try {
      const parseNonNeg = (val: string) => {
        const n = Math.floor(Number(val));
        return Number.isFinite(n) && n >= 0 ? n : 0;
      };
      const res = await fetch(`/api/social/${postId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reachCount: parseNonNeg(statsDraft.reachCount),
          likesCount: parseNonNeg(statsDraft.likesCount),
          commentsCount: parseNonNeg(statsDraft.commentsCount),
          sharesCount: parseNonNeg(statsDraft.sharesCount),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not update post stats.");
        return;
      }
      setStatsModalOpen(false);
      setActionNotice("Post stats updated (Reach, Likes, Comments & Shares).");
      await loadDetail();
    } catch {
      setError("Network error while saving post stats.");
    } finally {
      setSavingStats(false);
    }
  };

  const handleAdStatusUpdate = async (
    adId: string,
    nextStatus: "ACTIVE" | "PAUSED" | "COMPLETED"
  ) => {
    setBusyAction(`ad_${nextStatus}`);
    setError(null);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/ads/${adId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not update ad status.");
      } else {
        setActionNotice(
          nextStatus === "COMPLETED"
            ? "Ad completed — any unspent prepaid reserve returned to Wallet."
            : `Ad status updated to ${nextStatus}.`
        );
      }
      await loadDetail();
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncAllAds = async () => {
    setBusyAction("sync_ads");
    setError(null);
    setActionNotice(null);
    try {
      const res = await fetch("/api/ads/sync", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not sync ad insights.");
      } else {
        setActionNotice(
          `Synced ${data.synced ?? 0} live ad(s)${data.google?.message ? ` · ${data.google.message}` : "."}`
        );
      }
      await loadDetail();
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmitToMeta = async () => {
    setBusyAction("submit_meta");
    setError(null);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/submit-meta`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not submit template to Meta.");
        return;
      }
      setActionNotice(
        `Submitted to Meta Message Templates! Status: ${data.metaTemplate?.status || "PENDING"}.`
      );
      await loadDetail();
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncMeta = async () => {
    setBusyAction("sync_meta");
    setError(null);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/sync-meta`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not refresh Meta approval status.");
        return;
      }
      const st = data.metaTemplate?.status || "UNKNOWN";
      setActionNotice(
        `Meta status: ${st}${data.metaTemplate?.rejectionReason ? ` — ${data.metaTemplate.rejectionReason}` : ""}`
      );
      await loadDetail();
    } finally {
      setBusyAction(null);
    }
  };

  const handleLifecycle = async (action: "duplicate" | "retry_failed") => {
    setBusyAction(action);
    setActionNotice(null);
    setError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Action failed.");
        return;
      }
      if (action === "duplicate" && data.campaign?.id) {
        const target = isSocialChannel(data.campaign.channel ?? campaign?.channel ?? "")
          ? `/campaigns/${data.campaign.id}`
          : `/campaigns/${data.campaign.id}/edit`;
        router.push(target);
        return;
      }
      if (action === "retry_failed") {
        setActionNotice("Retry finished — delivery stats refreshed.");
      }
      await loadDetail();
    } finally {
      setBusyAction(null);
    }
  };

  const handleDelete = async () => {
    setBusyAction("delete");
    try {
      const res = await fetch(`/api/campaigns/${campaignId}`, { method: "DELETE" });
      if (res.ok) {
        router.push("/campaigns");
        router.refresh();
      } else {
        const d = await res.json().catch(() => ({}));
        setError(d.error ?? "Could not delete campaign.");
      }
    } finally {
      setBusyAction(null);
    }
  };

  const chartSeries = useMemo(() => {
    return (campaign?.metricsDaily ?? []).map((m) => ({
      date: m.date,
      sent: m.sentCount,
      delivered: m.deliveredCount,
      clicks: m.clickCount,
      leads: m.leadCount,
      revenueCents: m.revenueCents,
    }));
  }, [campaign?.metricsDaily]);

  const parsedActions = useMemo(
    () => parseCampaignActions(campaign?.actionsJson),
    [campaign?.actionsJson]
  );

  const linkedSocialPostEarly =
    campaign?.linkedSocialPost ?? campaign?.socialPosts?.[0] ?? null;
  const socialChartSeries = useMemo(() => {
    return (campaign?.metricsDaily ?? []).map((m) => ({
      date: m.date,
      sent: m.impressionsCount,
      delivered: m.clickCount,
      clicks: m.leadCount,
      leads: m.leadCount,
      revenueCents: m.revenueCents,
    }));
  }, [campaign?.metricsDaily]);

  useEffect(() => {
    const sp = linkedSocialPostEarly;
    if (
      !sp ||
      sp.status !== "PUBLISHED" ||
      !sp.externalPostId ||
      autoSyncedSocialRef.current === sp.id
    ) {
      return;
    }
    autoSyncedSocialRef.current = sp.id;
    void handleSyncSocialMetrics(sp.id, true);
  }, [linkedSocialPostEarly, handleSyncSocialMetrics]);

  const parsedSocialOpts = useMemo(() => {
    if (!linkedSocialPostEarly?.metaOptionsJson) return {};
    try {
      return JSON.parse(linkedSocialPostEarly.metaOptionsJson) as {
        hashtags?: string[];
        firstComment?: string;
        linkUrl?: string;
      };
    } catch {
      return {};
    }
  }, [linkedSocialPostEarly?.metaOptionsJson]);

  if (loading) {
    return (
      <div className="jelly-surface flex min-h-[420px] flex-col items-center justify-center gap-3 p-10">
        <Loader2 className="h-7 w-7 animate-spin text-violet-600" />
        <p className="text-sm font-bold text-slate-700">Loading campaign...</p>
      </div>
    );
  }

  if (!campaign) {
    return (
      <div className="jelly-surface mx-auto max-w-xl p-10 text-center">
        <AlertTriangle className="mx-auto h-9 w-9 text-rose-500" />
        <h1 className="jelly-text-display mt-3 text-2xl text-slate-900">Campaign not found</h1>
        <p className="mt-1 text-sm text-slate-600">{error ?? "Unavailable."}</p>
        <Link href="/campaigns" className="jelly-pill-active mt-5 inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm text-white">
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Campaigns</span>
        </Link>
      </div>
    );
  }

  const isWa = campaign.channel === "WHATSAPP";
  const isSocial = isSocialChannel(campaign.channel);
  const isAd = isAdChannel(campaign.channel);
  const linkedSocialPost = campaign.linkedSocialPost ?? campaign.socialPosts?.[0] ?? null;
  const linkedAd = campaign.linkedAd ?? campaign.adCampaigns?.[0] ?? null;
  const metaTpl = campaign.metaTemplate;
  const metaStatus = metaTpl?.status?.toUpperCase() || "NOT_SUBMITTED";
  const metaBadge = META_STATUS_BADGE[metaStatus] ?? META_STATUS_BADGE.NOT_SUBMITTED;
  const socialBadge = linkedSocialPost
    ? SOCIAL_STATUS_BADGE[linkedSocialPost.status] ?? SOCIAL_STATUS_BADGE.DRAFT
    : null;
  const adBadge = linkedAd
    ? AD_SYNC_BADGE[linkedAd.syncStatus] ?? AD_SYNC_BADGE.LOCAL
    : null;
  const isApproved = metaStatus === "APPROVED";
  const sendRuns = campaign.sendRuns ?? [];
  const totalLeads = Math.max(campaign.leadCount ?? 0, campaign.linkedLeadsCount ?? 0);
  const socialReach = linkedSocialPost?.reachCount ?? 0;
  const socialLikes = linkedSocialPost?.likesCount ?? 0;
  const socialComments = linkedSocialPost?.commentsCount ?? 0;
  const socialShares = linkedSocialPost?.sharesCount ?? 0;
  const socialEngagements = socialLikes + socialComments + socialShares;
  const socialEngRate =
    socialReach > 0
      ? `${((socialEngagements / socialReach) * 100).toFixed(1)}%`
      : "—";
  const deliveryRate =
    campaign.sentCount > 0 ? Math.round((campaign.deliveredCount / campaign.sentCount) * 1000) / 10 : 0;
  const adCtr =
    linkedAd && linkedAd.impressionsCount > 0
      ? Math.round((linkedAd.clicksCount / linkedAd.impressionsCount) * 1000) / 10
      : 0;
  const adRoas =
    linkedAd && linkedAd.spendCents > 0
      ? Math.round((linkedAd.revenueCents / linkedAd.spendCents) * 100) / 100
      : 0;
  const adUtmUrl =
    linkedAd?.destinationUrl
      ? buildClientUtmUrl({
          destinationUrl: linkedAd.destinationUrl,
          platform: linkedAd.platform,
          campaignName: campaign.name,
        })
      : "";

  return (
    <div className="space-y-5 pb-12">
      {/* Header Banner */}
      <div className="jelly-studio-canvas space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <Link
              href="/campaigns"
              className="jelly-btn-icon mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-violet-700"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <CampaignThumbnail
              campaign={campaign}
              className="h-16 w-24 rounded-2xl border-2 border-white shadow-md"
            />
            <div className="min-w-0">
              <h1 className="jelly-text-display text-2xl leading-tight text-[#1E103D] sm:text-3xl">
                {campaign.name}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <CampaignChannelCell channel={campaign.channel} />
                <TypeBadge type={campaign.type} />
                {isWa ? (
                  <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${metaBadge.cls}`}>
                    <span className={`h-2 w-2 rounded-full ${metaBadge.dot}`} />
                    <span>{metaBadge.label}</span>
                  </span>
                ) : socialBadge ? (
                  <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${socialBadge.cls}`}>
                    <span className={`h-2 w-2 rounded-full ${socialBadge.dot}`} />
                    <span>{socialBadge.label}</span>
                  </span>
                ) : adBadge ? (
                  <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${adBadge.cls}`}>
                    <span className={`h-2 w-2 rounded-full ${adBadge.dot}`} />
                    <span>{adBadge.label}</span>
                  </span>
                ) : (
                  <CampaignStatusPill status={campaign.status} />
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isWa && isApproved && (
              <button
                type="button"
                onClick={() => setSendOpen(true)}
                className="jelly-pill-mint inline-flex cursor-pointer items-center gap-2 rounded-full px-6 py-2.5 text-xs sm:text-sm"
              >
                <Send className="h-4 w-4" />
                <span>Send Campaign</span>
              </button>
            )}

            {isWa && !isApproved && (
              <button
                type="button"
                onClick={() => setSendOpen(true)}
                className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs"
              >
                <Send className="h-3.5 w-3.5 text-sky-600" />
                <span>Send via QR Phone</span>
              </button>
            )}

            {isSocial && linkedSocialPost && (
              <>
                {linkedSocialPost.status === "PUBLISHED" && linkedSocialPost.externalPostId && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleSyncSocialMetrics(linkedSocialPost.id)}
                    className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs disabled:opacity-60"
                  >
                    {busyAction === "sync_social_metrics" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-600" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5 text-violet-600" />
                    )}
                    <span>Sync Live Metrics</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openStatsEditor(linkedSocialPost)}
                  className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs text-violet-800"
                >
                  <Pencil className="h-3.5 w-3.5 text-violet-600" />
                  <span>Update Stats</span>
                </button>
              </>
            )}

            {!isSocial && (
              <Link
                href={`/campaigns/${campaign.id}/edit`}
                className="jelly-btn-violet inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs text-white"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit Template</span>
              </Link>
            )}

            <button
              type="button"
              onClick={() => setTelemetryOpen(true)}
              className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs"
            >
              <Activity className="h-3.5 w-3.5 text-violet-600" />
              <span>Log Telemetry</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleLifecycle("duplicate")}
              className="jelly-btn-icon cursor-pointer rounded-full p-2.5 text-violet-700"
              title="Duplicate"
            >
              <Copy className="h-4 w-4" />
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleDelete}
              className="jelly-btn-icon cursor-pointer rounded-full p-2.5 text-rose-600"
              title="Delete"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Meta Template Manager Status Card (WhatsApp only) */}
        {isWa && (
          <div
            className={`flex flex-wrap items-center justify-between gap-4 rounded-[26px] p-4 ${
              isApproved
                ? "jelly-card-mint"
                : metaStatus === "PENDING" || metaStatus === "IN_APPEAL"
                  ? "jelly-card-amber"
                  : metaStatus === "REJECTED" || metaStatus === "SUBMIT_ERROR"
                    ? "jelly-card-rose"
                    : "jelly-card-violet"
            }`}
          >
            <div className="flex items-start gap-3">
              <ShieldCheck
                className={`mt-0.5 h-7 w-7 shrink-0 ${
                  isApproved
                    ? "text-emerald-600"
                    : metaStatus === "PENDING"
                      ? "text-amber-600"
                      : metaStatus === "REJECTED" || metaStatus === "SUBMIT_ERROR"
                        ? "text-rose-600"
                        : "text-violet-600"
                }`}
              />
              <div className="space-y-0.5 text-xs">
                <div className="font-extrabold text-slate-900">
                  Meta Message Template Status: {metaBadge.label}
                </div>
                {metaTpl?.name ? (
                  <p className="text-slate-700">
                    Template <code>{metaTpl.name}</code> ({metaTpl.language} · {metaTpl.category})
                    {metaTpl.id ? ` · ID: ${metaTpl.id}` : ""}
                  </p>
                ) : (
                  <p className="text-slate-600">
                    Submit this campaign to Meta WhatsApp Manager to check approval before sending via Cloud API.
                  </p>
                )}
                {metaTpl?.rejectionReason && (
                  <p className="font-bold text-rose-700">
                    Meta feedback: {metaTpl.rejectionReason}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {metaStatus === "NOT_SUBMITTED" || metaStatus === "REJECTED" || metaStatus === "SUBMIT_ERROR" ? (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleSubmitToMeta}
                  className="jelly-btn-violet inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2 text-xs text-white"
                >
                  {busyAction === "submit_meta" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Rocket className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {metaStatus === "NOT_SUBMITTED" ? "Submit to Meta" : "Resubmit to Meta"}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleSyncMeta}
                  className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs"
                >
                  {busyAction === "sync_meta" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5 text-violet-600" />
                  )}
                  <span>Check Approval Status</span>
                </button>
              )}

              <Link
                href="/wallet"
                className="jelly-pill inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs"
              >
                <Wallet className="h-3.5 w-3.5 text-emerald-700" />
                <span>
                  {walletBalanceCents === null
                    ? "Wallet"
                    : formatCurrency(walletBalanceCents, walletCurrency, user.locale)}
                </span>
              </Link>
            </div>
          </div>
        )}

        {/* KPI Cards */}
        {isSocial ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <div className="jelly-card-sky rounded-[24px] p-4 transition-transform duration-200 hover:-translate-y-0.5">
              <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-sky-700">
                <span>Reach</span>
                <Eye className="h-4 w-4 text-sky-600" />
              </div>
              <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
                {formatNumber(socialReach, user.locale)}
              </div>
              <div className="mt-0.5 text-[10.5px] font-semibold text-sky-700">
                {socialEngRate !== "—" ? `${socialEngRate} eng. rate` : "Unique impressions"}
              </div>
            </div>
            <div className="jelly-card-rose rounded-[24px] p-4 transition-transform duration-200 hover:-translate-y-0.5">
              <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-rose-700">
                <span>Likes</span>
                <Heart className="h-4 w-4 text-rose-600" />
              </div>
              <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
                {formatNumber(socialLikes, user.locale)}
              </div>
              <div className="mt-0.5 text-[10.5px] font-semibold text-rose-700">
                Reactions &amp; likes
              </div>
            </div>
            <div className="jelly-card-violet rounded-[24px] p-4 transition-transform duration-200 hover:-translate-y-0.5">
              <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-violet-700">
                <span>Comments</span>
                <MessageCircle className="h-4 w-4 text-violet-600" />
              </div>
              <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
                {formatNumber(socialComments, user.locale)}
              </div>
              <div className="mt-0.5 text-[10.5px] font-semibold text-violet-700">
                Post replies
              </div>
            </div>
            <div className="jelly-card-mint rounded-[24px] p-4 transition-transform duration-200 hover:-translate-y-0.5">
              <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-emerald-700">
                <span>Shares</span>
                <Share2 className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
                {formatNumber(socialShares, user.locale)}
              </div>
              <div className="mt-0.5 text-[10.5px] font-semibold text-emerald-700">
                Reposts &amp; reshares
              </div>
            </div>
            <div className="jelly-card-amber col-span-2 rounded-[24px] p-4 transition-transform duration-200 hover:-translate-y-0.5 sm:col-span-1">
              <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-amber-700">
                <span>Leads</span>
                <Users className="h-4 w-4 text-amber-600" />
              </div>
              <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
                {formatNumber(totalLeads, user.locale)}
              </div>
              <div className="mt-0.5 text-[10.5px] font-semibold text-amber-700">
                Attributed CRM leads
              </div>
            </div>
          </div>
        ) : isAd ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="jelly-card-rose rounded-[24px] p-4">
              <div className="text-[11px] font-extrabold uppercase text-slate-600">Spend</div>
              <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
                {formatCurrency(linkedAd?.spendCents ?? 0, user.currency, user.locale)}
              </div>
            </div>
            <div className="jelly-card-violet rounded-[24px] p-4">
              <div className="text-[11px] font-extrabold uppercase text-slate-600">Impressions</div>
              <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
                {formatNumber(linkedAd?.impressionsCount ?? 0, user.locale)}
              </div>
            </div>
            <div className="jelly-card-sky rounded-[24px] p-4">
              <div className="text-[11px] font-extrabold uppercase text-slate-600">Clicks</div>
              <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
                {formatNumber(linkedAd?.clicksCount ?? 0, user.locale)}
              </div>
              <div className="mt-0.5 text-[10.5px] font-semibold text-sky-700">{adCtr}% CTR</div>
            </div>
            <div className="jelly-card-amber rounded-[24px] p-4">
              <div className="text-[11px] font-extrabold uppercase text-slate-600">Conversions</div>
              <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
                {formatNumber(linkedAd?.conversionsCount ?? 0, user.locale)}
              </div>
            </div>
            <div className="jelly-card-mint rounded-[24px] p-4">
              <div className="text-[11px] font-extrabold uppercase text-slate-600">ROAS</div>
              <div className="mt-1.5 text-2xl font-black text-emerald-800 tabular-nums">
                {adRoas}x
              </div>
              <div className="mt-0.5 text-[10.5px] font-semibold text-emerald-700">
                Rev: {formatCurrency(linkedAd?.revenueCents ?? 0, user.currency, user.locale)}
              </div>
            </div>
          </div>
        ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="jelly-card-violet rounded-[24px] p-4">
            <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-slate-600">
              <span>Sent</span>
              <Send className="h-4 w-4 text-violet-600" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
              {formatNumber(campaign.sentCount, user.locale)}
            </div>
          </div>

          <div className="jelly-card-mint rounded-[24px] p-4">
            <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-slate-600">
              <span>Delivered</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
              {formatNumber(campaign.deliveredCount, user.locale)}
            </div>
            <div className="mt-0.5 text-[10.5px] font-semibold text-emerald-700">{deliveryRate}% rate</div>
          </div>

          <div className="jelly-card-sky rounded-[24px] p-4">
            <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-slate-600">
              <span>Clicks</span>
              <MousePointerClick className="h-4 w-4 text-sky-600" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
              {formatNumber(campaign.clickCount, user.locale)}
            </div>
          </div>

          <div className="jelly-card-amber rounded-[24px] p-4">
            <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-slate-600">
              <span>Leads</span>
              <Users className="h-4 w-4 text-amber-600" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
              {formatNumber(campaign.leadCount, user.locale)}
            </div>
          </div>

          <div className="jelly-card-rose rounded-[24px] p-4">
            <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-slate-600">
              <span>Wallet Charged</span>
              <Wallet className="h-4 w-4 text-rose-600" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
              {formatCurrency(campaign.totalChargedCents ?? 0, walletCurrency, user.locale)}
            </div>
            <div className="mt-0.5 text-[10.5px] font-semibold text-rose-700">
              Per delivered message
            </div>
          </div>
        </div>
        )}
      </div>

      {actionNotice && (
        <div className="flex items-center justify-between rounded-2xl border-2 border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            {actionNotice}
          </span>
          <button type="button" onClick={() => setActionNotice(null)} className="hover:underline">
            Dismiss
          </button>
        </div>
      )}
      {error && (
        <div className="rounded-2xl border-2 border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-8">
          {/* Performance Chart */}
          <div className="jelly-surface p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="jelly-text-display text-xl text-slate-900">Performance Timeline</h2>
              <button
                type="button"
                onClick={loadDetail}
                className="jelly-btn-icon cursor-pointer rounded-full p-2 text-violet-700"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
            {isSocial && chartSeries.length === 0 && (socialReach > 0 || socialEngagements > 0) ? (
              <div className="space-y-3 rounded-2xl border border-white/80 bg-white/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-extrabold text-slate-800">
                    Live Post Snapshot ({CHANNEL_LABEL_MAP[campaign.channel] ?? campaign.channel})
                  </span>
                  <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[10.5px] font-extrabold text-violet-800">
                    {formatNumber(socialEngagements, user.locale)} engagements ({socialEngRate})
                  </span>
                </div>
                {(() => {
                  const maxVal = Math.max(socialReach, socialLikes, socialComments, socialShares, totalLeads, 1);
                  const rows = [
                    { label: "Reach", val: socialReach, bar: "from-sky-400 to-cyan-500", text: "text-sky-800" },
                    { label: "Likes", val: socialLikes, bar: "from-rose-400 to-pink-500", text: "text-rose-800" },
                    { label: "Comments", val: socialComments, bar: "from-violet-500 to-purple-600", text: "text-violet-800" },
                    { label: "Shares", val: socialShares, bar: "from-emerald-400 to-teal-500", text: "text-emerald-800" },
                    { label: "Leads", val: totalLeads, bar: "from-amber-400 to-orange-500", text: "text-amber-800" },
                  ];
                  return (
                    <div className="space-y-2.5">
                      {rows.map((r) => (
                        <div key={r.label} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span className={r.text}>{r.label}</span>
                            <span className="tabular-nums text-slate-900">{formatNumber(r.val, user.locale)}</span>
                          </div>
                          <div className="h-2.5 overflow-hidden rounded-full bg-violet-100/80">
                            <div
                              className={`h-full rounded-full bg-gradient-to-r ${r.bar} transition-transform duration-500 origin-left`}
                              style={{ transform: `scaleX(${Math.max(r.val > 0 ? 0.04 : 0, r.val / maxVal)})` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            ) : (
              <PerformanceSplineChart
                series={isSocial ? socialChartSeries : chartSeries}
                hasData={chartSeries.length > 0}
                locale={user.locale}
                timezone={user.timezone}
                seriesLabels={
                  isSocial ? ["Reach", "Clicks", "Leads"] : ["Messages Sent", "Delivered", "Clicks"]
                }
                emptyMessage={
                  isSocial
                    ? "No daily telemetry yet — click Sync Live Metrics, Update Stats, or Log Telemetry to track trends."
                    : "No telemetry recorded yet — create a campaign & log events to populate live trends."
                }
              />
            )}
          </div>

          {/* Channel-Specific Control Panel: Social Studio OR Ads Manager OR Messaging Send History */}
          {isSocial ? (
            <div className="jelly-surface space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="jelly-text-display text-xl text-slate-900">Social Studio Sync</h2>
                  <p className="text-xs text-slate-500">
                    Manage publishing, calendar schedule, and live engagement metrics for this {CHANNEL_LABEL_MAP[campaign.channel]} post.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href="/social" className="jelly-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs">
                    <span>Open Studio</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                  <Link href="/social?view=calendar" className="jelly-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs">
                    <span>Publish Calendar</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              {!linkedSocialPost ? (
                <div className="rounded-2xl border-2 border-dashed border-violet-200 bg-violet-50/40 px-5 py-8 text-center text-xs font-semibold text-slate-600">
                  No linked post found yet. <Link href="/social" className="font-bold text-violet-700 underline">Open Content Studio</Link> to manage posts.
                </div>
              ) : (
                <div className="jelly-card-violet space-y-3 rounded-[24px] p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-white px-2.5 py-0.5 font-extrabold text-violet-700 ring-1 ring-violet-200">
                        {linkedSocialPost.postType || "POST"}
                      </span>
                      {socialBadge && (
                        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-bold ${socialBadge.cls}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${socialBadge.dot}`} />
                          <span>{socialBadge.label}</span>
                        </span>
                      )}
                      {linkedSocialPost.externalPostId && (
                        <span className="font-mono text-[10.5px] text-slate-500">
                          ID: {linkedSocialPost.externalPostId}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {linkedSocialPost.status !== "PUBLISHED" && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => handleDispatchSocialPost(linkedSocialPost.id)}
                          className="jelly-pill-mint inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs"
                        >
                          {busyAction === "dispatch_social" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Send className="h-3.5 w-3.5" />
                          )}
                          <span>{linkedSocialPost.status === "FAILED" ? "Retry Publish" : "Publish Now"}</span>
                        </button>
                      )}
                      {linkedSocialPost.status === "PUBLISHED" && linkedSocialPost.externalPostId && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => handleSyncSocialMetrics(linkedSocialPost.id)}
                          className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs"
                        >
                          {busyAction === "sync_social_metrics" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5 text-violet-600" />
                          )}
                          <span>Sync Live Metrics</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openStatsEditor(linkedSocialPost)}
                        className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs text-violet-800"
                      >
                        <Pencil className="h-3.5 w-3.5 text-violet-600" />
                        <span>Update Stats</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/90 bg-white/75 px-3 py-2 text-[11px] font-bold text-slate-700">
                    <span>Reach: {formatNumber(socialReach, user.locale)}</span>
                    <span className="text-slate-300">·</span>
                    <span>Likes: {formatNumber(socialLikes, user.locale)}</span>
                    <span className="text-slate-300">·</span>
                    <span>Comments: {formatNumber(socialComments, user.locale)}</span>
                    <span className="text-slate-300">·</span>
                    <span>Shares: {formatNumber(socialShares, user.locale)}</span>
                    <span className="text-slate-300">·</span>
                    <span className="text-amber-700">Leads: {formatNumber(totalLeads, user.locale)}</span>
                    <span className="ml-auto rounded-full bg-violet-100 px-2.5 py-0.5 text-[10.5px] font-extrabold text-violet-800">
                      {formatNumber(socialEngagements, user.locale)} engagements ({socialEngRate})
                    </span>
                  </div>
                  {linkedSocialPost.scheduledAt && linkedSocialPost.status === "SCHEDULED" && (
                    <p className="font-semibold text-amber-800">
                      Scheduled for {formatDate(linkedSocialPost.scheduledAt, user.timezone, user.locale)} ({user.timezone})
                    </p>
                  )}
                  {linkedSocialPost.publishedAt && (
                    <p className="font-semibold text-emerald-800">
                      Published {formatDate(linkedSocialPost.publishedAt, user.timezone, user.locale)}
                    </p>
                  )}
                  {linkedSocialPost.lastError && (
                    <p className="rounded-xl bg-rose-50 px-3 py-2 font-semibold text-rose-700">
                      {linkedSocialPost.lastError}
                    </p>
                  )}
                  {parsedSocialOpts.hashtags && parsedSocialOpts.hashtags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {parsedSocialOpts.hashtags.map((t) => (
                        <span key={t} className="rounded-full bg-white/85 px-2 py-0.5 text-[10.5px] font-bold text-violet-700">
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : isAd ? (
            <div className="jelly-surface space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="jelly-text-display text-xl text-slate-900">Ads Manager Sync</h2>
                  <p className="text-xs text-slate-500">
                    Billing, live status controls, insights sync &amp; UTM tracking for {CHANNEL_LABEL_MAP[campaign.channel]}.
                  </p>
                </div>
                <Link href="/ads" className="jelly-pill inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs">
                  <span>Open Ads Manager</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>

              {!linkedAd ? (
                <div className="rounded-2xl border-2 border-dashed border-amber-200 bg-amber-50/40 px-5 py-8 text-center text-xs font-semibold text-slate-600">
                  No linked ad record yet. <Link href={`/campaigns/${campaign.id}/edit`} className="font-bold text-violet-700 underline">Edit campaign</Link> to configure billing &amp; UTM tracking.
                </div>
              ) : (
                <div className="jelly-card-amber space-y-3 rounded-[24px] p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-white px-2.5 py-0.5 font-extrabold text-slate-800">
                        {linkedAd.billingMode.replaceAll("_", " ")}
                      </span>
                      {adBadge && (
                        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-bold ${adBadge.cls}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${adBadge.dot}`} />
                          <span>{adBadge.label}</span>
                        </span>
                      )}
                      {linkedAd.metaCampaignId && (
                        <span className="font-mono text-[10.5px] text-slate-600">
                          ID: {linkedAd.metaCampaignId}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={handleSyncAllAds}
                        className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs"
                      >
                        {busyAction === "sync_ads" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5 text-violet-600" />
                        )}
                        <span>Sync Insights</span>
                      </button>
                      {linkedAd.status !== "COMPLETED" && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            handleAdStatusUpdate(
                              linkedAd.id,
                              linkedAd.status === "ACTIVE" ? "PAUSED" : "ACTIVE"
                            )
                          }
                          className="jelly-btn-violet inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-xs text-white"
                        >
                          <span>{linkedAd.status === "ACTIVE" ? "Pause Ad" : "Resume Ad"}</span>
                        </button>
                      )}
                      {linkedAd.billingMode === "PREPAID_WALLET" && linkedAd.status !== "COMPLETED" && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => handleAdStatusUpdate(linkedAd.id, "COMPLETED")}
                          className="jelly-pill-mint inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-xs"
                        >
                          <span>Complete &amp; Refund</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 rounded-2xl bg-white/80 p-3 sm:grid-cols-3">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-500">Objective</span>
                      <div className="font-extrabold text-slate-900">{linkedAd.objective}</div>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-500">Daily Budget</span>
                      <div className="font-extrabold text-slate-900">
                        {formatCurrency(linkedAd.dailyBudgetCents, user.currency, user.locale)}
                      </div>
                    </div>
                    {linkedAd.lifetimeCapCents > 0 && (
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-500">Spend / Cap</span>
                        <div className="font-extrabold text-slate-900">
                          {formatCurrency(linkedAd.spendCents, user.currency, user.locale)} /{" "}
                          {formatCurrency(linkedAd.lifetimeCapCents, user.currency, user.locale)}
                        </div>
                      </div>
                    )}
                  </div>

                  {adUtmUrl && (
                    <div className="space-y-1">
                      <span className="text-[10.5px] font-extrabold text-slate-700">UTM Tracking URL</span>
                      <div className="flex items-center gap-2 rounded-xl bg-white/90 px-3 py-2 font-mono text-[11px] text-slate-700">
                        <span className="min-w-0 flex-1 truncate">{adUtmUrl}</span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(adUtmUrl);
                            setActionNotice("UTM tracking URL copied!");
                          }}
                          className="shrink-0 cursor-pointer rounded-full bg-violet-100 px-2.5 py-0.5 font-sans font-bold text-violet-700"
                        >
                          Copy
                        </button>
                      </div>
                    </div>
                  )}

                  {linkedAd.lastError && (
                    <p className="rounded-xl bg-rose-50 px-3 py-2 font-semibold text-rose-700">
                      {linkedAd.lastError}
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
          /* Send Runs & Delivery Log */
          <div className="jelly-surface space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="jelly-text-display text-xl text-slate-900">Campaign Send History</h2>
                <p className="text-xs text-slate-500">
                  Every batch sent via Enter Numbers, CRM, or Groups appears here with Wallet charges.
                </p>
              </div>
              {isWa && isApproved && (
                <button
                  type="button"
                  onClick={() => setSendOpen(true)}
                  className="jelly-pill-mint inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>New Send</span>
                </button>
              )}
            </div>

            {sendRuns.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-violet-200 bg-violet-50/40 px-5 py-10 text-center text-xs font-semibold text-slate-500">
                {isApproved
                  ? "Approved and ready! Click Send Campaign to choose a WhatsApp channel and recipients."
                  : "No sends yet. Submit this template to Meta and send once approved."}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {sendRuns.map((run) => (
                    <button
                      key={run.id}
                      type="button"
                      onClick={async () => {
                        setSelectedRunId(run.id);
                        setLoadingRecipients(true);
                        try {
                          const r = await fetch(`/api/messaging/${run.id}`, { cache: "no-store" });
                          if (r.ok) {
                            const j = await r.json();
                            setRecipients((j.message?.recipients ?? []) as BroadcastRecipientRow[]);
                          }
                        } finally {
                          setLoadingRecipients(false);
                        }
                      }}
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                        selectedRunId === run.id ? "jelly-pill-active text-white" : "jelly-pill text-slate-800"
                      }`}
                    >
                      <span>{AUDIENCE_FILTER_LABEL[run.audienceFilter] ?? run.audienceFilter}</span>
                      <span className="opacity-80">· {run.deliveredCount}/{run.recipientCount}</span>
                      {(run.totalChargedCents ?? 0) > 0 && (
                        <span className="rounded-full bg-white/25 px-2 py-0.5 text-[10px]">
                          {formatCurrency(run.totalChargedCents!, walletCurrency, user.locale)}
                        </span>
                      )}
                    </button>
                  ))}
                </div>

                {loadingRecipients ? (
                  <p className="py-6 text-center text-xs font-semibold text-slate-400">Loading delivery log...</p>
                ) : recipients.length > 0 ? (
                  <div className="max-h-72 overflow-auto rounded-2xl border border-violet-100 bg-white">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-violet-50/95">
                        <tr>
                          <th className="px-3.5 py-2.5 font-extrabold text-slate-700">Recipient</th>
                          <th className="px-3.5 py-2.5 font-extrabold text-slate-700">Phone</th>
                          <th className="px-3.5 py-2.5 font-extrabold text-slate-700">Status</th>
                          <th className="px-3.5 py-2.5 font-extrabold text-slate-700">Detail</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-violet-50">
                        {recipients.slice(0, 100).map((r) => (
                          <tr key={r.key}>
                            <td className="px-3.5 py-2.5 font-bold text-slate-900">{r.name}</td>
                            <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-600">{r.target}</td>
                            <td className="px-3.5 py-2.5"><StatusBadge status={r.status} /></td>
                            <td className="px-3.5 py-2.5 text-[11px] text-slate-500">
                              {r.error ? r.error : r.sentAt ? formatDate(r.sentAt, user.timezone, user.locale) : r.provider ?? "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}

                {sendRuns.some((r) => r.failedCount > 0) && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleLifecycle("retry_failed")}
                    className="jelly-btn-rose inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Retry Failed Recipients</span>
                  </button>
                )}
              </>
            )}
          </div>
          )}

          {/* Attributed Leads */}
          <div className="jelly-surface space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="jelly-text-display text-xl text-slate-900">Attributed CRM Leads</h2>
              <Link href="/leads" className="jelly-pill inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs">
                <span>Open Leads CRM</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
            {campaign.leads.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-violet-200 bg-violet-50/40 px-5 py-8 text-center text-xs font-semibold text-slate-500">
                No CRM leads attributed yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {campaign.leads.map((lead) => (
                  <div key={lead.id} className="jelly-card-violet flex items-center justify-between gap-3 rounded-2xl p-3.5 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-extrabold text-slate-900">{lead.fullName}</div>
                      <div className="truncate text-[11px] text-slate-500">{lead.phone || lead.email || lead.company}</div>
                    </div>
                    <StatusBadge status={lead.stage} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Sticky Preview */}
        <div className="xl:sticky xl:top-6 xl:col-span-4">
          <div className="jelly-card-violet rounded-[32px] p-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="jelly-text-display text-lg text-[#1E103D]">Creative Snapshot</h2>
                <p className="text-[11px] font-semibold text-slate-600">
                  {CHANNEL_LABEL_MAP[campaign.channel] ?? campaign.channel}
                </p>
              </div>
              {!isSocial && (
                <Link href={`/campaigns/${campaign.id}/edit`} className="text-xs font-extrabold text-violet-700 hover:underline">
                  Edit
                </Link>
              )}
            </div>
            <CampaignPreviewPhone
              workspaceName={user.workspaceName}
              channel={campaign.channel}
              type={campaign.type}
              name={campaign.name}
              description={campaign.description ?? ""}
              footerText={campaign.footerText ?? undefined}
              mediaType={campaign.mediaType}
              mediaUrl={campaign.mediaUrl}
              actions={parsedActions}
              locale={user.locale}
              timezone={user.timezone}
              templateName={metaTpl?.name ?? null}
              socialPostType={isSocial ? (linkedSocialPost?.postType ?? "POST") : undefined}
              hashtags={isSocial ? parsedSocialOpts.hashtags : undefined}
              adHeadline={isAd ? (linkedAd?.headline ?? undefined) : undefined}
              adDestinationUrl={isAd ? (linkedAd?.destinationUrl ?? undefined) : undefined}
              adCtaLabel={campaign.channel === "META_ADS" ? (linkedAd?.callToAction ?? undefined) : undefined}
            />
          </div>
        </div>
      </div>

      <RecordTelemetryModal
        campaign={telemetryOpen ? campaign : null}
        currency={user.currency}
        onClose={() => setTelemetryOpen(false)}
        onRecorded={loadDetail}
      />

      <SendCampaignModal
        campaign={sendOpen ? campaign : null}
        onClose={() => setSendOpen(false)}
        onSent={(msg) => {
          setActionNotice(msg);
          loadDetail();
        }}
      />

      {statsModalOpen && linkedSocialPost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs"
            onClick={() => setStatsModalOpen(false)}
          />
          <form
            onSubmit={(e) => handleSaveSocialStats(linkedSocialPost.id, e)}
            className="jelly-surface relative z-10 w-full max-w-md space-y-4 rounded-[30px] p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="jelly-text-display text-xl text-[#1E103D]">
                  Update Post Stats
                </h2>
                <p className="mt-0.5 text-xs font-medium text-slate-600">
                  Save live Reach, Likes, Comments &amp; Shares for this{" "}
                  {CHANNEL_LABEL_MAP[campaign.channel] ?? campaign.channel} post.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStatsModalOpen(false)}
                className="jelly-btn-icon cursor-pointer rounded-full p-2 text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1 font-bold text-sky-800">
                <span className="inline-flex items-center gap-1">
                  <Eye className="h-3.5 w-3.5" /> Reach
                </span>
                <input
                  type="number"
                  min={0}
                  max={100000000}
                  value={statsDraft.reachCount}
                  onChange={(e) =>
                    setStatsDraft((d) => ({ ...d, reachCount: e.target.value }))
                  }
                  className="jelly-input h-10 w-full rounded-2xl px-3.5 text-sm font-extrabold text-slate-900 tabular-nums"
                />
              </label>

              <label className="space-y-1 font-bold text-rose-800">
                <span className="inline-flex items-center gap-1">
                  <Heart className="h-3.5 w-3.5" /> Likes
                </span>
                <input
                  type="number"
                  min={0}
                  max={100000000}
                  value={statsDraft.likesCount}
                  onChange={(e) =>
                    setStatsDraft((d) => ({ ...d, likesCount: e.target.value }))
                  }
                  className="jelly-input h-10 w-full rounded-2xl px-3.5 text-sm font-extrabold text-slate-900 tabular-nums"
                />
              </label>

              <label className="space-y-1 font-bold text-violet-800">
                <span className="inline-flex items-center gap-1">
                  <MessageCircle className="h-3.5 w-3.5" /> Comments
                </span>
                <input
                  type="number"
                  min={0}
                  max={100000000}
                  value={statsDraft.commentsCount}
                  onChange={(e) =>
                    setStatsDraft((d) => ({ ...d, commentsCount: e.target.value }))
                  }
                  className="jelly-input h-10 w-full rounded-2xl px-3.5 text-sm font-extrabold text-slate-900 tabular-nums"
                />
              </label>

              <label className="space-y-1 font-bold text-emerald-800">
                <span className="inline-flex items-center gap-1">
                  <Share2 className="h-3.5 w-3.5" /> Shares
                </span>
                <input
                  type="number"
                  min={0}
                  max={100000000}
                  value={statsDraft.sharesCount}
                  onChange={(e) =>
                    setStatsDraft((d) => ({ ...d, sharesCount: e.target.value }))
                  }
                  className="jelly-input h-10 w-full rounded-2xl px-3.5 text-sm font-extrabold text-slate-900 tabular-nums"
                />
              </label>
            </div>

            <div className="flex items-center justify-between rounded-2xl bg-amber-50/90 px-3.5 py-2.5 text-[11px] font-semibold text-amber-900">
              <span>
                Leads tracked automatically: <strong>{formatNumber(totalLeads, user.locale)}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setStatsModalOpen(false);
                  setTelemetryOpen(true);
                }}
                className="cursor-pointer font-extrabold text-amber-800 underline"
              >
                + Log Leads
              </button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStatsModalOpen(false)}
                className="jelly-pill cursor-pointer rounded-full px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingStats}
                className="jelly-btn-violet inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2 text-xs text-white disabled:opacity-60"
              >
                {savingStats && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Save Stats</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
