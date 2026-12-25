"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { upload } from "@vercel/blob/client";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bold,
  Check,
  CheckCircle2,
  CornerDownLeft,
  ExternalLink,
  FileText,
  Globe,
  Image as ImageIcon,
  Italic,
  List,
  Loader2,
  MessageCircle,
  Phone,
  Plus,
  Rocket,
  Save,
  ShieldCheck,
  Smartphone,
  Smile,
  Sparkles,
  Strikethrough,
  Trash2,
  Undo2,
  UploadCloud,
  Wand2,
  X,
} from "lucide-react";
import { CampaignPreviewPhone } from "@/components/campaigns/CampaignPreviewPhone";
import {
  ActionTypeValue,
  CHANNEL_CATALOG,
  CHANNEL_LABEL_MAP,
  CampaignActionDraft,
  CampaignDetailRecord,
  CampaignTypeValue,
  ChannelValue,
  EMOJI_PALETTE,
  GOAL_OPTIONS,
  MessagingCapabilitiesPayload,
  STUDIO_MEDIA_PRESETS,
  WHATSAPP_TEMPLATE_LANGUAGES,
  isAdChannel,
  isSocialChannel,
  parseCampaignActions,
  slugifyTemplateLabel,
} from "@/components/campaigns/types";
import { ChannelBadge } from "@/components/ChannelBadge";
import { useWorkspace } from "@/components/WorkspaceProvider";
import {
  formatCurrency,
  fromMinorUnits,
  getCurrencyMeta,
  toMinorUnits,
} from "@/lib/format";
import { CAMPAIGN_CHANNELS, CAMPAIGN_TYPES } from "@/lib/validation";

type WizardStep = 1 | 2 | 3;

const STEPS: Array<{ id: WizardStep; title: string; subtitle: string }> = [
  { id: 1, title: "Goal & Channel", subtitle: "Name, objective & channel" },
  { id: 2, title: "Creative & Template", subtitle: "AI copy, media & buttons" },
  { id: 3, title: "Review & Submit", subtitle: "Send to Meta approval" },
];

const ACTION_TYPE_OPTIONS: Array<{
  value: ActionTypeValue;
  label: string;
  placeholder: string;
  targetPlaceholder: string;
}> = [
  {
    value: "VISIT_WEBSITE",
    label: "Visit website",
    placeholder: "e.g., Shop collection",
    targetPlaceholder: "https://yourbrand.com/offer",
  },
  {
    value: "CALL_PHONE",
    label: "Call phone",
    placeholder: "e.g., Call store",
    targetPlaceholder: "+919876543210",
  },
  {
    value: "QUICK_REPLY",
    label: "Quick reply",
    placeholder: "e.g., Interested",
    targetPlaceholder: "",
  },
];

async function compressImageToDataUrl(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
    throw new Error("Please select a PNG, JPEG, WebP, or GIF image.");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("Image file must be smaller than 10 MB.");
  }
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read selected image."));
    reader.readAsDataURL(file);
  });
  if (rawDataUrl.length <= 650_000 || file.type === "image/gif") {
    return rawDataUrl;
  }
  return new Promise<string>((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      const maxDim = 1200;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.86));
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

function computeSmsSegments(text: string): { chars: number; segments: number } {
  const chars = text.length;
  if (chars === 0) return { chars: 0, segments: 0 };
  const isUnicode = /[^\x00-\x7F]/.test(text);
  const single = isUnicode ? 70 : 160;
  const multi = isUnicode ? 67 : 153;
  return { chars, segments: chars <= single ? 1 : Math.ceil(chars / multi) };
}

