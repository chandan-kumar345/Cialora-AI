"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { upload } from "@vercel/blob/client";
import {
  AlertCircle,
  Bookmark,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Film,
  Hash,
  Heart,
  Image as ImageIcon,
  Layers,
  LayoutList,
  Link2,
  MapPin,
  MessageCircle,
  Music2,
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
  Upload,
  Volume2,
  UserPlus,
  WandSparkles,
  X,
} from "lucide-react";
import {
  FacebookBrandBadge,
  InstagramBrandBadge,
} from "@/components/SocialBrandIcons";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatDate } from "@/lib/format";
import type {
  IntegrationBrief,
  SocialMetaOptions,
  SocialPostItem,
  SocialPostType,
} from "./types";

function isValidTz(tz: string | null | undefined): tz is string {
  if (!tz) return false;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function getEffectiveTimezone(userTz?: string | null): string {
  if (isValidTz(userTz) && userTz !== "UTC") return userTz;
  try {
    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (isValidTz(browserTz)) return browserTz;
  } catch {
    // ignore
  }
  return isValidTz(userTz) ? userTz : "UTC";
}

function getTzOffsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(new Date(utcMs));
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = Number(p.value);
  }
  const hour = map.hour === 24 ? 0 : map.hour;
  const asUtc = Date.UTC(
    map.year,
    map.month - 1,
    map.day,
    hour,
    map.minute,
    map.second
  );
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

function toLocalDatetimeInput(iso: string | null, timeZone?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const tz = isValidTz(timeZone) ? timeZone : getEffectiveTimezone();
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const hour = map.hour === "24" ? "00" : map.hour;
  return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}`;
}

function localDatetimeToIso(localVal: string, timeZone: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(localVal.trim());
  if (!m) return null;
  const [, yy, mm, dd, hh, mi] = m;
  const tz = isValidTz(timeZone) ? timeZone : "UTC";
  const guessUtc = Date.UTC(
    Number(yy),
    Number(mm) - 1,
    Number(dd),
    Number(hh),
    Number(mi),
    0,
    0
  );
  const off1 = getTzOffsetMs(guessUtc, tz);
  let target = guessUtc - off1;
  const off2 = getTzOffsetMs(target, tz);
  if (off2 !== off1) target = guessUtc - off2;
  return new Date(target).toISOString();
}

function defaultScheduleSlot(timeZone?: string): string {
  const stepMs = 5 * 60 * 1000;
  const rounded = Math.ceil((Date.now() + 15 * 60 * 1000) / stepMs) * stepMs;
  return toLocalDatetimeInput(new Date(rounded).toISOString(), timeZone);
}

function splitLocalDatetime(val: string): {
  datePart: string;
  hour12: number;
  minute: number;
  period: "AM" | "PM";
} {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(val.trim());
  if (!m) {
    const fallback = defaultScheduleSlot();
    return splitLocalDatetime(fallback);
  }
  const h24 = Number(m[2]);
  const minute = Number(m[3]);
  const period: "AM" | "PM" = h24 >= 12 ? "PM" : "AM";
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return { datePart: m[1], hour12, minute, period };
}

function joinLocalDatetime(
  datePart: string,
  hour12: number,
  minute: number,
  period: "AM" | "PM"
): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const clampedH = Math.min(12, Math.max(1, hour12));
  const clampedM = Math.min(59, Math.max(0, minute));
  const h24 =
    period === "AM"
      ? clampedH === 12
        ? 0
        : clampedH
      : clampedH === 12
        ? 12
        : clampedH + 12;
  return `${datePart}T${pad(h24)}:${pad(clampedM)}`;
}

function formatShort12h(localVal: string): string {
  const { hour12, minute, period } = splitLocalDatetime(localVal);
  return `${hour12}:${String(minute).padStart(2, "0")} ${period.toLowerCase()}`;
}

function parseMetaOptions(raw: string | null | undefined): SocialMetaOptions {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as SocialMetaOptions) : {};
  } catch {
    return {};
  }
}

function normalizeTag(raw: string): string | null {
  const clean = raw
    .trim()
    .replace(/^#+/, "")
    .replace(/[^a-zA-Z0-9_\u0900-\u097F]/g, "");
  return clean.length >= 2 ? `#${clean.slice(0, 48)}` : null;
}

const AI_TONES = [
  { id: "ENGAGING", label: "Engaging" },
  { id: "TRENDY", label: "Trendy" },
  { id: "PROMOTIONAL", label: "Promo" },
  { id: "PROFESSIONAL", label: "Pro" },
  { id: "STORYTELLING", label: "Story" },
  { id: "CASUAL", label: "Casual" },
] as const;

const AI_LANGUAGES = [
  { id: "ENGLISH", label: "English" },
  { id: "HINGLISH", label: "Hinglish" },
  { id: "HINDI", label: "Hindi" },
] as const;

