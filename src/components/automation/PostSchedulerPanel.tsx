"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { upload } from "@vercel/blob/client";
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Film,
  Image as ImageIcon,
  Layers,
  LayoutList,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  FacebookBrandBadge,
  InstagramBrandBadge,
} from "@/components/SocialBrandIcons";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatDate } from "@/lib/format";
import type { IntegrationBrief, SocialPostItem } from "./types";

function toLocalDatetimeInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function defaultScheduleSlot(): string {
  const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  return toLocalDatetimeInput(d.toISOString());
}

export default function PostSchedulerPanel({
  posts,
  integrations,
  onChanged,
  onNotify,
}: {
  posts: SocialPostItem[];
  integrations: IntegrationBrief[];
  onChanged: () => Promise<void> | void;
  onNotify: (tone: "ok" | "err", text: string) => void;
}) {
  const { user } = useWorkspace();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [postType, setPostType] = useState<"POST" | "REEL">("POST");
  const [mediaType, setMediaType] = useState<"NONE" | "IMAGE" | "VIDEO">("NONE");
  const [selectedIG, setSelectedIG] = useState(true);
  const [selectedFB, setSelectedFB] = useState(true);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [scheduledFor, setScheduledFor] = useState(defaultScheduleSlot);
  const [saveMode, setSaveMode] = useState<"SCHEDULED" | "DRAFT">("SCHEDULED");
  const [previewPlatform, setPreviewPlatform] = useState<"INSTAGRAM" | "FACEBOOK">(
    "INSTAGRAM"
  );

  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "SCHEDULED" | "PROCESSING" | "PUBLISHED" | "FAILED" | "DRAFT"
  >("ALL");
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");

  const [saving, setSaving] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [dispatchNote, setDispatchNote] = useState<string | null>(null);

  const igConnected = integrations.some(
    (i) => i.provider === "INSTAGRAM" && i.status === "CONNECTED"
  );
  const fbConnected = integrations.some(
    (i) => i.provider === "FACEBOOK" && i.status === "CONNECTED"
  );

  const resetComposer = () => {
    setEditingId(null);
    setPostType("POST");
    setMediaType("NONE");
    setSelectedIG(true);
    setSelectedFB(true);
    setTitle("");
    setContent("");
    setMediaUrl("");
    setScheduledFor(defaultScheduleSlot());
    setSaveMode("SCHEDULED");
  };

  const handleMediaFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const isVideo = file.type.startsWith("video/");
    const isImage = file.type.startsWith("image/");
    if (!isVideo && !isImage) {
      onNotify("err", "Choose an image (JPG/PNG/WebP) or video (MP4/MOV/WebM).");
      return;
    }
    if (postType === "REEL" && !isVideo) {
      onNotify("err", "Reels require an MP4, MOV, or WebM video file.");
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      onNotify("err", "File must be 100 MB or smaller.");
      return;
    }

    setUploadingMedia(true);
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const blob = await upload(safeName, file, {
        access: "public",
        handleUploadUrl: "/api/social/upload",
      });
      setMediaUrl(blob.url);
      setMediaType(isVideo ? "VIDEO" : "IMAGE");
      onNotify(
        "ok",
        `Uploaded ${isVideo ? "video" : "image"} to cloud storage.`
      );
    } catch (err) {
      onNotify(
        "err",
        err instanceof Error
          ? err.message
          : "Upload failed. You can also paste a public HTTPS media URL."
      );
    } finally {
      setUploadingMedia(false);
    }
  };

  const filteredPosts = useMemo(() => {
    return posts.filter((p) =>
      statusFilter === "ALL" ? true : p.status === statusFilter
    );
  }, [posts, statusFilter]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, SocialPostItem[]>();
    for (const post of filteredPosts) {
      const refIso = post.scheduledAt || post.publishedAt || post.createdAt;
      const key = new Date(refIso).toLocaleDateString(user?.locale || "en-US", {
        timeZone: user?.timezone || "UTC",
        weekday: "short",
        month: "short",
        day: "numeric",
      });
      const existing = groups.get(key) ?? [];
      existing.push(post);
      groups.set(key, existing);
    }
    return Array.from(groups.entries());
  }, [filteredPosts, user?.locale, user?.timezone]);

  const dueCount = useMemo(() => {
    const now = Date.now();
    return posts.filter(
      (p) =>
        p.status === "SCHEDULED" &&
        p.scheduledAt &&
        new Date(p.scheduledAt).getTime() <= now
    ).length;
  }, [posts]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const platforms: ("INSTAGRAM" | "FACEBOOK")[] = [];
    if (selectedIG) platforms.push("INSTAGRAM");
    if (selectedFB) platforms.push("FACEBOOK");

    if (platforms.length === 0) {
      onNotify("err", "Choose Instagram, Facebook, or both.");
      return;
    }
    if (!title.trim() || !content.trim()) {
      onNotify("err", "Enter both a post title/headline and caption.");
      return;
    }
    if (saveMode === "SCHEDULED" && !scheduledFor) {
      onNotify("err", "Pick a date and time to schedule this post.");
      return;
    }
    const cleanMedia = mediaUrl.trim();
    const inferredMediaType: "NONE" | "IMAGE" | "VIDEO" =
      postType === "REEL"
        ? "VIDEO"
        : !cleanMedia
          ? "NONE"
          : mediaType === "VIDEO" ||
              /\.(mp4|mov|m4v|webm)(\?.*)?$/i.test(cleanMedia)
            ? "VIDEO"
            : "IMAGE";

    if (postType === "REEL" && !/^https:\/\//i.test(cleanMedia)) {
      onNotify(
        "err",
        "Upload a Reel video (MP4/MOV) or paste a public HTTPS video URL."
      );
      return;
    }
    if (
      saveMode === "SCHEDULED" &&
      selectedIG &&
      !/^https:\/\//i.test(cleanMedia)
    ) {
      onNotify(
        "err",
        "Instagram requires an uploaded image/video or a public HTTPS media URL."
      );
      return;
    }

    setSaving(true);
    try {
      const isoDate =
        saveMode === "SCHEDULED" && scheduledFor
          ? new Date(scheduledFor).toISOString()
          : null;

      if (editingId) {
        const res = await fetch(`/api/social/${editingId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            platform: platforms[0],
            postType,
            mediaType: inferredMediaType,
            title: title.trim(),
            content: content.trim(),
            mediaUrl: cleanMedia || null,
            status: saveMode,
            scheduledAt: isoDate,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Unable to update post.");
        onNotify("ok", `Updated "${title.trim()}".`);
      } else {
        const res = await fetch("/api/social", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            platform: platforms[0],
            platforms,
            postType,
            mediaType: inferredMediaType,
            title: title.trim(),
            content: content.trim(),
            mediaUrl: cleanMedia || undefined,
            status: saveMode,
            scheduledAt: isoDate,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Unable to save post.");
        onNotify(
          "ok",
          saveMode === "SCHEDULED"
            ? `Scheduled ${postType === "REEL" ? "Reel" : "Post"} across ${platforms.join(" & ")}.`
            : `Saved draft for ${platforms.join(" & ")}.`
        );
      }
      resetComposer();
      await onChanged();
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Could not save post.");
    } finally {
      setSaving(false);
    }
  };

  const handleDispatchDue = async (postId?: string) => {
    setDispatching(true);
    setDispatchNote(null);
    try {
      const res = await fetch("/api/social/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(postId ? { postId } : {}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Dispatch failed.");
      const {
        attempted,
        published,
        processing = 0,
        failed,
        skippedNoConnection,
        details,
      } = data;
      if (attempted === 0) {
        onNotify("ok", "No scheduled posts or Reels are due right now.");
      } else if (
        published > 0 &&
        processing === 0 &&
        failed === 0 &&
        skippedNoConnection === 0
      ) {
        onNotify(
          "ok",
          `Published ${published} item${published > 1 ? "s" : ""} via Meta Graph API.`
        );
      } else {
        const firstReason =
          details?.find((d: { reason?: string }) => d.reason)?.reason ?? "";
        setDispatchNote(
          `Checked ${attempted}: ${published} published, ${processing} processing, ${skippedNoConnection} awaiting account connection, ${failed} failed.${
            firstReason ? ` (${firstReason})` : ""
          }`
        );
        onNotify(
          failed > 0 ? "err" : "ok",
          `Dispatched ${attempted}: ${published} live, ${processing} processing, ${skippedNoConnection} skipped, ${failed} failed.`
        );
      }
      await onChanged();
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Dispatch failed.");
    } finally {
      setDispatching(false);
    }
  };

  const handleMarkPublished = async (postId: string) => {
    setBusyPostId(postId);
    try {
      const res = await fetch(`/api/social/${postId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PUBLISHED" }),
      });
      if (!res.ok) throw new Error("Unable to update status.");
      onNotify("ok", "Post marked as published.");
      await onChanged();
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Update failed.");
    } finally {
      setBusyPostId(null);
    }
  };

  const handleDelete = async (postId: string) => {
    setBusyPostId(postId);
    try {
      const res = await fetch(`/api/social/${postId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Unable to delete post.");
      if (editingId === postId) resetComposer();
      onNotify("ok", "Post removed from queue.");
      await onChanged();
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setBusyPostId(null);
    }
  };

  const startEdit = (post: SocialPostItem) => {
    setEditingId(post.id);
    setPostType(post.postType === "REEL" ? "REEL" : "POST");
    setMediaType(
      post.mediaType === "VIDEO" || post.mediaType === "IMAGE"
        ? post.mediaType
        : post.postType === "REEL"
          ? "VIDEO"
          : post.mediaUrl
            ? "IMAGE"
            : "NONE"
    );
    setSelectedIG(post.platform === "INSTAGRAM");
    setSelectedFB(post.platform === "FACEBOOK");
    setPreviewPlatform(post.platform === "FACEBOOK" ? "FACEBOOK" : "INSTAGRAM");
    setTitle(post.title);
    setContent(post.content);
    setMediaUrl(post.mediaUrl || "");
    setScheduledFor(toLocalDatetimeInput(post.scheduledAt) || defaultScheduleSlot());
    setSaveMode(post.status === "DRAFT" ? "DRAFT" : "SCHEDULED");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const duplicatePost = (post: SocialPostItem) => {
    setEditingId(null);
    setPostType(post.postType === "REEL" ? "REEL" : "POST");
    setMediaType(
      post.mediaType === "VIDEO" || post.mediaType === "IMAGE"
        ? post.mediaType
        : post.postType === "REEL"
          ? "VIDEO"
          : post.mediaUrl
            ? "IMAGE"
            : "NONE"
    );
    setSelectedIG(true);
    setSelectedFB(true);
    setTitle(`${post.title} (Copy)`.slice(0, 140));
    setContent(post.content);
    setMediaUrl(post.mediaUrl || "");
    setScheduledFor(defaultScheduleSlot());
    setSaveMode("SCHEDULED");
    onNotify("ok", "Loaded copy into composer — adjust schedule and save.");
  };

  const validPreviewMedia = /^https?:\/\//i.test(mediaUrl.trim());
  const previewIsVideo =
    postType === "REEL" ||
    mediaType === "VIDEO" ||
    /\.(mp4|mov|m4v|webm)(\?.*)?$/i.test(mediaUrl.trim());

  return (
    <div className="space-y-5">
      {/* Platform Connection Status Strip */}
      <div className="jelly-surface flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-100 bg-[#FAF7FF] px-3 py-1.5 text-xs">
            <InstagramBrandBadge size="xs" />
            <span className="font-bold text-slate-800">Instagram</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                igConnected
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {igConnected ? "Connected" : "Token needed"}
            </span>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-100 bg-[#FAF7FF] px-3 py-1.5 text-xs">
            <FacebookBrandBadge size="xs" />
            <span className="font-bold text-slate-800">Facebook</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                fbConnected
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {fbConnected ? "Connected" : "Token needed"}
            </span>
          </div>
          <span className="text-[11px] text-slate-500">
            Auto-publishes on schedule (~1 min) ·{" "}
            <strong className="font-semibold text-slate-700">
              {user?.timezone || "UTC"}
            </strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/integrations"
            className="jelly-pill rounded-full px-4 py-2 text-xs font-extrabold text-violet-800"
          >
            Manage Tokens
          </Link>
          <button
            type="button"
            disabled={dispatching}
            onClick={() => void handleDispatchDue()}
            className="jelly-pill-active inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold disabled:opacity-50"
          >
            {dispatching ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            <span>
              Run Due Queue{dueCount > 0 ? ` (${dueCount})` : ""}
            </span>
          </button>
        </div>
      </div>

      {dispatchNote && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-950"
        >
          <span className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>{dispatchNote}</span>
          </span>
          <button
            type="button"
            aria-label="Dismiss status"
            onClick={() => setDispatchNote(null)}
            className="text-amber-700 hover:text-amber-950"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Composer + Live Social Preview */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="jelly-surface space-y-4 p-5 sm:p-6 xl:col-span-7"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="jelly-text-display text-[22px] text-[#240B52]">
                {editingId ? "Edit Scheduled Post" : "Schedule Instagram & Facebook Post"}
              </h3>
              <p className="text-xs font-semibold text-[#4C2C82]">
                Publish to one or both platforms simultaneously with a single caption &amp; schedule.
              </p>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetComposer}
                className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
                Cancel edit
              </button>
            )}
          </div>

          {/* Post Type Toggle: Feed Post vs Reel */}
          <div className="jelly-segmented grid grid-cols-2 gap-1.5 p-1">
            <button
              type="button"
              onClick={() => {
                setPostType("POST");
                if (mediaType === "VIDEO" && !mediaUrl) setMediaType("NONE");
              }}
              className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-full py-2 text-xs font-extrabold transition ${
                postType === "POST"
                  ? "jelly-pill-active"
                  : "text-violet-800/75 hover:text-[#180C3D]"
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Feed Post
            </button>
            <button
              type="button"
              onClick={() => {
                setPostType("REEL");
                setMediaType("VIDEO");
              }}
              className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-full py-2 text-xs font-extrabold transition ${
                postType === "REEL"
                  ? "jelly-pill-active"
                  : "text-violet-800/75 hover:text-[#180C3D]"
              }`}
            >
              <Film className="h-3.5 w-3.5" />
              Reel (9:16 Video)
            </button>
          </div>

          {/* Channel toggles */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={Boolean(editingId)}
              onClick={() => {
                setSelectedIG((v) => !v);
                setPreviewPlatform("INSTAGRAM");
              }}
              className={`flex cursor-pointer items-center justify-between rounded-[24px] px-4 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-70 ${
                selectedIG
                  ? "jelly-card-rose ring-2 ring-fuchsia-400/60"
                  : "jelly-pill"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <InstagramBrandBadge size="sm" />
                <span>
                  <span className="block text-xs font-extrabold text-[#180C3D]">
                    Instagram
                  </span>
                  <span className="block text-[10.5px] text-slate-600">
                    Image URL required for API
                  </span>
                </span>
              </span>
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full shadow-xs ${
                  selectedIG
                    ? "jelly-pill-active"
                    : "border border-violet-200 bg-white"
                }`}
              >
                {selectedIG && <Check className="h-3 w-3" strokeWidth={3} />}
              </span>
            </button>

            <button
              type="button"
              disabled={Boolean(editingId)}
              onClick={() => {
                setSelectedFB((v) => !v);
                setPreviewPlatform("FACEBOOK");
              }}
              className={`flex cursor-pointer items-center justify-between rounded-[24px] px-4 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-70 ${
                selectedFB
                  ? "jelly-card-violet ring-2 ring-violet-400/60"
                  : "jelly-pill"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <FacebookBrandBadge size="sm" />
                <span>
                  <span className="block text-xs font-extrabold text-[#180C3D]">
                    Facebook Page
                  </span>
                  <span className="block text-[10.5px] text-slate-600">
                    Text or photo post
                  </span>
                </span>
              </span>
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full shadow-xs ${
                  selectedFB
                    ? "jelly-btn-violet"
                    : "border border-violet-200 bg-white"
                }`}
              >
                {selectedFB && <Check className="h-3 w-3" strokeWidth={3} />}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="font-display mb-1.5 block text-xs tracking-wide text-[#4C1D95]">
                Headline / Campaign Title
              </span>
              <input
                type="text"
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Weekend Launch Offer — 25% Off"
                className="jelly-input w-full rounded-full px-4 py-3 text-sm placeholder:text-slate-400"
                required
              />
            </label>

            <label className="block sm:col-span-2">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-display text-xs tracking-wide text-[#4C1D95]">
                  Caption &amp; Hashtags
                </span>
                <span className="text-[11px] font-semibold text-violet-500 tabular-nums">
                  {content.length} / 2200
                </span>
              </div>
              <textarea
                rows={4}
                maxLength={5000}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write a clear hook, offer details, call-to-action, and #hashtags..."
                className="jelly-input w-full resize-none rounded-[24px] px-4 py-3 text-sm leading-relaxed placeholder:text-slate-400"
                required
              />
            </label>

            <div className="space-y-2 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display flex items-center gap-1.5 text-xs tracking-wide text-[#4C1D95]">
                  {postType === "REEL" ? (
                    <Film className="h-3.5 w-3.5 text-fuchsia-600" />
                  ) : (
                    <ImageIcon className="h-3.5 w-3.5 text-fuchsia-600" />
                  )}
                  {postType === "REEL"
                    ? "Reel Video (MP4 / MOV, up to 100 MB)"
                    : "Media Image or Video (HTTPS)"}
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={
                    postType === "REEL"
                      ? "video/mp4,video/quicktime,video/webm"
                      : "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime"
                  }
                  onChange={(e) => void handleMediaFileChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingMedia}
                  onClick={() => fileInputRef.current?.click()}
                  className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-extrabold text-[#4C1D95] disabled:opacity-50"
                >
                  {uploadingMedia ? (
                    <RefreshCw className="h-3 w-3 animate-spin" />
                  ) : (
                    <Upload className="h-3 w-3" />
                  )}
                  {uploadingMedia
                    ? "Uploading…"
                    : postType === "REEL"
                      ? "Upload Reel Video"
                      : "Upload Photo / Video"}
                </button>
              </div>
              <input
                type="url"
                value={mediaUrl}
                onChange={(e) => {
                  const val = e.target.value;
                  setMediaUrl(val);
                  if (postType === "REEL") {
                    setMediaType("VIDEO");
                  } else if (!val.trim()) {
                    setMediaType("NONE");
                  } else if (/\.(mp4|mov|m4v|webm)(\?.*)?$/i.test(val)) {
                    setMediaType("VIDEO");
                  } else {
                    setMediaType("IMAGE");
                  }
                }}
                placeholder={
                  postType === "REEL"
                    ? "https://...public-reel.mp4 (or click Upload Reel Video)"
                    : "https://your-cdn.com/post-creative.jpg (or click Upload)"
                }
                className="jelly-input w-full rounded-full px-4 py-3 text-sm placeholder:text-slate-400"
              />
            </div>

            <label className="block">
              <span className="font-display mb-1.5 block text-xs tracking-wide text-[#4C1D95]">
                Status
              </span>
              <div className="jelly-segmented grid grid-cols-2 gap-1.5 p-1">
                {(["SCHEDULED", "DRAFT"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSaveMode(m)}
                    className={`cursor-pointer rounded-full py-2 text-xs font-extrabold transition ${
                      saveMode === m
                        ? "jelly-pill-active"
                        : "text-violet-800/75 hover:text-[#180C3D]"
                    }`}
                  >
                    {m === "SCHEDULED" ? "Schedule" : "Save Draft"}
                  </button>
                ))}
              </div>
            </label>

            <label className="block">
              <span className="font-display mb-1.5 flex items-center gap-1.5 text-xs tracking-wide text-[#4C1D95]">
                <Clock className="h-3.5 w-3.5 text-fuchsia-600" />
                Publish Date &amp; Time
              </span>
              <input
                type="datetime-local"
                value={scheduledFor}
                disabled={saveMode === "DRAFT"}
                onChange={(e) => setScheduledFor(e.target.value)}
                className="jelly-input w-full rounded-full px-4 py-2.5 text-sm disabled:opacity-50"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            {!editingId && (
              <button
                type="button"
                onClick={resetComposer}
                className="jelly-pill cursor-pointer rounded-full px-4 py-2.5 text-xs font-extrabold text-slate-700"
              >
                Clear
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="jelly-pill-active inline-flex cursor-pointer items-center gap-2 rounded-full px-5 py-2.5 text-xs font-extrabold disabled:opacity-60"
            >
              {saving ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>
                {editingId
                  ? "Save Changes"
                  : saveMode === "SCHEDULED"
                    ? postType === "REEL"
                      ? "Schedule Reel"
                      : "Schedule Post"
                    : "Save Draft"}
              </span>
            </button>
          </div>
        </form>

        {/* Live Platform Preview */}
        <aside className="jelly-card-violet rounded-[30px] p-5 sm:p-6 xl:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h4 className="jelly-text-display text-lg text-[#240B52]">Live Preview</h4>
            <div className="jelly-segmented inline-flex gap-1 p-1 text-[11px] font-extrabold">
              {(["INSTAGRAM", "FACEBOOK"] as const).map((plat) => (
                <button
                  key={plat}
                  type="button"
                  onClick={() => setPreviewPlatform(plat)}
                  className={`cursor-pointer rounded-full px-3.5 py-1 transition ${
                    previewPlatform === plat
                      ? "jelly-pill-active"
                      : "text-violet-800/75 hover:text-[#180C3D]"
                  }`}
                >
                  {plat === "INSTAGRAM" ? "Instagram" : "Facebook"}
                </button>
              ))}
            </div>
          </div>

          <div className="jelly-surface overflow-hidden rounded-[26px]">
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <div className="flex items-center gap-2.5">
                {previewPlatform === "INSTAGRAM" ? (
                  <InstagramBrandBadge size="sm" />
                ) : (
                  <FacebookBrandBadge size="sm" />
                )}
                <div>
                  <p className="text-xs font-extrabold text-slate-900">
                    {user?.workspaceName || "Your Brand"}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {saveMode === "SCHEDULED" && scheduledFor
                      ? `Scheduled · ${new Date(scheduledFor).toLocaleString(
                          user?.locale || "en-US",
                          {
                            month: "short",
                            day: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          }
                        )}`
                      : "Draft preview"}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                {postType === "REEL"
                  ? "Reel · 9:16"
                  : previewPlatform === "INSTAGRAM"
                    ? "Feed"
                    : "Page"}
              </span>
            </div>

            {validPreviewMedia ? (
              previewIsVideo ? (
                <div className="relative mx-auto aspect-[9/16] max-h-[340px] w-full overflow-hidden bg-slate-950">
                  <video
                    src={mediaUrl.trim()}
                    controls
                    playsInline
                    muted
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : (
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={mediaUrl.trim()}
                    alt="Post preview"
                    className="h-full w-full object-cover"
                  />
                </div>
              )
            ) : (
              <div
                className={`flex w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-violet-50 via-fuchsia-50 to-sky-50 px-6 text-center ${
                  postType === "REEL" ? "aspect-[9/16] max-h-[300px]" : "aspect-[4/3]"
                }`}
              >
                {postType === "REEL" ? (
                  <Film className="h-8 w-8 text-violet-300" />
                ) : (
                  <ImageIcon className="h-8 w-8 text-violet-300" />
                )}
                <p className="text-xs font-semibold text-violet-600/80">
                  {postType === "REEL"
                    ? "Upload an MP4/MOV Reel video (9:16) or paste an HTTPS video URL"
                    : previewPlatform === "INSTAGRAM"
                      ? "Upload a photo/video or add an HTTPS URL for Instagram publishing"
                      : "Optional image/video preview appears here"}
                </p>
              </div>
            )}

            <div className="space-y-1.5 px-3.5 py-3">
              <p className="text-xs font-extrabold text-slate-900">
                {title.trim() || "Your headline appears here"}
              </p>
              <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-600">
                {content.trim() ||
                  "Write your caption, offer link, and hashtags on the left to preview exactly how your audience will see it."}
              </p>
            </div>
          </div>
        </aside>
      </div>

      {/* Queue & Calendar Section */}
      <section className="jelly-surface p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(["ALL", "SCHEDULED", "PROCESSING", "PUBLISHED", "FAILED", "DRAFT"] as const).map((tab) => {
              const count =
                tab === "ALL"
                  ? posts.length
                  : posts.filter((p) => p.status === tab).length;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`cursor-pointer rounded-full px-4 py-1.5 text-xs font-extrabold ${
                    statusFilter === tab
                      ? "jelly-pill-active"
                      : "jelly-pill text-[#26164D]"
                  }`}
                >
                  {tab === "ALL"
                    ? "All"
                    : tab.charAt(0) + tab.slice(1).toLowerCase()}{" "}
                  <span className="opacity-75">({count})</span>
                </button>
              );
            })}
          </div>

          <div className="jelly-segmented inline-flex gap-1 p-1 text-xs font-extrabold">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 ${
                viewMode === "list"
                  ? "jelly-pill-active"
                  : "text-violet-800/75"
              }`}
            >
              <LayoutList className="h-3.5 w-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => setViewMode("calendar")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 ${
                viewMode === "calendar"
                  ? "jelly-pill-active"
                  : "text-violet-800/75"
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              By Day
            </button>
          </div>
        </div>

        {filteredPosts.length === 0 ? (
          <div className="jelly-card-violet flex flex-col items-center justify-center gap-2 rounded-[26px] py-12 text-center">
            <Layers className="h-8 w-8 text-violet-300" />
            <p className="text-sm font-bold text-slate-800">No posts in this view</p>
            <p className="max-w-xs text-xs text-slate-500">
              Schedule your first Instagram or Facebook post above — every entry is saved privately to your workspace.
            </p>
          </div>
        ) : viewMode === "calendar" ? (
          <div className="space-y-4">
            {groupedByDate.map(([dayLabel, items]) => (
              <div key={dayLabel}>
                <p className="mb-2 text-xs font-extrabold uppercase tracking-wider text-violet-700">
                  {dayLabel}
                </p>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {items.map((post) => (
                    <PostQueueCard
                      key={post.id}
                      post={post}
                      busy={busyPostId === post.id || dispatching}
                      locale={user?.locale || "en-US"}
                      timezone={user?.timezone || "UTC"}
                      onEdit={startEdit}
                      onDuplicate={duplicatePost}
                      onPublishApi={(id) => void handleDispatchDue(id)}
                      onMarkPublished={(id) => void handleMarkPublished(id)}
                      onDelete={(id) => void handleDelete(id)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {filteredPosts.map((post) => (
              <PostQueueCard
                key={post.id}
                post={post}
                busy={busyPostId === post.id || dispatching}
                locale={user?.locale || "en-US"}
                timezone={user?.timezone || "UTC"}
                onEdit={startEdit}
                onDuplicate={duplicatePost}
                onPublishApi={(id) => void handleDispatchDue(id)}
                onMarkPublished={(id) => void handleMarkPublished(id)}
                onDelete={(id) => void handleDelete(id)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function PostQueueCard({
  post,
  busy,
  locale,
  timezone,
  onEdit,
  onDuplicate,
  onPublishApi,
  onMarkPublished,
  onDelete,
}: {
  post: SocialPostItem;
  busy: boolean;
  locale: string;
  timezone: string;
  onEdit: (post: SocialPostItem) => void;
  onDuplicate: (post: SocialPostItem) => void;
  onPublishApi: (id: string) => void;
  onMarkPublished: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const isDue =
    post.status === "SCHEDULED" &&
    post.scheduledAt &&
    new Date(post.scheduledAt).getTime() <= Date.now();

  return (
    <article className="jelly-card-violet flex flex-col justify-between gap-3 rounded-[26px] p-4 transition hover:-translate-y-0.5">
      <div className="flex items-start gap-3">
        {post.platform === "INSTAGRAM" ? (
          <InstagramBrandBadge size="sm" />
        ) : (
          <FacebookBrandBadge size="sm" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h4 className="truncate text-sm font-extrabold text-slate-900">
              {post.title}
            </h4>
            {post.postType === "REEL" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-100 px-2 py-0.5 text-[10px] font-bold text-fuchsia-700">
                <Film className="h-2.5 w-2.5" />
                REEL
              </span>
            )}
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                post.status === "PUBLISHED"
                  ? "bg-emerald-100 text-emerald-700"
                  : post.status === "FAILED"
                    ? "bg-rose-100 text-rose-700"
                    : post.status === "PROCESSING" || post.status === "PUBLISHING"
                      ? "bg-sky-100 text-sky-700"
                      : isDue
                        ? "bg-amber-100 text-amber-800"
                        : post.status === "SCHEDULED"
                          ? "bg-violet-100 text-violet-700"
                          : "bg-slate-100 text-slate-600"
              }`}
            >
              {isDue ? "Due" : post.status}
            </span>
          </div>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
            {post.content}
          </p>
          {post.lastError && post.status !== "PUBLISHED" && (
            <p className="mt-1 rounded-lg bg-rose-50 px-2.5 py-1 text-[10.5px] font-medium text-rose-700">
              {post.lastError}
            </p>
          )}
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
            <Clock className="h-3 w-3" />
            {post.status === "PUBLISHED" && post.publishedAt
              ? `Published ${formatDate(post.publishedAt, timezone, locale)}${
                  post.externalPostId ? ` · ID: ${post.externalPostId}` : ""
                }`
              : post.scheduledAt
                ? `Scheduled ${new Date(post.scheduledAt).toLocaleString(locale, {
                    timeZone: timezone,
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}`
                : `Draft · ${formatDate(post.createdAt, timezone, locale)}`}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/70 pt-3">
        {post.status !== "PUBLISHED" && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => onPublishApi(post.id)}
              className="jelly-btn-violet inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-extrabold disabled:opacity-50"
            >
              <Send className="h-3 w-3" />
              {post.status === "FAILED"
                ? "Retry via Meta"
                : post.status === "PROCESSING"
                  ? "Check Reel Status"
                  : "Publish via Meta"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onMarkPublished(post.id)}
              className="jelly-pill-mint inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-extrabold disabled:opacity-50"
            >
              <CheckCircle2 className="h-3 w-3" />
              Mark Done
            </button>
          </>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => onEdit(post)}
          title="Edit post"
          className="jelly-btn-icon cursor-pointer rounded-full p-2 text-violet-700"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onDuplicate(post)}
          title="Duplicate to IG & FB"
          className="jelly-btn-icon cursor-pointer rounded-full p-2 text-violet-700"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onDelete(post.id)}
          title="Delete post"
          className="jelly-btn-rose cursor-pointer rounded-full p-2"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </article>
  );
}
