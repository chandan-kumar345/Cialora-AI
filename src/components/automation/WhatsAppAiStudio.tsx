"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  Bot,
  Check,
  CheckCircle2,
  Cloud,
  Globe,
  Image as ImageIcon,
  Lock,
  MapPin,
  MessageCircle,
  MessagesSquare,
  Mic,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Send,
  Settings2,
  Smartphone,
  Sparkles,
  Square,
  Trash2,
  Upload,
  WandSparkles,
  X,
  Zap,
} from "lucide-react";
import ConnectWhatsAppPanel from "@/components/ConnectWhatsAppPanel";
import WhatsAppChatsPanel from "./WhatsAppChatsPanel";
import type {
  AiReplyEvent,
  AiReplyExample,
  AiReplyRule,
  AiReplySettings,
  AiStudioState,
  RuleMediaType,
  WhatsAppSubStep,
} from "./types";

interface PreviewResult {
  reply: string;
  confidence: number;
  source: "FAQ" | "AI" | "HANDOFF";
  shouldReply?: boolean;
  needsReview: boolean;
  reason?: string;
  mediaType?: RuleMediaType;
  mediaUrl?: string | null;
  mediaMimeType?: string | null;
  locationLat?: number | null;
  locationLng?: number | null;
  locationName?: string | null;
  locationAddress?: string | null;
}

async function compressImageToDataUrl(file: File): Promise<{ dataUrl: string; mimeType: string }> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not read image file."));
      el.src = bitmapUrl;
    });
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable.");
    ctx.drawImage(img, 0, 0, width, height);
    let dataUrl = canvas.toDataURL("image/jpeg", 0.8);
    if (dataUrl.length > 920_000) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.62);
    }
    if (dataUrl.length > 1_100_000) {
      throw new Error("Image is still too large after compression. Try a smaller photo.");
    }
    return { dataUrl, mimeType: "image/jpeg" };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("Could not read media file."));
    reader.onerror = () => reject(new Error("Could not read media file."));
    reader.readAsDataURL(blob);
  });
}

interface HealthCheckResult {
  configured: boolean;
  reachable: boolean;
  status: number;
  ssoBlocked: boolean;
  geminiConfigured: boolean;
  model: string | null;
  detail: string;
}

const STEPS: Array<{
  key: WhatsAppSubStep;
  stepNum: number;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: "connect", stepNum: 1, label: "Connect", icon: QrCode },
  { key: "chats", stepNum: 2, label: "Live Chats", icon: MessagesSquare },
  { key: "configure", stepNum: 3, label: "AI Reply", icon: Settings2 },
  { key: "train", stepNum: 4, label: "Train AI", icon: WandSparkles },
  { key: "logs", stepNum: 5, label: "Logs & Review", icon: MessageCircle },
];

const TONES: Array<{ id: AiReplySettings["tone"]; label: string; desc: string }> = [
  { id: "FRIENDLY", label: "Friendly", desc: "Warm & welcoming" },
  { id: "PROFESSIONAL", label: "Professional", desc: "Crisp & executive" },
  { id: "CASUAL", label: "Casual", desc: "Relaxed chat tone" },
  { id: "CONCISE", label: "Concise", desc: "Short direct answers" },
];

