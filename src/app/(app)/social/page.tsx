"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { upload } from "@vercel/blob/client";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Eye,
  Heart,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Share2,
  Sparkles,
  Trash2,
  UploadCloud,
  Users,
  Wand2,
  X,
} from "lucide-react";
import { ChannelBadge, StatusBadge } from "@/components/ChannelBadge";
import {
  FacebookBrandBadge,
  InstagramBrandBadge,
  LinkedInBrandBadge,
} from "@/components/SocialBrandIcons";
import { useToast } from "@/components/ToastProvider";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatDate, formatNumber } from "@/lib/format";

interface SocialPostItem {
  id: string;
  campaignId?: string | null;
  platform: string;
  postType?: string;
  mediaType?: string;
  title: string;
  content: string;
  mediaUrl: string | null;
  metaOptionsJson?: string | null;
  status: string;
  externalPostId?: string | null;
  lastError?: string | null;
  scheduledAt: string | null;
  publishedAt: string | null;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  reachCount: number;
  createdAt: string;
  campaign?: {
    id: string;
    name: string;
    leadCount: number;
    _count?: { leads: number };
  } | null;
}

interface IntegrationItem {
  provider: string;
  status: string;
  displayName: string;
}

type PostFilter = "ALL" | "PUBLISHED" | "SCHEDULED" | "DRAFT" | "FAILED";
type PostFormat = "POST" | "REEL" | "CAROUSEL" | "STORY";
type ComposeAction = "DRAFT" | "SCHEDULED" | "PUBLISHED";

const PLATFORMS = [
  { id: "INSTAGRAM", label: "Instagram", short: "IG" },
  { id: "FACEBOOK", label: "Facebook", short: "FB" },
  { id: "LINKEDIN", label: "LinkedIn", short: "IN" },
  { id: "X", label: "X", short: "X" },
  { id: "YOUTUBE", label: "YouTube", short: "YT" },
] as const;

const FORMAT_OPTIONS: Array<{ id: PostFormat; label: string }> = [
  { id: "POST", label: "Feed" },
  { id: "REEL", label: "Reel" },
  { id: "CAROUSEL", label: "Carousel" },
  { id: "STORY", label: "Story" },
];

const STATUS_TABS: Array<{ id: PostFilter; label: string }> = [
  { id: "ALL", label: "All" },
  { id: "PUBLISHED", label: "Live" },
  { id: "SCHEDULED", label: "Scheduled" },
  { id: "DRAFT", label: "Drafts" },
  { id: "FAILED", label: "Failed" },
];

