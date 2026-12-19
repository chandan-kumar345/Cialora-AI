"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Image as ImageIcon,
  Layers,
  LayoutList,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Send,
  Trash2,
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
  const [selectedIG, setSelectedIG] = useState(true);
  const [selectedFB, setSelectedFB] = useState(true);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [scheduledFor, setScheduledFor] = useState(defaultScheduleSlot);
  const [saveMode, setSaveMode] = useState<"SCHEDULED" | "DRAFT">("SCHEDULED");
  const [previewPlatform, setPreviewPlatform] = useState<"INSTAGRAM" | "FACEBOOK">(
    "INSTAGRAM"
  );

  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "SCHEDULED" | "PUBLISHED" | "DRAFT"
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
    setSelectedIG(true);
    setSelectedFB(true);
    setTitle("");
    setContent("");
    setMediaUrl("");
    setScheduledFor(defaultScheduleSlot());
    setSaveMode("SCHEDULED");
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
            title: title.trim(),
            content: content.trim(),
            mediaUrl: mediaUrl.trim() || null,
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
            title: title.trim(),
            content: content.trim(),
            mediaUrl: mediaUrl.trim() || undefined,
            status: saveMode,
            scheduledAt: isoDate,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Unable to save post.");
        onNotify(
          "ok",
          saveMode === "SCHEDULED"
            ? `Scheduled across ${platforms.join(" & ")}.`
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
      const { attempted, published, failed, skippedNoConnection, details } = data;
      if (attempted === 0) {
        onNotify("ok", "No scheduled posts are due right now.");
      } else if (published > 0 && failed === 0 && skippedNoConnection === 0) {
        onNotify("ok", `Published ${published} post${published > 1 ? "s" : ""} via Meta API.`);
      } else {
        const firstReason =
          details?.find((d: { reason?: string }) => d.reason)?.reason ?? "";
        setDispatchNote(
          `Checked ${attempted}: ${published} published, ${skippedNoConnection} awaiting platform token, ${failed} failed.${
            firstReason ? ` (${firstReason})` : ""
          }`
        );
        onNotify(
          failed > 0 ? "err" : "ok",
          `Dispatched ${attempted}: ${published} live, ${skippedNoConnection} skipped, ${failed} failed.`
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

  return (
    <div className="space-y-5">
      {/* Platform Connection Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-violet-100 bg-white px-4 py-3.5 shadow-[0_6px_24px_rgba(91,33,182,0.04)]">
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
            Timezone:{" "}
            <strong className="font-semibold text-slate-700">
              {user?.timezone || "UTC"}
            </strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/integrations"
            className="rounded-xl border border-violet-200 bg-white px-3 py-1.5 text-xs font-semibold text-violet-700 transition hover:bg-violet-50"
          >
            Manage Tokens
          </Link>
          <button
            type="button"
            disabled={dispatching}
            onClick={() => void handleDispatchDue()}
            className="cielora-gradient-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold text-white shadow-xs disabled:opacity-50"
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
          className="xl:col-span-7 space-y-4 rounded-[26px] border border-violet-100 bg-white p-5 shadow-[0_10px_30px_rgba(91,33,182,0.05)] sm:p-6"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-extrabold tracking-tight text-[#140D33]">
                {editingId ? "Edit Scheduled Post" : "Schedule Instagram & Facebook Post"}
              </h3>
              <p className="text-xs text-slate-500">
                Publish to one or both platforms simultaneously with a single caption &amp; schedule.
              </p>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetComposer}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                <X className="h-3.5 w-3.5" />
                Cancel edit
              </button>
            )}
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
              className={`flex cursor-pointer items-center justify-between rounded-2xl border px-3.5 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-70 ${
                selectedIG
                  ? "border-fuchsia-300 bg-gradient-to-r from-amber-50/70 via-pink-50/70 to-violet-50/80 ring-2 ring-fuchsia-200/70"
                  : "border-slate-200 bg-slate-50/60 hover:bg-white"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <InstagramBrandBadge size="sm" />
                <span>
                  <span className="block text-xs font-extrabold text-slate-900">
                    Instagram
                  </span>
                  <span className="block text-[10.5px] text-slate-500">
                    Image URL required for API
                  </span>
                </span>
              </span>
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                  selectedIG
                    ? "border-fuchsia-600 bg-fuchsia-600 text-white"
                    : "border-slate-300 bg-white"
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
              className={`flex cursor-pointer items-center justify-between rounded-2xl border px-3.5 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-70 ${
                selectedFB
                  ? "border-blue-300 bg-blue-50/70 ring-2 ring-blue-200/70"
                  : "border-slate-200 bg-slate-50/60 hover:bg-white"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <FacebookBrandBadge size="sm" />
                <span>
                  <span className="block text-xs font-extrabold text-slate-900">
                    Facebook Page
                  </span>
                  <span className="block text-[10.5px] text-slate-500">
                    Text or photo post
                  </span>
                </span>
              </span>
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                  selectedFB
                    ? "border-[#1877F2] bg-[#1877F2] text-white"
                    : "border-slate-300 bg-white"
                }`}
              >
                {selectedFB && <Check className="h-3 w-3" strokeWidth={3} />}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-bold text-slate-700">
                Headline / Campaign Title
              </span>
              <input
                type="text"
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Weekend Launch Offer — 25% Off"
                className="w-full rounded-xl border border-violet-100 bg-[#FAF9FF] px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-400 focus:bg-white focus:outline-none"
                required
              />
            </label>

            <label className="block sm:col-span-2">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">
                  Caption &amp; Hashtags
                </span>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {content.length} / 2200
                </span>
              </div>
              <textarea
                rows={4}
                maxLength={5000}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write a clear hook, offer details, call-to-action, and #hashtags..."
                className="w-full resize-none rounded-xl border border-violet-100 bg-[#FAF9FF] px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-violet-400 focus:bg-white focus:outline-none"
                required
              />
            </label>

            <label className="block sm:col-span-2">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <ImageIcon className="h-3.5 w-3.5 text-violet-600" />
                Media Image URL <span className="font-normal text-slate-400">(HTTPS)</span>
              </span>
              <input
                type="url"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                placeholder="https://your-cdn.com/post-creative.jpg"
                className="w-full rounded-xl border border-violet-100 bg-[#FAF9FF] px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-400 focus:bg-white focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-bold text-slate-700">
                Status
              </span>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-violet-100 bg-[#FAF7FF] p-1">
                {(["SCHEDULED", "DRAFT"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSaveMode(m)}
                    className={`cursor-pointer rounded-lg py-1.5 text-xs font-bold transition ${
                      saveMode === m
                        ? "bg-white text-violet-700 shadow-xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {m === "SCHEDULED" ? "Schedule" : "Save Draft"}
                  </button>
                ))}
              </div>
            </label>

            <label className="block">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <Clock className="h-3.5 w-3.5 text-violet-600" />
                Publish Date &amp; Time
              </span>
              <input
                type="datetime-local"
                value={scheduledFor}
                disabled={saveMode === "DRAFT"}
                onChange={(e) => setScheduledFor(e.target.value)}
                className="w-full rounded-xl border border-violet-100 bg-[#FAF9FF] px-3 py-2 text-sm text-slate-900 disabled:opacity-50 focus:border-violet-400 focus:bg-white focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            {!editingId && (
              <button
                type="button"
                onClick={resetComposer}
                className="cursor-pointer rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Clear
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="cielora-gradient-btn inline-flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-white shadow-sm disabled:opacity-60"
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
                    ? "Schedule Post"
                    : "Save Draft"}
              </span>
            </button>
          </div>
        </form>

        {/* Live Platform Preview */}
        <aside className="xl:col-span-5 rounded-[26px] border border-violet-100 bg-gradient-to-b from-[#FAF7FF] to-white p-5 shadow-[0_10px_30px_rgba(91,33,182,0.05)] sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h4 className="text-sm font-extrabold text-[#140D33]">Live Preview</h4>
            <div className="inline-flex rounded-full border border-violet-100 bg-white p-0.5 text-[11px] font-bold">
              {(["INSTAGRAM", "FACEBOOK"] as const).map((plat) => (
                <button
                  key={plat}
                  type="button"
                  onClick={() => setPreviewPlatform(plat)}
                  className={`cursor-pointer rounded-full px-3 py-1 transition ${
                    previewPlatform === plat
                      ? "bg-[#7C3AED] text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {plat === "INSTAGRAM" ? "Instagram" : "Facebook"}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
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
                {previewPlatform === "INSTAGRAM" ? "Feed" : "Page"}
              </span>
            </div>

            {validPreviewMedia ? (
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={mediaUrl.trim()}
                  alt="Post preview"
                  className="h-full w-full object-cover"
                />
              </div>
            ) : (
              <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-violet-50 via-fuchsia-50 to-sky-50 px-6 text-center">
                <ImageIcon className="h-8 w-8 text-violet-300" />
                <p className="text-xs font-semibold text-violet-600/80">
                  {previewPlatform === "INSTAGRAM"
                    ? "Add an HTTPS image URL for Instagram publishing"
                    : "Optional image preview appears here"}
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
      <section className="rounded-[26px] border border-violet-100 bg-white p-5 shadow-[0_10px_30px_rgba(91,33,182,0.05)] sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(["ALL", "SCHEDULED", "PUBLISHED", "DRAFT"] as const).map((tab) => {
              const count =
                tab === "ALL"
                  ? posts.length
                  : posts.filter((p) => p.status === tab).length;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                    statusFilter === tab
                      ? "bg-[#140D33] text-white"
                      : "bg-[#FAF7FF] text-slate-600 hover:bg-violet-100/70"
                  }`}
                >
                  {tab === "ALL"
                    ? "All"
                    : tab.charAt(0) + tab.slice(1).toLowerCase()}{" "}
                  <span className="opacity-70">({count})</span>
                </button>
              );
            })}
          </div>

          <div className="inline-flex rounded-xl border border-violet-100 bg-[#FAF7FF] p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 ${
                viewMode === "list"
                  ? "bg-white text-violet-700 shadow-2xs"
                  : "text-slate-500"
              }`}
            >
              <LayoutList className="h-3.5 w-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => setViewMode("calendar")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 ${
                viewMode === "calendar"
                  ? "bg-white text-violet-700 shadow-2xs"
                  : "text-slate-500"
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              By Day
            </button>
          </div>
        </div>

        {filteredPosts.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-violet-200 bg-[#FAF9FF] py-12 text-center">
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
    <article className="flex flex-col justify-between gap-3 rounded-2xl border border-violet-100/90 bg-[#FCFBFF] p-4 transition hover:border-violet-200 hover:bg-white">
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
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                post.status === "PUBLISHED"
                  ? "bg-emerald-100 text-emerald-700"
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
          <p className="mt-1.5 flex items-center gap-1 text-[11px] text-slate-500">
            <Clock className="h-3 w-3" />
            {post.status === "PUBLISHED" && post.publishedAt
              ? `Published ${formatDate(post.publishedAt, timezone, locale)}`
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

      <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-violet-100/70 pt-2.5">
        {post.status !== "PUBLISHED" && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => onPublishApi(post.id)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-violet-700 disabled:opacity-50"
            >
              <Send className="h-3 w-3" />
              Publish via Meta
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onMarkPublished(post.id)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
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
          className="cursor-pointer rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onDuplicate(post)}
          title="Duplicate to IG & FB"
          className="cursor-pointer rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onDelete(post.id)}
          title="Delete post"
          className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50/70 p-1.5 text-rose-600 hover:bg-rose-100"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </article>
  );
}
