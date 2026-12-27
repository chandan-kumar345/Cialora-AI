"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { upload } from "@vercel/blob/client";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  UploadCloud,
  Wand2,
  X,
} from "lucide-react";
import { ChannelBadge, StatusBadge } from "@/components/ChannelBadge";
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

export default function SocialMarketingPage() {
  const { user } = useWorkspace();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [posts, setPosts] = useState<SocialPostItem[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"studio" | "calendar">("studio");

  const [platform, setPlatform] = useState("INSTAGRAM");
  const [postType, setPostType] = useState<"POST" | "REEL" | "CAROUSEL" | "STORY">("POST");
  const [mediaType, setMediaType] = useState<"NONE" | "IMAGE" | "VIDEO">("NONE");
  const [mediaUrl, setMediaUrl] = useState("");
  const [carouselText, setCarouselText] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [hashtagsText, setHashtagsText] = useState("");
  const [firstComment, setFirstComment] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [status, setStatus] = useState<"DRAFT" | "SCHEDULED" | "PUBLISHED">("DRAFT");
  const [scheduledAt, setScheduledAt] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [syncingMetrics, setSyncingMetrics] = useState(false);
  const [metricsNote, setMetricsNote] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const autoSyncedRef = useRef(false);

  useEffect(() => {
    if (!notice) return;
    if (notice.type === "ok") toast.success(notice.text);
    else toast.error(notice.text);
  }, [notice, toast]);

  useEffect(() => {
    if (error) toast.error(error);
  }, [error, toast]);

  // Respect ?view=calendar from sidebar navigation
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
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSyncMetrics = useCallback(async (silent = false) => {
    setSyncingMetrics(true);
    if (!silent) setMetricsNote(null);
    try {
      const res = await fetch("/api/social/sync-metrics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (!silent) setMetricsNote(data.error ?? "Could not sync live metrics.");
        return;
      }
      if (Array.isArray(data.posts)) {
        setPosts(data.posts);
      }
      const warnings = Array.isArray(data.warnings) ? (data.warnings as string[]) : [];
      if (warnings.length > 0) {
        setMetricsNote(
          `Synced ${data.synced ?? 0}/${data.totalChecked ?? 0} live posts. ${warnings.join(" ")}`
        );
      } else if (!silent) {
        setMetricsNote(
          (data.totalChecked ?? 0) === 0
            ? "No live published posts found yet (posts need a live external Post ID)."
            : `Synced live likes, comments, shares & reach for ${data.synced ?? 0} of ${data.totalChecked ?? 0} posts${
                (data.failed ?? 0) > 0 ? ` (${data.failed} failed)` : ""
              }.`
        );
      }
    } catch {
      if (!silent) setMetricsNote("Network error while syncing metrics.");
    } finally {
      setSyncingMetrics(false);
    }
  }, []);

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

  const connectedSet = useMemo(
    () =>
      new Set(
        integrations.filter((i) => i.status === "CONNECTED").map((i) => i.provider)
      ),
    [integrations]
  );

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
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Upload unavailable (missing BLOB_READ_WRITE_TOKEN). Paste a public HTTPS URL instead."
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
    } finally {
      setAiBusy(false);
    }
  };

  const dispatchPost = async (postId: string) => {
    setBusyPostId(postId);
    setNotice(null);
    try {
      const res = await fetch("/api/social/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId }),
      });
      const data = await res.json().catch(() => ({}));
      const detail = data.details?.[0];
      if (!res.ok) {
        setNotice({ type: "err", text: data.error ?? "Dispatch failed." });
      } else if (detail?.outcome === "published") {
        setNotice({
          type: "ok",
          text: `Published live to ${detail.platform}${detail.externalPostId ? ` (ID: ${detail.externalPostId})` : ""}!`,
        });
      } else if (detail?.outcome === "processing") {
        setNotice({ type: "ok", text: detail.reason || "Media processing — will publish shortly." });
      } else {
        setNotice({
          type: "err",
          text:
            detail?.reason ||
            "Could not publish. Connect this platform in Integrations first.",
        });
      }
      await loadData();
    } finally {
      setBusyPostId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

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

      if (status === "PUBLISHED" && createdId) {
        await dispatchPost(createdId);
      } else {
        setNotice({
          type: "ok",
          text:
            status === "SCHEDULED"
              ? "Post scheduled in your Publish Calendar!"
              : "Post saved as draft in Content Studio.",
        });
        await loadData();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/social/${id}`, { method: "DELETE" });
    loadData();
  };

  const displayed =
    view === "calendar"
      ? posts.filter((p) => p.status === "SCHEDULED" || p.scheduledAt)
      : posts;

  const livePublished = posts.filter(
    (p) => p.status === "PUBLISHED" && Boolean(p.externalPostId)
  );
  const totals = livePublished.reduce(
    (acc, p) => ({
      reach: acc.reach + (p.reachCount || 0),
      likes: acc.likes + (p.likesCount || 0),
      comments: acc.comments + (p.commentsCount || 0),
      shares: acc.shares + (p.sharesCount || 0),
    }),
    { reach: 0, likes: 0, comments: 0, shares: 0 }
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-pink-100 text-pink-600">
            <Layers className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Social Marketing</h1>
            <p className="text-xs text-slate-500">
              Plan, schedule, and publish real posts to Instagram, Facebook &amp; LinkedIn.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncingMetrics}
            onClick={() => void handleSyncMetrics(false)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-violet-200 bg-white px-4 py-2 text-xs font-semibold text-violet-700 hover:bg-violet-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingMetrics ? "animate-spin" : ""}`} />
            <span>{syncingMetrics ? "Syncing..." : "Sync Live Metrics"}</span>
          </button>

          <div className="inline-flex rounded-full border border-slate-200 bg-white p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setView("studio")}
              className={`cursor-pointer rounded-full px-4 py-1.5 ${
                view === "studio" ? "bg-violet-600 text-white" : "text-slate-600"
              }`}
            >
              Content Studio
            </button>
            <button
              type="button"
              onClick={() => setView("calendar")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 ${
                view === "calendar" ? "bg-violet-600 text-white" : "text-slate-600"
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>Publish Calendar ({posts.filter((p) => p.status === "SCHEDULED").length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Live Social Connections Strip */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {(["INSTAGRAM", "FACEBOOK", "LINKEDIN"] as const).map((prov) => {
          const ok = connectedSet.has(prov);
          return (
            <Link
              key={prov}
              href="/integrations"
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-semibold ${
                ok
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${ok ? "bg-emerald-500" : "bg-amber-500"}`} />
              <span>{prov.charAt(0) + prov.slice(1).toLowerCase()}: {ok ? "Connected" : "Connect"}</span>
            </Link>
          );
        })}
        <Link
          href="/campaigns/new"
          className="ml-auto inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-3 py-1 font-bold text-violet-700 hover:bg-violet-100"
        >
          <Sparkles className="h-3 w-3" />
          <span>Launch via Campaign Wizard</span>
        </Link>
      </div>

      {metricsNote && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
          <span>{metricsNote}</span>
        </div>
      )}

      {livePublished.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "Total Reach", value: totals.reach },
            { label: "Total Likes", value: totals.likes },
            { label: "Total Comments", value: totals.comments },
            { label: "Total Shares", value: totals.shares },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3"
            >
              <p className="text-[11px] font-medium text-slate-500">{stat.label}</p>
              <p className="mt-0.5 text-lg font-bold text-slate-900">
                {formatNumber(stat.value, user.locale)}
              </p>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Composer */}
        <form
          onSubmit={handleCreate}
          className="lg:col-span-4 rounded-3xl border border-slate-200/80 bg-white p-5 space-y-3 text-xs h-fit"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Plus className="h-4 w-4 text-violet-600" />
              <span>Compose Social Post</span>
            </div>
            <button
              type="button"
              disabled={aiBusy}
              onClick={handleAiGenerate}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-violet-100 px-2.5 py-1 text-[10.5px] font-bold text-violet-700 hover:bg-violet-200 disabled:opacity-50"
            >
              {aiBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
              <span>AI Write</span>
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Platform</label>
              <select
                value={platform}
                onChange={(e) => {
                  setPlatform(e.target.value);
                  if (e.target.value === "LINKEDIN") setPostType("POST");
                }}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
              >
                <option value="INSTAGRAM">Instagram</option>
                <option value="FACEBOOK">Facebook</option>
                <option value="LINKEDIN">LinkedIn</option>
                <option value="X">X (Twitter)</option>
                <option value="YOUTUBE">YouTube</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Format</label>
              <select
                value={platform === "LINKEDIN" ? "POST" : postType}
                disabled={platform === "LINKEDIN"}
                onChange={(e) =>
                  setPostType(e.target.value as "POST" | "REEL" | "CAROUSEL" | "STORY")
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 disabled:opacity-60"
              >
                <option value="POST">Feed Post</option>
                <option value="REEL">Reel (9:16)</option>
                <option value="CAROUSEL">Carousel</option>
                <option value="STORY">Story (24h)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">Post Title / Hook</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Global Launch Teaser"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">Caption / Copy</label>
            <textarea
              rows={4}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write your social post caption..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="font-semibold text-slate-700">Media URL (HTTPS)</label>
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
                className="inline-flex cursor-pointer items-center gap-1 text-[10.5px] font-bold text-violet-700 hover:underline"
              >
                <UploadCloud className="h-3 w-3" />
                <span>{uploading ? "Uploading..." : "Upload"}</span>
              </button>
            </div>
            <input
              type="url"
              value={mediaUrl}
              onChange={(e) => {
                setMediaUrl(e.target.value);
                setMediaType(/\.(mp4|mov|webm)(\?.*)?$/i.test(e.target.value) ? "VIDEO" : "IMAGE");
              }}
              placeholder="https://... (required for Instagram)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
            />
          </div>

          {postType === "CAROUSEL" && platform !== "LINKEDIN" && (
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Extra Carousel Slide URLs (one per line)
              </label>
              <textarea
                rows={2}
                value={carouselText}
                onChange={(e) => setCarouselText(e.target.value)}
                placeholder="https://.../slide2.jpg"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block font-semibold text-slate-700">Hashtags</label>
            <input
              type="text"
              value={hashtagsText}
              onChange={(e) => setHashtagsText(e.target.value)}
              placeholder="#launch #marketing #growth"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
            />
          </div>

          {(platform === "FACEBOOK" || platform === "LINKEDIN") && (
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Article / Offer Link (optional)
              </label>
              <input
                type="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://yourbrand.com/blog"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
              />
            </div>
          )}

          {platform !== "LINKEDIN" && (
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                First Comment (optional)
              </label>
              <input
                type="text"
                value={firstComment}
                onChange={(e) => setFirstComment(e.target.value)}
                placeholder="Auto-posted right after going live"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Action</label>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as "DRAFT" | "SCHEDULED" | "PUBLISHED")
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
              >
                <option value="DRAFT">Save Draft</option>
                <option value="SCHEDULED">Schedule</option>
                <option value="PUBLISHED">Publish Now (Live API)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Schedule Time
              </label>
              <input
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="cielora-gradient-btn w-full cursor-pointer rounded-xl py-2.5 font-bold text-white disabled:opacity-60"
          >
            {saving
              ? status === "PUBLISHED"
                ? "Publishing..."
                : "Saving..."
              : status === "PUBLISHED"
                ? `Publish to ${platform.charAt(0) + platform.slice(1).toLowerCase()}`
                : status === "SCHEDULED"
                  ? "Schedule Post"
                  : "Save Social Post"}
          </button>
        </form>

        {/* Post Feed */}
        <div className="lg:col-span-8 space-y-3">
          {loading ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-400">
              Loading posts...
            </div>
          ) : displayed.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-200 bg-white p-10 text-center">
              <p className="text-sm font-bold text-slate-800">
                {view === "calendar" ? "No scheduled posts yet" : "No social posts yet"}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Use the composer or Campaign Wizard to draft, schedule, or publish your first post.
              </p>
            </div>
          ) : (
            displayed.map((post) => (
              <div
                key={post.id}
                className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <ChannelBadge channel={post.platform} />
                    <StatusBadge status={post.status} />
                    {post.postType && post.postType !== "POST" && (
                      <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                        {post.postType}
                      </span>
                    )}
                    {post.status === "PUBLISHED" && !post.externalPostId && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        Local only
                      </span>
                    )}
                    {post.status === "PUBLISHED" && post.externalPostId && (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        Live API · {post.externalPostId.slice(0, 14)}
                      </span>
                    )}
                    {post.campaignId && (
                      <Link
                        href={`/campaigns/${post.campaignId}`}
                        className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-violet-100 hover:text-violet-700"
                      >
                        <span>Campaign</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </Link>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    {post.status !== "PUBLISHED" && (
                      <button
                        type="button"
                        disabled={busyPostId === post.id}
                        onClick={() => dispatchPost(post.id)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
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
                      onClick={() => handleDelete(post.id)}
                      className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-3 flex gap-3">
                  {post.mediaUrl && (
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-100 bg-slate-50">
                      {post.mediaType === "VIDEO" ? (
                        <video src={post.mediaUrl} muted className="h-full w-full object-cover" />
                      ) : (
                        <img src={post.mediaUrl} alt={post.title} className="h-full w-full object-cover" />
                      )}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-bold text-slate-900">{post.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 whitespace-pre-line">
                      {post.content}
                    </p>
                  </div>
                </div>

                {post.lastError && (
                  <p className="mt-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-semibold text-rose-700">
                    {post.lastError}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                  <span>
                    Created {formatDate(post.createdAt, user.timezone, user.locale)}
                    {post.scheduledAt &&
                      ` · Scheduled ${formatDate(post.scheduledAt, user.timezone, user.locale)}`}
                  </span>
                  <div className="flex flex-wrap items-center gap-4 font-semibold text-slate-700">
                    <span>Reach: {formatNumber(post.reachCount, user.locale)}</span>
                    <span>Likes: {formatNumber(post.likesCount, user.locale)}</span>
                    <span>Comments: {formatNumber(post.commentsCount, user.locale)}</span>
                    <span>Shares: {formatNumber(post.sharesCount, user.locale)}</span>
                    <span>
                      Leads:{" "}
                      {formatNumber(
                        Math.max(post.campaign?.leadCount ?? 0, post.campaign?._count?.leads ?? 0),
                        user.locale
                      )}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