export function CampaignWizard({
  mode,
  campaignId,
}: {
  mode: "create" | "edit";
  campaignId?: string;
}) {
  const router = useRouter();
  const { user } = useWorkspace();
  const currencyMeta = getCurrencyMeta(user.currency);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [step, setStep] = useState<WizardStep>(1);
  const [loadingInitial, setLoadingInitial] = useState(mode === "edit");
  const [initialError, setInitialError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(campaignId ?? null);

  // Step 1: Goal & Channel (No audience step!)
  const [name, setName] = useState("");
  const [type, setType] = useState<CampaignTypeValue>("PROMOTIONAL");
  const [channel, setChannel] = useState<ChannelValue>("WHATSAPP");
  const [providerMode, setProviderMode] = useState<"CLOUD_API" | "QR_DEVICE">("CLOUD_API");
  const [deviceSessionId, setDeviceSessionId] = useState<string>("");
  const [budgetMajor, setBudgetMajor] = useState("0");

  // Step 2: Creative & Meta Template
  const [messageCategory, setMessageCategory] = useState<"MARKETING" | "UTILITY">("MARKETING");
  const [templateNameCustom, setTemplateNameCustom] = useState("");
  const [templateLanguage, setTemplateLanguage] = useState("en_US");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [footerText, setFooterText] = useState("");
  const [mediaType, setMediaType] = useState<"NONE" | "IMAGE">("IMAGE");
  const [mediaUrl, setMediaUrl] = useState("");
  const [actions, setActions] = useState<CampaignActionDraft[]>([
    { id: "action-1", type: "VISIT_WEBSITE", label: "", url: "" },
  ]);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);

  // Optional non-WhatsApp handoffs
  const [createLinkedSocialPost, setCreateLinkedSocialPost] = useState(true);
  const [createLinkedAd, setCreateLinkedAd] = useState(true);

  // Inline AI Copywriter & Polish
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiTone, setAiTone] = useState<
    "FRIENDLY" | "PROMOTIONAL" | "URGENT" | "PROFESSIONAL" | "CASUAL" | "LUXURY"
  >("PROMOTIONAL");
  const [aiLanguage, setAiLanguage] = useState<"ENGLISH" | "HINGLISH" | "HINDI">(
    "ENGLISH"
  );
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiRewritingStyle, setAiRewritingStyle] = useState<string | null>(null);
  const [aiBadge, setAiBadge] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiVariants, setAiVariants] = useState<
    Array<{
      angle: string;
      subject: string;
      description: string;
      footerText: string;
      ctaLabel: string;
    }>
  >([]);
  const [activeVariantIdx, setActiveVariantIdx] = useState(0);
  const [undoSnapshot, setUndoSnapshot] = useState<{
    subject: string;
    description: string;
    footerText: string;
    ctaLabel: string;
  } | null>(null);

  // Remote workspace state
  const [capabilities, setCapabilities] =
    useState<MessagingCapabilitiesPayload | null>(null);
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingMode, setSavingMode] = useState<"DRAFT" | "SUBMIT_META" | "SEND_NOW" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stepNotice, setStepNotice] = useState<string | null>(null);

  const isWhatsApp = channel === "WHATSAPP";
  const isSocial = isSocialChannel(channel);
  const isAd = isAdChannel(channel);

  const derivedTemplateSlug = useMemo(
    () => slugifyTemplateLabel(templateNameCustom.trim() || name.trim() || "campaign_template"),
    [templateNameCustom, name]
  );

  // Load workspace capabilities
  useEffect(() => {
    let active = true;
    fetch("/api/messaging/capabilities", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const cap = data as MessagingCapabilitiesPayload;
        setCapabilities(cap);
        if (cap.channels.whatsappQrDevices.length > 0) {
          setDeviceSessionId((cur) => cur || cap.channels.whatsappQrDevices[0].id);
        }
        if (
          mode === "create" &&
          !cap.channels.whatsappCloud.connected &&
          cap.channels.whatsappQrDevices.length > 0
        ) {
          setProviderMode("QR_DEVICE");
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [mode]);

  // Load existing campaign when editing
  useEffect(() => {
    if (mode !== "edit" || !campaignId) return;
    let active = true;
    (async () => {
      setLoadingInitial(true);
      setInitialError(null);
      try {
        const res = await fetch(`/api/campaigns/${campaignId}`, { cache: "no-store" });
        const data = await res.json();
        if (!active) return;
        if (!res.ok || !data.campaign) {
          setInitialError(data.error ?? "Campaign could not be found.");
          return;
        }
        const camp = data.campaign as CampaignDetailRecord;
        setEditingId(camp.id);
        setName(camp.name);
        if (CAMPAIGN_TYPES.includes(camp.type as CampaignTypeValue)) {
          setType(camp.type as CampaignTypeValue);
        }
        if (CAMPAIGN_CHANNELS.includes(camp.channel as ChannelValue)) {
          setChannel(camp.channel as ChannelValue);
        }
        setBudgetMajor(String(fromMinorUnits(camp.budgetCents || 0, user.currency)));
        setDescription(camp.description ?? "");
        setFooterText(camp.footerText ?? "");
        setMediaType(camp.mediaUrl ? "IMAGE" : camp.mediaType === "IMAGE" ? "IMAGE" : "NONE");
        setMediaUrl(camp.mediaUrl ?? "");
        const parsedActions = parseCampaignActions(camp.actionsJson);
        setActions(
          parsedActions.length > 0
            ? parsedActions
            : [{ id: "action-1", type: "VISIT_WEBSITE", label: "", url: "" }]
        );
        if (camp.metaTemplate) {
          if (camp.metaTemplate.name) setTemplateNameCustom(camp.metaTemplate.name);
          if (camp.metaTemplate.language) setTemplateLanguage(camp.metaTemplate.language);
          if (camp.metaTemplate.category === "UTILITY" || camp.metaTemplate.category === "MARKETING") {
            setMessageCategory(camp.metaTemplate.category);
          }
          if (camp.metaTemplate.providerMode === "QR_DEVICE") {
            setProviderMode("QR_DEVICE");
          } else if (camp.metaTemplate.providerMode === "CLOUD_API") {
            setProviderMode("CLOUD_API");
          }
          if (camp.metaTemplate.deviceSessionId) {
            setDeviceSessionId(camp.metaTemplate.deviceSessionId);
          }
        }
        const latestBm = camp.bulkMessages?.[0];
        if (latestBm?.subject) setSubject(latestBm.subject);
      } catch {
        if (active) setInitialError("Failed to load campaign details.");
      } finally {
        if (active) setLoadingInitial(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [mode, campaignId, user.currency]);

  const channelStatusInfo = useCallback(
    (ch: ChannelValue): { ready: boolean; badge: string; setupHref?: string } => {
      if (!capabilities) return { ready: false, badge: "Checking..." };
      if (ch === "WHATSAPP") {
        const hasCloud = capabilities.channels.whatsappCloud.connected;
        const qrCount = capabilities.channels.whatsappQrDevices.length;
        if (hasCloud && qrCount > 0) return { ready: true, badge: "Cloud API + QR ready" };
        if (hasCloud) return { ready: true, badge: "Cloud API ready" };
        if (qrCount > 0) return { ready: true, badge: `${qrCount} QR phone ready` };
        return { ready: false, badge: "Connect WhatsApp", setupHref: "/integrations" };
      }
      if (ch === "EMAIL") {
        return capabilities.channels.emailSendgrid.connected
          ? { ready: true, badge: "SendGrid ready" }
          : { ready: false, badge: "Connect SendGrid", setupHref: "/integrations" };
      }
      if (ch === "SMS") {
        return capabilities.channels.smsTwilio.connected
          ? { ready: true, badge: "Twilio ready" }
          : { ready: false, badge: "Connect Twilio", setupHref: "/integrations" };
      }
      if (isSocialChannel(ch)) return { ready: true, badge: "Social Studio link" };
      return { ready: true, badge: "Ads Tracker ready" };
    },
    [capabilities]
  );

  const applyDescriptionFormat = (
    prefix: string,
    suffix: string,
    fallbackText: string
  ) => {
    const el = textareaRef.current;
    if (!el) {
      setDescription((prev) => `${prev}${prefix}${fallbackText}${suffix}`);
      return;
    }
    const start = el.selectionStart ?? description.length;
    const end = el.selectionEnd ?? description.length;
    const selected = description.slice(start, end) || fallbackText;
    const next = description.slice(0, start) + prefix + selected + suffix + description.slice(end);
    setDescription(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + prefix.length + selected.length + suffix.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const insertToken = (token: string) => {
    const el = textareaRef.current;
    if (!el) {
      setDescription((prev) => `${prev}${token}`);
      return;
    }
    const start = el.selectionStart ?? description.length;
    const end = el.selectionEnd ?? description.length;
    const next = description.slice(0, start) + token + description.slice(end);
    setDescription(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + token.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploadingMedia(true);
    try {
      try {
        const blob = await upload(file.name, file, {
          access: "public",
          handleUploadUrl: "/api/social/upload",
        });
        if (blob?.url) {
          setMediaType("IMAGE");
          setMediaUrl(blob.url);
          return;
        }
      } catch {
        // Fallback to local compressed image
      }
      const dataUrl = await compressImageToDataUrl(file);
      setMediaType("IMAGE");
      setMediaUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload image.");
    } finally {
      setUploadingMedia(false);
      e.target.value = "";
    }
  };

  const applyAiVariant = (
    variant: {
      angle: string;
      subject: string;
      description: string;
      footerText: string;
      ctaLabel: string;
    },
    idx: number,
    saveUndo = true
  ) => {
    if (saveUndo && (description.trim() || subject.trim())) {
      setUndoSnapshot({
        subject,
        description,
        footerText,
        ctaLabel: actions[0]?.label ?? "",
      });
    }
    if (variant.subject && channel === "EMAIL") setSubject(variant.subject);
    if (variant.description) setDescription(variant.description);
    if (variant.footerText) setFooterText(variant.footerText);
    if (variant.ctaLabel) {
      setActions((prev) => {
        const next = [...prev];
        if (next.length === 0) {
          return [{ id: "action-ai", type: "VISIT_WEBSITE", label: variant.ctaLabel, url: "" }];
        }
        next[0] = { ...next[0], label: variant.ctaLabel };
        return next;
      });
    }
    setActiveVariantIdx(idx);
  };

  const handleGenerateAiCopy = async () => {
    const prompt =
      aiPrompt.trim() ||
      `${name.trim() || "Special campaign"} for ${CHANNEL_LABEL_MAP[channel]}`;
    setAiGenerating(true);
    setAiError(null);
    setAiBadge(null);
    try {
      const res = await fetch("/api/campaigns/ai-copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "GENERATE",
          name: name.trim(),
          channel,
          type,
          prompt,
          tone: aiTone,
          language: aiLanguage,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error ?? "Could not generate AI copy.");
        return;
      }
      const list =
        Array.isArray(data.variants) && data.variants.length > 0
          ? (data.variants as typeof aiVariants)
          : [
              {
                angle: data.angle || "Draft",
                subject: data.subject || "",
                description: data.description || "",
                footerText: data.footerText || "",
                ctaLabel: data.ctaLabel || "",
              },
            ];
      setAiVariants(list);
      applyAiVariant(list[0], 0, true);
      setAiBadge(data.model ? `Gemini AI · ${data.model}` : "Drafted with Gemini AI");
    } catch {
      setAiError("Network error while contacting Gemini AI.");
    } finally {
      setAiGenerating(false);
    }
  };

  const handleAiRewrite = async (
    rewriteStyle:
      | "FIX_GRAMMAR"
      | "SHORTER"
      | "PERSUASIVE"
      | "FRIENDLY"
      | "URGENT"
      | "ADD_EMOJIS"
      | "EXPAND"
      | "PROFESSIONAL",
    languageOverride?: "ENGLISH" | "HINGLISH" | "HINDI"
  ) => {
    if (description.trim().length < 2) {
      setAiError("Write or generate some text first before polishing.");
      return;
    }
    setAiRewritingStyle(languageOverride ? `LANG_${languageOverride}` : rewriteStyle);
    setAiError(null);
    try {
      const res = await fetch("/api/campaigns/ai-copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "REWRITE",
          name: name.trim(),
          channel,
          type,
          tone: aiTone,
          language: languageOverride ?? aiLanguage,
          rewriteStyle,
          currentSubject: subject,
          currentText: description,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error ?? "AI polish failed.");
        return;
      }
      applyAiVariant(
        {
          angle: data.angle || "Polished",
          subject: data.subject || subject,
          description: data.description || description,
          footerText: data.footerText || footerText,
          ctaLabel: data.ctaLabel || actions[0]?.label || "",
        },
        0,
        true
      );
      if (languageOverride) setAiLanguage(languageOverride);
      setAiBadge(data.model ? `Polished · ${data.model}` : "Polished with Gemini AI");
    } catch {
      setAiError("Network error while polishing text.");
    } finally {
      setAiRewritingStyle(null);
    }
  };

  const handleUndoAi = () => {
    if (!undoSnapshot) return;
    setSubject(undoSnapshot.subject);
    setDescription(undoSnapshot.description);
    setFooterText(undoSnapshot.footerText);
    if (undoSnapshot.ctaLabel) {
      setActions((prev) => {
        if (prev.length === 0) return prev;
        const next = [...prev];
        next[0] = { ...next[0], label: undoSnapshot.ctaLabel };
        return next;
      });
    }
    setUndoSnapshot(null);
  };

  const handleAddAction = () => {
    if (actions.length >= 3) return;
    setActions((prev) => [
      ...prev,
      { id: `action-${Date.now()}`, type: "VISIT_WEBSITE", label: "", url: "" },
    ]);
  };

  const handleUpdateAction = (id: string, patch: Partial<CampaignActionDraft>) => {
    setActions((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  };

  const handleRemoveAction = (id: string) => {
    setActions((prev) => {
      if (prev.length === 1) {
        return [{ id: prev[0].id, type: "VISIT_WEBSITE", label: "", url: "" }];
      }
      return prev.filter((a) => a.id !== id);
    });
  };

  const goToStep = (next: WizardStep) => {
    setStepNotice(null);
    setError(null);
    if (next > step && name.trim().length < 2) {
      setStepNotice("Give your campaign a name (at least 2 characters) to continue.");
      return;
    }
    setStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (submitMode: "DRAFT" | "SUBMIT_META" | "SEND_NOW") => {
    setError(null);
    setStepNotice(null);
    if (name.trim().length < 2) {
      setStep(1);
      setStepNotice("Please enter a campaign name first.");
      return;
    }
    if (isWhatsApp && submitMode === "SUBMIT_META" && description.trim().length < 4) {
      setStep(2);
      setStepNotice("Write your WhatsApp message body before submitting to Meta.");
      return;
    }

    setSaving(true);
    setSavingMode(submitMode);
    try {
      const budgetNum = Number(budgetMajor || "0");
      const budgetCents =
        Number.isFinite(budgetNum) && budgetNum >= 0
          ? toMinorUnits(budgetNum, user.currency)
          : 0;

      const cleanedActions = actions
        .filter((a) => a.label.trim().length > 0)
        .map((a) => ({
          type: a.type,
          label: a.label.trim(),
          ...(a.url.trim() ? { url: a.url.trim() } : {}),
        }));

      const res = await fetch("/api/campaigns/launch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaignId: editingId ?? undefined,
          mode: submitMode,
          name: name.trim(),
          channel,
          type,
          budgetCents,
          description: description.trim(),
          subject: channel === "EMAIL" ? subject.trim() || null : null,
          footerText: footerText.trim() || undefined,
          mediaType,
          mediaUrl: mediaType === "IMAGE" && mediaUrl ? mediaUrl : undefined,
          actions: cleanedActions,
          messageCategory,
          providerMode: isWhatsApp ? providerMode : "AUTO",
          deviceSessionId:
            isWhatsApp && providerMode === "QR_DEVICE"
              ? deviceSessionId || null
              : null,
          templateName: isWhatsApp ? derivedTemplateSlug : null,
          templateLanguage: isWhatsApp ? templateLanguage : null,
          createLinkedSocialPost: isSocial ? createLinkedSocialPost : false,
          createLinkedAd: isAd ? createLinkedAd : false,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not save campaign.");
        return;
      }

      const targetId = data.campaign?.id ?? editingId;
      if (targetId) {
        router.push(`/campaigns/${targetId}`);
        router.refresh();
      } else {
        router.push("/campaigns");
      }
    } catch {
      setError("Network error while saving campaign.");
    } finally {
      setSaving(false);
      setSavingMode(null);
    }
  };

  const smsStats = useMemo(() => computeSmsSegments(description), [description]);
  const senderStatus = channelStatusInfo(channel);
  const cloudConnected = Boolean(capabilities?.channels.whatsappCloud.connected);
  const qrDevices = capabilities?.channels.whatsappQrDevices ?? [];
  const usingQrChannel = isWhatsApp && providerMode === "QR_DEVICE";
  const selectedQrDevice = qrDevices.find((d) => d.id === deviceSessionId) ?? qrDevices[0] ?? null;
  const usingDataUrlMedia = mediaType === "IMAGE" && mediaUrl.startsWith("data:");
  const budgetMinorPreview = (() => {
    const num = Number(budgetMajor || "0");
    return Number.isFinite(num) && num >= 0 ? toMinorUnits(num, user.currency) : 0;
  })();

  const readinessItems = [
    {
      label: "Campaign name & goal",
      ok: name.trim().length >= 2,
      detail: name.trim() || "Missing name",
    },
    {
      label: isWhatsApp
        ? usingQrChannel
          ? "Selected Linked QR Phone"
          : "Meta Cloud API connection"
        : "Channel sender",
      ok: !isWhatsApp || (usingQrChannel ? Boolean(selectedQrDevice) : cloudConnected),
      detail: isWhatsApp
        ? usingQrChannel
          ? selectedQrDevice
            ? `${selectedQrDevice.label}${selectedQrDevice.phoneLabel ? ` (${selectedQrDevice.phoneLabel})` : ""} · Free, no Meta review needed`
            : "No QR phone linked"
          : cloudConnected
            ? `${capabilities?.channels.whatsappCloud.displayName || "Official Cloud API"} · Ready for Meta review`
            : "Not connected (connect under Integrations)"
        : senderStatus.badge,
      href: !isWhatsApp
        ? senderStatus.setupHref
        : usingQrChannel
          ? selectedQrDevice ? undefined : "/automation"
          : cloudConnected ? undefined : "/integrations",
    },
    {
      label: "Message creative",
      ok: description.trim().length >= 4,
      detail: description.trim()
        ? `${description.trim().length} chars ready`
        : "Add message copy or generate with AI",
    },
    {
      label: isWhatsApp ? "Header image" : "Media attachment",
      ok: mediaType === "NONE" || !usingDataUrlMedia || !isWhatsApp || usingQrChannel,
      detail:
        mediaType === "NONE"
          ? "Text-only message"
          : usingDataUrlMedia && isWhatsApp && !usingQrChannel
            ? "Use a public HTTPS image URL for Meta review"
            : "Image ready",
    },
  ];

  if (loadingInitial) {
    return (
      <div className="jelly-surface flex min-h-[420px] flex-col items-center justify-center gap-3 p-10">
        <Loader2 className="h-7 w-7 animate-spin text-violet-600" />
        <p className="text-sm font-bold text-slate-700">Loading campaign studio...</p>
      </div>
    );
  }

  if (initialError) {
    return (
      <div className="jelly-surface mx-auto max-w-xl p-10 text-center">
        <AlertTriangle className="mx-auto h-9 w-9 text-rose-500" />
        <h1 className="jelly-text-display mt-3 text-2xl text-slate-900">Campaign unavailable</h1>
        <p className="mt-1 text-sm text-slate-600">{initialError}</p>
        <Link
          href="/campaigns"
          className="jelly-pill-active mt-5 inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Campaigns</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-12">
      {/* Studio Top Bar + 3-Step Rail */}
      <div className="jelly-studio-canvas">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href={editingId ? `/campaigns/${editingId}` : "/campaigns"}
              className="jelly-btn-icon flex h-11 w-11 items-center justify-center rounded-full text-violet-700"
              aria-label="Back to campaigns"
            >
              <ArrowLeft className="h-5 w-5" strokeWidth={2.4} />
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="jelly-text-display text-2xl text-[#1E103D] sm:text-[28px]">
                  {mode === "edit" ? "Edit Campaign" : "New Campaign"}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full border border-white bg-white/80 px-2.5 py-0.5 text-[11px] font-bold text-violet-700 shadow-2xs">
                  <Sparkles className="h-3 w-3 text-fuchsia-500" />
                  <span>Step {step} of 3</span>
                </span>
              </div>
              <p className="text-xs font-semibold text-slate-600">
                Design first, submit to Meta for approval, then pick recipients &amp; channel when approved.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMobilePreviewOpen(true)}
              className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs xl:hidden"
            >
              <ImageIcon className="h-3.5 w-3.5 text-fuchsia-600" />
              <span>Preview</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSubmit("DRAFT")}
              className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs disabled:opacity-60"
            >
              {saving && savingMode === "DRAFT" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5 text-violet-600" />
              )}
              <span>Save Draft</span>
            </button>
          </div>
        </div>

        {/* Interactive 3-Step Rail */}
        <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {STEPS.map((s) => {
            const isCurrent = step === s.id;
            const isDone = step > s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => goToStep(s.id)}
                className={`flex cursor-pointer items-center gap-2.5 rounded-[22px] p-3 text-left transition ${
                  isCurrent
                    ? "jelly-pill-active text-white"
                    : isDone
                      ? "jelly-card-mint hover:-translate-y-0.5"
                      : "border-2 border-white/90 bg-white/65 hover:bg-white/90"
                }`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                    isCurrent
                      ? "bg-white/25 text-white ring-1 ring-white/50"
                      : isDone
                        ? "bg-emerald-500 text-white shadow-xs"
                        : "bg-violet-100 text-violet-700"
                  }`}
                >
                  {isDone ? <Check className="h-4 w-4" strokeWidth={3} /> : s.id}
                </span>
                <div className="min-w-0">
                  <div className={`truncate text-xs font-extrabold ${isCurrent ? "text-white" : "text-slate-900"}`}>
                    {s.title}
                  </div>
                  <div className={`truncate text-[10.5px] font-medium ${isCurrent ? "text-violet-100" : "text-slate-500"}`}>
                    {s.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {(error || stepNotice) && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border-2 border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700 shadow-sm"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
          <span className="flex-1">{error || stepNotice}</span>
          <button type="button" onClick={() => { setError(null); setStepNotice(null); }}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-8">
          {/* STEP 1: GOAL & CHANNEL */}
          {step === 1 && (
            <div className="jelly-surface space-y-6 p-5 sm:p-7">
              <div>
                <label
                  htmlFor="wizard-campaign-name"
                  className="mb-2 block text-xs font-extrabold uppercase tracking-wider text-violet-700"
                >
                  Campaign Name
                </label>
                <input
                  id="wizard-campaign-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Festive Diamond Drop"
                  className="jelly-input w-full rounded-2xl px-4 py-3.5 text-sm sm:text-base"
                />
              </div>

              <div>
                <span className="mb-2.5 block text-xs font-extrabold uppercase tracking-wider text-violet-700">
                  Choose Goal
                </span>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {GOAL_OPTIONS.map((goal) => {
                    const selected = type === goal.value;
                    return (
                      <button
                        key={goal.value}
                        type="button"
                        onClick={() => {
                          setType(goal.value);
                          if (goal.value === "UTILITY" || goal.value === "TRANSACTIONAL") {
                            setMessageCategory("UTILITY");
                          } else {
                            setMessageCategory("MARKETING");
                          }
                        }}
                        className={`flex cursor-pointer items-start gap-3 rounded-[24px] p-4 text-left transition ${goal.cardClass} ${
                          selected
                            ? "ring-3 ring-violet-500/70 -translate-y-0.5"
                            : "opacity-80 hover:opacity-100"
                        }`}
                      >
                        <span className="text-2xl leading-none">{goal.emoji}</span>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-extrabold text-slate-900">{goal.label}</div>
                          <div className="mt-0.5 text-[11px] leading-snug text-slate-600">{goal.desc}</div>
                        </div>
                        {selected && (
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white">
                            <Check className="h-3 w-3" strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-4">
                <div className="text-xs font-extrabold uppercase tracking-wider text-violet-700">
                  Pick Channel
                </div>
                {(
                  [
                    { key: "MESSAGING", title: "Direct Messaging (WhatsApp submits to Meta approval first)" },
                    { key: "SOCIAL", title: "Social Content (Synced to Content Studio)" },
                    { key: "ADS", title: "Paid Ads (Linked to Ads Manager)" },
                  ] as const
                ).map((group) => (
                  <div key={group.key}>
                    <p className="mb-2 text-[11px] font-bold text-slate-500">{group.title}</p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {CHANNEL_CATALOG.filter((c) => c.group === group.key).map((item) => {
                        const selected = channel === item.value;
                        const info = channelStatusInfo(item.value);
                        return (
                          <button
                            key={item.value}
                            type="button"
                            onClick={() => {
                              setChannel(item.value);
                              if (item.value === "WHATSAPP" && mediaType === "NONE") {
                                setMediaType("IMAGE");
                              }
                            }}
                            className={`flex cursor-pointer flex-col justify-between gap-2.5 rounded-[24px] p-4 text-left transition ${item.jellyCard} ${
                              selected
                                ? "ring-3 ring-violet-600/80 -translate-y-0.5"
                                : "opacity-80 hover:opacity-100"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <ChannelBadge channel={item.value} />
                              {selected && (
                                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-violet-600 text-white">
                                  <Check className="h-3 w-3" strokeWidth={3} />
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] leading-snug text-slate-600">{item.tagline}</p>
                            <span
                              className={`inline-flex w-fit items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                info.ready
                                  ? "border-emerald-200 bg-white/85 text-emerald-700"
                                  : "border-amber-200 bg-amber-50 text-amber-800"
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  info.ready ? "bg-emerald-500" : "bg-amber-500"
                                }`}
                              />
                              <span>{info.badge}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Explicit WhatsApp Channel Picker (shown when WhatsApp is selected) */}
              {isWhatsApp && (
                <div className="jelly-card-mint space-y-3 rounded-[24px] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="block text-xs font-extrabold uppercase tracking-wider text-emerald-950">
                        Select WhatsApp Channel
                      </span>
                      <p className="text-[11px] text-emerald-900/80">
                        Pick your Official WhatsApp Cloud API number or a paired Linked QR phone.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {/* Official Cloud API option */}
                    <button
                      type="button"
                      onClick={() => setProviderMode("CLOUD_API")}
                      className={`flex cursor-pointer flex-col gap-1.5 rounded-[20px] border-2 bg-white/90 p-3.5 text-left transition ${
                        providerMode === "CLOUD_API"
                          ? "border-emerald-600 ring-2 ring-emerald-500/35 shadow-sm"
                          : "border-white hover:border-emerald-200"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                          <MessageCircle className="h-4 w-4 text-emerald-600" />
                          <span>Official WhatsApp Cloud API</span>
                        </span>
                        {providerMode === "CLOUD_API" && (
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white">
                            <Check className="h-3 w-3" strokeWidth={3} />
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-600">
                        {cloudConnected
                          ? capabilities?.channels.whatsappCloud.displayName ||
                            `Connected (${capabilities?.channels.whatsappCloud.phoneNumberId || "WABA"})`
                          : "Not connected yet — connect under Integrations"}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            cloudConnected
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {cloudConnected ? "Connected" : "Setup needed"}
                        </span>
                        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                          Meta Approval + Wallet Billing
                        </span>
                      </div>
                    </button>

                    {/* Linked QR Phones */}
                    {qrDevices.length > 0 ? (
                      qrDevices.map((dev) => {
                        const selected =
                          providerMode === "QR_DEVICE" &&
                          (deviceSessionId === dev.id || (!deviceSessionId && qrDevices[0]?.id === dev.id));
                        return (
                          <button
                            key={dev.id}
                            type="button"
                            onClick={() => {
                              setProviderMode("QR_DEVICE");
                              setDeviceSessionId(dev.id);
                            }}
                            className={`flex cursor-pointer flex-col gap-1.5 rounded-[20px] border-2 bg-white/90 p-3.5 text-left transition ${
                              selected
                                ? "border-sky-600 ring-2 ring-sky-500/35 shadow-sm"
                                : "border-white hover:border-sky-200"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                                <Smartphone className="h-4 w-4 text-sky-600" />
                                <span className="truncate">{dev.label}</span>
                              </span>
                              {selected && (
                                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-600 text-white">
                                  <Check className="h-3 w-3" strokeWidth={3} />
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-600">
                              {dev.phoneLabel || "Linked WhatsApp Phone"}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                                Connected QR
                              </span>
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                Free · No Meta review
                              </span>
                            </div>
                          </button>
                        );
                      })
                    ) : (
                      <Link
                        href="/automation"
                        className="flex flex-col justify-between gap-1.5 rounded-[20px] border-2 border-dashed border-emerald-300 bg-white/60 p-3.5 text-left transition hover:bg-white"
                      >
                        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                          <Smartphone className="h-4 w-4 text-sky-600" />
                          <span>Pair a WhatsApp QR Phone</span>
                        </span>
                        <span className="text-[11px] text-slate-600">
                          No QR phone linked yet. Open Automation → Connect WhatsApp to link one.
                        </span>
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-sky-700">
                          <span>Connect QR Phone</span>
                          <ExternalLink className="h-3 w-3" />
                        </span>
                      </Link>
                    )}
                  </div>
                </div>
              )}

              <div className="jelly-card-violet flex flex-col gap-3 rounded-[24px] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <label htmlFor="wizard-budget" className="block text-xs font-extrabold text-slate-900">
                    Planned Budget ({currencyMeta.code} {currencyMeta.symbol})
                  </label>
                  <p className="text-[11px] text-slate-600">
                    Optional — actual WhatsApp Cloud API charges come per delivered message from your Wallet.
                  </p>
                </div>
                <input
                  id="wizard-budget"
                  type="number"
                  min="0"
                  step={currencyMeta.decimals === 0 ? "1" : "0.01"}
                  value={budgetMajor}
                  onChange={(e) => setBudgetMajor(e.target.value)}
                  className="jelly-input w-full rounded-2xl px-4 py-2.5 text-sm sm:w-44"
                />
              </div>
            </div>
          )}

          {/* STEP 2: CREATIVE & META TEMPLATE */}
          {step === 2 && (
            <div className="jelly-surface space-y-5 p-5 sm:p-7">
              {/* Inline AI Copywriter Card */}
              <div className="jelly-dark-berry space-y-3 rounded-[26px] p-4 sm:p-5 text-white">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Wand2 className="h-4 w-4 text-amber-300" />
                    <span className="jelly-text-display text-base sm:text-lg">
                      Write Campaign Text with Cielora AI
                    </span>
                  </div>
                  {aiBadge && (
                    <span className="rounded-full border border-emerald-300/40 bg-emerald-400/20 px-3 py-0.5 text-[10.5px] font-bold text-emerald-100">
                      {aiBadge}
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <input
                    type="text"
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (!aiGenerating) handleGenerateAiCopy();
                      }
                    }}
                    placeholder="Describe your offer, e.g. Download Apna POS and get 7 days free trial"
                    className="jelly-input-dark flex-1 rounded-full px-4 py-2.5 text-xs placeholder:text-violet-200/80"
                  />
                  <button
                    type="button"
                    disabled={aiGenerating}
                    onClick={handleGenerateAiCopy}
                    className="jelly-pill-mint inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-xs whitespace-nowrap disabled:opacity-60"
                  >
                    {aiGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    <span>{aiGenerating ? "Writing..." : "Generate 3 Texts"}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <span className="text-[10.5px] font-bold uppercase tracking-wide text-violet-200">Tone:</span>
                  {(
                    [
                      { id: "PROMOTIONAL", label: "Promo" },
                      { id: "FRIENDLY", label: "Friendly" },
                      { id: "URGENT", label: "Urgent" },
                      { id: "PROFESSIONAL", label: "Pro" },
                      { id: "CASUAL", label: "Casual" },
                      { id: "LUXURY", label: "Luxury" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setAiTone(t.id)}
                      className={`cursor-pointer rounded-full px-2.5 py-1 text-[10.5px] font-bold transition ${
                        aiTone === t.id ? "bg-white text-[#2B0F68]" : "bg-white/15 text-violet-100 hover:bg-white/25"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                  <span className="mx-1 hidden h-3.5 w-px bg-white/25 sm:inline-block" />
                  <span className="text-[10.5px] font-bold uppercase tracking-wide text-violet-200">Language:</span>
                  {(
                    [
                      { id: "ENGLISH", label: "English" },
                      { id: "HINGLISH", label: "Hinglish" },
                      { id: "HINDI", label: "हिंदी" },
                    ] as const
                  ).map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => setAiLanguage(lang.id)}
                      className={`cursor-pointer rounded-full px-2.5 py-1 text-[10.5px] font-bold transition ${
                        aiLanguage === lang.id ? "bg-amber-300 text-[#2B0F68]" : "bg-white/15 text-violet-100 hover:bg-white/25"
                      }`}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>

                {aiError && (
                  <div className="flex items-start gap-2 rounded-2xl border border-rose-300/40 bg-rose-500/25 px-3.5 py-2 text-[11.5px] font-semibold text-rose-50">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-200" />
                    <span className="flex-1">{aiError}</span>
                    <button type="button" onClick={() => setAiError(null)}>
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {aiVariants.length > 0 && (
                  <div className="grid grid-cols-1 gap-2 pt-1 md:grid-cols-3">
                    {aiVariants.map((variant, idx) => {
                      const selected = activeVariantIdx === idx;
                      return (
                        <button
                          key={`${variant.angle}-${idx}`}
                          type="button"
                          onClick={() => applyAiVariant(variant, idx, true)}
                          className={`flex cursor-pointer flex-col gap-1.5 rounded-2xl border p-3 text-left transition ${
                            selected ? "border-amber-300 bg-white text-slate-900 shadow-lg" : "border-white/20 bg-white/12 text-white hover:bg-white/20"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                                selected ? "bg-violet-100 text-violet-800" : "bg-white/20 text-amber-200"
                              }`}
                            >
                              {variant.angle}
                            </span>
                            {selected && <span className="text-[10px] font-extrabold text-emerald-600">Applied ✓</span>}
                          </div>
                          <p className={`line-clamp-3 text-[11px] leading-snug ${selected ? "text-slate-700" : "text-violet-100"}`}>
                            {variant.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* WhatsApp Meta Template Settings */}
              {isWhatsApp && (
                <div className="jelly-card-mint grid grid-cols-1 gap-3 rounded-[24px] p-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-extrabold text-emerald-950">
                      Meta Template Name
                    </label>
                    <input
                      type="text"
                      value={templateNameCustom}
                      onChange={(e) => setTemplateNameCustom(e.target.value)}
                      placeholder={derivedTemplateSlug}
                      className="jelly-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                    />
                    <span className="mt-0.5 block text-[10px] text-emerald-800">
                      Slug: <code>{derivedTemplateSlug}</code>
                    </span>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-extrabold text-emerald-950">
                      Category (Pricing)
                    </label>
                    <select
                      value={messageCategory}
                      onChange={(e) => setMessageCategory(e.target.value as "MARKETING" | "UTILITY")}
                      className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                    >
                      <option value="MARKETING">Marketing</option>
                      <option value="UTILITY">Utility</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-extrabold text-emerald-950">
                      Template Language
                    </label>
                    <select
                      value={templateLanguage}
                      onChange={(e) => setTemplateLanguage(e.target.value)}
                      className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                    >
                      {WHATSAPP_TEMPLATE_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>{l.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {channel === "EMAIL" && (
                <div>
                  <label htmlFor="wizard-email-subject" className="mb-1.5 block text-xs font-extrabold text-slate-900">
                    Email Subject Line
                  </label>
                  <input
                    id="wizard-email-subject"
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g., {{first_name}}, your VIP festive preview is inside"
                    className="jelly-input w-full rounded-2xl px-4 py-2.5 text-sm"
                  />
                </div>
              )}

              {/* Header Media */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-900">Header Media</span>
                  <div className="jelly-segmented inline-flex p-1">
                    <button
                      type="button"
                      onClick={() => setMediaType("NONE")}
                      className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold ${mediaType === "NONE" ? "jelly-pill-active text-white" : "text-slate-600"}`}
                    >
                      No media
                    </button>
                    <button
                      type="button"
                      onClick={() => setMediaType("IMAGE")}
                      className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold ${mediaType === "IMAGE" ? "jelly-pill-active text-white" : "text-slate-600"}`}
                    >
                      Image
                    </button>
                  </div>
                </div>

                {mediaType === "IMAGE" && (
                  <div className="space-y-2.5 rounded-[22px] border-2 border-white bg-white/70 p-3.5">
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={handleImagePick}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingMedia}
                        onClick={() => fileInputRef.current?.click()}
                        className="flex h-[74px] w-[132px] cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-violet-300 bg-violet-50/70 text-[11px] font-extrabold text-violet-700 hover:bg-violet-100/70"
                      >
                        <UploadCloud className="h-5 w-5" />
                        <span>{uploadingMedia ? "Uploading..." : "Upload image"}</span>
                      </button>

                      {mediaUrl && (
                        <div className="relative h-[74px] w-[132px] overflow-hidden rounded-2xl border-2 border-white shadow-sm">
                          <img src={mediaUrl} alt="Campaign creative" className="h-full w-full object-cover" />
                          <button
                            type="button"
                            onClick={() => setMediaUrl("")}
                            aria-label="Remove image"
                            className="absolute top-1.5 right-1.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-white text-slate-700 shadow-md hover:bg-rose-50 hover:text-rose-600"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}

                      <input
                        type="url"
                        value={mediaUrl.startsWith("data:") ? "" : mediaUrl}
                        onChange={(e) => setMediaUrl(e.target.value)}
                        placeholder="Public https:// JPEG or PNG URL"
                        className="jelly-input min-w-[200px] flex-1 rounded-xl px-3.5 py-2 text-xs"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold text-slate-500">Presets:</span>
                      {STUDIO_MEDIA_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => { setMediaType("IMAGE"); setMediaUrl(preset.src); }}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border-2 px-2.5 py-1 text-[11px] font-bold ${
                            mediaUrl === preset.src ? "border-violet-500 bg-violet-50 text-violet-700" : "border-white bg-white/80 text-slate-600"
                          }`}
                        >
                          <img src={preset.src} alt="" aria-hidden="true" className="h-4 w-5 rounded object-cover" />
                          <span>{preset.label}</span>
                        </button>
                      ))}
                    </div>
                    {usingDataUrlMedia && isWhatsApp && (
                      <p className="flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-800">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>Meta template review requires a public HTTPS JPEG/PNG URL (not a local data URL).</span>
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Message Body Composer + AI Polish Strip */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="wizard-body" className="text-xs font-extrabold text-slate-900">
                    Message Copy
                  </label>
                  {channel === "SMS" && (
                    <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-[10.5px] font-bold text-sky-800 tabular-nums">
                      {smsStats.chars} chars · {smsStats.segments} segment(s)
                    </span>
                  )}
                </div>

                <div className="overflow-hidden rounded-[24px] border-2 border-white bg-white/95 shadow-sm">
                  <div className="relative flex flex-wrap items-center justify-between gap-2 border-b border-violet-100 bg-[#FAF7FF] px-3 py-2">
                    <div className="flex items-center gap-1">
                      <button type="button" aria-label="Bold" onClick={() => applyDescriptionFormat("*", "*", "Headline")} className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-violet-100 text-violet-700 hover:bg-violet-200"><Bold className="h-3.5 w-3.5" /></button>
                      <button type="button" aria-label="Italic" onClick={() => applyDescriptionFormat("_", "_", "emphasis")} className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-violet-100"><Italic className="h-3.5 w-3.5" /></button>
                      <button type="button" aria-label="Strikethrough" onClick={() => applyDescriptionFormat("~", "~", "old")} className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-violet-100"><Strikethrough className="h-3.5 w-3.5" /></button>
                      <button type="button" aria-label="Bullet list" onClick={() => insertToken(description && !description.endsWith("\n") ? "\n• " : "• ")} className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-violet-100"><List className="h-3.5 w-3.5" /></button>
                      <button type="button" aria-label="Emoji picker" onClick={() => setEmojiOpen((v) => !v)} className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-violet-100"><Smile className="h-3.5 w-3.5" /></button>
                      {emojiOpen && (
                        <div className="absolute left-3 top-11 z-30 grid grid-cols-6 gap-1 rounded-2xl border border-violet-100 bg-white p-2 shadow-xl">
                          {EMOJI_PALETTE.map((em) => (
                            <button key={em} type="button" onClick={() => { insertToken(em); setEmojiOpen(false); }} className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-base hover:bg-violet-50">
                              {em}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {["{{first_name}}", "{{company}}"].map((tok) => (
                        <button
                          key={tok}
                          type="button"
                          onClick={() => insertToken(tok)}
                          className="cursor-pointer rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-violet-700 ring-1 ring-violet-200 hover:bg-violet-50"
                        >
                          {tok}
                        </button>
                      ))}
                    </div>
                  </div>

                  <textarea
                    ref={textareaRef}
                    id="wizard-body"
                    rows={5}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={
                      isWhatsApp
                        ? "*Run billing faster with Apna POS ✨*\nHi {{first_name}}, start your trial today and manage inventory effortlessly!"
                        : "Write your campaign message..."
                    }
                    className="w-full resize-y bg-transparent px-4 py-3 text-sm leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-violet-100 bg-[#FAF7FF] px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 pr-1 text-[10.5px] font-extrabold text-violet-700">
                        <Sparkles className="h-3 w-3" />
                        <span>AI Polish:</span>
                      </span>
                      {(
                        [
                          { id: "FIX_GRAMMAR", label: "Fix Grammar" },
                          { id: "SHORTER", label: "Shorter" },
                          { id: "PERSUASIVE", label: "More Persuasive" },
                          { id: "EXPAND", label: "Bullet Points" },
                          { id: "ADD_EMOJIS", label: "Add Emojis" },
                          { id: "PROFESSIONAL", label: "Formal" },
                        ] as const
                      ).map((chip) => (
                        <button
                          key={chip.id}
                          type="button"
                          disabled={aiRewritingStyle !== null || description.trim().length < 2}
                          onClick={() => handleAiRewrite(chip.id)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-violet-200 bg-white px-2.5 py-1 text-[10.5px] font-bold text-slate-700 hover:border-violet-400 hover:bg-violet-50 disabled:opacity-45"
                        >
                          {aiRewritingStyle === chip.id && <Loader2 className="h-2.5 w-2.5 animate-spin" />}
                          <span>{chip.label}</span>
                        </button>
                      ))}
                      <button
                        type="button"
                        disabled={aiRewritingStyle !== null || description.trim().length < 2}
                        onClick={() => handleAiRewrite("FRIENDLY", "HINGLISH")}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10.5px] font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-45"
                      >
                        {aiRewritingStyle === "LANG_HINGLISH" && <Loader2 className="h-2.5 w-2.5 animate-spin" />}
                        <span>Hinglish</span>
                      </button>
                    </div>
                    {undoSnapshot && (
                      <button
                        type="button"
                        onClick={handleUndoAi}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10.5px] font-bold text-slate-600 hover:bg-slate-50"
                      >
                        <Undo2 className="h-3 w-3" />
                        <span>Undo</span>
                      </button>
                    )}
                  </div>
                </div>
                {isWhatsApp && (
                  <p className="text-[11px] font-medium text-slate-500">
                    Friendly tags like <code>{"{{first_name}}"}</code> are auto-converted into Meta positional placeholders (<code>{"{{1}}"}</code>) on submission.
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="wizard-footer" className="mb-1.5 block text-xs font-extrabold text-slate-900">
                  Footer Text (optional)
                </label>
                <input
                  id="wizard-footer"
                  type="text"
                  maxLength={60}
                  value={footerText}
                  onChange={(e) => setFooterText(e.target.value)}
                  placeholder="e.g., Cielora Studio · Reply STOP to opt out"
                  className="jelly-input w-full rounded-2xl px-4 py-2.5 text-xs"
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-900">Call-to-Action Buttons (up to 3)</span>
                  {actions.length < 3 && (
                    <button
                      type="button"
                      onClick={handleAddAction}
                      className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-[11px]"
                    >
                      <Plus className="h-3.5 w-3.5 text-violet-600" />
                      <span>Add Button</span>
                    </button>
                  )}
                </div>
                <div className="space-y-2.5">
                  {actions.map((act) => {
                    const meta = ACTION_TYPE_OPTIONS.find((o) => o.value === act.type) ?? ACTION_TYPE_OPTIONS[0];
                    return (
                      <div key={act.id} className="jelly-card-violet space-y-2 rounded-[22px] p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={act.type}
                            onChange={(e) => handleUpdateAction(act.id, { type: e.target.value as ActionTypeValue })}
                            className="jelly-input rounded-xl px-3 py-2 text-xs"
                          >
                            {ACTION_TYPE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                          <input
                            type="text"
                            maxLength={25}
                            value={act.label}
                            onChange={(e) => handleUpdateAction(act.id, { label: e.target.value })}
                            placeholder={meta.placeholder}
                            className="jelly-input min-w-[140px] flex-1 rounded-xl px-3 py-2 text-xs"
                          />
                          <button
                            type="button"
                            aria-label="Remove button"
                            onClick={() => handleRemoveAction(act.id)}
                            className="jelly-btn-icon flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-rose-500"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                        {act.type !== "QUICK_REPLY" && (
                          <div className="flex items-center gap-2 pl-1">
                            {act.type === "VISIT_WEBSITE" ? <Globe className="h-3.5 w-3.5 shrink-0 text-violet-500" /> : act.type === "CALL_PHONE" ? <Phone className="h-3.5 w-3.5 shrink-0 text-violet-500" /> : <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-violet-500" />}
                            <input
                              type="text"
                              value={act.url}
                              onChange={(e) => handleUpdateAction(act.id, { url: e.target.value })}
                              placeholder={meta.targetPlaceholder}
                              className="jelly-input w-full rounded-xl px-3 py-1.5 text-xs"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: REVIEW & SUBMIT TO META */}
          {step === 3 && (
            <div className="jelly-surface space-y-5 p-5 sm:p-7">
              <div>
                <h2 className="jelly-text-display text-xl text-slate-900">
                  {isWhatsApp
                    ? usingQrChannel
                      ? "Review & Save QR WhatsApp Campaign"
                      : "Submit to Meta Message Templates"
                    : "Review & Save Campaign"}
                </h2>
                <p className="text-xs font-medium text-slate-600">
                  {isWhatsApp
                    ? usingQrChannel
                      ? "QR Phone campaigns don't need Meta approval. Save now and pick Enter Numbers, CRM, or Groups to send directly."
                      : "We do not ask who to send to yet! First submit your template for Meta review. Once Approved, click Send Campaign to choose a WhatsApp channel, enter numbers / CRM / groups, and pay per delivered message from your Wallet."
                    : "Verify your campaign summary before activating or saving as draft."}
                </p>
              </div>

              {/* Approval Checklist */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {readinessItems.map((item) => (
                  <div
                    key={item.label}
                    className={`flex items-start gap-3 rounded-[22px] p-4 ${item.ok ? "jelly-card-mint" : "jelly-card-amber"}`}
                  >
                    {item.ok ? (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900">{item.label}</div>
                      <div className="mt-0.5 text-[11px] font-medium text-slate-700">{item.detail}</div>
                      {!item.ok && item.href && (
                        <Link href={item.href} className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-violet-700 underline">
                          <span>Open Setup</span>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Summary Strip */}
              <div className="jelly-card-violet grid grid-cols-2 gap-3 rounded-[24px] p-4 text-xs sm:grid-cols-4">
                <div>
                  <span className="text-[10.5px] font-bold uppercase text-violet-600">Channel</span>
                  <div className="mt-1 font-extrabold text-slate-900">{CHANNEL_LABEL_MAP[channel]}</div>
                </div>
                <div>
                  <span className="text-[10.5px] font-bold uppercase text-violet-600">Goal</span>
                  <div className="mt-1 font-extrabold text-slate-900">{type.charAt(0) + type.slice(1).toLowerCase()}</div>
                </div>
                {isWhatsApp ? (
                  <div>
                    <span className="text-[10.5px] font-bold uppercase text-violet-600">Template</span>
                    <div className="mt-1 truncate font-mono font-extrabold text-slate-900">{derivedTemplateSlug}</div>
                  </div>
                ) : (
                  <div>
                    <span className="text-[10.5px] font-bold uppercase text-violet-600">Buttons</span>
                    <div className="mt-1 font-extrabold text-slate-900">{actions.filter((a) => a.label.trim()).length} CTA</div>
                  </div>
                )}
                <div>
                  <span className="text-[10.5px] font-bold uppercase text-violet-600">Budget</span>
                  <div className="mt-1 font-extrabold text-slate-900">
                    {formatCurrency(budgetMinorPreview, user.currency, user.locale)}
                  </div>
                </div>
              </div>

              {isWhatsApp && (
                <div className="jelly-dark-berry flex flex-wrap items-center gap-3 rounded-[24px] p-4 text-white">
                  <ShieldCheck className="h-8 w-8 shrink-0 text-emerald-300" />
                  <div className="min-w-0 flex-1 text-xs">
                    <div className="font-extrabold">What happens next?</div>
                    <p className="mt-0.5 text-violet-100">
                      1. Submitted straight to <strong>Meta Message Templates</strong> (<code>PENDING</code>). · 2. Refresh status anytime on your Campaigns hub. · 3. Once <strong>APPROVED</strong>, click <strong>Send Campaign</strong> to pick WhatsApp Cloud API or QR Phone, choose Numbers / CRM / Groups, and pay per delivered message via Wallet.
                    </p>
                  </div>
                </div>
              )}

              {isSocial && (
                <label className="jelly-card-rose flex cursor-pointer items-center justify-between gap-3 rounded-[22px] p-4 text-xs">
                  <div>
                    <div className="font-extrabold text-slate-900">Also queue draft in Social Content Studio</div>
                    <div className="text-slate-600">Creates a matching post ready to schedule on Instagram/Facebook/LinkedIn.</div>
                  </div>
                  <input type="checkbox" checked={createLinkedSocialPost} onChange={(e) => setCreateLinkedSocialPost(e.target.checked)} className="h-5 w-5 accent-fuchsia-600" />
                </label>
              )}

              {isAd && (
                <label className="jelly-card-amber flex cursor-pointer items-center justify-between gap-3 rounded-[22px] p-4 text-xs">
                  <div>
                    <div className="font-extrabold text-slate-900">Also create Track-Only Ad in Ads Manager</div>
                    <div className="text-slate-600">Zero charge — ready to connect spend when you launch.</div>
                  </div>
                  <input type="checkbox" checked={createLinkedAd} onChange={(e) => setCreateLinkedAd(e.target.checked)} className="h-5 w-5 accent-amber-600" />
                </label>
              )}
            </div>
          )}

          {/* Footer Navigation */}
          <div className="jelly-surface flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <button
              type="button"
              onClick={() => (step === 1 ? router.push("/campaigns") : goToStep((step - 1) as WizardStep))}
              className="jelly-pill inline-flex cursor-pointer items-center gap-2 rounded-full px-5 py-2.5 text-xs"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{step === 1 ? "Cancel" : "Back"}</span>
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              {step < 3 ? (
                <button
                  type="button"
                  onClick={() => goToStep((step + 1) as WizardStep)}
                  className="jelly-btn-violet inline-flex cursor-pointer items-center gap-2 rounded-full px-6 py-2.5 text-xs sm:text-sm"
                >
                  <span>Continue to {STEPS[step].title}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSubmit("DRAFT")}
                    className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2.5 text-xs disabled:opacity-60"
                  >
                    <FileText className="h-4 w-4 text-violet-600" />
                    <span>Save Draft</span>
                  </button>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      handleSubmit(
                        isWhatsApp && !usingQrChannel ? "SUBMIT_META" : "DRAFT"
                      )
                    }
                    className="jelly-pill-mint inline-flex cursor-pointer items-center gap-2 rounded-full px-7 py-2.5 text-xs sm:text-sm disabled:opacity-60"
                  >
                    {saving && (savingMode === "SUBMIT_META" || savingMode === "DRAFT") ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Rocket className="h-4 w-4" />
                    )}
                    <span>
                      {isWhatsApp
                        ? usingQrChannel
                          ? saving
                            ? "Saving..."
                            : "Save QR Campaign"
                          : saving
                            ? "Submitting to Meta..."
                            : "Submit to Meta for Approval"
                        : saving
                          ? "Saving..."
                          : "Save Campaign"}
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Sticky Live Preview */}
        <div className="hidden xl:sticky xl:top-6 xl:col-span-4 xl:block">
          <div className="jelly-card-violet rounded-[32px] p-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="jelly-text-display text-lg text-[#1E103D]">Live Preview</h2>
                <p className="text-[11px] font-semibold text-slate-600">
                  {isWhatsApp ? `Template: ${derivedTemplateSlug}` : CHANNEL_LABEL_MAP[channel]}
                </p>
              </div>
              <span className="rounded-full border border-white bg-white/90 px-2.5 py-1 text-[10.5px] font-bold text-violet-700 shadow-2xs">
                {CHANNEL_LABEL_MAP[channel]}
              </span>
            </div>
            <CampaignPreviewPhone
              workspaceName={user.workspaceName}
              channel={channel}
              type={type}
              name={name}
              subject={subject}
              description={description}
              footerText={footerText}
              mediaType={mediaType}
              mediaUrl={mediaUrl}
              actions={actions}
              locale={user.locale}
              timezone={user.timezone}
              templateName={isWhatsApp ? derivedTemplateSlug : null}
            />
          </div>
        </div>
      </div>

      {/* Mobile Preview Drawer */}
      {mobilePreviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 xl:hidden">
          <div className="fixed inset-0 bg-slate-950/55 backdrop-blur-xs" onClick={() => setMobilePreviewOpen(false)} />
          <div className="jelly-card-violet relative z-10 max-h-[92vh] w-full max-w-sm overflow-y-auto rounded-[30px] p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <span className="jelly-text-display text-lg text-slate-900">Live Preview</span>
              <button type="button" onClick={() => setMobilePreviewOpen(false)} className="jelly-btn-icon rounded-full p-1.5 text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <CampaignPreviewPhone
              workspaceName={user.workspaceName}
              channel={channel}
              type={type}
              name={name}
              subject={subject}
              description={description}
              footerText={footerText}
              mediaType={mediaType}
              mediaUrl={mediaUrl}
              actions={actions}
              locale={user.locale}
              timezone={user.timezone}
              templateName={isWhatsApp ? derivedTemplateSlug : null}
            />
          </div>
        </div>
      )}
    </div>
  );
}