export default function WhatsAppAiStudio({
  data,
  activeStep,
  channelLoading = false,
  onStepChange,
  onSelectChannel,
  onReload,
  onNotify,
}: {
  data: AiStudioState;
  activeStep: WhatsAppSubStep;
  channelLoading?: boolean;
  onStepChange: (step: WhatsAppSubStep) => void;
  onSelectChannel?: (channelKey: string) => Promise<void> | void;
  onReload: (opts?: { silent?: boolean; channelKey?: string }) => Promise<void> | void;
  onNotify: (tone: "ok" | "err", text: string) => void;
}) {
  const selectedChannelKey = data.selectedChannelKey ?? "__DEFAULT__";
  const isSpecificChannel = selectedChannelKey !== "__DEFAULT__";
  const channels = useMemo(() => data.channels ?? [], [data.channels]);
  const sharedRules = useMemo(() => data.sharedRules ?? [], [data.sharedRules]);
  const sharedExamples = useMemo(() => data.sharedExamples ?? [], [data.sharedExamples]);
  const activeChannel = useMemo(
    () => channels.find((c) => c.channelKey === selectedChannelKey) ?? null,
    [channels, selectedChannelKey]
  );

  const [useWorkspaceDefault, setUseWorkspaceDefault] = useState<boolean>(
    data.useWorkspaceDefault ?? true
  );
  const [settings, setSettings] = useState<AiReplySettings>(data.settings);
  const [rules, setRules] = useState<AiReplyRule[]>(data.rules);
  const [examples, setExamples] = useState<AiReplyExample[]>(data.examples);
  const [keywordsText, setKeywordsText] = useState(
    data.settings.handoffKeywords.join(", ")
  );

  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);

  // Live Gemini AI service health check
  const [health, setHealth] = useState<HealthCheckResult | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  // Rule draft (supports Text, Image+Text, Location Pin, Voice Record)
  const [newRuleTitle, setNewRuleTitle] = useState("");
  const [newRuleTerms, setNewRuleTerms] = useState("");
  const [newRuleReply, setNewRuleReply] = useState("");
  const [newRuleMediaType, setNewRuleMediaType] = useState<RuleMediaType>("NONE");
  const [newRuleMediaUrl, setNewRuleMediaUrl] = useState<string>("");
  const [newRuleMediaMime, setNewRuleMediaMime] = useState<string>("");
  const [newRuleLat, setNewRuleLat] = useState<string>("");
  const [newRuleLng, setNewRuleLng] = useState<string>("");
  const [newRuleLocName, setNewRuleLocName] = useState<string>("");
  const [newRuleLocAddr, setNewRuleLocAddr] = useState<string>("");
  const [locLoading, setLocLoading] = useState(false);

  // Browser voice recorder
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const recordChunksRef = React.useRef<BlobPart[]>([]);
  const recordTimerRef = React.useRef<number | null>(null);

  // Example draft
  const [newExQ, setNewExQ] = useState("");
  const [newExA, setNewExA] = useState("");

  // Live Simulator
  const [simMsg, setSimMsg] = useState("");
  const [simLoading, setSimLoading] = useState(false);
  const [simResult, setSimResult] = useState<PreviewResult | null>(null);

  // Review queue drafts
  const [eventDrafts, setEventDrafts] = useState<Record<string, string>>({});
  const [busyEventId, setBusyEventId] = useState<string | null>(null);

  useEffect(() => {
    setUseWorkspaceDefault(data.useWorkspaceDefault ?? true);
    setSettings(data.settings);
    setRules(data.rules);
    setExamples(data.examples);
    setKeywordsText(data.settings.handoffKeywords.join(", "));
  }, [data]);

  const scopeLabel = activeChannel
    ? `${activeChannel.channelType === "CLOUD_API" ? "Cloud API" : "QR"} · ${activeChannel.label}`
    : "All Numbers (Default)";

  const checkAiHealth = useCallback(async () => {
    setCheckingHealth(true);
    try {
      const res = await fetch("/api/ai-replies/health", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as HealthCheckResult;
        setHealth(json);
      }
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    if (activeStep === "configure" || activeStep === "train") {
      void checkAiHealth();
    }
  }, [activeStep, checkAiHealth]);

  const isConnected =
    Boolean(data.linkSessions?.some((s) => s.status === "CONNECTED")) ||
    data.linkSession?.status === "CONNECTED" ||
    Boolean(data.connection?.providerAccountId);

  const pendingEvents = useMemo(
    () => data.events.filter((e) => e.status === "PENDING_REVIEW"),
    [data.events]
  );

  const parsedKeywords = () =>
    keywordsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);

  const saveAll = async (
    overrideSettings?: Partial<AiReplySettings>,
    opts?: { useWorkspaceDefault?: boolean; toastMessage?: string }
  ) => {
    const merged: AiReplySettings = {
      ...settings,
      handoffKeywords: parsedKeywords(),
      ...overrideSettings,
    };
    const nextUseDefault = isSpecificChannel
      ? (opts?.useWorkspaceDefault ?? useWorkspaceDefault)
      : true;
    setSaving(true);
    try {
      const res = await fetch("/api/ai-replies/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelKey: selectedChannelKey,
          useWorkspaceDefault: nextUseDefault,
          ...merged,
          rules: rules.map((r, idx) => ({
            ...(r.id ? { id: r.id } : {}),
            title: r.title.trim(),
            terms: r.terms.map((t) => t.trim()).filter(Boolean),
            replyText: (r.replyText || "").trim(),
            mediaType: r.mediaType || "NONE",
            mediaUrl: r.mediaUrl || null,
            mediaMimeType: r.mediaMimeType || null,
            locationLat: r.mediaType === "LOCATION" ? r.locationLat ?? null : null,
            locationLng: r.mediaType === "LOCATION" ? r.locationLng ?? null : null,
            locationName: r.mediaType === "LOCATION" ? r.locationName || null : null,
            locationAddress: r.mediaType === "LOCATION" ? r.locationAddress || null : null,
            priority: Number.isFinite(r.priority) ? r.priority : (idx + 1) * 10,
            isActive: r.isActive,
          })),
          examples: examples.map((ex) => ({
            ...(ex.id ? { id: ex.id } : {}),
            customerMessage: ex.customerMessage.trim(),
            approvedReply: ex.approvedReply.trim(),
            isActive: ex.isActive,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Unable to save AI settings.");
      setUseWorkspaceDefault(nextUseDefault);
      setSettings(merged);
      onNotify(
        "ok",
        opts?.toastMessage ??
          (isSpecificChannel
            ? `Saved AI Reply settings for ${activeChannel?.label ?? "this number"}.`
            : "Workspace Default AI Reply settings and training data saved.")
      );
      await onReload({ silent: true, channelKey: selectedChannelKey });
      return true;
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Save failed.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async () => {
    const next = !settings.enabled;
    setToggling(true);
    try {
      await saveAll(
        { enabled: next },
        isSpecificChannel
          ? {
              useWorkspaceDefault: false,
              toastMessage: `AI Reply turned ${next ? "ON" : "OFF"} for ${activeChannel?.label ?? "this number"}.`,
            }
          : undefined
      );
    } finally {
      setToggling(false);
    }
  };

  const handleSwitchToAuto = async () => {
    setToggling(true);
    try {
      const ok = await saveAll(
        { enabled: true, mode: "AUTO" },
        isSpecificChannel
          ? {
              useWorkspaceDefault: false,
              toastMessage: `Switched ${activeChannel?.label ?? "this number"} to AUTO Live!`,
            }
          : {
              toastMessage: "Switched to AUTO Live — FAQ rules now reply instantly on WhatsApp!",
            }
      );
      if (ok && !isSpecificChannel) {
        onNotify("ok", "Switched to AUTO Live — FAQ rules now reply instantly on WhatsApp!");
      }
    } finally {
      setToggling(false);
    }
  };

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const handleImageUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
      onNotify("err", "Choose a PNG, JPG, WebP, or GIF image.");
      return;
    }
    try {
      const { dataUrl, mimeType } = await compressImageToDataUrl(file);
      setNewRuleMediaUrl(dataUrl);
      setNewRuleMediaMime(mimeType);
      onNotify("ok", "Image attached and optimized for WhatsApp.");
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Image upload failed.");
    }
  };

  const handleAudioUpload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 900_000) {
      onNotify("err", "Keep audio files under 900 KB (or record a short voice note).");
      return;
    }
    try {
      const dataUrl = await readBlobAsDataUrl(file);
      setNewRuleMediaUrl(dataUrl);
      setNewRuleMediaMime(file.type || "audio/mpeg");
      onNotify("ok", "Voice/audio file attached.");
    } catch {
      onNotify("err", "Could not read audio file.");
    }
  };

  const toggleVoiceRecording = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      onNotify("err", "Microphone recording is unavailable in this browser. Upload an audio file instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = [
        "audio/ogg; codecs=opus",
        "audio/webm; codecs=opus",
        "audio/mp4",
        "audio/webm",
      ];
      const mimeType = preferredTypes.find((t) =>
        typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)
      );
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 })
        : new MediaRecorder(stream);
      recordChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const finalMime = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(recordChunksRef.current, { type: finalMime });
        if (blob.size > 900_000) {
          onNotify("err", "Recording exceeded 900 KB. Record a shorter clip.");
          return;
        }
        const dataUrl = await readBlobAsDataUrl(blob);
        setNewRuleMediaUrl(dataUrl);
        setNewRuleMediaMime(finalMime.split(";")[0].includes("ogg") ? "audio/ogg; codecs=opus" : finalMime);
        onNotify("ok", "Voice note recorded — preview it below and click Add FAQ Rule.");
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => {
          if (s >= 89) {
            recorder.stop();
            setIsRecording(false);
            if (recordTimerRef.current) {
              window.clearInterval(recordTimerRef.current);
              recordTimerRef.current = null;
            }
            return 90;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      onNotify("err", "Microphone permission denied. Allow mic access or upload an audio file.");
    }
  };

  const handleUseCurrentLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      onNotify("err", "Browser geolocation unavailable — enter latitude & longitude manually.");
      return;
    }
    setLocLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setNewRuleLat(pos.coords.latitude.toFixed(6));
        setNewRuleLng(pos.coords.longitude.toFixed(6));
        setLocLoading(false);
        onNotify("ok", "Current GPS coordinates filled.");
      },
      () => {
        setLocLoading(false);
        onNotify("err", "Location permission denied — enter coordinates manually.");
      },
      { timeout: 10000 }
    );
  };

  const addRule = () => {
    const title = newRuleTitle.trim();
    const terms = newRuleTerms
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const replyText = newRuleReply.trim();
    if (!title || terms.length === 0) {
      onNotify("err", "Fill in a rule title and at least one trigger keyword.");
      return;
    }
    if (newRuleMediaType === "NONE" && !replyText) {
      onNotify("err", "Enter the reply message text.");
      return;
    }
    if ((newRuleMediaType === "IMAGE" || newRuleMediaType === "VOICE") && !newRuleMediaUrl.trim()) {
      onNotify(
        "err",
        newRuleMediaType === "IMAGE"
          ? "Upload an image or paste an HTTPS image URL."
          : "Record a voice note or upload an audio file."
      );
      return;
    }
    let lat: number | null = null;
    let lng: number | null = null;
    if (newRuleMediaType === "LOCATION") {
      lat = Number(newRuleLat);
      lng = Number(newRuleLng);
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        onNotify("err", "Enter valid latitude (-90 to 90) and longitude (-180 to 180).");
        return;
      }
    }

    setRules((prev) => [
      ...prev,
      {
        title,
        terms,
        replyText,
        mediaType: newRuleMediaType,
        mediaUrl:
          newRuleMediaType === "IMAGE" || newRuleMediaType === "VOICE"
            ? newRuleMediaUrl.trim()
            : null,
        mediaMimeType:
          newRuleMediaType === "IMAGE" || newRuleMediaType === "VOICE"
            ? newRuleMediaMime || null
            : null,
        locationLat: newRuleMediaType === "LOCATION" ? lat : null,
        locationLng: newRuleMediaType === "LOCATION" ? lng : null,
        locationName:
          newRuleMediaType === "LOCATION" ? newRuleLocName.trim() || null : null,
        locationAddress:
          newRuleMediaType === "LOCATION" ? newRuleLocAddr.trim() || null : null,
        priority: (prev.length + 1) * 10,
        isActive: true,
      },
    ]);
    setNewRuleTitle("");
    setNewRuleTerms("");
    setNewRuleReply("");
    setNewRuleMediaType("NONE");
    setNewRuleMediaUrl("");
    setNewRuleMediaMime("");
    setNewRuleLat("");
    setNewRuleLng("");
    setNewRuleLocName("");
    setNewRuleLocAddr("");
    onNotify("ok", "FAQ rule added — click Save Training to persist.");
  };

  const addExample = () => {
    const customerMessage = newExQ.trim();
    const approvedReply = newExA.trim();
    if (customerMessage.length < 2 || approvedReply.length < 2) {
      onNotify("err", "Enter both a sample customer message and approved reply.");
      return;
    }
    setExamples((prev) => [
      ...prev,
      { customerMessage, approvedReply, isActive: true },
    ]);
    setNewExQ("");
    setNewExA("");
    onNotify("ok", "Training example added — click Save Training to persist.");
  };

  const runSimulator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (simMsg.trim().length < 2) return;
    setSimLoading(true);
    setSimResult(null);
    const effectiveRules = isSpecificChannel
      ? [...rules, ...sharedRules.filter((r) => r.isActive)]
      : rules;
    const effectiveExamples = isSpecificChannel
      ? [...examples, ...sharedExamples.filter((ex) => ex.isActive)]
      : examples;
    try {
      const res = await fetch("/api/ai-replies/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelKey: selectedChannelKey,
          customerMessage: simMsg.trim(),
          settings: {
            confidenceThreshold: settings.confidenceThreshold,
            businessDescription: settings.businessDescription,
            tone: settings.tone,
            instructions: settings.instructions,
            handoffKeywords: parsedKeywords(),
            handoffMessage: settings.handoffMessage,
          },
          rules: effectiveRules.slice(0, 50).map((r) => ({
            terms: r.terms,
            replyText: r.replyText || "",
            mediaType: r.mediaType || "NONE",
            mediaUrl: r.mediaUrl || null,
            mediaMimeType: r.mediaMimeType || null,
            locationLat: r.locationLat ?? null,
            locationLng: r.locationLng ?? null,
            locationName: r.locationName || null,
            locationAddress: r.locationAddress || null,
            priority: r.priority,
            isActive: r.isActive,
          })),
          examples: effectiveExamples.slice(0, 30).map((ex) => ({
            customerMessage: ex.customerMessage,
            approvedReply: ex.approvedReply,
            isActive: ex.isActive,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Simulation failed.");
      setSimResult(json);
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Simulation failed.");
    } finally {
      setSimLoading(false);
    }
  };

  const handleEventAction = async (
    event: AiReplyEvent,
    action: "send" | "dismiss"
  ) => {
    setBusyEventId(event.id);
    try {
      const reply = (
        eventDrafts[event.id] ??
        event.suggestedReply ??
        ""
      ).trim();
      const res = await fetch(`/api/ai-replies/events/${event.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "dismiss" ? { action: "dismiss" } : { action: "send", reply }
        ),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Action failed.");
      onNotify(
        "ok",
        action === "dismiss"
          ? "Draft dismissed."
          : "Reply sent over WhatsApp successfully."
      );
      await onReload({ silent: true });
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyEventId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Unified Jelly Step Progress + Global AI Switch */}
      <div className="jelly-surface flex flex-wrap items-center justify-between gap-3 p-3 sm:p-3.5">
        <div className="no-scrollbar flex w-full flex-wrap items-center gap-2 py-0.5 sm:flex-1 sm:flex-nowrap sm:overflow-x-auto">
          {STEPS.map((step) => {
            const Icon = step.icon;
            const active = activeStep === step.key;
            const stepDone =
              (step.key === "connect" && isConnected) ||
              (step.key === "chats" && isConnected) ||
              (step.key === "configure" && settings.enabled && settings.mode === "AUTO") ||
              (step.key === "train" && (rules.length > 0 || examples.length > 0));
            return (
              <button
                key={step.key}
                type="button"
                onClick={() => onStepChange(step.key)}
                className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full px-3.5 py-2 text-xs font-extrabold ${
                  active ? "jelly-pill-active" : "jelly-pill text-[#26164D]"
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black shadow-xs ${
                    stepDone
                      ? "bg-emerald-500 text-white"
                      : active
                        ? "bg-white/25 text-white"
                        : "bg-violet-100 text-violet-700"
                  }`}
                >
                  {stepDone ? <Check className="h-3 w-3" strokeWidth={3} /> : step.stepNum}
                </span>
                <Icon className="h-3.5 w-3.5" />
                <span>{step.label}</span>
                {step.key === "logs" && pendingEvents.length > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                      active ? "bg-white text-violet-700" : "bg-fuchsia-500 text-white"
                    }`}
                  >
                    {pendingEvents.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="jelly-card-violet flex w-full items-center justify-between gap-2.5 rounded-full px-3.5 py-1.5 sm:w-auto sm:justify-start">
          <span className="flex items-center gap-1.5 text-xs font-extrabold text-[#1D0F47]">
            <Sparkles className="h-3.5 w-3.5 text-fuchsia-600" />
            AI Reply
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={settings.enabled}
            disabled={toggling || saving}
            onClick={() => void handleToggleEnabled()}
            className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-1.5 text-[11px] font-black transition disabled:opacity-60 ${
              settings.enabled ? "jelly-pill-mint" : "bg-slate-200 text-slate-600 shadow-inner"
            }`}
          >
            {settings.enabled ? (
              <>
                <span className="pl-1.5">On</span>
                <span className="h-4.5 w-4.5 rounded-full bg-white shadow" />
              </>
            ) : (
              <>
                <span className="h-4.5 w-4.5 rounded-full bg-white shadow" />
                <span className="pr-1.5">Off</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Per-Number WhatsApp AI Switcher Pill Bar */}
      {(activeStep === "configure" || activeStep === "train" || activeStep === "logs") &&
        onSelectChannel && (
          <div className="jelly-surface flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 sm:px-4">
            <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-0.5">
              <button
                type="button"
                disabled={channelLoading}
                onClick={() => void onSelectChannel("__DEFAULT__")}
                className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-extrabold transition-transform duration-150 ${
                  selectedChannelKey === "__DEFAULT__"
                    ? "jelly-pill-active"
                    : "jelly-pill text-[#26164D]"
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                <span>All Numbers (Default)</span>
              </button>

              {channels.map((ch) => {
                const selected = selectedChannelKey === ch.channelKey;
                const Icon = ch.channelType === "CLOUD_API" ? Cloud : Smartphone;
                return (
                  <button
                    key={ch.channelKey}
                    type="button"
                    disabled={channelLoading}
                    onClick={() => void onSelectChannel(ch.channelKey)}
                    className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-extrabold transition-transform duration-150 ${
                      selected ? "jelly-pill-active" : "jelly-pill text-[#26164D]"
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        ch.enabled
                          ? selected
                            ? "bg-emerald-300"
                            : "bg-emerald-500"
                          : selected
                            ? "bg-white/50"
                            : "bg-slate-400"
                      }`}
                    />
                    <Icon className="h-3.5 w-3.5" />
                    <span className="max-w-[160px] truncate">{ch.label}</span>
                    {ch.phoneLabel && (
                      <span
                        className={`hidden text-[10px] font-bold sm:inline ${
                          selected ? "text-white/80" : "text-slate-500"
                        }`}
                      >
                        {ch.phoneLabel}
                      </span>
                    )}
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-black uppercase ${
                        selected
                          ? "bg-white/25 text-white"
                          : ch.useWorkspaceDefault
                            ? "bg-violet-100 text-violet-700"
                            : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      {ch.useWorkspaceDefault ? "Default" : "Custom"}
                    </span>
                  </button>
                );
              })}
            </div>
            {channelLoading && (
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-violet-700">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                Loading…
              </span>
            )}
          </div>
        )}

      {/* Prominent Auto-Reply Diagnostic Banner */}
      {isConnected && settings.enabled && settings.mode === "REVIEW" && (
        <div className="jelly-card-amber flex flex-wrap items-center justify-between gap-3 rounded-[26px] px-5 py-3.5 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-700" />
            <div>
              <p className="font-extrabold">
                Why isn&apos;t WhatsApp auto-replying yet? You&apos;re in REVIEW mode.
              </p>
              <p className="mt-0.5 text-[11.5px] text-amber-900/85">
                Incoming messages are held in <strong>Logs &amp; Review ({pendingEvents.length})</strong> for manual approval instead of sending automatically. Switch to <strong>AUTO Live</strong> to reply instantly.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={toggling || saving}
            onClick={() => void handleSwitchToAuto()}
            className="jelly-pill-active inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold disabled:opacity-60"
          >
            <Zap className="h-3.5 w-3.5" />
            Switch to AUTO Live
          </button>
        </div>
      )}

      {/* Step 1: Connect WhatsApp */}
      {activeStep === "connect" && (
        <div className="space-y-4">
          <div className="jelly-surface p-2 sm:p-3">
            <ConnectWhatsAppPanel
              linkSession={data.linkSession}
              linkSessions={data.linkSessions}
              maxLinkedDevices={data.maxLinkedDevices}
              cloudConnection={data.connection}
              qrSupported={data.capabilities.qrSupported ?? true}
              onChanged={() => onReload({ silent: true })}
            />
          </div>
          {isConnected && (
            <div className="jelly-card-mint flex flex-wrap items-center justify-between gap-3 rounded-[24px] px-5 py-3.5 text-xs text-emerald-950">
              <span className="flex items-center gap-2 font-bold">
                <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600" />
                WhatsApp is linked! View your live chats or enable AUTO replies now.
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onStepChange("chats")}
                  className="jelly-pill cursor-pointer rounded-full px-4 py-1.5 text-xs font-extrabold text-emerald-900"
                >
                  Open Live Chats
                </button>
                <button
                  type="button"
                  onClick={() => onStepChange("configure")}
                  className="jelly-pill-mint cursor-pointer rounded-full px-4 py-1.5 text-xs font-extrabold"
                >
                  Next: AI Reply Settings →
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Step 2: Live Connected WhatsApp Chats */}
      {activeStep === "chats" && (
        <WhatsAppChatsPanel
          onGoConnect={() => onStepChange("connect")}
          onNotify={onNotify}
        />
      )}

      {/* Step 3: Enable & Configure AI Reply */}
      {activeStep === "configure" && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="jelly-surface space-y-5 p-5 sm:p-6 xl:col-span-7">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="jelly-text-display text-[22px] text-[#240B52]">
                  {isSpecificChannel
                    ? `AI Reply · ${activeChannel?.label ?? "Selected Number"}`
                    : "Enable & Configure AI Reply Engine"}
                </h3>
                <p className="text-xs font-semibold text-[#4C2C82]">
                  {isSpecificChannel
                    ? useWorkspaceDefault
                      ? "Currently inheriting Workspace Default. Switch to Custom to give this number its own personality, rules & ON/OFF switch."
                      : "Custom profile active — changes here affect only this connected WhatsApp number."
                    : "Workspace Default applies to every connected WhatsApp number that isn't customized."}
                </p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-[10.5px] font-black uppercase ${
                  isSpecificChannel && !useWorkspaceDefault
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-violet-100 text-violet-800"
                }`}
              >
                {isSpecificChannel
                  ? useWorkspaceDefault
                    ? "Inheriting Default"
                    : "Custom Profile"
                  : "Global Default"}
              </span>
            </div>

            {isSpecificChannel && (
              <div className="flex flex-wrap items-center gap-2 rounded-[22px] border border-white/90 bg-white/75 p-2 shadow-inner">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    if (useWorkspaceDefault) return;
                    setUseWorkspaceDefault(true);
                    void saveAll(undefined, {
                      useWorkspaceDefault: true,
                      toastMessage: `${activeChannel?.label ?? "This number"} now inherits Workspace Default.`,
                    });
                  }}
                  className={`flex-1 cursor-pointer rounded-full px-3.5 py-2 text-xs font-extrabold transition ${
                    useWorkspaceDefault
                      ? "jelly-pill-active"
                      : "text-[#26164D] hover:bg-violet-50"
                  }`}
                >
                  Use Workspace Default
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    if (!useWorkspaceDefault) return;
                    setUseWorkspaceDefault(false);
                    onNotify(
                      "ok",
                      "Custom mode unlocked — adjust settings below and click Save Configuration."
                    );
                  }}
                  className={`flex-1 cursor-pointer rounded-full px-3.5 py-2 text-xs font-extrabold transition ${
                    !useWorkspaceDefault
                      ? "jelly-pill-active"
                      : "text-[#26164D] hover:bg-violet-50"
                  }`}
                >
                  Custom for this Number
                </button>
              </div>
            )}

            {isSpecificChannel && useWorkspaceDefault && (
              <div className="jelly-card-violet flex flex-wrap items-center justify-between gap-2 rounded-[20px] px-4 py-3 text-xs text-[#26164D]">
                <span className="flex items-center gap-2 font-semibold">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-violet-700" />
                  Showing inherited settings from <strong>All Numbers (Default)</strong>.
                </span>
                {onSelectChannel && (
                  <button
                    type="button"
                    onClick={() => void onSelectChannel("__DEFAULT__")}
                    className="cursor-pointer text-[11px] font-extrabold text-violet-700 underline"
                  >
                    Edit Default →
                  </button>
                )}
              </div>
            )}

            <div
              className={`space-y-5 ${
                isSpecificChannel && useWorkspaceDefault
                  ? "pointer-events-none select-none opacity-65"
                  : ""
              }`}
              aria-disabled={isSpecificChannel && useWorkspaceDefault}
            >

            {!isConnected && (
              <div className="jelly-card-amber flex flex-wrap items-center justify-between gap-3 rounded-[22px] px-4 py-3 text-xs text-amber-950">
                <span className="flex items-center gap-2 font-bold">
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
                  Connect WhatsApp first before switching AI Reply On.
                </span>
                <button
                  type="button"
                  onClick={() => onStepChange("connect")}
                  className="jelly-pill-active cursor-pointer rounded-full px-3.5 py-1.5 font-extrabold"
                >
                  Scan QR Now
                </button>
              </div>
            )}

            {/* Mode Cards */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(
                [
                  {
                    id: "REVIEW" as const,
                    title: "Human Review",
                    desc: "AI drafts every reply into Logs & Review for 1-click approval before sending.",
                    tone: "jelly-card-violet",
                  },
                  {
                    id: "AUTO" as const,
                    title: "Auto-Reply Live ⚡",
                    desc: "Priority FAQ matches & high-confidence AI answers send automatically 24/7.",
                    tone: "jelly-card-mint",
                  },
                ] as const
              ).map((m) => {
                const selected = settings.mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, mode: m.id }))}
                    className={`cursor-pointer rounded-[24px] p-4 text-left transition ${
                      selected
                        ? `${m.tone} ring-2 ring-fuchsia-400/70 scale-[1.01]`
                        : "jelly-pill"
                    }`}
                  >
                    <p className="text-sm font-extrabold text-[#180C3D]">{m.title}</p>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-slate-600">
                      {m.desc}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Tone Grid */}
            <div>
              <p className="font-display mb-2 text-xs tracking-wide text-[#4C1D95]">Response Tone</p>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {TONES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, tone: t.id }))}
                    className={`cursor-pointer rounded-[20px] px-3 py-3 text-left ${
                      settings.tone === t.id
                        ? "jelly-pill-active"
                        : "jelly-pill text-[#26164D]"
                    }`}
                  >
                    <p className="text-xs font-extrabold">{t.label}</p>
                    <p
                      className={`text-[10px] ${
                        settings.tone === t.id ? "text-white/85" : "text-slate-500"
                      }`}
                    >
                      {t.desc}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* Confidence Slider */}
            <label className="jelly-card-violet block rounded-[22px] p-4">
              <div className="mb-2 flex items-center justify-between text-xs font-extrabold text-[#180C3D]">
                <span>Auto-Send Confidence Threshold</span>
                <span className="jelly-pill-active rounded-full px-2.5 py-0.5 text-[11px] tabular-nums">
                  {Math.round(settings.confidenceThreshold * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={0.99}
                step={0.01}
                value={settings.confidenceThreshold}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    confidenceThreshold: Number(e.target.value),
                  }))
                }
                className="w-full accent-fuchsia-600"
              />
              <p className="mt-1.5 text-[11px] text-slate-600">
                Priority FAQ rules match at 98%. Gemini drafts below this threshold route to Logs &amp; Review.
              </p>
            </label>

            {/* Handoff */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <label className="block">
                <span className="font-display mb-1.5 block text-xs tracking-wide text-[#4C1D95]">
                  Human Handoff Keywords
                </span>
                <input
                  type="text"
                  value={keywordsText}
                  onChange={(e) => setKeywordsText(e.target.value)}
                  placeholder="human, agent, complaint, refund"
                  className="jelly-input w-full rounded-full px-4 py-2.5 text-sm"
                />
              </label>
              <label className="block">
                <span className="font-display mb-1.5 block text-xs tracking-wide text-[#4C1D95]">
                  Handoff Message
                </span>
                <input
                  type="text"
                  value={settings.handoffMessage}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, handoffMessage: e.target.value }))
                  }
                  className="jelly-input w-full rounded-full px-4 py-2.5 text-sm"
                />
              </label>
            </div>

            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onStepChange("train")}
                className="jelly-pill cursor-pointer rounded-full px-4 py-2 text-xs font-extrabold text-violet-800"
              >
                Next: Train AI →
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveAll()}
                className="jelly-pill-active inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-extrabold disabled:opacity-60"
              >
                {saving ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                {isSpecificChannel
                  ? `Save for ${activeChannel?.label ?? "Number"}`
                  : "Save Configuration"}
              </button>
            </div>
          </div>

          {/* Right: Live AI Health Diagnostics + Message Flow */}
          <aside className="space-y-4 xl:col-span-5">
            <div
              className={`rounded-[28px] p-5 ${
                health?.geminiConfigured
                  ? "jelly-card-mint"
                  : health?.ssoBlocked || (health && !health.geminiConfigured)
                    ? "jelly-card-rose"
                    : "jelly-card-violet"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-extrabold text-[#180C3D]">
                  <Activity className="h-4 w-4 text-fuchsia-600" />
                  Live Gemini AI Service Health
                </span>
                <button
                  type="button"
                  onClick={() => void checkAiHealth()}
                  className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold text-violet-800"
                >
                  <RefreshCw className={`h-3 w-3 ${checkingHealth ? "animate-spin" : ""}`} />
                  Recheck
                </button>
              </div>
              <p className="mt-2 text-xs font-semibold leading-relaxed text-slate-800">
                {checkingHealth && !health
                  ? "Checking cielora-ai-reply service…"
                  : health?.detail ?? "Click Recheck to test live Gemini AI connectivity."}
              </p>
              {health && !health.geminiConfigured && (
                <p className="mt-2 rounded-2xl bg-white/75 px-3 py-2 text-[11px] font-semibold text-slate-700">
                  Tip: Even without Gemini, <strong>Priority FAQ Rules</strong> run deterministically inside the daemon at 98% confidence when <strong>AUTO Live</strong> is turned on!
                </p>
              )}
            </div>

            <div className="jelly-surface p-5 sm:p-6">
              <h4 className="jelly-text-display text-lg text-[#240B52]">
                How Each Message Flows
              </h4>
              <ol className="mt-3 space-y-2.5">
                {[
                  {
                    n: "1",
                    title: "Handoff Safety Check",
                    desc: "Sensitive keywords escalate cleanly to Logs & Review.",
                    cls: "jelly-card-rose",
                  },
                  {
                    n: "2",
                    title: "Priority FAQ Rules (98%)",
                    desc: "Keyword rules reply instantly—zero external API needed.",
                    cls: "jelly-card-mint",
                  },
                  {
                    n: "3",
                    title: "Gemini AI Drafting",
                    desc: "Uses your Hunter Club profile & approved reply examples.",
                    cls: "jelly-card-violet",
                  },
                  {
                    n: "4",
                    title: "Auto-Send Gate",
                    desc: `Sends live only in AUTO mode at ≥ ${Math.round(
                      settings.confidenceThreshold * 100
                    )}% confidence.`,
                    cls: "jelly-card-amber",
                  },
                ].map((step) => (
                  <li
                    key={step.n}
                    className={`${step.cls} flex items-start gap-3 rounded-[20px] p-3`}
                  >
                    <span className="jelly-pill-active flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black">
                      {step.n}
                    </span>
                    <div>
                      <p className="text-xs font-extrabold text-[#180C3D]">
                        {step.title}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                        {step.desc}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </aside>
        </div>
      )}

      {/* Step 4: Train Your AI + Live Simulator */}
      {activeStep === "train" && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="space-y-5 xl:col-span-7">
            <section className="jelly-surface space-y-4 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="jelly-text-display text-[21px] text-[#240B52]">
                    {isSpecificChannel
                      ? `Knowledge & Rules · ${activeChannel?.label ?? "Number"}`
                      : "Business Knowledge & Instructions"}
                  </h3>
                  <p className="text-xs font-semibold text-[#4C2C82]">
                    {isSpecificChannel
                      ? `Rules added here apply strictly to ${scopeLabel} and override matching Default rules.`
                      : "Teach Cielora your pricing, hours, policies, and reply boundaries for all default numbers."}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void saveAll(
                      undefined,
                      isSpecificChannel ? { useWorkspaceDefault: false } : undefined
                    )
                  }
                  className="jelly-pill-active inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold disabled:opacity-60"
                >
                  {saving ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save Training
                </button>
              </div>

              <label className="block">
                <span className="font-display mb-1.5 block text-xs tracking-wide text-[#4C1D95]">
                  Business Description
                </span>
                <textarea
                  rows={4}
                  value={settings.businessDescription}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      businessDescription: e.target.value,
                    }))
                  }
                  placeholder="Describe your community/services, pricing, schedule, and links..."
                  className="jelly-input w-full resize-none rounded-[20px] px-4 py-3 text-sm"
                />
              </label>

              <label className="block">
                <span className="font-display mb-1.5 block text-xs tracking-wide text-[#4C1D95]">
                  Reply Rules &amp; Guardrails
                </span>
                <textarea
                  rows={3}
                  value={settings.instructions}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, instructions: e.target.value }))
                  }
                  placeholder="Keep answers under 3 lines. Never invent discounts or links."
                  className="jelly-input w-full resize-none rounded-[20px] px-4 py-3 text-sm"
                />
              </label>
            </section>

            {/* Predefined FAQ Rules (with Image, Location & Voice Note support) */}
            <section className="jelly-surface space-y-3.5 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="jelly-text-display text-[21px] text-[#240B52]">
                  Priority FAQ Rules ({rules.length})
                </h3>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
                  Text · Image · Location · Voice
                </span>
              </div>

              {/* 4-Mode Reply Type Switcher */}
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: "NONE" as const, label: "Text", icon: MessageCircle },
                    { id: "IMAGE" as const, label: "Image + Text", icon: ImageIcon },
                    { id: "LOCATION" as const, label: "Location Pin", icon: MapPin },
                    { id: "VOICE" as const, label: "Voice Record", icon: Mic },
                  ] as const
                ).map((mode) => {
                  const Icon = mode.icon;
                  const active = newRuleMediaType === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => {
                        setNewRuleMediaType(mode.id);
                        setNewRuleMediaUrl("");
                        setNewRuleMediaMime("");
                      }}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11.5px] font-extrabold ${
                        active ? "jelly-pill-active" : "jelly-pill text-[#26164D]"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {mode.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  value={newRuleTitle}
                  onChange={(e) => setNewRuleTitle(e.target.value)}
                  placeholder="Rule title (e.g. Office Location)"
                  className="jelly-input rounded-full px-4 py-2.5 text-xs"
                />
                <input
                  type="text"
                  value={newRuleTerms}
                  onChange={(e) => setNewRuleTerms(e.target.value)}
                  placeholder="Keywords: location, map, address"
                  className="jelly-input rounded-full px-4 py-2.5 text-xs"
                />

                {/* IMAGE ATTACHMENT */}
                {newRuleMediaType === "IMAGE" && (
                  <div className="jelly-card-violet space-y-2.5 rounded-[22px] p-3.5 sm:col-span-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold text-violet-800">
                        <Upload className="h-3.5 w-3.5" />
                        Upload Image
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) => void handleImageUpload(e.target.files?.[0])}
                        />
                      </label>
                      <span className="text-[11px] font-semibold text-slate-500">
                        or paste HTTPS image URL:
                      </span>
                    </div>
                    <input
                      type="url"
                      value={newRuleMediaUrl.startsWith("data:") ? "" : newRuleMediaUrl}
                      onChange={(e) => {
                        setNewRuleMediaUrl(e.target.value);
                        setNewRuleMediaMime("");
                      }}
                      placeholder="https://example.com/banner.jpg"
                      className="jelly-input w-full rounded-full px-4 py-2 text-xs"
                    />
                    {newRuleMediaUrl && (
                      <div className="relative inline-block overflow-hidden rounded-2xl border border-white shadow-md">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={newRuleMediaUrl}
                          alt="Rule attachment preview"
                          className="max-h-36 w-auto rounded-2xl object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setNewRuleMediaUrl("")}
                          className="absolute top-1.5 right-1.5 cursor-pointer rounded-full bg-black/65 p-1 text-white"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* LOCATION PIN */}
                {newRuleMediaType === "LOCATION" && (
                  <div className="jelly-card-mint space-y-2.5 rounded-[22px] p-3.5 sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-emerald-950">
                        WhatsApp Location Pin
                      </span>
                      <button
                        type="button"
                        disabled={locLoading}
                        onClick={handleUseCurrentLocation}
                        className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-extrabold text-emerald-800 disabled:opacity-60"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        {locLoading ? "Locating…" : "Use My Location"}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        value={newRuleLocName}
                        onChange={(e) => setNewRuleLocName(e.target.value)}
                        placeholder="Place name (e.g. Hunter Club HQ)"
                        className="jelly-input rounded-full px-3.5 py-2 text-xs"
                      />
                      <input
                        type="text"
                        value={newRuleLocAddr}
                        onChange={(e) => setNewRuleLocAddr(e.target.value)}
                        placeholder="Full address (optional)"
                        className="jelly-input rounded-full px-3.5 py-2 text-xs"
                      />
                      <input
                        type="number"
                        step="any"
                        value={newRuleLat}
                        onChange={(e) => setNewRuleLat(e.target.value)}
                        placeholder="Latitude (e.g. 28.6139)"
                        className="jelly-input rounded-full px-3.5 py-2 text-xs"
                      />
                      <input
                        type="number"
                        step="any"
                        value={newRuleLng}
                        onChange={(e) => setNewRuleLng(e.target.value)}
                        placeholder="Longitude (e.g. 77.2090)"
                        className="jelly-input rounded-full px-3.5 py-2 text-xs"
                      />
                    </div>
                    {newRuleLat && newRuleLng && Number.isFinite(Number(newRuleLat)) && Number.isFinite(Number(newRuleLng)) && (
                      <a
                        href={`https://maps.google.com/?q=${encodeURIComponent(`${newRuleLat},${newRuleLng}`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-800 hover:underline"
                      >
                        <MapPin className="h-3 w-3" />
                        Preview on Google Maps →
                      </a>
                    )}
                  </div>
                )}

                {/* VOICE RECORDER */}
                {newRuleMediaType === "VOICE" && (
                  <div className="jelly-card-rose space-y-2.5 rounded-[22px] p-3.5 sm:col-span-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void toggleVoiceRecording()}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold ${
                          isRecording
                            ? "bg-rose-600 text-white shadow-md"
                            : "jelly-pill-active"
                        }`}
                      >
                        {isRecording ? (
                          <>
                            <Square className="h-3 w-3 fill-white" />
                            Stop Recording ({recordSeconds}s)
                          </>
                        ) : (
                          <>
                            <Mic className="h-3.5 w-3.5" />
                            Record Voice Note
                          </>
                        )}
                      </button>
                      <label className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold text-rose-800">
                        <Upload className="h-3.5 w-3.5" />
                        Upload Audio
                        <input
                          type="file"
                          accept="audio/ogg,audio/mpeg,audio/mp3,audio/mp4,audio/wav,audio/webm,audio/x-m4a"
                          className="hidden"
                          onChange={(e) => void handleAudioUpload(e.target.files?.[0])}
                        />
                      </label>
                    </div>
                    {newRuleMediaUrl && (
                      <div className="flex flex-wrap items-center gap-2">
                        <audio controls src={newRuleMediaUrl} className="h-9 max-w-full flex-1" />
                        <button
                          type="button"
                          onClick={() => {
                            setNewRuleMediaUrl("");
                            setNewRuleMediaMime("");
                          }}
                          className="cursor-pointer rounded-full bg-white/80 p-1.5 text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <textarea
                  rows={2}
                  value={newRuleReply}
                  onChange={(e) => setNewRuleReply(e.target.value)}
                  placeholder={
                    newRuleMediaType === "IMAGE"
                      ? "Caption to send with the image..."
                      : newRuleMediaType === "LOCATION"
                        ? "Optional message to send along with the location pin..."
                        : newRuleMediaType === "VOICE"
                          ? "Optional text note to accompany the voice recording..."
                          : "Exact reply to send when matched..."
                  }
                  className="jelly-input resize-none rounded-2xl px-3.5 py-2.5 text-xs sm:col-span-2"
                />
              </div>
              <button
                type="button"
                onClick={addRule}
                className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold text-violet-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Add FAQ Rule
              </button>

              {rules.length > 0 && (
                <div className="space-y-2.5 pt-1">
                  {rules.map((rule, idx) => (
                    <div
                      key={`${rule.title}-${idx}`}
                      className="jelly-card-violet flex items-start justify-between gap-3 rounded-[22px] p-3.5"
                    >
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-xs font-extrabold text-[#180C3D]">
                            {rule.title}{" "}
                            <span className="font-semibold text-violet-600/80">
                              · {rule.terms.join(", ")}
                            </span>
                          </p>
                          {rule.mediaType && rule.mediaType !== "NONE" && (
                            <span className="rounded-full bg-white/85 px-2 py-0.5 text-[10px] font-black text-fuchsia-700">
                              {rule.mediaType === "IMAGE"
                                ? "📷 Image"
                                : rule.mediaType === "LOCATION"
                                  ? "📍 Location"
                                  : "🎤 Voice"}
                            </span>
                          )}
                        </div>
                        {rule.replyText && (
                          <p className="text-xs leading-relaxed text-slate-700">
                            {rule.replyText}
                          </p>
                        )}
                        {rule.mediaType === "IMAGE" && rule.mediaUrl && (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={rule.mediaUrl}
                            alt={rule.title}
                            className="max-h-28 w-auto rounded-xl border border-white shadow-sm"
                          />
                        )}
                        {rule.mediaType === "LOCATION" &&
                          typeof rule.locationLat === "number" &&
                          typeof rule.locationLng === "number" && (
                            <a
                              href={`https://maps.google.com/?q=${encodeURIComponent(
                                `${rule.locationLat},${rule.locationLng}`
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-xl bg-white/80 px-3 py-1.5 text-[11px] font-extrabold text-emerald-800 hover:underline"
                            >
                              <MapPin className="h-3.5 w-3.5" />
                              {rule.locationName ||
                                `${rule.locationLat.toFixed(4)}, ${rule.locationLng.toFixed(4)}`}
                            </a>
                          )}
                        {rule.mediaType === "VOICE" && rule.mediaUrl && (
                          <audio controls src={rule.mediaUrl} className="h-8 max-w-full" />
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setRules((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="cursor-pointer rounded-full p-1.5 text-rose-500 hover:bg-white/80"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {isSpecificChannel && sharedRules.length > 0 && (
                <div className="mt-3 space-y-2 rounded-[22px] border border-violet-200/70 bg-violet-50/55 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[11px] font-extrabold text-violet-900">
                      <Lock className="h-3 w-3" />
                      Inherited from All Numbers (Default) · {sharedRules.length}
                    </span>
                    {onSelectChannel && (
                      <button
                        type="button"
                        onClick={() => void onSelectChannel("__DEFAULT__")}
                        className="cursor-pointer text-[10.5px] font-extrabold text-violet-700 underline"
                      >
                        Edit in Default →
                      </button>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {sharedRules.map((rule, idx) => (
                      <div
                        key={rule.id ?? `shared-${idx}`}
                        className="rounded-2xl bg-white/80 px-3 py-2 text-[11.5px] text-slate-700"
                      >
                        <p className="font-extrabold text-[#180C3D]">
                          {rule.title}{" "}
                          <span className="font-semibold text-violet-600/80">
                            · {rule.terms.join(", ")}
                          </span>
                        </p>
                        {rule.replyText && (
                          <p className="mt-0.5 truncate text-slate-600">
                            {rule.replyText}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Approved Examples */}
            <section className="jelly-surface space-y-3.5 p-5 sm:p-6">
              <h3 className="jelly-text-display text-[21px] text-[#240B52]">
                Approved Reply Examples ({examples.length})
              </h3>
              <div className="grid grid-cols-1 gap-2.5">
                <input
                  type="text"
                  value={newExQ}
                  onChange={(e) => setNewExQ(e.target.value)}
                  placeholder='Sample message (e.g. "How do I start learning?")'
                  className="jelly-input rounded-full px-4 py-2.5 text-xs"
                />
                <input
                  type="text"
                  value={newExA}
                  onChange={(e) => setNewExA(e.target.value)}
                  placeholder='Ideal reply (e.g. "Start with Linux basics and our beginner CTF roadmap!")'
                  className="jelly-input rounded-full px-4 py-2.5 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={addExample}
                className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold text-violet-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Example Pair
              </button>

              {examples.length > 0 && (
                <div className="space-y-2.5 pt-1">
                  {examples.map((ex, idx) => (
                    <div
                      key={`${ex.customerMessage}-${idx}`}
                      className="jelly-card-rose flex items-start justify-between gap-3 rounded-[22px] p-3.5"
                    >
                      <div className="min-w-0 space-y-0.5 text-xs">
                        <p className="font-bold text-slate-600">
                          Q: <span className="text-[#180C3D]">{ex.customerMessage}</span>
                        </p>
                        <p className="font-bold text-fuchsia-700">
                          A: <span className="text-slate-700">{ex.approvedReply}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setExamples((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="cursor-pointer rounded-full p-1.5 text-rose-500 hover:bg-white/80"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {isSpecificChannel && sharedExamples.length > 0 && (
                <div className="mt-3 space-y-2 rounded-[22px] border border-pink-200/70 bg-pink-50/55 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[11px] font-extrabold text-pink-900">
                      <Lock className="h-3 w-3" />
                      Inherited Examples from Default · {sharedExamples.length}
                    </span>
                    {onSelectChannel && (
                      <button
                        type="button"
                        onClick={() => void onSelectChannel("__DEFAULT__")}
                        className="cursor-pointer text-[10.5px] font-extrabold text-pink-700 underline"
                      >
                        Edit in Default →
                      </button>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {sharedExamples.map((ex, idx) => (
                      <div
                        key={ex.id ?? `shared-ex-${idx}`}
                        className="rounded-2xl bg-white/80 px-3 py-2 text-[11.5px]"
                      >
                        <p className="font-bold text-slate-600">
                          Q: <span className="text-[#180C3D]">{ex.customerMessage}</span>
                        </p>
                        <p className="font-bold text-fuchsia-700">
                          A: <span className="text-slate-700">{ex.approvedReply}</span>
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Glossy Dark-Berry Jelly Reply Simulator */}
          <aside className="xl:col-span-5">
            <form
              onSubmit={runSimulator}
              className="jelly-dark-berry sticky top-24 space-y-4 rounded-[30px] p-5 text-white sm:p-6"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-[18px] bg-white/15 shadow-inner">
                  <Bot className="h-5 w-5 text-fuchsia-300" />
                </span>
                <div>
                  <h4 className="font-display text-lg text-white">Live Reply Simulator</h4>
                  <p className="text-[11px] text-violet-200/85">
                    Test unsaved FAQ rules, tone &amp; examples instantly
                  </p>
                </div>
              </div>

              <textarea
                rows={4}
                value={simMsg}
                onChange={(e) => setSimMsg(e.target.value)}
                placeholder="Type a sample customer WhatsApp message..."
                className="jelly-input-dark w-full resize-none rounded-[24px] px-4 py-3 text-sm placeholder:text-violet-200/60"
              />

              <button
                type="submit"
                disabled={simLoading || simMsg.trim().length < 2}
                className="jelly-pill inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full py-3 text-xs font-extrabold text-[#1E0E4A] disabled:opacity-50"
              >
                {simLoading ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-fuchsia-600" />
                )}
                Test AI Response
              </button>

              {simResult && (
                <div className="space-y-2 rounded-[22px] border border-white/20 bg-white/12 p-4 text-xs backdrop-blur-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-fuchsia-500/35 px-2.5 py-0.5 text-[10px] font-black uppercase text-fuchsia-100">
                      Source: {simResult.source}
                    </span>
                    <span className="font-black text-emerald-300 tabular-nums">
                      {Math.round(simResult.confidence * 100)}% confidence
                    </span>
                  </div>
                  <p className="leading-relaxed text-white">
                    {simResult.shouldReply === false
                      ? "(No reply sent — user acknowledged/closed the conversation)"
                      : simResult.reply ||
                        (simResult.mediaType && simResult.mediaType !== "NONE"
                          ? `(Sends ${simResult.mediaType.toLowerCase()} attachment)`
                          : "(No reply drafted — review required)")}
                  </p>
                  {simResult.mediaType === "IMAGE" && simResult.mediaUrl && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={simResult.mediaUrl}
                      alt="Simulated image reply"
                      className="max-h-40 w-auto rounded-xl border border-white/25"
                    />
                  )}
                  {simResult.mediaType === "LOCATION" &&
                    typeof simResult.locationLat === "number" &&
                    typeof simResult.locationLng === "number" && (
                      <a
                        href={`https://maps.google.com/?q=${encodeURIComponent(
                          `${simResult.locationLat},${simResult.locationLng}`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/25 px-3 py-1.5 text-[11px] font-bold text-emerald-200 hover:underline"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        {simResult.locationName ||
                          `${simResult.locationLat.toFixed(4)}, ${simResult.locationLng.toFixed(4)}`}
                      </a>
                    )}
                  {simResult.mediaType === "VOICE" && simResult.mediaUrl && (
                    <audio controls src={simResult.mediaUrl} className="h-8 w-full" />
                  )}
                  {simResult.reason && (
                    <p className="text-[11px] text-violet-200/90">{simResult.reason}</p>
                  )}
                  <p className="pt-1 text-[10.5px] font-bold text-emerald-200">
                    {simResult.shouldReply === false
                      ? "→ Would stay silent (no duplicate/loop reply)"
                      : simResult.needsReview || settings.mode === "REVIEW"
                        ? "→ Would enter Logs & Review queue"
                        : "→ Would auto-send live via WhatsApp"}
                  </p>
                </div>
              )}
            </form>
          </aside>
        </div>
      )}

      {/* Step 5: Logs & Review Queue */}
      {activeStep === "logs" && (
        <section className="jelly-surface p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="jelly-text-display text-[22px] text-[#240B52]">
                {isSpecificChannel
                  ? `Logs & Review · ${activeChannel?.label ?? "Number"} (${data.events.length})`
                  : `Conversation Logs & Review Queue (${data.events.length})`}
              </h3>
              <p className="text-xs text-slate-600">
                {isSpecificChannel
                  ? `Showing messages strictly for ${scopeLabel}.`
                  : "Showing inbound & AI replies across all connected WhatsApp numbers."}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onStepChange("chats")}
                className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold text-violet-800"
              >
                <MessagesSquare className="h-3.5 w-3.5" />
                Live Chats
              </button>
              <button
                type="button"
                onClick={() => void onReload({ silent: true })}
                className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold text-violet-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </div>
          </div>

          {data.events.length === 0 ? (
            <div className="jelly-card-violet flex flex-col items-center justify-center gap-2 rounded-[26px] py-12 text-center">
              <MessageCircle className="h-9 w-9 text-violet-400" />
              <p className="text-sm font-extrabold text-[#180C3D]">
                No WhatsApp AI events yet
              </p>
              <p className="max-w-xs text-xs text-slate-600">
                Once WhatsApp is linked and AI Reply is turned On, inbound messages appear here in real time.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {data.events.map((ev) => {
                const isPending = ev.status === "PENDING_REVIEW";
                const draft = eventDrafts[ev.id] ?? ev.suggestedReply ?? "";
                return (
                  <article
                    key={ev.id}
                    className={`space-y-2.5 rounded-[24px] p-4 ${
                      ev.status === "SENT"
                        ? "jelly-card-mint"
                        : isPending
                          ? "jelly-card-amber"
                          : "jelly-card-violet"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-[#180C3D]">
                          {ev.contactWaId.replace(/@.*/, "")}
                        </span>
                        {ev.channelLabel && (
                          <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] font-extrabold text-[#4C1D95] shadow-xs">
                            {ev.channelLabel}
                          </span>
                        )}
                        <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-[10px] font-black text-violet-700">
                          {ev.source}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                            ev.status === "SENT"
                              ? "bg-emerald-600 text-white"
                              : isPending
                                ? "bg-amber-600 text-white"
                                : "bg-slate-600 text-white"
                          }`}
                        >
                          {ev.status === "SKIPPED" ? "SKIPPED (DONE)" : ev.status}
                        </span>
                      </div>
                      {typeof ev.confidence === "number" && (
                        <span className="text-[11px] font-bold text-slate-600 tabular-nums">
                          {Math.round(ev.confidence * 100)}% confidence
                        </span>
                      )}
                    </div>

                    <p className="jelly-bubble-in rounded-[18px] px-3.5 py-2.5 text-xs text-[#180C3D]">
                      {ev.customerMessage}
                    </p>

                    {ev.errorCode && (
                      <p className="rounded-full bg-white/80 px-3.5 py-1.5 text-[11px] font-bold text-rose-700">
                        Reason: {ev.errorCode}
                      </p>
                    )}

                    {isPending ? (
                      <div className="space-y-2">
                        <textarea
                          rows={2}
                          value={draft}
                          onChange={(e) =>
                            setEventDrafts((prev) => ({
                              ...prev,
                              [ev.id]: e.target.value,
                            }))
                          }
                          placeholder="Type or edit reply before sending..."
                          className="jelly-input w-full resize-none rounded-[18px] px-3.5 py-2.5 text-xs"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={busyEventId === ev.id}
                            onClick={() => void handleEventAction(ev, "dismiss")}
                            className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-[11px] font-bold text-slate-700"
                          >
                            <X className="h-3 w-3" />
                            Dismiss
                          </button>
                          <button
                            type="button"
                            disabled={busyEventId === ev.id || !draft.trim()}
                            onClick={() => void handleEventAction(ev, "send")}
                            className="jelly-pill-mint inline-flex cursor-pointer items-center gap-1 rounded-full px-4 py-1.5 text-[11px] font-extrabold disabled:opacity-50"
                          >
                            <Send className="h-3 w-3" />
                            Approve &amp; Send
                          </button>
                        </div>
                      </div>
                    ) : (
                      ev.sentReply && (
                        <p className="jelly-bubble-out rounded-[18px] px-3.5 py-2.5 text-xs">
                          <strong>Sent:</strong> {ev.sentReply}
                        </p>
                      )
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