const FORMAT_TABS: Array<{
  id: SocialPostType;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "POST", label: "Feed Post", hint: "Photo, video, or text", icon: ImageIcon },
  { id: "REEL", label: "Reel (9:16)", hint: "Vertical MP4/MOV", icon: Film },
  { id: "CAROUSEL", label: "Carousel", hint: "2–10 slides", icon: Layers },
  { id: "STORY", label: "Story", hint: "24h vertical", icon: Sparkles },
];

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
  const displayTimezone = useMemo(
    () => getEffectiveTimezone(user?.timezone),
    [user?.timezone]
  );

  // Core composer state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [postType, setPostType] = useState<SocialPostType>("POST");
  const [mediaType, setMediaType] = useState<"NONE" | "IMAGE" | "VIDEO">("NONE");
  const [selectedIG, setSelectedIG] = useState(true);
  const [selectedFB, setSelectedFB] = useState(true);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [carouselUrls, setCarouselUrls] = useState<string[]>([]);
  const [carouselDraftUrl, setCarouselDraftUrl] = useState("");
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const carouselInputRef = useRef<HTMLInputElement | null>(null);

  // Schedule state
  const [scheduledFor, setScheduledFor] = useState(() =>
    defaultScheduleSlot(getEffectiveTimezone(user?.timezone))
  );
  const [saveMode, setSaveMode] = useState<"SCHEDULED" | "DRAFT">("SCHEDULED");
  const [previewPlatform, setPreviewPlatform] = useState<"INSTAGRAM" | "FACEBOOK">(
    "INSTAGRAM"
  );
  const [carouselPreviewIdx, setCarouselPreviewIdx] = useState(0);

  // AI Content Studio state
  const [aiTopic, setAiTopic] = useState("");
  const [aiTone, setAiTone] = useState<(typeof AI_TONES)[number]["id"]>("ENGAGING");
  const [aiLanguage, setAiLanguage] =
    useState<(typeof AI_LANGUAGES)[number]["id"]>("ENGLISH");
  const [aiHashtagCount, setAiHashtagCount] = useState(12);
  const [aiReelDuration, setAiReelDuration] = useState(30);
  const [aiBusyMode, setAiBusyMode] = useState<string | null>(null);
  const [aiHeadlines, setAiHeadlines] = useState<string[]>([]);
  const [aiBestTip, setAiBestTip] = useState<string | null>(null);
  const [aiVisualPrompt, setAiVisualPrompt] = useState("");
  const [aiCoverTitle, setAiCoverTitle] = useState("");
  const [aiAudioIdea, setAiAudioIdea] = useState("");
  const [aiCta, setAiCta] = useState("");
  const [aiCreativePlan, setAiCreativePlan] = useState<
    Array<{ label: string; visual: string; textOrVoice: string }>
  >([]);
  const [aiPlanExpanded, setAiPlanExpanded] = useState(true);
  const [autoGenerateImage, setAutoGenerateImage] = useState(true);
  const [generatingImage, setGeneratingImage] = useState(false);
  const [imageAspectRatio, setImageAspectRatio] = useState<"4:5" | "1:1" | "9:16" | "16:9">("4:5");

  // Rich Instagram & Facebook publishing options
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [hashtagInput, setHashtagInput] = useState("");
  const [hashtagPlacement, setHashtagPlacement] = useState<"CAPTION" | "FIRST_COMMENT">(
    "CAPTION"
  );
  const [firstComment, setFirstComment] = useState("");
  const [shareToFeed, setShareToFeed] = useState(true);
  const [coverUrl, setCoverUrl] = useState("");
  const [audioName, setAudioName] = useState("");
  const [audioArtist, setAudioArtist] = useState("");
  const [audioUrl, setAudioUrl] = useState("");
  const [audioId, setAudioId] = useState("");
  const [audioVolume, setAudioVolume] = useState(100);
  const [videoVolume, setVideoVolume] = useState(100);
  const [audioStartSec, setAudioStartSec] = useState(0);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [musicOpen, setMusicOpen] = useState(false);
  const [igAudioOpen, setIgAudioOpen] = useState(false);
  const [igAudioQuery, setIgAudioQuery] = useState("");
  const [igAudioType, setIgAudioType] = useState<"music" | "original_sound">("music");
  const [igAudioLoading, setIgAudioLoading] = useState(false);
  const [igAudioTracks, setIgAudioTracks] = useState<
    Array<{
      id: string;
      title: string;
      artist: string;
      durationSec: number | null;
      previewUrl: string | null;
      audioType: "music" | "original_sound";
    }>
  >([]);
  const [igAudioNotice, setIgAudioNotice] = useState<string | null>(null);
  const [previewAudioPlaying, setPreviewAudioPlaying] = useState(false);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [locationName, setLocationName] = useState("");
  const [locationId, setLocationId] = useState("");
  const [altText, setAltText] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [collaboratorsInput, setCollaboratorsInput] = useState("");
  const [moreOptionsOpen, setMoreOptionsOpen] = useState(false);

  // Queue state
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "SCHEDULED" | "PROCESSING" | "PUBLISHED" | "FAILED" | "DRAFT"
  >("ALL");
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");
  const [saving, setSaving] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [syncingMetrics, setSyncingMetrics] = useState(false);
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [dispatchNote, setDispatchNote] = useState<string | null>(null);

  const igConnected = integrations.some(
    (i) => i.provider === "INSTAGRAM" && i.status === "CONNECTED"
  );
  const fbConnected = integrations.some(
    (i) => i.provider === "FACEBOOK" && i.status === "CONNECTED"
  );

  const parsedCollaborators = useMemo(
    () =>
      collaboratorsInput
        .split(",")
        .map((c) => c.trim().replace(/^@+/, ""))
        .filter((c) => /^[a-zA-Z0-9._]{1,30}$/.test(c))
        .slice(0, 3),
    [collaboratorsInput]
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
    setCarouselUrls([]);
    setCarouselDraftUrl("");
    setScheduledFor(defaultScheduleSlot(displayTimezone));
    setSaveMode("SCHEDULED");
    setAiHeadlines([]);
    setAiBestTip(null);
    setAiVisualPrompt("");
    setAiCoverTitle("");
    setAiAudioIdea("");
    setAiCta("");
    setAiCreativePlan([]);
    setHashtags([]);
    setHashtagInput("");
    setHashtagPlacement("CAPTION");
    setFirstComment("");
    setShareToFeed(true);
    setCoverUrl("");
    setAudioName("");
    setAudioArtist("");
    setAudioUrl("");
    setAudioId("");
    setAudioVolume(100);
    setVideoVolume(100);
    setAudioStartSec(0);
    setMusicOpen(false);
    setIgAudioOpen(false);
    setIgAudioTracks([]);
    setIgAudioNotice(null);
    setPreviewAudioPlaying(false);
    setLocationName("");
    setLocationId("");
    setAltText("");
    setLinkUrl("");
    setCollaboratorsInput("");
    setCarouselPreviewIdx(0);
  };

  const addHashtagFromInput = () => {
    const tokens = hashtagInput
      .split(/[\s,]+/)
      .map(normalizeTag)
      .filter((t): t is string => Boolean(t));
    if (tokens.length === 0) return;
    setHashtags((prev) => {
      const seen = new Set(prev.map((x) => x.toLowerCase()));
      const next = [...prev];
      for (const t of tokens) {
        if (!seen.has(t.toLowerCase()) && next.length < 30) {
          seen.add(t.toLowerCase());
          next.push(t);
        }
      }
      return next;
    });
    setHashtagInput("");
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify("ok", `Copied ${label}.`);
    } catch {
      onNotify("err", `Could not copy ${label}. Select and copy manually.`);
    }
  };

  const handleGenerateAI = async (
    mode: "ALL" | "HEADLINE" | "CAPTION" | "HASHTAGS" | "SCRIPT"
  ) => {
    const seedTopic = aiTopic.trim() || title.trim() || content.trim().slice(0, 120);
    if (seedTopic.length < 2) {
      onNotify("err", "Type a short post idea/topic in the AI Studio box first.");
      return;
    }
    const platforms: Array<"INSTAGRAM" | "FACEBOOK"> = [];
    if (selectedIG) platforms.push("INSTAGRAM");
    if (selectedFB) platforms.push("FACEBOOK");
    if (platforms.length === 0) platforms.push("INSTAGRAM", "FACEBOOK");

    setAiBusyMode(mode);
    try {
      const res = await fetch("/api/social/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: seedTopic,
          postType,
          platforms,
          tone: aiTone,
          language: aiLanguage,
          mode,
          hashtagCount: aiHashtagCount,
          reelDurationSec: aiReelDuration,
          currentTitle: title.trim() || undefined,
          currentCaption: content.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error ?? "AI generation failed.");
      }

      if (mode === "ALL" || mode === "HEADLINE") {
        if (data.headline) setTitle(data.headline);
        if (Array.isArray(data.headlines)) setAiHeadlines(data.headlines);
      }
      if (mode === "ALL" || mode === "CAPTION") {
        if (data.caption) setContent(data.caption);
      }
      if (mode === "ALL" || mode === "HASHTAGS") {
        if (Array.isArray(data.hashtags)) {
          setHashtags(data.hashtags.slice(0, 30));
        }
      }
      if (mode === "ALL" || mode === "SCRIPT") {
        if (typeof data.visualPrompt === "string") setAiVisualPrompt(data.visualPrompt);
        if (typeof data.coverTitle === "string") setAiCoverTitle(data.coverTitle);
        if (typeof data.audioSuggestion === "string") setAiAudioIdea(data.audioSuggestion);
        if (typeof data.callToAction === "string") setAiCta(data.callToAction);
        if (Array.isArray(data.creativePlan)) {
          setAiCreativePlan(data.creativePlan);
          setAiPlanExpanded(true);
        }
      }
      if (mode === "ALL" && data.firstComment && !firstComment.trim()) {
        setFirstComment(data.firstComment);
      }
      if (data.bestTimeTip) setAiBestTip(data.bestTimeTip);

      if (
        mode === "ALL" &&
        autoGenerateImage &&
        typeof data.visualPrompt === "string" &&
        data.visualPrompt.trim().length >= 4
      ) {
        const hasMediaAlready =
          postType === "REEL"
            ? Boolean(coverUrl.trim())
            : postType === "CAROUSEL"
              ? carouselUrls.length >= 10
              : Boolean(mediaUrl.trim());
        if (!hasMediaAlready) {
          onNotify("ok", "Copy & tags ready — generating matching AI image…");
          await handleGenerateAiImage({
            promptOverride: data.visualPrompt.trim(),
            target: "auto",
          });
        } else {
          onNotify(
            "ok",
            `Generated full ${postType.toLowerCase()} pack (hooks, caption, tags, script & visual prompt)!`
          );
        }
      } else {
        onNotify(
          "ok",
          mode === "ALL"
            ? `Generated full ${postType.toLowerCase()} pack (hooks, caption, tags, script & visual prompt)!`
            : mode === "SCRIPT"
              ? `Updated ${postType === "REEL" ? "Reel script" : postType === "CAROUSEL" ? "carousel slides" : "creative plan"} & visual prompt.`
              : `Updated ${mode.toLowerCase()} with AI.`
        );
      }
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Could not generate copy.");
    } finally {
      setAiBusyMode(null);
    }
  };

  const uploadToBlob = async (file: File): Promise<string> => {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const blob = await upload(safeName, file, {
      access: "public",
      handleUploadUrl: "/api/social/upload",
    });
    return blob.url;
  };

  const handleMediaFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
      const url = await uploadToBlob(file);
      if (postType === "CAROUSEL") {
        setCarouselUrls((prev) => [...prev, url].slice(0, 10));
      } else {
        setMediaUrl(url);
        setMediaType(isVideo ? "VIDEO" : "IMAGE");
      }
      onNotify("ok", `Uploaded ${isVideo ? "video" : "image"} to cloud storage.`);
    } catch (err) {
      onNotify(
        "err",
        err instanceof Error ? err.message : "Upload failed. Paste an HTTPS URL instead."
      );
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleCarouselFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 10 - carouselUrls.length);
    e.target.value = "";
    if (files.length === 0) return;

    setUploadingMedia(true);
    try {
      const uploaded: string[] = [];
      for (const f of files) {
        if (!f.type.startsWith("image/") && !f.type.startsWith("video/")) continue;
        if (f.size > 100 * 1024 * 1024) continue;
        uploaded.push(await uploadToBlob(f));
      }
      if (uploaded.length > 0) {
        setCarouselUrls((prev) => [...prev, ...uploaded].slice(0, 10));
        onNotify("ok", `Added ${uploaded.length} slide${uploaded.length > 1 ? "s" : ""}.`);
      }
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Carousel upload failed.");
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !file.type.startsWith("image/")) {
      onNotify("err", "Cover image must be JPG, PNG, or WebP.");
      return;
    }
    setUploadingCover(true);
    try {
      const url = await uploadToBlob(file);
      setCoverUrl(url);
      onNotify("ok", "Reel cover thumbnail uploaded.");
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Cover upload failed.");
    } finally {
      setUploadingCover(false);
    }
  };

  const handleAudioFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("audio/") && !/\.(mp3|m4a|wav|ogg|aac)$/i.test(file.name)) {
      onNotify("err", "Choose an audio file (MP3, M4A, WAV, OGG, or AAC).");
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      onNotify("err", "Audio file must be 25 MB or smaller.");
      return;
    }
    setUploadingAudio(true);
    try {
      const url = await uploadToBlob(file);
      setAudioUrl(url);
      setAudioId("");
      setMusicOpen(true);
      if (!audioName.trim()) {
        setAudioName(
          file.name
            .replace(/\.[^.]+$/, "")
            .replace(/[_-]+/g, " ")
            .trim()
            .slice(0, 100)
        );
      }
      setPreviewAudioPlaying(false);
      onNotify("ok", "Music track uploaded and attached.");
    } catch (err) {
      onNotify(
        "err",
        err instanceof Error ? err.message : "Audio upload failed. Paste an HTTPS audio URL instead."
      );
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleSearchIgAudio = async (
    queryOverride?: string,
    typeOverride?: "music" | "original_sound"
  ) => {
    const q = (queryOverride ?? igAudioQuery).trim();
    const t = typeOverride ?? igAudioType;
    setIgAudioOpen(true);
    setMusicOpen(true);
    setIgAudioLoading(true);
    setIgAudioNotice(null);
    try {
      const params = new URLSearchParams({ type: t });
      if (q) params.set("q", q);
      const res = await fetch(`/api/social/audio?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      const list = Array.isArray(data.tracks) ? data.tracks : [];
      setIgAudioTracks(list);
      if (data.message) setIgAudioNotice(String(data.message));
    } catch {
      setIgAudioTracks([]);
      setIgAudioNotice("Could not reach Instagram Audio API right now.");
    } finally {
      setIgAudioLoading(false);
    }
  };

  const clearMusic = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
    }
    setPreviewAudioPlaying(false);
    setAudioName("");
    setAudioArtist("");
    setAudioUrl("");
    setAudioId("");
    setAudioVolume(100);
    setVideoVolume(100);
    setAudioStartSec(0);
  };

  const togglePreviewAudio = () => {
    const el = previewAudioRef.current;
    if (!el || !audioUrl.trim()) return;
    if (el.paused) {
      if (audioStartSec > 0 && el.currentTime < audioStartSec) {
        el.currentTime = audioStartSec;
      }
      void el.play().then(() => setPreviewAudioPlaying(true)).catch(() => setPreviewAudioPlaying(false));
    } else {
      el.pause();
      setPreviewAudioPlaying(false);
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
        timeZone: displayTimezone,
        weekday: "short",
        month: "short",
        day: "numeric",
      });
      const existing = groups.get(key) ?? [];
      existing.push(post);
      groups.set(key, existing);
    }
    return Array.from(groups.entries());
  }, [filteredPosts, user?.locale, displayTimezone]);

  const dueCount = useMemo(() => {
    const now = Date.now();
    return posts.filter(
      (p) =>
        p.status === "SCHEDULED" &&
        p.scheduledAt &&
        new Date(p.scheduledAt).getTime() <= now
    ).length;
  }, [posts]);

  const hasActiveQueue = useMemo(
    () =>
      posts.some(
        (p) =>
          p.status === "SCHEDULED" ||
          p.status === "PROCESSING" ||
          p.status === "PUBLISHING"
      ),
    [posts]
  );

  // Auto-refresh every 10s while any post is scheduled or publishing so statuses update live
  useEffect(() => {
    if (!hasActiveQueue) return;
    const id = window.setInterval(() => {
      void onChanged();
    }, 10_000);
    return () => window.clearInterval(id);
  }, [hasActiveQueue, onChanged]);

  const handleGenerateAiImage = async (options?: {
    promptOverride?: string;
    target?: "auto" | "main" | "cover" | "carousel";
  }): Promise<string | null> => {
    const promptToUse = (
      options?.promptOverride ||
      aiVisualPrompt.trim() ||
      title.trim() ||
      aiTopic.trim()
    ).trim();
    if (promptToUse.length < 4) {
      onNotify("err", "Enter a topic or AI visual prompt first to generate an image.");
      return null;
    }

    const chosenTarget =
      options?.target && options.target !== "auto"
        ? options.target
        : postType === "REEL"
          ? "cover"
          : postType === "CAROUSEL"
            ? "carousel"
            : "main";
    const ratio: "1:1" | "4:5" | "9:16" | "16:9" =
      chosenTarget === "cover" || postType === "STORY" ? "9:16" : imageAspectRatio;

    setGeneratingImage(true);
    try {
      const res = await fetch("/api/social/generate-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: promptToUse,
          postType,
          aspectRatio: ratio,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        throw new Error(data.error ?? "AI image generation failed.");
      }

      if (chosenTarget === "cover") {
        setCoverUrl(data.url);
        onNotify("ok", "AI Reel cover thumbnail generated and attached!");
      } else if (chosenTarget === "carousel") {
        setCarouselUrls((prev) => [...prev, data.url].slice(0, 10));
        onNotify("ok", "AI slide image generated and added to Carousel!");
      } else {
        setMediaUrl(data.url);
        setMediaType("IMAGE");
        onNotify("ok", "AI post image generated and attached!");
      }
      return data.url as string;
    } catch (err) {
      onNotify(
        "err",
        err instanceof Error ? err.message : "Could not generate AI image."
      );
      return null;
    } finally {
      setGeneratingImage(false);
    }
  };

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
      onNotify("err", "Enter a headline and caption (or click Generate with AI).");
      return;
    }
    if (saveMode === "SCHEDULED" && !scheduledFor) {
      onNotify("err", "Pick a date and time to schedule this post.");
      return;
    }

    const cleanMedia =
      postType === "CAROUSEL" ? carouselUrls[0] || mediaUrl.trim() : mediaUrl.trim();
    const inferredMediaType: "NONE" | "IMAGE" | "VIDEO" =
      postType === "REEL"
        ? "VIDEO"
        : !cleanMedia
          ? "NONE"
          : mediaType === "VIDEO" ||
              /\.(mp4|mov|m4v|webm)(\?.*)?$/i.test(cleanMedia)
            ? "VIDEO"
            : "IMAGE";

    if (postType === "CAROUSEL") {
      const validSlides = carouselUrls.filter((u) => /^https:\/\//i.test(u));
      if (validSlides.length < 2) {
        onNotify("err", "Carousels require at least 2 uploaded or HTTPS slide URLs.");
        return;
      }
    } else if (postType === "REEL" && !/^https:\/\//i.test(cleanMedia)) {
      onNotify("err", "Upload a Reel video (MP4/MOV) or paste a public HTTPS video URL.");
      return;
    } else if (
      saveMode === "SCHEDULED" &&
      selectedIG &&
      !/^https:\/\//i.test(cleanMedia)
    ) {
      onNotify("err", "Instagram requires an uploaded image/video or HTTPS media URL.");
      return;
    }

    const metaOptions: SocialMetaOptions = {
      hashtags,
      hashtagPlacement,
      ...(firstComment.trim() ? { firstComment: firstComment.trim() } : {}),
      shareToFeed,
      ...(coverUrl.trim() && /^https:\/\//i.test(coverUrl.trim())
        ? { coverUrl: coverUrl.trim() }
        : {}),
      ...(altText.trim() ? { altText: altText.trim() } : {}),
      ...(locationName.trim() ? { locationName: locationName.trim() } : {}),
      ...(locationId.trim() ? { locationId: locationId.trim() } : {}),
      ...(linkUrl.trim() && /^https?:\/\//i.test(linkUrl.trim())
        ? { linkUrl: linkUrl.trim() }
        : {}),
      collaborators: parsedCollaborators,
      ...(audioName.trim() ? { audioName: audioName.trim() } : {}),
      ...(audioArtist.trim() ? { audioArtist: audioArtist.trim() } : {}),
      ...(audioUrl.trim() && /^https:\/\//i.test(audioUrl.trim())
        ? { audioUrl: audioUrl.trim() }
        : {}),
      ...(audioId.trim() && /^\d{1,64}$/.test(audioId.trim())
        ? { audioId: audioId.trim() }
        : {}),
      ...(audioName.trim() || audioUrl.trim() || audioId.trim()
        ? { audioVolume, videoVolume, audioStartSec }
        : {}),
      carouselUrls:
        postType === "CAROUSEL"
          ? carouselUrls.slice(1).filter((u) => /^https:\/\//i.test(u))
          : [],
    };

    setSaving(true);
    try {
      const isoDate =
        saveMode === "SCHEDULED" && scheduledFor
          ? localDatetimeToIso(scheduledFor, displayTimezone)
          : null;
      if (saveMode === "SCHEDULED" && !isoDate) {
        onNotify("err", "Pick a valid date and time to schedule this post.");
        setSaving(false);
        return;
      }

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
            metaOptions,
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
            metaOptions,
            status: saveMode,
            scheduledAt: isoDate,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Unable to save post.");
        onNotify(
          "ok",
          saveMode === "SCHEDULED"
            ? `Scheduled ${postType} across ${platforms.join(" & ")}.`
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

  const handleSyncMetrics = async () => {
    setSyncingMetrics(true);
    try {
      const res = await fetch("/api/social/sync-metrics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Metrics sync failed.");
      const warnings = Array.isArray(data.warnings) ? (data.warnings as string[]) : [];
      if (warnings.length > 0) {
        setDispatchNote(`Synced ${data.synced ?? 0}/${data.totalChecked ?? 0} live posts. ${warnings.join(" ")}`);
      }
      onNotify(
        (data.failed ?? 0) > 0 ? "err" : "ok",
        (data.totalChecked ?? 0) === 0
          ? "No published Meta posts to sync yet."
          : `Synced real metrics for ${data.synced ?? 0} of ${data.totalChecked ?? 0} Meta posts.`
      );
      await onChanged();
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Metrics sync failed.");
    } finally {
      setSyncingMetrics(false);
    }
  };

  const handleMarkPublished = async (postId: string) => {
    const confirmed = window.confirm(
      "This does NOT upload the post to Instagram or Facebook — it only marks it done manually in your dashboard.\n\nUse 'Publish via Meta' to actually upload it. Continue marking manually?"
    );
    if (!confirmed) return;
    setBusyPostId(postId);
    try {
      const res = await fetch(`/api/social/${postId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PUBLISHED" }),
      });
      if (!res.ok) throw new Error("Unable to update status.");
      onNotify("ok", "Marked done manually (not uploaded to Meta).");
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

  const hydrateFromPost = (post: SocialPostItem, isCopy: boolean) => {
    const opts = parseMetaOptions(post.metaOptionsJson);
    const pType: SocialPostType = ["REEL", "CAROUSEL", "STORY"].includes(
      String(post.postType)
    )
      ? (post.postType as SocialPostType)
      : "POST";
    setEditingId(isCopy ? null : post.id);
    setPostType(pType);
    setMediaType(
      post.mediaType === "VIDEO" || post.mediaType === "IMAGE"
        ? post.mediaType
        : pType === "REEL"
          ? "VIDEO"
          : post.mediaUrl
            ? "IMAGE"
            : "NONE"
    );
    setSelectedIG(isCopy ? true : post.platform === "INSTAGRAM");
    setSelectedFB(isCopy ? true : post.platform === "FACEBOOK");
    setPreviewPlatform(post.platform === "FACEBOOK" ? "FACEBOOK" : "INSTAGRAM");
    setTitle(isCopy ? `${post.title} (Copy)`.slice(0, 140) : post.title);
    setContent(post.content);
    setMediaUrl(post.mediaUrl || "");
    const slides = [
      ...(post.mediaUrl ? [post.mediaUrl] : []),
      ...(opts.carouselUrls ?? []),
    ];
    setCarouselUrls(pType === "CAROUSEL" ? slides : []);
    setHashtags(opts.hashtags ?? []);
    setHashtagPlacement(opts.hashtagPlacement ?? "CAPTION");
    setFirstComment(opts.firstComment ?? "");
    setShareToFeed(opts.shareToFeed !== false);
    setCoverUrl(opts.coverUrl ?? "");
    setAudioName(opts.audioName ?? "");
    setAudioArtist(opts.audioArtist ?? "");
    setAudioUrl(opts.audioUrl ?? "");
    setAudioId(opts.audioId ?? "");
    setAudioVolume(typeof opts.audioVolume === "number" ? opts.audioVolume : 100);
    setVideoVolume(typeof opts.videoVolume === "number" ? opts.videoVolume : 100);
    setAudioStartSec(typeof opts.audioStartSec === "number" ? opts.audioStartSec : 0);
    setMusicOpen(Boolean(opts.audioName || opts.audioUrl || opts.audioId));
    setPreviewAudioPlaying(false);
    setLocationName(opts.locationName ?? "");
    setLocationId(opts.locationId ?? "");
    setAltText(opts.altText ?? "");
    setLinkUrl(opts.linkUrl ?? "");
    setCollaboratorsInput((opts.collaborators ?? []).join(", "));
    setScheduledFor(
      isCopy
        ? defaultScheduleSlot(displayTimezone)
        : toLocalDatetimeInput(post.scheduledAt, displayTimezone) ||
            defaultScheduleSlot(displayTimezone)
    );
    setSaveMode(isCopy ? "SCHEDULED" : post.status === "DRAFT" ? "DRAFT" : "SCHEDULED");
    if (!isCopy) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      onNotify("ok", "Loaded copy into composer — adjust schedule and save.");
    }
  };

  const activePreviewUrl =
    postType === "CAROUSEL"
      ? carouselUrls[carouselPreviewIdx] || carouselUrls[0] || ""
      : mediaUrl.trim();
  const validPreviewMedia = /^https?:\/\//i.test(activePreviewUrl);
  const previewIsVideo =
    postType === "REEL" ||
    (postType !== "CAROUSEL" && mediaType === "VIDEO") ||
    /\.(mp4|mov|m4v|webm)(\?.*)?$/i.test(activePreviewUrl);
  const captionCharLimit = selectedIG ? 2200 : 5000;
  const captionHashtagLine =
    hashtagPlacement === "CAPTION" && hashtags.length > 0 ? hashtags.join(" ") : "";

  return (
    <div className="space-y-5">
      {/* Platform Connection Status Strip */}
      <div className="jelly-surface flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-white bg-[#FAF7FF] px-3 py-1.5 text-xs">
            <InstagramBrandBadge size="xs" />
            <span className="font-bold text-slate-800">Instagram</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                igConnected
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {igConnected ? "Connected" : "Connect needed"}
            </span>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-white bg-[#FAF7FF] px-3 py-1.5 text-xs">
            <FacebookBrandBadge size="xs" />
            <span className="font-bold text-slate-800">Facebook</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                fbConnected
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {fbConnected ? "Connected" : "Connect needed"}
            </span>
          </div>
          <span className="text-[11px] text-slate-500">
            Auto-publishes every 10s when due ·{" "}
            <strong className="font-semibold text-slate-700">
              {displayTimezone}
            </strong>
          </span>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Link
            href="/integrations"
            className="jelly-pill flex-1 rounded-full px-4 py-2 text-center text-xs font-extrabold text-violet-800 sm:flex-none"
          >
            Manage Accounts
          </Link>
          <button
            type="button"
            disabled={syncingMetrics}
            onClick={() => void handleSyncMetrics()}
            className="jelly-pill inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold text-violet-800 disabled:opacity-50 sm:flex-none"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingMetrics ? "animate-spin" : ""}`} />
            <span>{syncingMetrics ? "Syncing…" : "Sync Metrics"}</span>
          </button>
          <button
            type="button"
            disabled={dispatching}
            onClick={() => void handleDispatchDue()}
            className="jelly-pill-active inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold disabled:opacity-50 sm:flex-none"
          >
            {dispatching ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            <span>Run Due Queue{dueCount > 0 ? ` (${dueCount})` : ""}</span>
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
            className="cursor-pointer text-amber-700 hover:text-amber-950"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Composer + Live Social Preview */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="jelly-surface space-y-4 p-3.5 sm:p-6 xl:col-span-7"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="jelly-text-display text-[22px] text-[#240B52]">
                {editingId ? "Edit Scheduled Item" : "AI Social Post & Reel Composer"}
              </h3>
              <p className="text-xs font-semibold text-[#4C2C82]">
                Generate headlines, captions &amp; popular hashtags with AI — publish across IG &amp; FB.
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

          {/* 4 Post Format Tabs: Feed Post | Reel | Carousel | Story */}
          <div className="jelly-segmented grid grid-cols-2 gap-1.5 p-1 sm:grid-cols-4">
            {FORMAT_TABS.map((fmt) => {
              const Icon = fmt.icon;
              const active = postType === fmt.id;
              return (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => {
                    setPostType(fmt.id);
                    if (fmt.id === "REEL") setMediaType("VIDEO");
                    else if (fmt.id === "POST" && mediaType === "VIDEO" && !mediaUrl)
                      setMediaType("NONE");
                  }}
                  className={`inline-flex min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-[18px] px-2.5 py-2 text-[11px] font-extrabold transition sm:rounded-full sm:text-[11.5px] ${
                    active
                      ? "jelly-pill-active"
                      : "text-violet-800/75 hover:text-[#180C3D]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="whitespace-normal text-center leading-tight sm:truncate">
                    {fmt.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Channel toggles */}
          <div className="grid grid-cols-1 gap-2.5 min-[440px]:grid-cols-2 sm:gap-3">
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
                    {postType === "REEL"
                      ? "Reels · audio & cover"
                      : postType === "CAROUSEL"
                        ? "Up to 10 slides"
                        : postType === "STORY"
                          ? "24h vertical story"
                          : "Photo, video & alt text"}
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
                    {postType === "REEL"
                      ? "Page Reel (9:16)"
                      : postType === "CAROUSEL"
                        ? "Multi-photo post"
                        : postType === "STORY"
                          ? "Page Story (24h)"
                          : "Text, photo, video or link"}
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

          {/* AI Headline, Caption & Popular Hashtags Studio */}
          <div className="jelly-card-rose space-y-3 rounded-[26px] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 to-violet-600 text-white shadow-sm">
                  <WandSparkles className="h-3.5 w-3.5" />
                </span>
                <div>
                  <p className="font-display text-xs tracking-wide text-[#4C1D95]">
                    AI Content &amp; Hashtag Studio
                  </p>
                  <p className="text-[10.5px] font-medium text-[#7B2E66]">
                    Creates viral hooks, captions, popular tags, Reel scripts &amp; AI visual prompts
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {postType === "REEL" && (
                  <select
                    aria-label="Reel duration"
                    value={aiReelDuration}
                    onChange={(e) => setAiReelDuration(Number(e.target.value))}
                    className="jelly-input cursor-pointer rounded-full px-2.5 py-1 text-[11px]"
                  >
                    <option value={15}>15s Reel</option>
                    <option value={30}>30s Reel</option>
                    <option value={60}>60s Reel</option>
                  </select>
                )}
                <select
                  aria-label="Hashtag count"
                  value={aiHashtagCount}
                  onChange={(e) => setAiHashtagCount(Number(e.target.value))}
                  className="jelly-input cursor-pointer rounded-full px-3 py-1 text-[11px]"
                >
                  <option value={8}>8 tags</option>
                  <option value={12}>12 tags</option>
                  <option value={18}>18 tags</option>
                  <option value={25}>25 tags</option>
                </select>
              </div>
            </div>

            <input
              type="text"
              value={aiTopic}
              onChange={(e) => setAiTopic(e.target.value)}
              placeholder="Describe your post idea (e.g. Weekend 25% off launch, or live workshop Sunday at 7 PM)..."
              className="jelly-input w-full rounded-full px-4 py-2.5 text-xs placeholder:text-slate-400"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {AI_TONES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setAiTone(t.id)}
                    className={`cursor-pointer rounded-full px-2.5 py-1 text-[10.5px] font-extrabold transition ${
                      aiTone === t.id
                        ? "jelly-pill-active"
                        : "jelly-pill text-[#4C1D95]"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto">
                <select
                  aria-label="AI language"
                  value={aiLanguage}
                  onChange={(e) =>
                    setAiLanguage(e.target.value as (typeof AI_LANGUAGES)[number]["id"])
                  }
                  className="jelly-input cursor-pointer rounded-full px-3 py-1.5 text-[11px]"
                >
                  {AI_LANGUAGES.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={aiBusyMode !== null}
                  onClick={() => void handleGenerateAI("SCRIPT")}
                  className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-extrabold text-[#6D28D9] disabled:opacity-60"
                >
                  {aiBusyMode === "SCRIPT" ? (
                    <RefreshCw className="h-3 w-3 animate-spin" />
                  ) : (
                    <Film className="h-3 w-3" />
                  )}
                  {postType === "REEL"
                    ? "Reel Script"
                    : postType === "CAROUSEL"
                      ? "Slide Plan"
                      : "Visual Prompt"}
                </button>
                <button
                  type="button"
                  disabled={aiBusyMode !== null}
                  onClick={() => void handleGenerateAI("ALL")}
                  className="jelly-btn-violet inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-[11px] font-extrabold disabled:opacity-60"
                >
                  {aiBusyMode === "ALL" ? (
                    <RefreshCw className="h-3 w-3 animate-spin" />
                  ) : (
                    <Sparkles className="h-3 w-3" />
                  )}
                  Generate All
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-bold text-[#4C1D95]">
                <input
                  type="checkbox"
                  checked={autoGenerateImage}
                  onChange={(e) => setAutoGenerateImage(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#7C3AED]"
                />
                Also auto-generate AI {postType === "REEL" ? "cover thumbnail" : "image"} when clicking Generate All
              </label>
              <select
                aria-label="AI image aspect ratio"
                value={imageAspectRatio}
                onChange={(e) =>
                  setImageAspectRatio(e.target.value as "4:5" | "1:1" | "9:16" | "16:9")
                }
                className="jelly-input cursor-pointer rounded-full px-2.5 py-1 text-[10.5px]"
              >
                <option value="4:5">4:5 IG Feed</option>
                <option value="1:1">1:1 Square</option>
                <option value="9:16">9:16 Vertical</option>
                <option value="16:9">16:9 Wide</option>
              </select>
            </div>

            {aiBestTip && (
              <p className="rounded-xl bg-white/75 px-3 py-1.5 text-[11px] font-medium text-[#4C1D95]">
                <strong className="font-bold">AI tip:</strong> {aiBestTip}
              </p>
            )}

            {(aiCreativePlan.length > 0 || aiVisualPrompt || aiCoverTitle || aiAudioIdea) && (
              <div className="space-y-2.5 rounded-[20px] border border-white/90 bg-white/80 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setAiPlanExpanded((v) => !v)}
                    className="font-display inline-flex cursor-pointer items-center gap-1.5 text-[11.5px] text-[#4C1D95]"
                  >
                    <Film className="h-3.5 w-3.5 text-fuchsia-600" />
                    {postType === "REEL"
                      ? `AI Reel Script (${aiReelDuration}s) & Prompt`
                      : postType === "CAROUSEL"
                        ? "AI Carousel Slide Plan & Design Prompt"
                        : postType === "STORY"
                          ? "AI Story Frames & Visual Prompt"
                          : "AI Visual Direction & Prompt"}
                    {aiPlanExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={aiBusyMode !== null}
                    onClick={() => void handleGenerateAI("SCRIPT")}
                    className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold text-[#7C3AED] disabled:opacity-50"
                  >
                    {aiBusyMode === "SCRIPT" ? (
                      <RefreshCw className="h-2.5 w-2.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-2.5 w-2.5" />
                    )}
                    Refresh Plan
                  </button>
                </div>

                {aiPlanExpanded && (
                  <div className="space-y-2.5 pt-1">
                    {(aiCoverTitle || aiAudioIdea || aiCta) && (
                      <div className="flex flex-wrap gap-1.5 text-[10.5px]">
                        {aiCoverTitle && (
                          <span className="rounded-full bg-fuchsia-50 px-2.5 py-1 font-semibold text-[#86198F]">
                            Cover: {aiCoverTitle}
                          </span>
                        )}
                        {aiAudioIdea && (
                          <button
                            type="button"
                            onClick={() => {
                              setAudioName(aiAudioIdea.slice(0, 100));
                              onNotify("ok", "Applied AI audio idea to IG Audio Name.");
                            }}
                            title="Click to use as IG Audio Name"
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-violet-100/80 px-2.5 py-1 font-semibold text-[#5B21B6] hover:bg-violet-200/70"
                          >
                            <Music2 className="h-2.5 w-2.5" />
                            Use audio: {aiAudioIdea}
                          </button>
                        )}
                        {aiCta && (
                          <button
                            type="button"
                            onClick={() => {
                              setContent((prev) =>
                                prev.includes(aiCta) ? prev : `${prev.trim()}\n\n${aiCta}`.trim()
                              );
                              onNotify("ok", "Added CTA to caption.");
                            }}
                            className="cursor-pointer rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            + CTA: {aiCta}
                          </button>
                        )}
                      </div>
                    )}

                    {aiCreativePlan.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10.5px] font-bold uppercase tracking-wide text-violet-700">
                            {postType === "REEL"
                              ? "Shot-by-Shot Script"
                              : postType === "CAROUSEL"
                                ? "Slide Outline"
                                : postType === "STORY"
                                  ? "Frame Sequence"
                                  : "Layout Breakdown"}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void copyText(
                                aiCreativePlan
                                  .map(
                                    (s) =>
                                      `${s.label}\nVisual: ${s.visual}\nText/VO: ${s.textOrVoice}`
                                  )
                                  .join("\n\n"),
                                "script"
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-bold text-[#7C3AED] hover:underline"
                          >
                            <Copy className="h-2.5 w-2.5" />
                            Copy Script
                          </button>
                        </div>
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {aiCreativePlan.map((step, i) => (
                            <div
                              key={`${step.label}-${i}`}
                              className="rounded-xl border border-violet-100 bg-[#FAF7FF] p-2.5 text-[11px] leading-snug"
                            >
                              <p className="font-extrabold text-[#4C1D95]">{step.label}</p>
                              <p className="mt-0.5 text-slate-600">
                                <span className="font-semibold text-slate-800">Visual:</span>{" "}
                                {step.visual}
                              </p>
                              <p className="mt-0.5 text-slate-700">
                                <span className="font-semibold text-[#9D174D]">
                                  {postType === "REEL" ? "VO / Text:" : "Text:"}
                                </span>{" "}
                                {step.textOrVoice}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {aiVisualPrompt && (
                      <div className="rounded-xl border border-pink-200/80 bg-[#FFF7FC] p-2.5 text-[11px]">
                        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[#9D174D]">
                            {postType === "REEL"
                              ? "AI Visual Prompt (Cover / Video)"
                              : "AI Image / Design Prompt"}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={generatingImage}
                              onClick={() =>
                                void handleGenerateAiImage({
                                  promptOverride: aiVisualPrompt,
                                  target:
                                    postType === "REEL"
                                      ? "cover"
                                      : postType === "CAROUSEL"
                                        ? "carousel"
                                        : "main",
                                })
                              }
                              className="jelly-btn-violet inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-extrabold disabled:opacity-60"
                            >
                              {generatingImage ? (
                                <RefreshCw className="h-2.5 w-2.5 animate-spin" />
                              ) : (
                                <Sparkles className="h-2.5 w-2.5" />
                              )}
                              {generatingImage
                                ? "Generating…"
                                : postType === "REEL"
                                  ? "Generate Cover Image"
                                  : postType === "CAROUSEL"
                                    ? "Generate Slide Image"
                                    : "Generate AI Image"}
                            </button>
                            <button
                              type="button"
                              onClick={() => void copyText(aiVisualPrompt, "visual prompt")}
                              className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-bold text-[#9D174D] hover:underline"
                            >
                              <Copy className="h-2.5 w-2.5" />
                              Copy Prompt
                            </button>
                          </div>
                        </div>
                        <p className="leading-relaxed text-slate-700">{aiVisualPrompt}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {/* Headline + Inline AI button + 3 AI variants */}
            <div className="sm:col-span-2">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="font-display text-xs tracking-wide text-[#4C1D95]">
                  Headline / Hook
                </span>
                <button
                  type="button"
                  disabled={aiBusyMode !== null}
                  onClick={() => void handleGenerateAI("HEADLINE")}
                  className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold text-[#7C3AED] disabled:opacity-50"
                >
                  {aiBusyMode === "HEADLINE" ? (
                    <RefreshCw className="h-2.5 w-2.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-2.5 w-2.5" />
                  )}
                  AI Headline
                </button>
              </div>
              <input
                type="text"
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Weekend Launch Offer — 25% Off"
                className="jelly-input w-full rounded-full px-4 py-3 text-sm placeholder:text-slate-400"
                required
              />
              {aiHeadlines.length > 1 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {aiHeadlines.map((alt, i) => (
                    <button
                      key={`${alt}-${i}`}
                      type="button"
                      onClick={() => setTitle(alt)}
                      className={`cursor-pointer rounded-full px-3 py-1 text-left text-[10.5px] font-semibold transition ${
                        title === alt
                          ? "jelly-pill-active"
                          : "border border-pink-200 bg-white/85 text-[#4C1D95] hover:bg-white"
                      }`}
                    >
                      {alt}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Caption + Inline AI button */}
            <div className="sm:col-span-2">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="font-display text-xs tracking-wide text-[#4C1D95]">
                  Caption
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={aiBusyMode !== null}
                    onClick={() => void handleGenerateAI("CAPTION")}
                    className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold text-[#7C3AED] disabled:opacity-50"
                  >
                    {aiBusyMode === "CAPTION" ? (
                      <RefreshCw className="h-2.5 w-2.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-2.5 w-2.5" />
                    )}
                    AI Caption
                  </button>
                  <span className="text-[11px] font-semibold text-violet-500 tabular-nums">
                    {content.length} / {captionCharLimit}
                  </span>
                </div>
              </div>
              <textarea
                rows={4}
                maxLength={5000}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write a clear hook, value, and call-to-action..."
                className="jelly-input w-full resize-none rounded-[24px] px-4 py-3 text-sm leading-relaxed placeholder:text-slate-400"
                required
              />
            </div>

            {/* Popular Hashtags Manager */}
            <div className="jelly-card-violet space-y-2.5 rounded-[24px] p-3.5 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display flex items-center gap-1.5 text-xs tracking-wide text-[#4C1D95]">
                  <Hash className="h-3.5 w-3.5 text-fuchsia-600" />
                  Hashtags ({hashtags.length}/30)
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={aiBusyMode !== null}
                    onClick={() => void handleGenerateAI("HASHTAGS")}
                    className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-extrabold text-[#7C3AED] disabled:opacity-50"
                  >
                    {aiBusyMode === "HASHTAGS" ? (
                      <RefreshCw className="h-2.5 w-2.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-2.5 w-2.5" />
                    )}
                    AI Popular Tags
                  </button>
                  <div className="jelly-segmented inline-flex gap-0.5 p-0.5 text-[10px] font-extrabold">
                    <button
                      type="button"
                      onClick={() => setHashtagPlacement("CAPTION")}
                      className={`cursor-pointer rounded-full px-2.5 py-1 ${
                        hashtagPlacement === "CAPTION"
                          ? "jelly-pill-active"
                          : "text-violet-800/75"
                      }`}
                    >
                      In Caption
                    </button>
                    <button
                      type="button"
                      onClick={() => setHashtagPlacement("FIRST_COMMENT")}
                      className={`cursor-pointer rounded-full px-2.5 py-1 ${
                        hashtagPlacement === "FIRST_COMMENT"
                          ? "jelly-pill-active"
                          : "text-violet-800/75"
                      }`}
                    >
                      First Comment
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={hashtagInput}
                  onChange={(e) => setHashtagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      addHashtagFromInput();
                    }
                  }}
                  placeholder="Add hashtag (e.g. #reelsinstagram #smallbusiness) and press Enter"
                  className="jelly-input flex-1 rounded-full px-3.5 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={addHashtagFromInput}
                  className="jelly-pill cursor-pointer rounded-full px-3.5 py-2 text-xs font-extrabold text-[#4C1D95]"
                >
                  + Add
                </button>
              </div>

              {hashtags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {hashtags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-full border border-pink-200/80 bg-white px-2.5 py-1 text-[11px] font-bold text-[#6D28D9]"
                    >
                      {tag}
                      <button
                        type="button"
                        aria-label={`Remove ${tag}`}
                        onClick={() =>
                          setHashtags((prev) => prev.filter((t) => t !== tag))
                        }
                        className="cursor-pointer text-slate-400 hover:text-rose-600"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={() => setHashtags([])}
                    className="cursor-pointer px-2 text-[10.5px] font-semibold text-rose-600 hover:underline"
                  >
                    Clear all
                  </button>
                </div>
              )}
            </div>

            {/* Media section: Single Media OR Carousel Slides */}
            {postType === "CAROUSEL" ? (
              <div className="space-y-2.5 sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display flex items-center gap-1.5 text-xs tracking-wide text-[#4C1D95]">
                    <Layers className="h-3.5 w-3.5 text-fuchsia-600" />
                    Carousel Slides ({carouselUrls.length}/10 — min 2)
                  </span>
                  <input
                    ref={carouselInputRef}
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
                    onChange={(e) => void handleCarouselFiles(e)}
                    className="hidden"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={generatingImage || carouselUrls.length >= 10}
                      onClick={() => void handleGenerateAiImage({ target: "carousel" })}
                      className="jelly-btn-violet inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-extrabold disabled:opacity-50"
                    >
                      {generatingImage ? (
                        <RefreshCw className="h-3 w-3 animate-spin" />
                      ) : (
                        <Sparkles className="h-3 w-3" />
                      )}
                      AI Slide
                    </button>
                    <button
                      type="button"
                      disabled={uploadingMedia || carouselUrls.length >= 10}
                      onClick={() => carouselInputRef.current?.click()}
                      className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-extrabold text-[#4C1D95] disabled:opacity-50"
                    >
                      {uploadingMedia ? (
                        <RefreshCw className="h-3 w-3 animate-spin" />
                      ) : (
                        <Upload className="h-3 w-3" />
                      )}
                      {uploadingMedia ? "Uploading…" : "Upload Slides"}
                    </button>
                  </div>
                </div>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={carouselDraftUrl}
                    onChange={(e) => setCarouselDraftUrl(e.target.value)}
                    placeholder="Or paste HTTPS slide URL and click Add Slide"
                    className="jelly-input flex-1 rounded-full px-3.5 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = carouselDraftUrl.trim();
                      if (!/^https:\/\//i.test(val)) {
                        onNotify("err", "Slide URL must start with https://");
                        return;
                      }
                      setCarouselUrls((prev) => [...prev, val].slice(0, 10));
                      setCarouselDraftUrl("");
                    }}
                    className="jelly-pill cursor-pointer rounded-full px-3.5 py-2 text-xs font-extrabold text-[#4C1D95]"
                  >
                    + Add Slide
                  </button>
                </div>
                {carouselUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {carouselUrls.map((u, i) => (
                      <div
                        key={`${u}-${i}`}
                        className="relative h-16 w-16 overflow-hidden rounded-2xl border-2 border-white shadow-sm"
                      >
                        {/\.(mp4|mov|m4v|webm)(\?.*)?$/i.test(u) ? (
                          <video src={u} className="h-full w-full object-cover" muted />
                        ) : (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={u} alt={`Slide ${i + 1}`} className="h-full w-full object-cover" />
                        )}
                        <button
                          type="button"
                          aria-label={`Remove slide ${i + 1}`}
                          onClick={() => {
                            setCarouselUrls((prev) => prev.filter((_, idx) => idx !== i));
                            setCarouselPreviewIdx(0);
                          }}
                          className="absolute top-0.5 right-0.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-rose-600 text-white"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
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
                      : postType === "STORY"
                        ? "Story Image or Video (9:16 HTTPS)"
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
                  <div className="flex items-center gap-1.5">
                    {postType !== "REEL" && (
                      <button
                        type="button"
                        disabled={generatingImage}
                        onClick={() => void handleGenerateAiImage({ target: "main" })}
                        className="jelly-btn-violet inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-extrabold disabled:opacity-50"
                      >
                        {generatingImage ? (
                          <RefreshCw className="h-3 w-3 animate-spin" />
                        ) : (
                          <Sparkles className="h-3 w-3" />
                        )}
                        {generatingImage ? "Generating…" : "AI Image"}
                      </button>
                    )}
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
                </div>
                <input
                  type="url"
                  value={mediaUrl}
                  onChange={(e) => {
                    const val = e.target.value;
                    setMediaUrl(val);
                    if (postType === "REEL") setMediaType("VIDEO");
                    else if (!val.trim()) setMediaType("NONE");
                    else if (/\.(mp4|mov|m4v|webm)(\?.*)?$/i.test(val))
                      setMediaType("VIDEO");
                    else setMediaType("IMAGE");
                  }}
                  placeholder={
                    postType === "REEL"
                      ? "https://...public-reel.mp4 (or click Upload Reel Video)"
                      : "https://your-cdn.com/post-creative.jpg (or click Upload)"
                  }
                  className="jelly-input w-full rounded-full px-4 py-3 text-sm placeholder:text-slate-400"
                />
              </div>
            )}

            {/* Reel-specific options */}
            {postType === "REEL" && (
              <div className="jelly-card-violet grid grid-cols-1 gap-3 rounded-[24px] p-3.5 sm:col-span-2">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-[11px] text-[#4C1D95]">
                      Reel Cover Thumbnail
                    </span>
                    <input
                      ref={coverInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => void handleCoverUpload(e)}
                      className="hidden"
                    />
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={generatingImage}
                        onClick={() => void handleGenerateAiImage({ target: "cover" })}
                        className="jelly-btn-violet cursor-pointer rounded-full px-2.5 py-0.5 text-[10px] font-extrabold disabled:opacity-50"
                      >
                        {generatingImage ? "…" : "AI Cover"}
                      </button>
                      <button
                        type="button"
                        disabled={uploadingCover}
                        onClick={() => coverInputRef.current?.click()}
                        className="jelly-pill cursor-pointer rounded-full px-2.5 py-0.5 text-[10px] font-bold text-[#4C1D95]"
                      >
                        {uploadingCover ? "Uploading…" : "Upload"}
                      </button>
                    </div>
                  </div>
                  <input
                    type="url"
                    value={coverUrl}
                    onChange={(e) => setCoverUrl(e.target.value)}
                    placeholder="https://...cover.jpg (optional)"
                    className="jelly-input w-full rounded-full px-3 py-2 text-xs"
                  />
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-[#3B2168]">
                  <input
                    type="checkbox"
                    checked={shareToFeed}
                    onChange={(e) => setShareToFeed(e.target.checked)}
                    className="h-4 w-4 accent-[#7C3AED]"
                  />
                  Also share Reel to main Instagram Profile Feed grid
                </label>
              </div>
            )}

            {/* Music & Audio Studio (Feed Post, Reel, Carousel & Story) */}
            <div className="jelly-card-violet space-y-3 rounded-[24px] p-3.5 sm:col-span-2">
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/x-m4a,audio/aac,.mp3,.m4a,.wav,.ogg,.aac"
                onChange={(e) => void handleAudioFileChange(e)}
                className="hidden"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setMusicOpen((v) => !v)}
                  className="inline-flex cursor-pointer items-center gap-2 text-left"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-tr from-fuchsia-500 to-violet-600 text-white shadow-xs">
                    <Music2 className="h-3.5 w-3.5" />
                  </span>
                  <span>
                    <span className="font-display block text-xs tracking-wide text-[#4C1D95]">
                      Music &amp; Audio ({postType === "REEL" ? "Reel" : postType === "STORY" ? "Story" : postType === "CAROUSEL" ? "Carousel" : "Post"})
                    </span>
                    <span className="block text-[10.5px] font-medium text-violet-700/80">
                      {audioName.trim() || audioUrl.trim()
                        ? `Attached: ${audioName.trim() || "Audio track"}${audioArtist.trim() ? ` · ${audioArtist.trim()}` : ""}${audioId ? " (IG Audio)" : ""}`
                        : "Optional — upload MP3/WAV, search IG audio, or name a track"}
                    </span>
                  </span>
                </button>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={uploadingAudio}
                    onClick={() => audioInputRef.current?.click()}
                    className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[10.5px] font-extrabold text-[#4C1D95] disabled:opacity-50"
                  >
                    {uploadingAudio ? (
                      <RefreshCw className="h-3 w-3 animate-spin" />
                    ) : (
                      <Upload className="h-3 w-3" />
                    )}
                    {uploadingAudio ? "Uploading…" : "Upload Music"}
                  </button>
                  <button
                    type="button"
                    disabled={igAudioLoading}
                    onClick={() => void handleSearchIgAudio()}
                    className="jelly-btn-violet inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[10.5px] font-extrabold disabled:opacity-50"
                  >
                    {igAudioLoading ? (
                      <RefreshCw className="h-3 w-3 animate-spin" />
                    ) : (
                      <Search className="h-3 w-3" />
                    )}
                    IG Music
                  </button>
                  {(audioName.trim() || audioUrl.trim() || audioId.trim()) && (
                    <button
                      type="button"
                      onClick={clearMusic}
                      title="Remove music"
                      className="inline-flex cursor-pointer items-center rounded-full bg-rose-50 px-2.5 py-1 text-[10.5px] font-bold text-rose-600 hover:bg-rose-100"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Toggle music options"
                    onClick={() => setMusicOpen((v) => !v)}
                    className="cursor-pointer rounded-full p-1 text-violet-700 hover:bg-white/60"
                  >
                    {musicOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {musicOpen && (
                <div className="space-y-3 border-t border-violet-200/60 pt-3">
                  {aiAudioIdea && !audioName.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setAudioName(aiAudioIdea.slice(0, 100));
                        onNotify("ok", "Applied AI music suggestion.");
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white px-3 py-1 text-[10.5px] font-bold text-[#6D28D9] ring-1 ring-violet-200 hover:bg-violet-50"
                    >
                      <Sparkles className="h-3 w-3 text-fuchsia-600" />
                      Use AI idea: {aiAudioIdea}
                    </button>
                  )}

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <label className="block space-y-1">
                      <span className="text-[10.5px] font-bold text-[#4C1D95]">
                        Track / Original Audio Name
                      </span>
                      <input
                        type="text"
                        maxLength={100}
                        value={audioName}
                        onChange={(e) => setAudioName(e.target.value)}
                        placeholder="e.g. Upbeat Launch Beat"
                        className="jelly-input w-full rounded-full px-3.5 py-2 text-xs"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[10.5px] font-bold text-[#4C1D95]">
                        Artist / Brand Sound (optional)
                      </span>
                      <input
                        type="text"
                        maxLength={100}
                        value={audioArtist}
                        onChange={(e) => setAudioArtist(e.target.value)}
                        placeholder="e.g. Original Audio"
                        className="jelly-input w-full rounded-full px-3.5 py-2 text-xs"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-[10.5px] font-bold text-[#4C1D95]">
                      Music Audio URL (HTTPS MP3/M4A/WAV or uploaded above)
                    </span>
                    <input
                      type="url"
                      value={audioUrl}
                      onChange={(e) => {
                        setAudioUrl(e.target.value);
                        setAudioId("");
                        setPreviewAudioPlaying(false);
                      }}
                      placeholder="https://...track.mp3 (or click Upload Music)"
                      className="jelly-input w-full rounded-full px-3.5 py-2 text-xs"
                    />
                  </label>

                  {audioUrl.trim() && /^https:\/\//i.test(audioUrl.trim()) && (
                    <div className="rounded-2xl bg-white/85 p-2.5 ring-1 ring-violet-100">
                      <audio controls src={audioUrl.trim()} className="h-8 w-full" />
                    </div>
                  )}

                  {(audioName.trim() || audioUrl.trim() || audioId.trim()) && (
                    <div className="grid grid-cols-1 gap-3 rounded-2xl bg-white/75 p-3 ring-1 ring-violet-100 sm:grid-cols-3">
                      <label className="block space-y-1 text-[10.5px] font-bold text-[#4C1D95]">
                        <span className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1">
                            <Volume2 className="h-3 w-3 text-fuchsia-600" />
                            Music Vol
                          </span>
                          <span className="tabular-nums">{audioVolume}%</span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={audioVolume}
                          onChange={(e) => setAudioVolume(Number(e.target.value))}
                          className="w-full accent-[#7C3AED]"
                        />
                      </label>
                      <label className="block space-y-1 text-[10.5px] font-bold text-[#4C1D95]">
                        <span className="flex items-center justify-between">
                          <span>Original Vol</span>
                          <span className="tabular-nums">{videoVolume}%</span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={videoVolume}
                          onChange={(e) => setVideoVolume(Number(e.target.value))}
                          className="w-full accent-[#7C3AED]"
                        />
                      </label>
                      <label className="block space-y-1 text-[10.5px] font-bold text-[#4C1D95]">
                        <span>Start at (sec)</span>
                        <input
                          type="number"
                          min={0}
                          max={600}
                          value={audioStartSec}
                          onChange={(e) =>
                            setAudioStartSec(Math.max(0, Math.min(600, Number(e.target.value) || 0)))
                          }
                          className="jelly-input w-full rounded-full px-3 py-1 text-xs tabular-nums"
                        />
                      </label>
                    </div>
                  )}

                  {igAudioOpen && (
                    <div className="space-y-2.5 rounded-2xl bg-white/90 p-3 ring-1 ring-violet-200/70">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={igAudioQuery}
                          onChange={(e) => setIgAudioQuery(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleSearchIgAudio();
                            }
                          }}
                          placeholder="Search Instagram music or artist..."
                          className="jelly-input flex-1 rounded-full px-3 py-1.5 text-xs"
                        />
                        <select
                          value={igAudioType}
                          onChange={(e) =>
                            setIgAudioType(
                              e.target.value === "original_sound" ? "original_sound" : "music"
                            )
                          }
                          className="jelly-input rounded-full px-3 py-1.5 text-xs font-semibold"
                        >
                          <option value="music">Music</option>
                          <option value="original_sound">Original Sound</option>
                        </select>
                        <button
                          type="button"
                          disabled={igAudioLoading}
                          onClick={() => void handleSearchIgAudio()}
                          className="jelly-btn-violet cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-extrabold disabled:opacity-50"
                        >
                          {igAudioLoading ? "Searching…" : "Search"}
                        </button>
                      </div>

                      {igAudioNotice && (
                        <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
                          {igAudioNotice}
                        </p>
                      )}

                      {igAudioTracks.length > 0 && (
                        <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                          {igAudioTracks.map((track) => (
                            <div
                              key={track.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-100 bg-violet-50/40 px-3 py-2 text-xs"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-bold text-slate-900">{track.title}</p>
                                <p className="truncate text-[10.5px] text-slate-500">
                                  {track.artist}
                                  {track.durationSec ? ` · ${track.durationSec}s` : ""}
                                </p>
                              </div>
                              {track.previewUrl && (
                                <audio controls src={track.previewUrl} className="h-7 w-32 sm:w-40" />
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setAudioId(track.id);
                                  setAudioName(track.title);
                                  setAudioArtist(track.artist);
                                  if (track.previewUrl) setAudioUrl(track.previewUrl);
                                  setIgAudioOpen(false);
                                  onNotify("ok", `Attached IG track: ${track.title}`);
                                }}
                                className="jelly-btn-violet cursor-pointer rounded-full px-3 py-1 text-[10.5px] font-extrabold"
                              >
                                Use
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <p className="text-[10.5px] leading-relaxed text-violet-700/85">
                    {postType === "REEL"
                      ? "Meta Graph API attaches your selected IG Audio ID and Audio Name natively on Reels. Uploaded MP3s play here in preview — merge custom audio into the MP4 before upload if you want it baked into the file."
                      : "Meta Graph API does not attach external music tracks directly to image Posts, Carousels, or Stories via API. Your selected track and playable preview are saved with the post for reference or quick overlay in the IG/FB app."}
                  </p>
                </div>
              )}
            </div>

            {/* Collapsible Full IG & FB Options */}
            <div className="sm:col-span-2">
              <button
                type="button"
                onClick={() => setMoreOptionsOpen((v) => !v)}
                className="jelly-pill flex w-full cursor-pointer items-center justify-between gap-2 rounded-[22px] px-4 py-2.5 text-left text-xs font-extrabold text-[#4C1D95] sm:rounded-full"
              >
                <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-left sm:gap-2">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-fuchsia-600" />
                  <span>More Instagram &amp; Facebook Options</span>
                  <span className="font-sans text-[10.5px] font-semibold text-violet-500">
                    (First comment, Location, Alt text, Collaborators, Link)
                  </span>
                </span>
                {moreOptionsOpen ? (
                  <ChevronUp className="h-4 w-4 shrink-0" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0" />
                )}
              </button>

              {moreOptionsOpen && (
                <div className="jelly-card-violet mt-3 grid grid-cols-1 gap-3 rounded-[24px] p-4 sm:grid-cols-2">
                  <label className="block sm:col-span-2">
                    <span className="font-display mb-1 flex items-center gap-1.5 text-[11px] text-[#4C1D95]">
                      <MessageCircle className="h-3 w-3 text-fuchsia-600" />
                      First Comment (auto-posted right after publishing)
                    </span>
                    <textarea
                      rows={2}
                      maxLength={2200}
                      value={firstComment}
                      onChange={(e) => setFirstComment(e.target.value)}
                      placeholder="Drop a question, promo reminder, or link prompt..."
                      className="jelly-input w-full resize-none rounded-2xl px-3.5 py-2 text-xs"
                    />
                  </label>

                  <label className="block">
                    <span className="font-display mb-1 flex items-center gap-1.5 text-[11px] text-[#4C1D95]">
                      <MapPin className="h-3 w-3 text-fuchsia-600" />
                      Location Name (Preview)
                    </span>
                    <input
                      type="text"
                      maxLength={120}
                      value={locationName}
                      onChange={(e) => setLocationName(e.target.value)}
                      placeholder="e.g. Mumbai, India"
                      className="jelly-input w-full rounded-full px-3.5 py-2 text-xs"
                    />
                  </label>

                  <label className="block">
                    <span className="font-display mb-1 block text-[11px] text-[#4C1D95]">
                      Meta Place ID (optional numeric API tag)
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={locationId}
                      onChange={(e) =>
                        setLocationId(e.target.value.replace(/[^0-9]/g, ""))
                      }
                      placeholder="e.g. 1084567890"
                      className="jelly-input w-full rounded-full px-3.5 py-2 text-xs"
                    />
                  </label>

                  <label className="block">
                    <span className="font-display mb-1 flex items-center gap-1.5 text-[11px] text-[#4C1D95]">
                      <UserPlus className="h-3 w-3 text-fuchsia-600" />
                      IG Collaborators (up to 3 @handles)
                    </span>
                    <input
                      type="text"
                      value={collaboratorsInput}
                      onChange={(e) => setCollaboratorsInput(e.target.value)}
                      placeholder="@partner1, @creator2"
                      className="jelly-input w-full rounded-full px-3.5 py-2 text-xs"
                    />
                  </label>

                  <label className="block">
                    <span className="font-display mb-1 flex items-center gap-1.5 text-[11px] text-[#4C1D95]">
                      <Link2 className="h-3 w-3 text-fuchsia-600" />
                      Facebook Link Preview URL
                    </span>
                    <input
                      type="url"
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      placeholder="https://yoursite.com/offer"
                      className="jelly-input w-full rounded-full px-3.5 py-2 text-xs"
                    />
                  </label>

                  <label className="block sm:col-span-2">
                    <span className="font-display mb-1 block text-[11px] text-[#4C1D95]">
                      Image Alt Text (Accessibility &amp; SEO — IG)
                    </span>
                    <input
                      type="text"
                      maxLength={500}
                      value={altText}
                      onChange={(e) => setAltText(e.target.value)}
                      placeholder="Describe what's shown in the image for screen readers..."
                      className="jelly-input w-full rounded-full px-3.5 py-2 text-xs"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Status & Schedule Date */}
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

            <div className="block">
              <span className="font-display mb-1.5 flex items-center gap-1.5 text-xs tracking-wide text-[#4C1D95]">
                <Clock className="h-3.5 w-3.5 text-fuchsia-600" />
                Publish Date &amp; Time ({displayTimezone})
              </span>
              {(() => {
                const { datePart, hour12, minute, period } =
                  splitLocalDatetime(scheduledFor);
                const isoPreview = localDatetimeToIso(scheduledFor, displayTimezone);
                const previewMs = isoPreview ? new Date(isoPreview).getTime() : NaN;
                const isPastSlot =
                  saveMode === "SCHEDULED" &&
                  Number.isFinite(previewMs) &&
                  previewMs <= Date.now() - 10_000;
                const applyOffsetMin = (mins: number) => {
                  const targetIso = new Date(
                    Date.now() + mins * 60 * 1000
                  ).toISOString();
                  setScheduledFor(toLocalDatetimeInput(targetIso, displayTimezone));
                };
                return (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="date"
                        aria-label="Publish date"
                        value={datePart}
                        disabled={saveMode === "DRAFT"}
                        onChange={(e) => {
                          if (!e.target.value) return;
                          setScheduledFor(
                            joinLocalDatetime(e.target.value, hour12, minute, period)
                          );
                        }}
                        className="jelly-input min-w-[138px] flex-1 rounded-full px-3.5 py-2 text-sm disabled:opacity-50"
                      />
                      <div className="inline-flex items-center gap-1">
                        <select
                          aria-label="Publish hour"
                          value={hour12}
                          disabled={saveMode === "DRAFT"}
                          onChange={(e) =>
                            setScheduledFor(
                              joinLocalDatetime(
                                datePart,
                                Number(e.target.value),
                                minute,
                                period
                              )
                            )
                          }
                          className="jelly-input rounded-full px-2.5 py-2 text-sm font-bold disabled:opacity-50"
                        >
                          {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                            <option key={h} value={h}>
                              {String(h).padStart(2, "0")}
                            </option>
                          ))}
                        </select>
                        <span className="text-sm font-black text-[#4C1D95]">:</span>
                        <select
                          aria-label="Publish minute"
                          value={minute}
                          disabled={saveMode === "DRAFT"}
                          onChange={(e) =>
                            setScheduledFor(
                              joinLocalDatetime(
                                datePart,
                                hour12,
                                Number(e.target.value),
                                period
                              )
                            )
                          }
                          className="jelly-input rounded-full px-2.5 py-2 text-sm font-bold disabled:opacity-50"
                        >
                          {Array.from({ length: 60 }, (_, m) => m).map((m) => (
                            <option key={m} value={m}>
                              {String(m).padStart(2, "0")}
                            </option>
                          ))}
                        </select>
                        <div className="jelly-segmented inline-flex gap-0.5 p-0.5">
                          {(["AM", "PM"] as const).map((p) => (
                            <button
                              key={p}
                              type="button"
                              disabled={saveMode === "DRAFT"}
                              onClick={() =>
                                setScheduledFor(
                                  joinLocalDatetime(datePart, hour12, minute, p)
                                )
                              }
                              className={`cursor-pointer rounded-full px-2.5 py-1.5 text-[11px] font-extrabold transition disabled:opacity-50 ${
                                period === p
                                  ? "jelly-pill-active"
                                  : "text-violet-800/75 hover:text-[#180C3D]"
                              }`}
                            >
                              {p}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {saveMode === "SCHEDULED" && (
                      <>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {[
                            { label: "+2 min", mins: 2 },
                            { label: "+5 min", mins: 5 },
                            { label: "+15 min", mins: 15 },
                            { label: "+1 hour", mins: 60 },
                          ].map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => applyOffsetMin(preset.mins)}
                              className="jelly-pill cursor-pointer rounded-full px-2.5 py-1 text-[10.5px] font-bold text-violet-800"
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                        {isoPreview && (
                          <p
                            className={`rounded-xl px-3 py-1.5 text-[11px] font-semibold ${
                              isPastSlot
                                ? "bg-amber-50 text-amber-900"
                                : "bg-violet-50 text-violet-900"
                            }`}
                          >
                            {isPastSlot
                              ? `Selected time already passed (${new Date(
                                  isoPreview
                                ).toLocaleString(user?.locale || "en-US", {
                                  timeZone: displayTimezone,
                                  month: "short",
                                  day: "numeric",
                                  hour: "numeric",
                                  minute: "2-digit",
                                })}) — will auto-post within ~10s after saving.`
                              : `Will auto-post: ${new Date(
                                  isoPreview
                                ).toLocaleString(user?.locale || "en-US", {
                                  timeZone: displayTimezone,
                                  day: "numeric",
                                  month: "short",
                                  year: "numeric",
                                  hour: "numeric",
                                  minute: "2-digit",
                                })} (${displayTimezone})`}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                );
              })()}
            </div>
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
                  ? `Save Changes${saveMode === "SCHEDULED" && scheduledFor ? ` · ${formatShort12h(scheduledFor)}` : ""}`
                  : saveMode === "SCHEDULED"
                    ? `Schedule ${postType === "REEL" ? "Reel" : postType === "CAROUSEL" ? "Carousel" : postType === "STORY" ? "Story" : "Post"}${scheduledFor ? ` · ${formatShort12h(scheduledFor)}` : ""}`
                    : "Save Draft"}
              </span>
            </button>
          </div>
        </form>

        {/* Live Platform Preview */}
        <aside className="jelly-card-violet rounded-[24px] p-3.5 sm:rounded-[30px] sm:p-6 xl:col-span-5">
          <div className="sticky top-24 space-y-4">
            <div className="flex items-center justify-between gap-2">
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
                  <div className="min-w-0">
                    <p className="truncate text-xs font-extrabold text-slate-900">
                      {user?.workspaceName || "Your Brand"}
                      {previewPlatform === "INSTAGRAM" &&
                        parsedCollaborators.length > 0 && (
                          <span className="font-semibold text-violet-600">
                            {" "}
                            + {parsedCollaborators.map((c) => `@${c}`).join(", ")}
                          </span>
                        )}
                    </p>
                    <p className="truncate text-[10px] text-slate-500">
                      {locationName.trim()
                        ? `${locationName.trim()} · `
                        : ""}
                      {saveMode === "SCHEDULED" && scheduledFor
                        ? (() => {
                            const iso = localDatetimeToIso(
                              scheduledFor,
                              displayTimezone
                            );
                            if (!iso) return "Scheduled";
                            return `Scheduled · ${new Date(iso).toLocaleString(
                              user?.locale || "en-US",
                              {
                                timeZone: displayTimezone,
                                month: "short",
                                day: "numeric",
                                hour: "numeric",
                                minute: "2-digit",
                              }
                            )}`;
                          })()
                        : "Draft preview"}
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-violet-100/80 px-2.5 py-0.5 text-[10px] font-bold text-violet-700">
                  {postType === "REEL"
                    ? "Reel · 9:16"
                    : postType === "STORY"
                      ? "Story · 24h"
                      : postType === "CAROUSEL"
                        ? `Carousel · ${carouselUrls.length || 0}`
                        : previewPlatform === "INSTAGRAM"
                          ? "Feed"
                          : "Page"}
                </span>
              </div>

              {(audioName.trim() || audioUrl.trim()) && (
                <div className="flex items-center gap-2 border-b border-violet-100/70 bg-violet-50/55 px-3.5 py-1.5 text-[11px]">
                  <Music2 className="h-3.5 w-3.5 shrink-0 text-fuchsia-600" />
                  <span className="min-w-0 flex-1 truncate font-bold text-slate-800">
                    {audioName.trim() || "Attached Audio"}
                    {audioArtist.trim() ? (
                      <span className="font-medium text-slate-500"> · {audioArtist.trim()}</span>
                    ) : null}
                  </span>
                  {audioUrl.trim() && /^https:\/\//i.test(audioUrl.trim()) && (
                    <>
                      <audio
                        ref={previewAudioRef}
                        src={audioUrl.trim()}
                        onEnded={() => setPreviewAudioPlaying(false)}
                        onPause={() => setPreviewAudioPlaying(false)}
                        onPlay={() => setPreviewAudioPlaying(true)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={togglePreviewAudio}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-violet-700 ring-1 ring-violet-200 hover:bg-violet-100"
                      >
                        {previewAudioPlaying ? (
                          <>
                            <Pause className="h-2.5 w-2.5" />
                            Pause
                          </>
                        ) : (
                          <>
                            <Play className="h-2.5 w-2.5" />
                            Play
                          </>
                        )}
                      </button>
                    </>
                  )}
                </div>
              )}

              {validPreviewMedia ? (
                previewIsVideo ? (
                  <div className="relative mx-auto aspect-[9/16] max-h-[340px] w-full overflow-hidden bg-slate-950">
                    <video
                      src={activePreviewUrl}
                      poster={coverUrl.trim() || undefined}
                      controls
                      playsInline
                      muted
                      className="h-full w-full object-cover"
                    />
                    {postType === "REEL" && audioName.trim() && (
                      <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-semibold text-white backdrop-blur-sm">
                        <Music2 className="h-2.5 w-2.5" />
                        {audioName.trim()}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={activePreviewUrl}
                      alt={altText.trim() || "Post preview"}
                      className="h-full w-full object-cover"
                    />
                    {postType === "CAROUSEL" && carouselUrls.length > 1 && (
                      <div className="absolute bottom-2 inset-x-0 flex justify-center gap-1.5">
                        {carouselUrls.map((_, idx) => (
                          <button
                            key={idx}
                            type="button"
                            aria-label={`Preview slide ${idx + 1}`}
                            onClick={() => setCarouselPreviewIdx(idx)}
                            className={`h-2 rounded-full transition ${
                              carouselPreviewIdx === idx
                                ? "w-5 bg-white"
                                : "w-2 bg-white/55"
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )
              ) : (
                <div
                  className={`flex w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-violet-50 via-fuchsia-50 to-sky-50 px-6 text-center ${
                    postType === "REEL" || postType === "STORY"
                      ? "aspect-[9/16] max-h-[290px]"
                      : "aspect-[4/3]"
                  }`}
                >
                  {postType === "REEL" ? (
                    <Film className="h-8 w-8 text-violet-300" />
                  ) : postType === "CAROUSEL" ? (
                    <Layers className="h-8 w-8 text-violet-300" />
                  ) : (
                    <ImageIcon className="h-8 w-8 text-violet-300" />
                  )}
                  <p className="text-xs font-semibold text-violet-600/80">
                    {postType === "REEL"
                      ? "Upload an MP4/MOV Reel video (9:16)"
                      : postType === "CAROUSEL"
                        ? "Upload 2–10 images or videos for your Carousel"
                        : postType === "STORY"
                          ? "Upload a vertical image or video Story"
                          : "Upload a photo/video or paste an HTTPS URL"}
                  </p>
                </div>
              )}

              {/* Mock IG/FB engagement bar */}
              <div className="flex items-center justify-between border-b border-violet-100/70 px-3.5 py-2 text-slate-600">
                <div className="flex items-center gap-3.5">
                  <Heart className="h-4 w-4" />
                  <MessageCircle className="h-4 w-4" />
                  <Share2 className="h-4 w-4" />
                </div>
                {previewPlatform === "INSTAGRAM" && <Bookmark className="h-4 w-4" />}
              </div>

              <div className="space-y-1.5 px-3.5 py-3">
                <p className="text-xs font-extrabold text-slate-900">
                  {title.trim() || "Your headline appears here"}
                </p>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                  {content.trim() ||
                    "Use AI Studio on the left to generate a natural caption, hook, and popular hashtags."}
                </p>
                {captionHashtagLine && (
                  <p className="text-xs font-semibold leading-relaxed text-[#6D28D9]">
                    {captionHashtagLine}
                  </p>
                )}
                {previewPlatform === "FACEBOOK" && linkUrl.trim() && (
                  <div className="mt-1.5 flex items-center gap-1.5 rounded-xl bg-violet-50 px-2.5 py-1.5 text-[11px] font-semibold text-violet-800">
                    <Link2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{linkUrl.trim()}</span>
                  </div>
                )}
                {(firstComment.trim() ||
                  (hashtagPlacement === "FIRST_COMMENT" && hashtags.length > 0)) && (
                  <div className="mt-2 rounded-xl border border-pink-100 bg-pink-50/50 px-2.5 py-2 text-[11px] text-slate-700">
                    <p className="font-bold text-[#9D174D]">First comment (auto-posted):</p>
                    {firstComment.trim() && <p className="mt-0.5">{firstComment.trim()}</p>}
                    {hashtagPlacement === "FIRST_COMMENT" && hashtags.length > 0 && (
                      <p className="mt-0.5 font-semibold text-[#6D28D9]">
                        {hashtags.join(" ")}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Queue & Calendar Section */}
      <section className="jelly-surface p-3.5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto sm:gap-2">
            {(
              ["ALL", "SCHEDULED", "PROCESSING", "PUBLISHED", "FAILED", "DRAFT"] as const
            ).map((tab) => {
              const count =
                tab === "ALL"
                  ? posts.length
                  : posts.filter((p) => p.status === tab).length;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`shrink-0 cursor-pointer rounded-full px-4 py-1.5 text-xs font-extrabold ${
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
              Schedule your first Instagram or Facebook Post, Reel, Carousel, or Story above.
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
                      timezone={displayTimezone}
                      onEdit={(p) => hydrateFromPost(p, false)}
                      onDuplicate={(p) => hydrateFromPost(p, true)}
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
                timezone={displayTimezone}
                onEdit={(p) => hydrateFromPost(p, false)}
                onDuplicate={(p) => hydrateFromPost(p, true)}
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
  const isVerifiedOnMeta =
    post.status === "PUBLISHED" && Boolean(post.externalPostId);
  const isManualUnpublished =
    post.status === "PUBLISHED" && !post.externalPostId;
  const opts = parseMetaOptions(post.metaOptionsJson);
  const tagCount = opts.hashtags?.length ?? 0;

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
            <h4 className="whitespace-normal break-words text-sm font-extrabold text-slate-900 sm:truncate">
              {post.title}
            </h4>
            {post.postType && post.postType !== "POST" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-100 px-2 py-0.5 text-[10px] font-bold text-fuchsia-700">
                {post.postType === "REEL" && <Film className="h-2.5 w-2.5" />}
                {post.postType === "CAROUSEL" && <Layers className="h-2.5 w-2.5" />}
                {post.postType === "STORY" && <Sparkles className="h-2.5 w-2.5" />}
                {post.postType}
              </span>
            )}
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                isVerifiedOnMeta
                  ? "bg-emerald-100 text-emerald-700"
                  : isManualUnpublished
                    ? "bg-amber-100 text-amber-800"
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
              {isManualUnpublished
                ? "Not on Meta (Manual)"
                : isDue
                  ? "Publishing soon…"
                  : post.status}
            </span>
          </div>
          <p className="mt-1 whitespace-normal break-words text-xs leading-relaxed text-slate-600 sm:line-clamp-2">
            {post.content}
          </p>
          {(tagCount > 0 || opts.firstComment || opts.audioName || opts.audioUrl) && (
            <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px] font-semibold text-violet-700">
              {tagCount > 0 && (
                <span className="rounded-full bg-white/80 px-2 py-0.5">
                  #{tagCount} tags{" "}
                  {opts.hashtagPlacement === "FIRST_COMMENT"
                    ? "(1st comment)"
                    : "(caption)"}
                </span>
              )}
              {opts.firstComment && (
                <span className="rounded-full bg-white/80 px-2 py-0.5">
                  + First comment
                </span>
              )}
              {(opts.audioName || opts.audioUrl) && (
                <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-50 px-2 py-0.5 text-fuchsia-700 ring-1 ring-fuchsia-200/70">
                  <Music2 className="h-2.5 w-2.5" />
                  {opts.audioName || "Audio attached"}
                </span>
              )}
            </div>
          )}
          {isManualUnpublished && (
            <p className="mt-1 rounded-lg bg-amber-50 px-2.5 py-1 text-[10.5px] font-medium text-amber-900">
              No Meta Post ID — marked manually and not uploaded to{" "}
              {post.platform === "INSTAGRAM" ? "Instagram" : "Facebook"}. Click Publish via Meta to upload now.
            </p>
          )}
          {post.lastError && !isVerifiedOnMeta && (
            <p className="mt-1 rounded-lg bg-rose-50 px-2.5 py-1 text-[10.5px] font-medium text-rose-700">
              {post.lastError}
            </p>
          )}
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
            <Clock className="h-3 w-3" />
            {isVerifiedOnMeta && post.publishedAt
              ? `Published on Meta ${formatDate(post.publishedAt, timezone, locale)} · ID: ${post.externalPostId}`
              : isManualUnpublished && post.publishedAt
                ? `Marked manual ${formatDate(post.publishedAt, timezone, locale)} · Not uploaded`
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
          {isVerifiedOnMeta && (
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10.5px] font-bold text-violet-900">
              <span className="rounded-full bg-white/85 px-2.5 py-0.5">
                Reach: {post.reachCount.toLocaleString(locale)}
              </span>
              <span className="rounded-full bg-white/85 px-2.5 py-0.5">
                Likes: {post.likesCount.toLocaleString(locale)}
              </span>
              <span className="rounded-full bg-white/85 px-2.5 py-0.5">
                Comments: {post.commentsCount.toLocaleString(locale)}
              </span>
              <span className="rounded-full bg-white/85 px-2.5 py-0.5">
                Shares: {post.sharesCount.toLocaleString(locale)}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/70 pt-3">
        {!isVerifiedOnMeta && (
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
                  ? "Check Status"
                  : isManualUnpublished
                    ? "Upload to Meta"
                    : "Publish via Meta"}
            </button>
            {!isManualUnpublished && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onMarkPublished(post.id)}
                title="Marks done locally WITHOUT uploading to Instagram/Facebook"
                className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold text-slate-600 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3 w-3" />
                Mark Manual
              </button>
            )}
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