function PlatformIcon({
  platform,
  size = "sm",
}: {
  platform: string;
  size?: "xs" | "sm" | "md";
}) {
  if (platform === "INSTAGRAM") return <InstagramBrandBadge size={size} />;
  if (platform === "FACEBOOK") return <FacebookBrandBadge size={size} />;
  if (platform === "LINKEDIN") return <LinkedInBrandBadge size={size} />;
  const dim =
    size === "xs"
      ? "h-5 w-5 rounded-md text-[10px]"
      : size === "sm"
        ? "h-7 w-7 rounded-lg text-[11px]"
        : "h-9 w-9 rounded-xl text-xs";
  const bg =
    platform === "YOUTUBE"
      ? "bg-rose-600 text-white"
      : "bg-slate-900 text-white";
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center font-black shadow-xs ${bg} ${dim}`}
      aria-hidden="true"
    >
      {platform === "YOUTUBE" ? "YT" : "X"}
    </span>
  );
}

function parseMetaOptions(json: string | null | undefined): {
  hashtags?: string[];
  firstComment?: string;
  linkUrl?: string;
  carouselUrls?: string[];
} {
  if (!json) return {};
  try {
    return JSON.parse(json) as {
      hashtags?: string[];
      firstComment?: string;
      linkUrl?: string;
      carouselUrls?: string[];
    };
  } catch {
    return {};
  }
}

function postLeadCount(post: SocialPostItem): number {
  return Math.max(post.campaign?.leadCount ?? 0, post.campaign?._count?.leads ?? 0);
}

function postEngRate(post: SocialPostItem): string {
  const reach = post.reachCount || 0;
  if (reach <= 0) return "—";
  const eng = (post.likesCount || 0) + (post.commentsCount || 0) + (post.sharesCount || 0);
  return `${((eng / reach) * 100).toFixed(1)}%`;
}

export default function SocialMarketingPage() {
  const { user } = useWorkspace();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const autoSyncedRef = useRef(false);

  const [posts, setPosts] = useState<SocialPostItem[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"studio" | "calendar">("studio");
  const [statusFilter, setStatusFilter] = useState<PostFilter>("ALL");
  const [search, setSearch] = useState("");

  // Composer state
  const [composerTab, setComposerTab] = useState<"compose" | "preview">("compose");
  const [platform, setPlatform] = useState("INSTAGRAM");
  const [postType, setPostType] = useState<PostFormat>("POST");
  const [mediaType, setMediaType] = useState<"NONE" | "IMAGE" | "VIDEO">("NONE");
  const [mediaUrl, setMediaUrl] = useState("");
  const [carouselText, setCarouselText] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [hashtagsText, setHashtagsText] = useState("");
  const [firstComment, setFirstComment] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [status, setStatus] = useState<ComposeAction>("DRAFT");
  const [scheduledAt, setScheduledAt] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);

  // Sync / per-post actions / stats modal
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [syncingPostId, setSyncingPostId] = useState<string | null>(null);
  const [syncingMetrics, setSyncingMetrics] = useState(false);
  const [metricsNote, setMetricsNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [statsPost, setStatsPost] = useState<SocialPostItem | null>(null);
  const [statsDraft, setStatsDraft] = useState({
    reachCount: "0",
    likesCount: "0",
    commentsCount: "0",
    sharesCount: "0",
  });
  const [savingStats, setSavingStats] = useState(false);

  useEffect(() => {
    if (error) toast.error(error);
  }, [error, toast]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const v = new URLSearchParams(window.location.search).get("view");
    if (v === "calendar") setView("calendar");
  }, []);

  const loadData = useCallback(async (): Promise<SocialPostItem[]> => {
    setLoading(true);
    try {
      const [socialRes, intRes] = await Promise.all([
        fetch("/api/social", { cache: "no-store" }),
        fetch("/api/integrations", { cache: "no-store" }),
      ]);
      if (intRes.ok) {
        const iData = await intRes.json();
        setIntegrations((iData.integrations ?? []) as IntegrationItem[]);
      }
      if (socialRes.ok) {
        const data = await socialRes.json();
        const nextPosts: SocialPostItem[] = data.posts ?? [];
        setPosts(nextPosts);
        return nextPosts;
      }
      return [];
    } catch {
      toast.error("Network error while loading social posts.");
      return [];
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const handleSyncMetrics = useCallback(
    async (silent = false, targetPostId?: string) => {
      if (targetPostId) setSyncingPostId(targetPostId);
      else setSyncingMetrics(true);
      if (!silent) setMetricsNote(null);

      try {
        const res = await fetch("/api/social/sync-metrics", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(targetPostId ? { postId: targetPostId } : {}),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg = data.error ?? "Could not sync live metrics.";
          if (!silent) {
            setMetricsNote(msg);
            toast.error(msg);
          }
          return;
        }
        if (Array.isArray(data.posts)) {
          setPosts(data.posts);
        }
        const warnings = Array.isArray(data.warnings) ? (data.warnings as string[]) : [];
        if (warnings.length > 0) {
          const msg = `Synced ${data.synced ?? 0}/${data.totalChecked ?? 0} live post(s). ${warnings.join(" ")}`;
          setMetricsNote(msg);
          if (!silent) toast.warning(msg);
        } else if (!silent) {
          const msg =
            (data.totalChecked ?? 0) === 0
              ? "No live published posts with external Post IDs found yet."
              : `Synced Reach, Likes, Comments & Shares for ${data.synced ?? 0}/${data.totalChecked ?? 0} post(s)${
                  (data.failed ?? 0) > 0 ? ` (${data.failed} restricted)` : ""
                }.`;
          setMetricsNote(msg);
          if ((data.synced ?? 0) > 0) toast.success(msg);
          else toast.info(msg);
        }
      } catch {
        if (!silent) {
          setMetricsNote("Network error while syncing metrics.");
          toast.error("Network error while syncing metrics.");
        }
      } finally {
        if (targetPostId) setSyncingPostId(null);
        else setSyncingMetrics(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    void (async () => {
      const loaded = await loadData();
      if (
        !autoSyncedRef.current &&
        loaded.some((p) => p.status === "PUBLISHED" && Boolean(p.externalPostId))
      ) {
        autoSyncedRef.current = true;
        void handleSyncMetrics(true);
      }
    })();
  }, [loadData, handleSyncMetrics]);

  const connectedMap = useMemo(() => {
    const map = new Map<string, IntegrationItem>();
    for (const item of integrations) {
      if (item.status === "CONNECTED") map.set(item.provider, item);
    }
    return map;
  }, [integrations]);

  const parsedHashtagChips = useMemo(
    () =>
      hashtagsText
        .split(/[\s,]+/)
        .map((t) => t.trim().replace(/^#+/, ""))
        .filter((t) => t.length >= 2)
        .slice(0, 12)
        .map((t) => `#${t}`),
    [hashtagsText]
  );

  const totals = useMemo(() => {
    return posts.reduce(
      (acc, p) => ({
        reach: acc.reach + (p.reachCount || 0),
        likes: acc.likes + (p.likesCount || 0),
        comments: acc.comments + (p.commentsCount || 0),
        shares: acc.shares + (p.sharesCount || 0),
        leads: acc.leads + postLeadCount(p),
      }),
      { reach: 0, likes: 0, comments: 0, shares: 0, leads: 0 }
    );
  }, [posts]);

  const totalEngagements = totals.likes + totals.comments + totals.shares;
  const avgEngRate =
    totals.reach > 0 ? `${((totalEngagements / totals.reach) * 100).toFixed(1)}%` : "—";

  const livePublished = useMemo(
    () => posts.filter((p) => p.status === "PUBLISHED" && Boolean(p.externalPostId)),
    [posts]
  );

  const scheduledCount = useMemo(
    () => posts.filter((p) => p.status === "SCHEDULED").length,
    [posts]
  );

  const statusCounts = useMemo<Record<PostFilter, number>>(
    () => ({
      ALL: posts.length,
      PUBLISHED: posts.filter((p) => p.status === "PUBLISHED").length,
      SCHEDULED: scheduledCount,
      DRAFT: posts.filter((p) => p.status === "DRAFT").length,
      FAILED: posts.filter((p) => p.status === "FAILED").length,
    }),
    [posts, scheduledCount]
  );

  const displayed = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts.filter((p) => {
      if (view === "calendar" && p.status !== "SCHEDULED" && !p.scheduledAt) return false;
      if (view === "studio" && statusFilter !== "ALL" && p.status !== statusFilter) return false;
      if (
        q &&
        !p.title.toLowerCase().includes(q) &&
        !p.content.toLowerCase().includes(q) &&
        !p.platform.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [posts, view, statusFilter, search]);

  const calendarGroups = useMemo(() => {
    const sorted = [...displayed].sort((a, b) => {
      const ta = new Date(a.scheduledAt || a.createdAt).getTime();
      const tb = new Date(b.scheduledAt || b.createdAt).getTime();
      return ta - tb;
    });
    const groups: Array<{ label: string; items: SocialPostItem[] }> = [];
    for (const post of sorted) {
      const dateStr = post.scheduledAt || post.createdAt;
      const label = formatDate(dateStr, user.timezone, user.locale);
      const last = groups[groups.length - 1];
      if (last && last.label === label) last.items.push(post);
      else groups.push({ label, items: [post] });
    }
    return groups;
  }, [displayed, user.timezone, user.locale]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const blob = await upload(file.name.replace(/[^a-zA-Z0-9._-]/g, "_"), file, {
        access: "public",
        handleUploadUrl: "/api/social/upload",
      });
      if (blob?.url) {
        setMediaUrl(blob.url);
        setMediaType(file.type.startsWith("video/") ? "VIDEO" : "IMAGE");
        toast.success("Media uploaded and attached to your post.");
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Upload unavailable. Paste a public HTTPS URL instead."
      );
    } finally {
      setUploading(false);
    }
  };

  const handleAiGenerate = async () => {
    const seed = title.trim() || content.trim().slice(0, 120);
    if (seed.length < 2) {
      setError("Enter a short Post Title or idea first before generating with AI.");
      return;
    }
    const targetPlatform =
      platform === "INSTAGRAM" || platform === "FACEBOOK" || platform === "LINKEDIN"
        ? platform
        : "INSTAGRAM";
    setAiBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/social/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: seed,
          postType: platform === "LINKEDIN" ? "POST" : postType,
          platforms: [targetPlatform],
          mode: "ALL",
          hashtagCount: platform === "LINKEDIN" ? 5 : 10,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "AI generation failed.");
        return;
      }
      if (data.headline) setTitle(String(data.headline));
      if (data.caption) setContent(String(data.caption));
      if (Array.isArray(data.hashtags)) setHashtagsText(data.hashtags.join(" "));
      if (data.firstComment && platform !== "LINKEDIN") {
        setFirstComment(String(data.firstComment));
      }
      toast.success("AI drafted your social post copy & hashtags!");
    } catch {
      setError("Network error while generating post copy.");
    } finally {
      setAiBusy(false);
    }
  };

  const dispatchPost = async (postId: string) => {
    setBusyPostId(postId);
    try {
      const res = await fetch("/api/social/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId }),
      });
      const data = await res.json().catch(() => ({}));
      const detail = data.details?.[0];
      if (!res.ok) {
        toast.error(data.error ?? "Dispatch failed.");
      } else if (detail?.outcome === "published") {
        toast.success(
          `Published live to ${detail.platform}${detail.externalPostId ? ` (${detail.externalPostId.slice(0, 16)})` : ""}!`
        );
      } else if (detail?.outcome === "processing") {
        toast.info(detail.reason || "Media processing — will publish shortly.");
      } else {
        toast.error(
          detail?.reason || "Could not publish. Connect this platform in Integrations first."
        );
      }
      await loadData();
    } catch {
      toast.error("Network error while publishing post.");
    } finally {
      setBusyPostId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (status === "SCHEDULED" && !scheduledAt) {
      setError("Pick a Schedule Time before saving as Scheduled.");
      return;
    }

    const hashtags = hashtagsText
      .split(/[\s,]+/)
      .map((t) => t.trim().replace(/^#+/, ""))
      .filter((t) => t.length >= 2)
      .slice(0, 30)
      .map((t) => `#${t}`);

    const carouselUrls = carouselText
      .split(/\n|,/)
      .map((u) => u.trim())
      .filter((u) => /^https:\/\//i.test(u))
      .slice(0, 10);

    setSaving(true);
    try {
      const saveAsStatus = status === "PUBLISHED" ? "SCHEDULED" : status;
      const res = await fetch("/api/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform,
          postType: platform === "LINKEDIN" ? "POST" : postType,
          mediaType:
            postType === "REEL"
              ? "VIDEO"
              : mediaUrl.trim()
                ? mediaType === "VIDEO"
                  ? "VIDEO"
                  : "IMAGE"
                : "NONE",
          title,
          content,
          mediaUrl: mediaUrl.trim() || undefined,
          metaOptions: {
            hashtags,
            ...(firstComment.trim() ? { firstComment: firstComment.trim() } : {}),
            ...(linkUrl.trim() ? { linkUrl: linkUrl.trim() } : {}),
            ...(carouselUrls.length > 0 ? { carouselUrls } : {}),
          },
          status: saveAsStatus,
          scheduledAt:
            status === "PUBLISHED"
              ? new Date().toISOString()
              : scheduledAt
                ? new Date(scheduledAt).toISOString()
                : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to save post.");
        return;
      }

      const createdId = data.post?.id;
      setTitle("");
      setContent("");
      setMediaUrl("");
      setCarouselText("");
      setHashtagsText("");
      setFirstComment("");
      setLinkUrl("");
      setScheduledAt("");
      setComposerTab("compose");

      if (status === "PUBLISHED" && createdId) {
        await dispatchPost(createdId);
      } else {
        toast.success(
          status === "SCHEDULED"
            ? "Post scheduled in your Publish Calendar!"
            : "Post saved as draft in Content Studio."
        );
        await loadData();
      }
    } catch {
      setError("Network error while saving post.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/social/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error ?? "Could not delete post.");
        return;
      }
      setPosts((prev) => prev.filter((p) => p.id !== id));
      toast.success("Post removed from Content Studio.");
    } catch {
      toast.error("Network error while deleting post.");
    }
  };

  const openStatsEditor = (post: SocialPostItem) => {
    setStatsPost(post);
    setStatsDraft({
      reachCount: String(post.reachCount ?? 0),
      likesCount: String(post.likesCount ?? 0),
      commentsCount: String(post.commentsCount ?? 0),
      sharesCount: String(post.sharesCount ?? 0),
    });
  };

  const handleSaveStats = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statsPost) return;
    setSavingStats(true);
    try {
      const parseNonNeg = (v: string) => {
        const n = Math.floor(Number(v));
        return Number.isFinite(n) && n >= 0 ? n : 0;
      };
      const payload = {
        reachCount: parseNonNeg(statsDraft.reachCount),
        likesCount: parseNonNeg(statsDraft.likesCount),
        commentsCount: parseNonNeg(statsDraft.commentsCount),
        sharesCount: parseNonNeg(statsDraft.sharesCount),
      };
      const res = await fetch(`/api/social/${statsPost.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "Could not save engagement stats.");
        return;
      }
      setPosts((prev) =>
        prev.map((p) => (p.id === statsPost.id ? { ...p, ...payload } : p))
      );
      setStatsPost(null);
      toast.success("Saved Reach, Likes, Comments & Shares!");
    } catch {
      toast.error("Network error while saving stats.");
    } finally {
      setSavingStats(false);
    }
  };

  const renderPostCard = (post: SocialPostItem, index: number) => {
    const metaOpts = parseMetaOptions(post.metaOptionsJson);
    const leads = postLeadCount(post);
    const rate = postEngRate(post);
    const isLive = post.status === "PUBLISHED" && Boolean(post.externalPostId);
    const toneCls =
      post.status === "PUBLISHED"
        ? "jelly-card-mint"
        : post.status === "SCHEDULED"
          ? "jelly-card-violet"
          : post.status === "FAILED"
            ? "jelly-card-rose"
            : "jelly-surface";

    return (
      <article
        key={post.id}
        style={{ animationDelay: `${Math.min(280, index * 45)}ms` }}
        className={`${toneCls} jelly-card-enter jelly-hover-lift min-w-0 space-y-3.5 rounded-[26px] p-4 sm:p-5`}
      >
        {/* Top Metadata & Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <PlatformIcon platform={post.platform} size="sm" />
            <ChannelBadge channel={post.platform} />
            <StatusBadge status={post.status} />
            {post.postType && post.postType !== "POST" && (
              <span className="rounded-full bg-white/85 px-2 py-0.5 text-[10px] font-extrabold text-violet-700 ring-1 ring-violet-200/70">
                {post.postType}
              </span>
            )}
            {post.status === "PUBLISHED" && !post.externalPostId && (
              <span className="rounded-full bg-amber-100/95 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                Local only
              </span>
            )}
            {isLive && (
              <span className="rounded-full bg-white/85 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-200">
                Live · {post.externalPostId?.slice(0, 12)}
              </span>
            )}
            {post.campaignId && (
              <Link
                href={`/campaigns/${post.campaignId}`}
                className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-0.5 text-[10px] font-extrabold text-violet-700 ring-1 ring-violet-200/80 transition hover:bg-violet-600 hover:text-white"
              >
                <span>Campaign</span>
                <ExternalLink className="h-2.5 w-2.5" />
              </Link>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {isLive && (
              <button
                type="button"
                disabled={syncingPostId === post.id}
                onClick={() => void handleSyncMetrics(false, post.id)}
                className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold text-violet-800 disabled:opacity-50"
                title="Pull latest metrics from platform API"
              >
                <RefreshCw
                  className={`h-3 w-3 text-violet-600 ${
                    syncingPostId === post.id ? "animate-spin" : ""
                  }`}
                />
                <span>Sync</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => openStatsEditor(post)}
              className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold text-slate-800"
              title="Edit Reach, Likes, Comments & Shares"
            >
              <Pencil className="h-3 w-3 text-violet-600" />
              <span>Stats</span>
            </button>
            {post.status !== "PUBLISHED" && (
              <button
                type="button"
                disabled={busyPostId === post.id}
                onClick={() => void dispatchPost(post.id)}
                className="jelly-pill-mint inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-[11px] font-bold disabled:opacity-50"
              >
                {busyPostId === post.id ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Send className="h-3 w-3" />
                )}
                <span>{post.status === "FAILED" ? "Retry" : "Publish"}</span>
              </button>
            )}
            <button
              type="button"
              aria-label={`Delete ${post.title}`}
              onClick={() => void handleDelete(post.id)}
              className="jelly-btn-icon cursor-pointer rounded-full p-1.5 text-rose-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex min-w-0 gap-3.5">
          {post.mediaUrl && (
            <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl border-2 border-white bg-white/80 shadow-sm">
              {post.mediaType === "VIDEO" ? (
                <video
                  src={post.mediaUrl}
                  muted
                  className="h-full w-full object-cover"
                />
              ) : (
                <img
                  src={post.mediaUrl}
                  alt={post.title}
                  className="h-full w-full object-cover"
                />
              )}
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <h3 className="truncate text-[14.5px] font-black text-slate-900">
              {post.title}
            </h3>
            <p className="line-clamp-3 whitespace-pre-line break-words text-xs font-medium leading-relaxed text-slate-700">
              {post.content}
            </p>
            {metaOpts.hashtags && metaOpts.hashtags.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-1">
                {metaOpts.hashtags.slice(0, 6).map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-white/85 px-2 py-0.5 text-[10px] font-bold text-violet-700"
                  >
                    {tag}
                  </span>
                ))}
                {metaOpts.hashtags.length > 6 && (
                  <span className="rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                    +{metaOpts.hashtags.length - 6}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {post.lastError && (
          <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50/95 px-3.5 py-2 text-[11px] font-bold text-rose-800">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
            <span className="break-words">{post.lastError}</span>
          </div>
        )}

        {/* 5-Tile Engagement Metrics Bar */}
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {[
            {
              label: "Reach",
              val: post.reachCount || 0,
              Icon: Eye,
              cls: "bg-sky-50/90 text-sky-900 ring-sky-200/80",
              ico: "text-sky-600",
            },
            {
              label: "Likes",
              val: post.likesCount || 0,
              Icon: Heart,
              cls: "bg-rose-50/90 text-rose-900 ring-rose-200/80",
              ico: "text-rose-600",
            },
            {
              label: "Comments",
              val: post.commentsCount || 0,
              Icon: MessageCircle,
              cls: "bg-violet-50/90 text-violet-900 ring-violet-200/80",
              ico: "text-violet-600",
            },
            {
              label: "Shares",
              val: post.sharesCount || 0,
              Icon: Share2,
              cls: "bg-emerald-50/90 text-emerald-900 ring-emerald-200/80",
              ico: "text-emerald-600",
            },
            {
              label: "Leads",
              val: leads,
              Icon: Users,
              cls: "bg-amber-50/90 text-amber-900 ring-amber-200/80",
              ico: "text-amber-600",
            },
          ].map((m) => (
            <button
              key={m.label}
              type="button"
              onClick={() => openStatsEditor(post)}
              className={`flex cursor-pointer items-center justify-between gap-1.5 rounded-2xl px-2.5 py-2 text-left ring-1 transition hover:brightness-[0.98] ${m.cls}`}
              title={`Click to update ${m.label}`}
            >
              <div className="min-w-0">
                <div className="text-[9.5px] font-extrabold uppercase tracking-wide opacity-75">
                  {m.label}
                </div>
                <div className="text-sm font-black tabular-nums leading-tight">
                  {formatNumber(m.val, user.locale)}
                </div>
              </div>
              <m.Icon className={`h-3.5 w-3.5 shrink-0 ${m.ico}`} strokeWidth={2.3} />
            </button>
          ))}
        </div>

        {/* Footer timestamps */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-[10.5px] font-semibold text-slate-600">
          <span>
            Created {formatDate(post.createdAt, user.timezone, user.locale)}
            {post.publishedAt &&
              ` · Published ${formatDate(post.publishedAt, user.timezone, user.locale)}`}
            {post.scheduledAt &&
              post.status === "SCHEDULED" &&
              ` · Scheduled ${formatDate(post.scheduledAt, user.timezone, user.locale)}`}
          </span>
          {rate !== "—" && (
            <span className="rounded-full bg-white/85 px-2.5 py-0.5 font-extrabold text-violet-700 ring-1 ring-violet-200/80">
              {rate} eng. rate
            </span>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="min-w-0 space-y-5 pb-10">
      {/* Candy Jelly Hero Header */}
      <div className="jelly-surface jelly-card-enter min-w-0 space-y-4 rounded-[30px] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="jelly-brand-badge flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500 via-fuchsia-500 to-violet-600 text-white shadow-md">
              <Layers className="h-5 w-5" strokeWidth={2.3} />
            </span>
            <div className="min-w-0">
              <h1 className="jelly-text-display text-2xl text-[#1E103D] sm:text-[26px]">
                Social Marketing
              </h1>
              <p className="text-xs font-medium text-slate-600">
                Create, schedule, publish &amp; track Reach, Likes, Comments and Shares across Instagram, Facebook &amp; LinkedIn.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingMetrics}
              onClick={() => void handleSyncMetrics(false)}
              className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-violet-800 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-violet-600 ${syncingMetrics ? "animate-spin" : ""}`}
              />
              <span>{syncingMetrics ? "Syncing..." : "Sync Live Metrics"}</span>
            </button>

            <div className="jelly-segmented inline-flex items-center gap-1 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setView("studio")}
                className={`cursor-pointer rounded-full px-3.5 py-1.5 transition ${
                  view === "studio"
                    ? "jelly-pill-active text-white"
                    : "text-slate-600 hover:bg-white/70 hover:text-violet-700"
                }`}
              >
                Content Studio
              </button>
              <button
                type="button"
                onClick={() => setView("calendar")}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 transition ${
                  view === "calendar"
                    ? "jelly-pill-active text-white"
                    : "text-slate-600 hover:bg-white/70 hover:text-violet-700"
                }`}
              >
                <Calendar className="h-3.5 w-3.5" />
                <span>Calendar ({scheduledCount})</span>
              </button>
            </div>
          </div>
        </div>

        {/* Live Account Strip + Campaign Wizard Shortcut */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-white/80 pt-3.5">
          <div className="flex flex-wrap items-center gap-2">
            {(["INSTAGRAM", "FACEBOOK", "LINKEDIN"] as const).map((prov) => {
              const conn = connectedMap.get(prov);
              const label = prov.charAt(0) + prov.slice(1).toLowerCase();
              if (loading && integrations.length === 0) {
                return (
                  <span
                    key={prov}
                    className="inline-flex items-center gap-2 rounded-full bg-white/75 px-3 py-1.5 text-[11px] font-bold text-slate-400 ring-1 ring-slate-200/70"
                  >
                    <PlatformIcon platform={prov} size="xs" />
                    <span>{label}</span>
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-slate-300" />
                  </span>
                );
              }
              return (
                <Link
                  key={prov}
                  href="/integrations"
                  className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-extrabold ring-1 transition hover:-translate-y-0.5 ${
                    conn
                      ? "bg-emerald-50/95 text-emerald-900 ring-emerald-200"
                      : "bg-amber-50/95 text-amber-900 ring-amber-200"
                  }`}
                >
                  <PlatformIcon platform={prov} size="xs" />
                  <span>{label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-black leading-none ${
                      conn
                        ? "bg-emerald-500/15 text-emerald-700"
                        : "bg-amber-500/15 text-amber-800"
                    }`}
                  >
                    {conn ? "Live" : "Connect"}
                  </span>
                </Link>
              );
            })}
          </div>

          <Link
            href="/campaigns/new"
            className="goo-btn-dark inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs text-white"
          >
            <Sparkles className="h-3.5 w-3.5 text-fuchsia-200" />
            <span>Launch via Campaign Wizard</span>
          </Link>
        </div>
      </div>

      {/* Always-Visible 5-Card Candy Jelly Social KPI Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="jelly-card-sky jelly-card-enter rounded-[24px] p-4 transition-transform duration-200 hover:-translate-y-0.5">
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-sky-700">
            <span>Total Reach</span>
            <Eye className="h-4 w-4 text-sky-600" />
          </div>
          <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
            {formatNumber(totals.reach, user.locale)}
          </div>
          <div className="mt-0.5 text-[10.5px] font-semibold text-sky-700">
            {avgEngRate !== "—" ? `${avgEngRate} avg. eng. rate` : `${livePublished.length} live post(s)`}
          </div>
        </div>

        <div
          className="jelly-card-rose jelly-card-enter rounded-[24px] p-4 transition-transform duration-200 hover:-translate-y-0.5"
          style={{ animationDelay: "40ms" }}
        >
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-rose-700">
            <span>Total Likes</span>
            <Heart className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
            {formatNumber(totals.likes, user.locale)}
          </div>
          <div className="mt-0.5 text-[10.5px] font-semibold text-rose-700">
            Reactions &amp; likes
          </div>
        </div>

        <div
          className="jelly-card-violet jelly-card-enter rounded-[24px] p-4 transition-transform duration-200 hover:-translate-y-0.5"
          style={{ animationDelay: "80ms" }}
        >
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-violet-700">
            <span>Comments</span>
            <MessageCircle className="h-4 w-4 text-violet-600" />
          </div>
          <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
            {formatNumber(totals.comments, user.locale)}
          </div>
          <div className="mt-0.5 text-[10.5px] font-semibold text-violet-700">
            Community replies
          </div>
        </div>

        <div
          className="jelly-card-mint jelly-card-enter rounded-[24px] p-4 transition-transform duration-200 hover:-translate-y-0.5"
          style={{ animationDelay: "120ms" }}
        >
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-emerald-700">
            <span>Shares</span>
            <Share2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
            {formatNumber(totals.shares, user.locale)}
          </div>
          <div className="mt-0.5 text-[10.5px] font-semibold text-emerald-700">
            Reposts &amp; reshares
          </div>
        </div>

        <div
          className="jelly-card-amber jelly-card-enter col-span-2 rounded-[24px] p-4 transition-transform duration-200 hover:-translate-y-0.5 sm:col-span-1"
          style={{ animationDelay: "160ms" }}
        >
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-amber-700">
            <span>Leads</span>
            <Users className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
            {formatNumber(totals.leads, user.locale)}
          </div>
          <div className="mt-0.5 text-[10.5px] font-semibold text-amber-700">
            From linked campaigns
          </div>
        </div>
      </div>

      {/* Helpful Scope Warning / Sync Note */}
      {metricsNote && (
        <div
          role="status"
          className="jelly-card-amber flex flex-wrap items-center justify-between gap-3 rounded-[22px] px-4 py-3 text-xs font-bold text-amber-950"
        >
          <span className="flex min-w-0 items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span className="break-words">{metricsNote}</span>
          </span>
          <div className="flex shrink-0 items-center gap-2">
            {livePublished[0] && (
              <button
                type="button"
                onClick={() => openStatsEditor(livePublished[0])}
                className="jelly-pill cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold text-amber-900"
              >
                Update Stats
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss metrics note"
              onClick={() => setMetricsNote(null)}
              className="cursor-pointer rounded-full p-1 opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main 2-Column Studio Grid */}
      <div className="grid min-w-0 grid-cols-1 items-start gap-5 xl:grid-cols-12">
        {/* LEFT: Candy Jelly Composer */}
        <form
          onSubmit={handleCreate}
          className="jelly-surface min-w-0 space-y-4 rounded-[30px] p-5 text-xs xl:col-span-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-500 text-white shadow-xs">
                <Plus className="h-4 w-4" strokeWidth={2.5} />
              </span>
              <h2 className="jelly-text-display text-lg text-[#1E103D]">
                Compose Post
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              <div className="jelly-segmented inline-flex p-0.5 text-[10.5px] font-bold">
                <button
                  type="button"
                  onClick={() => setComposerTab("compose")}
                  className={`cursor-pointer rounded-full px-2.5 py-1 transition ${
                    composerTab === "compose"
                      ? "jelly-pill-active text-white"
                      : "text-slate-600"
                  }`}
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setComposerTab("preview")}
                  className={`cursor-pointer rounded-full px-2.5 py-1 transition ${
                    composerTab === "preview"
                      ? "jelly-pill-active text-white"
                      : "text-slate-600"
                  }`}
                >
                  Preview
                </button>
              </div>
              <button
                type="button"
                disabled={aiBusy}
                onClick={handleAiGenerate}
                className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold text-violet-800 disabled:opacity-50"
              >
                {aiBusy ? (
                  <Loader2 className="h-3 w-3 animate-spin text-violet-600" />
                ) : (
                  <Wand2 className="h-3 w-3 text-violet-600" />
                )}
                <span>AI Write</span>
              </button>
            </div>
          </div>

          {composerTab === "preview" ? (
            <div className="space-y-3 rounded-[24px] border-2 border-white bg-white/90 p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <PlatformIcon platform={platform} size="sm" />
                  <div>
                    <p className="text-xs font-black text-slate-900">
                      {connectedMap.get(platform)?.displayName || user.workspaceName || "Cielora Brand"}
                    </p>
                    <p className="text-[10px] font-semibold text-slate-500">
                      {platform} · {platform === "LINKEDIN" ? "POST" : postType} · Preview
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                  Draft
                </span>
              </div>

              {mediaUrl.trim() ? (
                <div className="aspect-video w-full overflow-hidden rounded-2xl border border-slate-100 bg-slate-50">
                  {mediaType === "VIDEO" ? (
                    <video
                      src={mediaUrl}
                      controls
                      muted
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <img
                      src={mediaUrl}
                      alt={title || "Post preview"}
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
              ) : (
                <div className="flex h-36 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-violet-200 bg-violet-50/40 text-violet-500">
                  <ImageIcon className="h-6 w-6" />
                  <span className="text-[11px] font-bold">Add image or video URL</span>
                </div>
              )}

              <div className="space-y-1.5">
                <p className="text-sm font-black text-slate-900">
                  {title.trim() || "Your catchy post title goes here"}
                </p>
                <p className="whitespace-pre-line break-words text-xs leading-relaxed text-slate-700">
                  {content.trim() || "Write your caption or click AI Write to draft platform-native copy in seconds."}
                </p>
                {parsedHashtagChips.length > 0 && (
                  <p className="text-[11px] font-bold text-violet-700">
                    {parsedHashtagChips.join(" ")}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-around border-t border-slate-100 pt-2.5 text-[11px] font-bold text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Heart className="h-3.5 w-3.5" /> Like
                </span>
                <span className="inline-flex items-center gap-1">
                  <MessageCircle className="h-3.5 w-3.5" /> Comment
                </span>
                <span className="inline-flex items-center gap-1">
                  <Share2 className="h-3.5 w-3.5" /> Share
                </span>
              </div>
            </div>
          ) : (
            <>
              {/* Platform Selector Pills */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                  Platform
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PLATFORMS.map((p) => {
                    const active = platform === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setPlatform(p.id);
                          if (p.id === "LINKEDIN") setPostType("POST");
                        }}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                          active
                            ? "goo-btn-dark text-white"
                            : "jelly-pill text-slate-700"
                        }`}
                      >
                        <PlatformIcon platform={p.id} size="xs" />
                        <span>{p.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Format Segmented Control */}
              {platform !== "LINKEDIN" && (
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                    Format
                  </label>
                  <div className="jelly-segmented grid grid-cols-4 gap-1 p-1">
                    {FORMAT_OPTIONS.map((f) => {
                      const active = postType === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setPostType(f.id)}
                          className={`cursor-pointer rounded-full py-1.5 text-[11px] font-bold transition ${
                            active
                              ? "jelly-pill-active text-white"
                              : "text-slate-600 hover:bg-white/70"
                          }`}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                  Post Title / Hook
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Launch announcement or offer hook"
                  className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                    Caption / Copy
                  </label>
                  <span className="text-[10.5px] font-bold tabular-nums text-violet-600">
                    {content.length} chars
                  </span>
                </div>
                <textarea
                  rows={4}
                  required
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write your social post caption..."
                  className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                    Media URL (HTTPS)
                  </label>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*,video/mp4,video/quicktime,video/webm"
                    onChange={handleUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-violet-100 px-2.5 py-1 text-[10.5px] font-extrabold text-violet-700 hover:bg-violet-200 disabled:opacity-50"
                  >
                    {uploading ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <UploadCloud className="h-3 w-3" />
                    )}
                    <span>{uploading ? "Uploading..." : "Upload"}</span>
                  </button>
                </div>
                <input
                  type="url"
                  value={mediaUrl}
                  onChange={(e) => {
                    setMediaUrl(e.target.value);
                    setMediaType(
                      /\.(mp4|mov|webm)(\?.*)?$/i.test(e.target.value) ? "VIDEO" : "IMAGE"
                    );
                  }}
                  placeholder="https://... (required for Instagram)"
                  className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                />
                {mediaUrl.trim() && (
                  <div className="relative h-28 w-full overflow-hidden rounded-2xl border-2 border-white bg-white/70 shadow-xs">
                    {mediaType === "VIDEO" ? (
                      <video src={mediaUrl} muted className="h-full w-full object-cover" />
                    ) : (
                      <img src={mediaUrl} alt="Attached media" className="h-full w-full object-cover" />
                    )}
                    <button
                      type="button"
                      aria-label="Remove media"
                      onClick={() => {
                        setMediaUrl("");
                        setMediaType("NONE");
                      }}
                      className="jelly-btn-icon absolute top-2 right-2 cursor-pointer rounded-full p-1 text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {postType === "CAROUSEL" && platform !== "LINKEDIN" && (
                <div>
                  <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                    Extra Carousel Slide URLs
                  </label>
                  <textarea
                    rows={2}
                    value={carouselText}
                    onChange={(e) => setCarouselText(e.target.value)}
                    placeholder="https://.../slide2.jpg (one per line)"
                    className="jelly-input w-full rounded-2xl px-3.5 py-2 text-xs"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                  Hashtags
                </label>
                <input
                  type="text"
                  value={hashtagsText}
                  onChange={(e) => setHashtagsText(e.target.value)}
                  placeholder="#launch #marketing #growth"
                  className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                />
                {parsedHashtagChips.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {parsedHashtagChips.map((chip) => (
                      <span
                        key={chip}
                        className="rounded-full bg-violet-100/90 px-2 py-0.5 text-[10px] font-bold text-violet-700"
                      >
                        {chip}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {(platform === "FACEBOOK" || platform === "LINKEDIN") && (
                <div>
                  <label className="mb-1 flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                    <Link2 className="h-3 w-3 text-violet-600" />
                    <span>Article / Offer Link (optional)</span>
                  </label>
                  <input
                    type="url"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://yourbrand.com/offer"
                    className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                  />
                </div>
              )}

              {platform !== "LINKEDIN" && (
                <div>
                  <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                    First Comment (optional)
                  </label>
                  <input
                    type="text"
                    value={firstComment}
                    onChange={(e) => setFirstComment(e.target.value)}
                    placeholder="Auto-posted right after going live"
                    className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                  Publish Action
                </label>
                <div className="jelly-segmented grid grid-cols-3 gap-1 p-1">
                  {(
                    [
                      { id: "DRAFT", label: "Save Draft" },
                      { id: "SCHEDULED", label: "Schedule" },
                      { id: "PUBLISHED", label: "Publish Live" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStatus(opt.id)}
                      className={`cursor-pointer rounded-full py-1.5 text-[11px] font-bold transition ${
                        status === opt.id
                          ? "jelly-pill-active text-white"
                          : "text-slate-600 hover:bg-white/70"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {status === "SCHEDULED" && (
                <div>
                  <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                    Schedule Date &amp; Time
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                  />
                </div>
              )}
            </>
          )}

          <button
            type="submit"
            disabled={saving}
            className="goo-btn-dark flex w-full cursor-pointer items-center justify-center gap-2 rounded-full py-3 text-xs font-bold text-white disabled:opacity-60"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>
              {saving
                ? status === "PUBLISHED"
                  ? "Publishing..."
                  : "Saving..."
                : status === "PUBLISHED"
                  ? `Publish to ${platform.charAt(0) + platform.slice(1).toLowerCase()}`
                  : status === "SCHEDULED"
                    ? "Schedule Post"
                    : "Save Social Post"}
            </span>
          </button>
        </form>

        {/* RIGHT: Filter Bar + Post Feed / Publish Calendar */}
        <div className="min-w-0 space-y-4 xl:col-span-7">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2.5">
            {view === "studio" ? (
              <div className="jelly-segmented flex flex-wrap items-center gap-1 p-1">
                {STATUS_TABS.map((t) => {
                  const active = statusFilter === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setStatusFilter(t.id)}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                        active
                          ? "jelly-pill-active text-white"
                          : "text-slate-600 hover:bg-white/70"
                      }`}
                    >
                      <span>{t.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[9.5px] leading-none tabular-nums ${
                          active ? "bg-white/25 text-white" : "bg-white/85 text-slate-500"
                        }`}
                      >
                        {statusCounts[t.id]}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="inline-flex items-center gap-2 rounded-full bg-white/80 px-3.5 py-1.5 text-xs font-extrabold text-violet-900 ring-1 ring-violet-200">
                <Calendar className="h-3.5 w-3.5 text-violet-600" />
                <span>{displayed.length} Scheduled Post(s)</span>
              </div>
            )}

            <label className="relative flex w-full items-center sm:w-56">
              <Search className="pointer-events-none absolute left-3.5 h-3.5 w-3.5 text-violet-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search posts..."
                className="jelly-input w-full rounded-full py-2 pr-4 pl-9 text-xs"
              />
            </label>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="jelly-surface h-44 animate-pulse rounded-[26px] p-5"
                />
              ))}
            </div>
          ) : displayed.length === 0 ? (
            <div className="jelly-surface jelly-card-enter rounded-[28px] px-6 py-14 text-center">
              <span className="jelly-brand-badge mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-100 to-pink-100 text-violet-600">
                {view === "calendar" ? (
                  <Calendar className="h-5 w-5" />
                ) : (
                  <Layers className="h-5 w-5" />
                )}
              </span>
              <p className="text-sm font-black text-slate-900">
                {view === "calendar" ? "No scheduled posts yet" : "No social posts match"}
              </p>
              <p className="mx-auto mt-1 max-w-sm text-xs font-medium text-slate-600">
                Use the composer on the left or launch a multi-channel campaign to draft, schedule, and track live engagement.
              </p>
              {(search || statusFilter !== "ALL") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("ALL");
                  }}
                  className="jelly-pill mt-4 cursor-pointer rounded-full px-4 py-1.5 text-xs font-bold text-violet-700"
                >
                  Clear Filters
                </button>
              )}
            </div>
          ) : view === "calendar" ? (
            <div className="space-y-4">
              {calendarGroups.map((group) => (
                <div key={group.label} className="space-y-2.5">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-[11px] font-extrabold text-violet-800 ring-1 ring-violet-200/80 shadow-2xs">
                    <Calendar className="h-3 w-3 text-violet-600" />
                    <span>{group.label}</span>
                  </div>
                  <div className="space-y-3">
                    {group.items.map((post, idx) => renderPostCard(post, idx))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-3.5">
              {displayed.map((post, idx) => renderPostCard(post, idx))}
            </div>
          )}
        </div>
      </div>

      {/* Update Engagement Stats Modal */}
      {statsPost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-[#1a0d3d]/40 backdrop-blur-[3px]"
            onClick={() => setStatsPost(null)}
          />
          <form
            onSubmit={handleSaveStats}
            className="jelly-modal-sheet jelly-surface relative z-10 w-full max-w-md space-y-4 rounded-[30px] p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="jelly-text-display text-xl text-[#1E103D]">
                  Update Post Stats
                </h2>
                <p className="mt-0.5 truncate text-xs font-medium text-slate-600">
                  {statsPost.title} · {statsPost.platform}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setStatsPost(null)}
                className="jelly-btn-icon cursor-pointer rounded-full p-2 text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="rounded-2xl bg-violet-50/90 px-3.5 py-2 text-[11px] font-semibold text-violet-800">
              LinkedIn &amp; Meta restrict automatic insights unless analytics permissions are approved. Enter the exact numbers shown on the platform to track them everywhere.
            </p>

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
                  className="jelly-input h-10 w-full rounded-2xl px-3.5 text-sm font-black text-slate-900 tabular-nums"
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
                  className="jelly-input h-10 w-full rounded-2xl px-3.5 text-sm font-black text-slate-900 tabular-nums"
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
                  className="jelly-input h-10 w-full rounded-2xl px-3.5 text-sm font-black text-slate-900 tabular-nums"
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
                  className="jelly-input h-10 w-full rounded-2xl px-3.5 text-sm font-black text-slate-900 tabular-nums"
                />
              </label>
            </div>

            <div className="flex items-center justify-between rounded-2xl bg-emerald-50/90 px-3.5 py-2 text-[11px] font-bold text-emerald-900">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>Syncs straight to Campaign Detail KPIs</span>
              </span>
              <span className="tabular-nums">
                Leads: {formatNumber(postLeadCount(statsPost), user.locale)}
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStatsPost(null)}
                className="jelly-pill cursor-pointer rounded-full px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingStats}
                className="goo-btn-dark inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2 text-xs font-bold text-white disabled:opacity-60"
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
