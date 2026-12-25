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
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  CornerDownLeft,
  ExternalLink,
  FileText,
  Film,
  Globe,
  Hash,
  Image as ImageIcon,
  Italic,
  Layers,
  Link2,
  List,
  Loader2,
  MapPin,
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
  Wallet,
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
  buildClientUtmUrl,
  convertLocalDateTimeToIso,
  getDefaultScheduleLocalInputs,
  isAdChannel,
  isSocialChannel,
  isoToLocalDateTimeInputs,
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
type SocialPostTypeValue = "POST" | "REEL" | "CAROUSEL" | "STORY";
type AdBillingModeValue = "TRACK_ONLY" | "OWN_ACCOUNT" | "PREPAID_WALLET";
type AdObjectiveValue = "TRAFFIC" | "CONVERSIONS" | "LEAD_GENERATION" | "BRAND_AWARENESS";
type GoogleFormatValue = "SEARCH" | "DISPLAY" | "PERFORMANCE_MAX";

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

const AD_CTA_OPTIONS = [
  { value: "LEARN_MORE", label: "Learn More" },
  { value: "SHOP_NOW", label: "Shop Now" },
  { value: "SIGN_UP", label: "Sign Up" },
  { value: "CONTACT_US", label: "Contact Us" },
  { value: "BOOK_NOW", label: "Book Now" },
  { value: "APPLY_NOW", label: "Apply Now" },
  { value: "DOWNLOAD", label: "Download" },
  { value: "WHATSAPP_MESSAGE", label: "WhatsApp Message" },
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

function normalizeTag(raw: string): string | null {
  const clean = raw
    .trim()
    .replace(/^#+/, "")
    .replace(/[^a-zA-Z0-9_\u0900-\u097F]/g, "");
  return clean.length >= 2 ? `#${clean.slice(0, 48)}` : null;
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
  const carouselInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [step, setStep] = useState<WizardStep>(1);
  const [loadingInitial, setLoadingInitial] = useState(mode === "edit");
  const [initialError, setInitialError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(campaignId ?? null);

  // Step 1: Goal & Channel
  const [name, setName] = useState("");
  const [type, setType] = useState<CampaignTypeValue>("PROMOTIONAL");
  const [channel, setChannel] = useState<ChannelValue>("WHATSAPP");
  const [providerMode, setProviderMode] = useState<"CLOUD_API" | "QR_DEVICE">("CLOUD_API");
  const [deviceSessionId, setDeviceSessionId] = useState<string>("");
  const [budgetMajor, setBudgetMajor] = useState("0");

  // Step 2: Creative & Copy
  const [messageCategory, setMessageCategory] = useState<"MARKETING" | "UTILITY">("MARKETING");
  const [templateNameCustom, setTemplateNameCustom] = useState("");
  const [templateLanguage, setTemplateLanguage] = useState("en_US");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [footerText, setFooterText] = useState("");
  const [mediaType, setMediaType] = useState<"NONE" | "IMAGE" | "VIDEO">("IMAGE");
  const [mediaUrl, setMediaUrl] = useState("");
  const [actions, setActions] = useState<CampaignActionDraft[]>([
    { id: "action-1", type: "VISIT_WEBSITE", label: "", url: "" },
  ]);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);

  // Social Content Studio fields (Instagram / Facebook / LinkedIn)
  const [createLinkedSocialPost, setCreateLinkedSocialPost] = useState(true);
  const [socialPostType, setSocialPostType] = useState<SocialPostTypeValue>("POST");
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [hashtagInput, setHashtagInput] = useState("");
  const [hashtagPlacement, setHashtagPlacement] = useState<"CAPTION" | "FIRST_COMMENT">("CAPTION");
  const [firstComment, setFirstComment] = useState("");
  const [locationName, setLocationName] = useState("");
  const [socialLinkUrl, setSocialLinkUrl] = useState("");
  const [collaboratorsInput, setCollaboratorsInput] = useState("");
  const [shareToFeed, setShareToFeed] = useState(true);
  const [carouselUrls, setCarouselUrls] = useState<string[]>([]);
  const [carouselDraftUrl, setCarouselDraftUrl] = useState("");
  const [socialPublishMode, setSocialPublishMode] = useState<"DRAFT" | "SCHEDULE" | "SEND_NOW">("DRAFT");
  const defaultSched = useMemo(() => getDefaultScheduleLocalInputs(user.timezone), [user.timezone]);
  const [scheduleDate, setScheduleDate] = useState(defaultSched.date);
  const [scheduleTime, setScheduleTime] = useState(defaultSched.time);
  const [socialPackGenerating, setSocialPackGenerating] = useState(false);

  // Paid Ads fields (Meta Ads / Google Ads)
  const [createLinkedAd, setCreateLinkedAd] = useState(true);
  const [adBillingMode, setAdBillingMode] = useState<AdBillingModeValue>("TRACK_ONLY");
  const [adObjective, setAdObjective] = useState<AdObjectiveValue>("TRAFFIC");
  const [adDailyBudgetMajor, setAdDailyBudgetMajor] = useState(
    user.currency === "INR" ? "300" : "20"
  );
  const [adLifetimeCapMajor, setAdLifetimeCapMajor] = useState(
    user.currency === "INR" ? "1000" : "50"
  );
  const [adLaunchStatus, setAdLaunchStatus] = useState<"ACTIVE" | "PAUSED">("ACTIVE");
  const [adPlacements, setAdPlacements] = useState<Array<"INSTAGRAM" | "FACEBOOK">>([
    "INSTAGRAM",
    "FACEBOOK",
  ]);
  const [adHeadline, setAdHeadline] = useState("");
  const [adDestinationUrl, setAdDestinationUrl] = useState("");
  const [adCallToAction, setAdCallToAction] = useState("LEARN_MORE");
  const [adCountriesInput, setAdCountriesInput] = useState(user.country || "US");
  const [adAgeMin, setAdAgeMin] = useState("18");
  const [adAgeMax, setAdAgeMax] = useState("65");
  const [googleCampaignFormat, setGoogleCampaignFormat] = useState<GoogleFormatValue>("SEARCH");
  const [googleKeywords, setGoogleKeywords] = useState("");
  const [copiedUtm, setCopiedUtm] = useState(false);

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
  const [savingMode, setSavingMode] = useState<"DRAFT" | "SUBMIT_META" | "SCHEDULE" | "SEND_NOW" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stepNotice, setStepNotice] = useState<string | null>(null);

  const isWhatsApp = channel === "WHATSAPP";
  const isSocial = isSocialChannel(channel);
  const isAd = isAdChannel(channel);
  const isMetaAd = channel === "META_ADS";
  const isGoogleAd = channel === "GOOGLE_ADS";
  const isLinkedIn = channel === "LINKEDIN";

  const STEPS: Array<{ id: WizardStep; title: string; subtitle: string }> = useMemo(() => {
    if (isSocial) {
      return [
        { id: 1, title: "Goal & Channel", subtitle: "Account, format & objective" },
        { id: 2, title: "Post & Media", subtitle: "AI copy, visuals & tags" },
        { id: 3, title: "Schedule & Publish", subtitle: "Draft, calendar or go live" },
      ];
    }
    if (isAd) {
      return [
        { id: 1, title: "Goal & Ad Account", subtitle: "Billing, placements & budget" },
        { id: 2, title: "Ad Creative & URL", subtitle: "Headline, copy, UTM & audience" },
        { id: 3, title: "Review & Launch", subtitle: isMetaAd ? "Launch live or track ROI" : "Activate tracking & ROI" },
      ];
    }
    return [
      { id: 1, title: "Goal & Channel", subtitle: "Name, objective & channel" },
      { id: 2, title: "Creative & Template", subtitle: "AI copy, media & buttons" },
      { id: 3, title: "Review & Submit", subtitle: "Send to Meta approval" },
    ];
  }, [isSocial, isAd, isMetaAd]);

  const derivedTemplateSlug = useMemo(
    () => slugifyTemplateLabel(templateNameCustom.trim() || name.trim() || "campaign_template"),
    [templateNameCustom, name]
  );

  const utmPreviewUrl = useMemo(() => {
    if (!isAd) return "";
    return buildClientUtmUrl({
      destinationUrl: adDestinationUrl,
      platform: channel,
      campaignName: name || adHeadline || "campaign",
    });
  }, [isAd, adDestinationUrl, channel, name, adHeadline]);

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

  // Load existing campaign when editing (hydrates SocialPost & AdCampaign too!)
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
        if (camp.mediaType === "VIDEO") {
          setMediaType("VIDEO");
        } else if (camp.mediaUrl || camp.mediaType === "IMAGE") {
          setMediaType("IMAGE");
        } else {
          setMediaType("NONE");
        }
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

        // Hydrate linked SocialPost
        const sp = camp.linkedSocialPost ?? camp.socialPosts?.[0];
        if (sp) {
          if (sp.postType === "POST" || sp.postType === "REEL" || sp.postType === "CAROUSEL" || sp.postType === "STORY") {
            setSocialPostType(sp.postType);
          }
          if (sp.mediaType === "VIDEO") setMediaType("VIDEO");
          if (sp.mediaUrl && !camp.mediaUrl) setMediaUrl(sp.mediaUrl);
          if (sp.status === "SCHEDULED" && sp.scheduledAt) {
            setSocialPublishMode("SCHEDULE");
            const loc = isoToLocalDateTimeInputs(sp.scheduledAt, user.timezone);
            if (loc) {
              setScheduleDate(loc.date);
              setScheduleTime(loc.time);
            }
          }
          if (sp.metaOptionsJson) {
            try {
              const opts = JSON.parse(sp.metaOptionsJson) as {
                hashtags?: string[];
                hashtagPlacement?: "CAPTION" | "FIRST_COMMENT";
                firstComment?: string;
                locationName?: string;
                linkUrl?: string;
                collaborators?: string[];
                shareToFeed?: boolean;
                carouselUrls?: string[];
              };
              if (Array.isArray(opts.hashtags)) setHashtags(opts.hashtags);
              if (opts.hashtagPlacement === "FIRST_COMMENT") setHashtagPlacement("FIRST_COMMENT");
              if (opts.firstComment) setFirstComment(opts.firstComment);
              if (opts.locationName) setLocationName(opts.locationName);
              if (opts.linkUrl) setSocialLinkUrl(opts.linkUrl);
              if (Array.isArray(opts.collaborators)) setCollaboratorsInput(opts.collaborators.join(", "));
              if (opts.shareToFeed === false) setShareToFeed(false);
              if (Array.isArray(opts.carouselUrls)) setCarouselUrls(opts.carouselUrls);
            } catch {
              // ignore malformed meta options
            }
          }
        }

        // Hydrate linked AdCampaign
        const ad = camp.linkedAd ?? camp.adCampaigns?.[0];
        if (ad) {
          if (ad.billingMode === "PREPAID_WALLET" || ad.billingMode === "OWN_ACCOUNT" || ad.billingMode === "TRACK_ONLY") {
            setAdBillingMode(ad.billingMode);
          }
          if (ad.objective === "TRAFFIC" || ad.objective === "CONVERSIONS" || ad.objective === "LEAD_GENERATION" || ad.objective === "BRAND_AWARENESS") {
            setAdObjective(ad.objective);
          }
          if (ad.dailyBudgetCents > 0) {
            setAdDailyBudgetMajor(String(fromMinorUnits(ad.dailyBudgetCents, user.currency)));
          }
          if (ad.lifetimeCapCents > 0) {
            setAdLifetimeCapMajor(String(fromMinorUnits(ad.lifetimeCapCents, user.currency)));
          }
          if (ad.headline) setAdHeadline(ad.headline);
          if (ad.destinationUrl) setAdDestinationUrl(ad.destinationUrl);
          if (ad.callToAction) setAdCallToAction(ad.callToAction);
          if (ad.primaryText && !camp.description) setDescription(ad.primaryText);
          if (ad.mediaUrl && !camp.mediaUrl) setMediaUrl(ad.mediaUrl);
          if (ad.placementsJson) {
            try {
              const p = JSON.parse(ad.placementsJson) as Array<"INSTAGRAM" | "FACEBOOK">;
              if (Array.isArray(p) && p.length > 0) setAdPlacements(p);
            } catch {
              // ignore
            }
          }
          if (ad.targetingJson) {
            try {
              const t = JSON.parse(ad.targetingJson) as {
                countries?: string[];
                ageMin?: number;
                ageMax?: number;
                googleCampaignFormat?: GoogleFormatValue;
                keywords?: string;
              };
              if (Array.isArray(t.countries) && t.countries.length > 0) {
                setAdCountriesInput(t.countries.join(", "));
              }
              if (typeof t.ageMin === "number") setAdAgeMin(String(t.ageMin));
              if (typeof t.ageMax === "number") setAdAgeMax(String(t.ageMax));
              if (t.googleCampaignFormat) setGoogleCampaignFormat(t.googleCampaignFormat);
              if (t.keywords) setGoogleKeywords(t.keywords);
            } catch {
              // ignore
            }
          }
        }
      } catch {
        if (active) setInitialError("Failed to load campaign details.");
      } finally {
        if (active) setLoadingInitial(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [mode, campaignId, user.currency, user.timezone]);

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
      if (ch === "INSTAGRAM") {
        return capabilities.social?.instagram.connected
          ? {
              ready: true,
              badge: capabilities.social.instagram.displayName || "IG Connected",
            }
          : { ready: false, badge: "Connect Instagram", setupHref: "/integrations" };
      }
      if (ch === "FACEBOOK") {
        return capabilities.social?.facebook.connected
          ? {
              ready: true,
              badge: capabilities.social.facebook.displayName || "Page Connected",
            }
          : { ready: false, badge: "Connect Facebook", setupHref: "/integrations" };
      }
      if (ch === "LINKEDIN") {
        return capabilities.social?.linkedin.connected
          ? {
              ready: true,
              badge: capabilities.social.linkedin.displayName || "LinkedIn Connected",
            }
          : { ready: false, badge: "Connect LinkedIn", setupHref: "/integrations" };
      }
      if (ch === "META_ADS") {
        const m = capabilities.ads?.metaAds;
        if (m?.ownAccountConfigured && m?.ownAccountPageReady) {
          return { ready: true, badge: "Live Ad Account ready" };
        }
        if (m?.prepaidMasterReady) {
          return { ready: true, badge: "Prepaid Wallet ready" };
        }
        return { ready: false, badge: "Track-only (Connect Ads)", setupHref: "/ads" };
      }
      if (ch === "GOOGLE_ADS") {
        const g = capabilities.ads?.googleAds;
        if (g?.apiReady) return { ready: true, badge: "Google Ads API ready" };
        if (g?.connected) return { ready: true, badge: "Linked · Token saved" };
        return { ready: false, badge: "Track-only (Connect Ads)", setupHref: "/integrations" };
      }
      return { ready: true, badge: "Ready" };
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

  const handleMediaPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const isVideo = file.type.startsWith("video/");
    if (isVideo && !isSocial) {
      setError("Video upload is available for Social Content channels.");
      e.target.value = "";
      return;
    }
    if (socialPostType === "REEL" && isSocial && !isVideo) {
      setError("Reels require an MP4, MOV, or WebM video file.");
      e.target.value = "";
      return;
    }
    setUploadingMedia(true);
    try {
      try {
        const blob = await upload(file.name.replace(/[^a-zA-Z0-9._-]/g, "_"), file, {
          access: "public",
          handleUploadUrl: "/api/social/upload",
        });
        if (blob?.url) {
          setMediaType(isVideo ? "VIDEO" : "IMAGE");
          setMediaUrl(blob.url);
          return;
        }
      } catch {
        if (isVideo) {
          setError(
            "Video upload requires Vercel Blob storage (BLOB_READ_WRITE_TOKEN). Paste a public HTTPS MP4 URL instead."
          );
          return;
        }
      }
      const dataUrl = await compressImageToDataUrl(file);
      setMediaType("IMAGE");
      setMediaUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload media.");
    } finally {
      setUploadingMedia(false);
      e.target.value = "";
    }
  };

  const handleCarouselUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 10 - carouselUrls.length);
    e.target.value = "";
    if (files.length === 0) return;
    setError(null);
    setUploadingMedia(true);
    try {
      const urls: string[] = [];
      for (const f of files) {
        const blob = await upload(f.name.replace(/[^a-zA-Z0-9._-]/g, "_"), f, {
          access: "public",
          handleUploadUrl: "/api/social/upload",
        });
        if (blob?.url) urls.push(blob.url);
      }
      if (urls.length > 0) {
        setCarouselUrls((prev) => [...prev, ...urls].slice(0, 10));
      }
    } catch {
      setError(
        "Carousel uploads require BLOB_READ_WRITE_TOKEN. Add public HTTPS slide URLs below instead."
      );
    } finally {
      setUploadingMedia(false);
    }
  };

  const addHashtagsFromInput = () => {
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

  const handleGenerateSocialPack = async () => {
    const topic = aiPrompt.trim() || name.trim() || description.trim().slice(0, 120);
    if (topic.length < 2) {
      setAiError("Enter a short idea in the AI box or a Campaign Name first.");
      return;
    }
    setSocialPackGenerating(true);
    setAiError(null);
    try {
      const res = await fetch("/api/social/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic,
          postType: isLinkedIn ? "POST" : socialPostType,
          platforms: [channel],
          tone:
            aiTone === "PROMOTIONAL"
              ? "PROMOTIONAL"
              : aiTone === "PROFESSIONAL"
                ? "PROFESSIONAL"
                : aiTone === "CASUAL"
                  ? "CASUAL"
                  : "ENGAGING",
          language: aiLanguage,
          mode: "ALL",
          hashtagCount: isLinkedIn ? 5 : 12,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error ?? "Could not generate social post pack.");
        return;
      }
      if (description.trim()) {
        setUndoSnapshot({
          subject,
          description,
          footerText,
          ctaLabel: actions[0]?.label ?? "",
        });
      }
      if (!name.trim() && data.headline) setName(String(data.headline).slice(0, 140));
      if (data.caption) setDescription(String(data.caption));
      if (Array.isArray(data.hashtags)) setHashtags(data.hashtags.slice(0, 30));
      if (data.firstComment && !isLinkedIn) setFirstComment(String(data.firstComment));
      setAiBadge(`Social Pack · ${data.model || "Gemini AI"}`);
    } catch {
      setAiError("Network error while generating social post pack.");
    } finally {
      setSocialPackGenerating(false);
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
    if (variant.footerText && !isAd) setFooterText(variant.footerText);
    if (isAd && !adHeadline.trim() && variant.angle) {
      setAdHeadline(name.trim() || variant.angle);
    }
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

  const toggleAdPlacement = (p: "INSTAGRAM" | "FACEBOOK") => {
    setAdPlacements((prev) => {
      if (prev.includes(p)) {
        return prev.length > 1 ? prev.filter((x) => x !== p) : prev;
      }
      return [...prev, p];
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

  const handleSubmit = async (
    submitMode: "DRAFT" | "SUBMIT_META" | "SCHEDULE" | "SEND_NOW"
  ) => {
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
    if (isSocial && (submitMode === "SEND_NOW" || submitMode === "SCHEDULE") && description.trim().length < 2) {
      setStep(2);
      setStepNotice("Write your post caption before scheduling or publishing.");
      return;
    }
    let scheduledAtIso: string | null = null;
    if (submitMode === "SCHEDULE") {
      scheduledAtIso = convertLocalDateTimeToIso(scheduleDate, scheduleTime, user.timezone);
      if (!scheduledAtIso || new Date(scheduledAtIso).getTime() <= Date.now() - 60_000) {
        setStep(3);
        setStepNotice("Pick a future date and time to schedule this post.");
        return;
      }
    }
    if (isMetaAd && adBillingMode !== "TRACK_ONLY" && submitMode === "SEND_NOW") {
      if (!adHeadline.trim() || !adDestinationUrl.trim() || description.trim().length < 2) {
        setStep(2);
        setStepNotice("Enter Headline, Primary Ad Copy, and Destination URL to launch a live Meta Ad.");
        return;
      }
    }

    setSaving(true);
    setSavingMode(submitMode);
    try {
      const budgetNum = Number((isAd ? adDailyBudgetMajor : budgetMajor) || "0");
      const budgetCents =
        Number.isFinite(budgetNum) && budgetNum >= 0
          ? toMinorUnits(budgetNum, user.currency)
          : 0;
      const lifetimeCapNum = Number(adLifetimeCapMajor || "0");
      const lifetimeCapCents =
        Number.isFinite(lifetimeCapNum) && lifetimeCapNum >= 0
          ? toMinorUnits(lifetimeCapNum, user.currency)
          : 0;

      const cleanedActions = actions
        .filter((a) => a.label.trim().length > 0)
        .map((a) => ({
          type: a.type,
          label: a.label.trim(),
          ...(a.url.trim() ? { url: a.url.trim() } : {}),
        }));

      const countries = adCountriesInput
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter((s) => /^[A-Z]{2}$/.test(s));

      const collaborators = collaboratorsInput
        .split(",")
        .map((s) => s.trim().replace(/^@+/, ""))
        .filter((s) => /^[a-zA-Z0-9._]{1,30}$/.test(s))
        .slice(0, 3);

      const safeMediaUrl =
        mediaType !== "NONE" && mediaUrl.trim()
          ? mediaUrl.trim()
          : undefined;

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
          mediaUrl: safeMediaUrl,
          actions: cleanedActions,
          scheduledAt: scheduledAtIso,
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
          ...(isSocial
            ? {
                socialConfig: {
                  postType: isLinkedIn ? "POST" : socialPostType,
                  mediaType,
                  hashtags,
                  hashtagPlacement: isLinkedIn ? "CAPTION" : hashtagPlacement,
                  ...(firstComment.trim() && !isLinkedIn
                    ? { firstComment: firstComment.trim() }
                    : {}),
                  shareToFeed,
                  ...(locationName.trim() ? { locationName: locationName.trim() } : {}),
                  ...(socialLinkUrl.trim() ? { linkUrl: socialLinkUrl.trim() } : {}),
                  collaborators: channel === "INSTAGRAM" ? collaborators : [],
                  carouselUrls:
                    socialPostType === "CAROUSEL" && !isLinkedIn
                      ? carouselUrls
                      : [],
                },
              }
            : {}),
          ...(isAd
            ? {
                adConfig: {
                  billingMode: isMetaAd ? adBillingMode : "TRACK_ONLY",
                  objective: adObjective,
                  dailyBudgetCents: budgetCents,
                  lifetimeCapCents:
                    isMetaAd && adBillingMode === "PREPAID_WALLET"
                      ? lifetimeCapCents
                      : 0,
                  launchStatus: adLaunchStatus,
                  ...(isMetaAd ? { placements: adPlacements } : {}),
                  headline: adHeadline.trim() || name.trim().slice(0, 120),
                  primaryText: description.trim() || null,
                  ...(adDestinationUrl.trim()
                    ? { destinationUrl: adDestinationUrl.trim() }
                    : {}),
                  callToAction: adCallToAction,
                  targeting: {
                    countries: countries.length > 0 ? countries : [user.country || "US"],
                    ageMin: Math.max(18, Math.min(65, Number(adAgeMin || "18"))),
                    ageMax: Math.max(18, Math.min(65, Number(adAgeMax || "65"))),
                    ...(isGoogleAd ? { googleCampaignFormat } : {}),
                    ...(isGoogleAd && googleKeywords.trim()
                      ? { keywords: googleKeywords.trim() }
                      : {}),
                  },
                },
              }
            : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not save campaign.");
        return;
      }

      const targetId = data.campaign?.id ?? editingId;
      if (targetId) {
        router.push(
          data.warning
            ? `/campaigns/${targetId}?notice=${encodeURIComponent(data.warning)}`
            : `/campaigns/${targetId}`
        );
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
  const usingLocalMedia =
    mediaType !== "NONE" &&
    Boolean(mediaUrl) &&
    !/^https:\/\//i.test(mediaUrl.trim());
  const budgetMinorPreview = (() => {
    const num = Number((isAd ? adDailyBudgetMajor : budgetMajor) || "0");
    return Number.isFinite(num) && num >= 0 ? toMinorUnits(num, user.currency) : 0;
  })();

  const metaAdsCaps = capabilities?.ads?.metaAds;
  const googleAdsCaps = capabilities?.ads?.googleAds;
  const walletCurrency = metaAdsCaps?.walletCurrency || user.currency;
  const feePercent = metaAdsCaps?.platformFeePercent ?? 0;
  const previewCapCents = toMinorUnits(Number(adLifetimeCapMajor || "0"), walletCurrency);
  const previewFeeCents =
    feePercent > 0 && previewCapCents > 0
      ? Math.round((previewCapCents * feePercent) / 100)
      : 0;
  const previewReserveCents = previewCapCents + previewFeeCents;

  const readinessItems = useMemo(() => {
    if (isSocial) {
      const socialConn =
        channel === "INSTAGRAM"
          ? capabilities?.social?.instagram
          : channel === "FACEBOOK"
            ? capabilities?.social?.facebook
            : capabilities?.social?.linkedin;
      const needsHttpsMedia =
        channel === "INSTAGRAM" && socialPostType !== "CAROUSEL";
      const hasValidCarousel = carouselUrls.filter((u) => /^https:\/\//i.test(u)).length >= 2;
      return [
        {
          label: `${CHANNEL_LABEL_MAP[channel]} Account`,
          ok: Boolean(socialConn?.connected),
          detail: socialConn?.connected
            ? `Connected as ${socialConn.displayName || CHANNEL_LABEL_MAP[channel]}`
            : "Not connected yet — drafts still save cleanly",
          href: socialConn?.connected ? undefined : "/integrations",
        },
        {
          label: "Caption & Copy",
          ok: description.trim().length >= 2,
          detail: description.trim()
            ? `${description.trim().length} chars · ${hashtags.length} hashtags`
            : "Add a caption or click Generate Post Pack",
        },
        {
          label: socialPostType === "CAROUSEL" ? "Carousel Slides" : "Media Requirement",
          ok:
            socialPostType === "CAROUSEL"
              ? hasValidCarousel
              : needsHttpsMedia
                ? mediaType !== "NONE" && /^https:\/\//i.test(mediaUrl)
                : !usingLocalMedia,
          detail:
            socialPostType === "CAROUSEL"
              ? hasValidCarousel
                ? `${carouselUrls.length} HTTPS slide(s) ready`
                : "Add at least 2 public HTTPS slide URLs"
              : needsHttpsMedia && !(mediaType !== "NONE" && /^https:\/\//i.test(mediaUrl))
                ? "Instagram requires a public HTTPS image or video URL"
                : usingLocalMedia
                  ? "Use a public HTTPS URL for live publishing"
                  : mediaType === "NONE"
                    ? "Text-only post"
                    : `${mediaType} ready`,
        },
        {
          label: "Publish Sync",
          ok: true,
          detail:
            socialPublishMode === "SCHEDULE"
              ? `Queued for ${scheduleDate} ${scheduleTime} (${user.timezone})`
              : socialPublishMode === "SEND_NOW"
                ? "Dispatches immediately via API"
                : "Saved in Social Content Studio",
        },
      ];
    }

    if (isAd) {
      const liveMeta = isMetaAd && adBillingMode !== "TRACK_ONLY";
      return [
        {
          label: "Billing / Tracking Mode",
          ok:
            !liveMeta ||
            (adBillingMode === "OWN_ACCOUNT"
              ? Boolean(metaAdsCaps?.ownAccountConfigured && metaAdsCaps?.ownAccountPageReady)
              : Boolean(metaAdsCaps?.prepaidMasterReady)),
          detail:
            adBillingMode === "PREPAID_WALLET"
              ? `Prepaid Wallet · Reserve ${formatCurrency(previewReserveCents, walletCurrency, user.locale)}`
              : adBillingMode === "OWN_ACCOUNT"
                ? metaAdsCaps?.ownAccountId
                  ? `My Account (${metaAdsCaps.ownAccountId})`
                  : "Connect Meta Ad Account"
                : isGoogleAd && googleAdsCaps?.connected
                  ? `Google Ads (${googleAdsCaps.customerId || "Connected"})`
                  : "Local ROI Tracking (Zero charge)",
          href: liveMeta ? "/ads" : undefined,
        },
        {
          label: "Headline & Copy",
          ok: Boolean(adHeadline.trim() || name.trim()) && description.trim().length >= 2,
          detail: adHeadline.trim() || name.trim() || "Missing headline",
        },
        {
          label: "Destination URL & UTM",
          ok: !liveMeta || /^https?:\/\//i.test(adDestinationUrl.trim()),
          detail: adDestinationUrl.trim()
            ? utmPreviewUrl ? "UTM tracking link ready" : adDestinationUrl.trim()
            : liveMeta
              ? "Required for live Meta Ads"
              : "Optional for local tracking",
        },
        {
          label: "Daily Budget",
          ok: !liveMeta || budgetMinorPreview >= 100,
          detail: formatCurrency(budgetMinorPreview, user.currency, user.locale),
        },
      ];
    }

    return [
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
        ok: mediaType === "NONE" || !usingLocalMedia || !isWhatsApp || usingQrChannel,
        detail:
          mediaType === "NONE"
            ? "Text-only message"
            : usingLocalMedia && isWhatsApp && !usingQrChannel
              ? "Use a public HTTPS image URL for Meta review"
              : "Image ready",
      },
    ];
  }, [
    isSocial,
    isAd,
    isMetaAd,
    isGoogleAd,
    isWhatsApp,
    channel,
    capabilities,
    socialPostType,
    carouselUrls,
    mediaType,
    mediaUrl,
    usingLocalMedia,
    description,
    hashtags.length,
    socialPublishMode,
    scheduleDate,
    scheduleTime,
    user.timezone,
    user.currency,
    user.locale,
    adBillingMode,
    metaAdsCaps,
    googleAdsCaps,
    previewReserveCents,
    walletCurrency,
    adHeadline,
    name,
    adDestinationUrl,
    utmPreviewUrl,
    budgetMinorPreview,
    usingQrChannel,
    selectedQrDevice,
    cloudConnected,
    senderStatus,
  ]);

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

  const copyUtm = async () => {
    if (!utmPreviewUrl) return;
    try {
      await navigator.clipboard.writeText(utmPreviewUrl);
      setCopiedUtm(true);
      window.setTimeout(() => setCopiedUtm(false), 1800);
    } catch {
      // ignore
    }
  };

  const renderPrimaryStep3Button = () => {
    if (isSocial) {
      const label =
        socialPublishMode === "SEND_NOW"
          ? saving
            ? "Publishing..."
            : `Publish to ${CHANNEL_LABEL_MAP[channel]}`
          : socialPublishMode === "SCHEDULE"
            ? saving
              ? "Scheduling..."
              : "Schedule Post"
            : saving
              ? "Saving..."
              : "Save Draft in Studio";
      return (
        <button
          type="button"
          disabled={saving}
          onClick={() => handleSubmit(socialPublishMode)}
          className="jelly-pill-mint inline-flex cursor-pointer items-center gap-2 rounded-full px-7 py-2.5 text-xs sm:text-sm disabled:opacity-60"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : socialPublishMode === "SCHEDULE" ? (
            <Calendar className="h-4 w-4" />
          ) : (
            <Rocket className="h-4 w-4" />
          )}
          <span>{label}</span>
        </button>
      );
    }

    if (isAd) {
      const isLiveMeta = isMetaAd && adBillingMode !== "TRACK_ONLY";
      return (
        <button
          type="button"
          disabled={saving}
          onClick={() => handleSubmit("SEND_NOW")}
          className="jelly-pill-mint inline-flex cursor-pointer items-center gap-2 rounded-full px-7 py-2.5 text-xs sm:text-sm disabled:opacity-60"
        >
          {saving && savingMode === "SEND_NOW" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Rocket className="h-4 w-4" />
          )}
          <span>
            {saving
              ? isLiveMeta
                ? "Launching on Meta..."
                : "Activating..."
              : isLiveMeta
                ? adBillingMode === "PREPAID_WALLET"
                  ? "Reserve & Launch Meta Ad"
                  : "Launch on My Meta Account"
                : `Activate ${CHANNEL_LABEL_MAP[channel]} Tracker`}
          </span>
        </button>
      );
    }

    return (
      <button
        type="button"
        disabled={saving}
        onClick={() =>
          handleSubmit(isWhatsApp && !usingQrChannel ? "SUBMIT_META" : "DRAFT")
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
    );
  };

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
                {isSocial
                  ? "Compose once, sync to Social Content Studio & Publish Calendar, or publish live."
                  : isAd
                    ? "Configure live Meta Ads (Wallet or Own Account) or track Google Ads ROI with UTM links."
                    : "Design first, submit to Meta for approval, then pick recipients & channel when approved."}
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
                            setAdObjective(goal.value === "UTILITY" ? "TRAFFIC" : "LEAD_GENERATION");
                          } else if (goal.value === "AWARENESS") {
                            setMessageCategory("MARKETING");
                            setAdObjective("BRAND_AWARENESS");
                          } else {
                            setMessageCategory("MARKETING");
                            setAdObjective("CONVERSIONS");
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
                              if (item.value === "LINKEDIN" && socialPostType !== "POST") {
                                setSocialPostType("POST");
                              }
                              if (item.value === "GOOGLE_ADS") {
                                setAdBillingMode("TRACK_ONLY");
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
                              className={`inline-flex w-fit max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                info.ready
                                  ? "border-emerald-200 bg-white/85 text-emerald-700"
                                  : "border-amber-200 bg-amber-50 text-amber-800"
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                  info.ready ? "bg-emerald-500" : "bg-amber-500"
                                }`}
                              />
                              <span className="truncate">{info.badge}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Dynamic Channel Setup Panel: WHATSAPP */}
              {isWhatsApp && (
                <div className="jelly-card-mint space-y-3 rounded-[24px] p-4">
                  <div>
                    <span className="block text-xs font-extrabold uppercase tracking-wider text-emerald-950">
                      Select WhatsApp Channel
                    </span>
                    <p className="text-[11px] text-emerald-900/80">
                      Pick your Official WhatsApp Cloud API number or a paired Linked QR phone.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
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

              {/* Dynamic Channel Setup Panel: SOCIAL (INSTAGRAM / FACEBOOK / LINKEDIN) */}
              {isSocial && (
                <div className={`${channel === "INSTAGRAM" ? "jelly-card-rose" : channel === "FACEBOOK" ? "jelly-card-sky" : "jelly-card-violet"} space-y-3 rounded-[24px] p-4`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-900">
                        {CHANNEL_LABEL_MAP[channel]} Studio Setup
                      </span>
                      <p className="text-[11px] text-slate-600">
                        {senderStatus.ready
                          ? `Connected as ${senderStatus.badge}. Posts sync directly to Content Studio & Publish Calendar.`
                          : `Not connected yet. Draft & schedule now, or connect ${CHANNEL_LABEL_MAP[channel]} in Integrations to publish automatically.`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!senderStatus.ready && (
                        channel === "INSTAGRAM" || channel === "FACEBOOK" ? (
                          <a
                            href="/api/integrations/meta/oauth/start"
                            className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
                          >
                            <span>Connect with Meta</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <Link
                            href="/integrations"
                            className="inline-flex items-center gap-1 rounded-full bg-[#0A66C2] px-3 py-1.5 text-[11px] font-bold text-white hover:opacity-90"
                          >
                            <span>Connect LinkedIn</span>
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                        )
                      )}
                      <Link
                        href="/social"
                        className="inline-flex items-center gap-1 rounded-full border border-white bg-white/85 px-3 py-1.5 text-[11px] font-bold text-violet-700 hover:bg-white"
                      >
                        <span>Open Studio</span>
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>

                  <div>
                    <span className="mb-1.5 block text-[11px] font-bold text-slate-700">Post Format</span>
                    <div className="flex flex-wrap gap-2">
                      {(isLinkedIn
                        ? [
                            { id: "POST" as const, label: "Post / Article", Icon: FileText },
                          ]
                        : [
                            { id: "POST" as const, label: "Feed Post", Icon: ImageIcon },
                            { id: "REEL" as const, label: "Reel (9:16)", Icon: Film },
                            { id: "CAROUSEL" as const, label: "Carousel (2–10)", Icon: Layers },
                            { id: "STORY" as const, label: "Story (24h)", Icon: Sparkles },
                          ]
                      ).map(({ id, label, Icon }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            setSocialPostType(id);
                            if (id === "REEL") setMediaType("VIDEO");
                            else if (id === "CAROUSEL" || id === "STORY") {
                              if (mediaType === "NONE") setMediaType("IMAGE");
                            }
                          }}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-[11px] font-bold transition ${
                            socialPostType === id
                              ? "jelly-pill-active text-white"
                              : "border border-white bg-white/85 text-slate-700 hover:bg-white"
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Dynamic Channel Setup Panel: META ADS */}
              {isMetaAd && (
                <div className="jelly-card-amber space-y-4 rounded-[24px] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="block text-xs font-extrabold uppercase tracking-wider text-amber-950">
                        Meta Ads Billing &amp; Placements
                      </span>
                      <p className="text-[11px] text-amber-900/80">
                        Launch live on Instagram &amp; Facebook using your Prepaid Wallet or your own Meta Ad Account, or track ROI locally.
                      </p>
                    </div>
                    <Link
                      href="/ads"
                      className="inline-flex items-center gap-1 rounded-full border border-white bg-white/85 px-3 py-1.5 text-[11px] font-bold text-violet-700 hover:bg-white"
                    >
                      <span>Open Ads Manager</span>
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {(
                      [
                        {
                          mode: "PREPAID_WALLET" as const,
                          title: "Prepaid Wallet",
                          sub: metaAdsCaps
                            ? `Balance: ${formatCurrency(metaAdsCaps.walletBalanceCents, walletCurrency, user.locale)}`
                            : "Checking...",
                          ok: Boolean(metaAdsCaps?.prepaidMasterReady),
                          badge: metaAdsCaps?.prepaidMasterReady ? "Ready" : "Master Setup Pending",
                        },
                        {
                          mode: "OWN_ACCOUNT" as const,
                          title: "My Ad Account",
                          sub: metaAdsCaps?.ownAccountId || "Not connected",
                          ok: Boolean(metaAdsCaps?.ownAccountConfigured && metaAdsCaps?.ownAccountPageReady),
                          badge: metaAdsCaps?.ownAccountConfigured ? "Connected" : "Connect Meta",
                        },
                        {
                          mode: "TRACK_ONLY" as const,
                          title: "Track Only",
                          sub: "Zero charge · Manual/UTM ROI",
                          ok: true,
                          badge: "Always ready",
                        },
                      ]
                    ).map((opt) => (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() => setAdBillingMode(opt.mode)}
                        className={`flex cursor-pointer flex-col gap-1 rounded-[20px] border-2 bg-white/90 p-3 text-left transition ${
                          adBillingMode === opt.mode
                            ? "border-violet-600 ring-2 ring-violet-500/30 shadow-sm"
                            : "border-white hover:border-amber-200"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-extrabold text-slate-900">{opt.title}</span>
                          {adBillingMode === opt.mode && (
                            <Check className="h-4 w-4 text-violet-600" strokeWidth={3} />
                          )}
                        </div>
                        <span className="truncate text-[10.5px] text-slate-600">{opt.sub}</span>
                        <span className={`w-fit rounded-full px-2 py-0.5 text-[9.5px] font-bold ${opt.ok ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                          {opt.badge}
                        </span>
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-800">Objective</label>
                      <select
                        value={adObjective}
                        onChange={(e) => setAdObjective(e.target.value as AdObjectiveValue)}
                        className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                      >
                        <option value="TRAFFIC">Traffic</option>
                        <option value="CONVERSIONS">Conversions</option>
                        <option value="LEAD_GENERATION">Lead Generation</option>
                        <option value="BRAND_AWARENESS">Brand Awareness</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-800">
                        Daily Budget ({currencyMeta.symbol})
                      </label>
                      <input
                        type="number"
                        min={adBillingMode === "TRACK_ONLY" ? "0" : "1"}
                        step={currencyMeta.decimals === 0 ? "1" : "0.01"}
                        value={adDailyBudgetMajor}
                        onChange={(e) => setAdDailyBudgetMajor(e.target.value)}
                        className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                      />
                    </div>
                    {adBillingMode === "PREPAID_WALLET" ? (
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-violet-800">
                          Lifetime Spend Cap ({currencyMeta.symbol})
                        </label>
                        <input
                          type="number"
                          min="1"
                          step={currencyMeta.decimals === 0 ? "1" : "0.01"}
                          value={adLifetimeCapMajor}
                          onChange={(e) => setAdLifetimeCapMajor(e.target.value)}
                          className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                        />
                      </div>
                    ) : adBillingMode === "OWN_ACCOUNT" ? (
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-800">Initial Status</label>
                        <select
                          value={adLaunchStatus}
                          onChange={(e) => setAdLaunchStatus(e.target.value === "PAUSED" ? "PAUSED" : "ACTIVE")}
                          className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                        >
                          <option value="ACTIVE">Active (Live immediately)</option>
                          <option value="PAUSED">Paused (Review first)</option>
                        </select>
                      </div>
                    ) : (
                      <div className="flex items-end">
                        <span className="rounded-xl bg-white/80 px-3 py-2 text-[11px] font-semibold text-slate-600">
                          Zero wallet charge
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-3 text-xs font-bold text-slate-800">
                      <span>Placements:</span>
                      {(["INSTAGRAM", "FACEBOOK"] as const).map((p) => (
                        <label key={p} className="inline-flex cursor-pointer items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={adPlacements.includes(p)}
                            onChange={() => toggleAdPlacement(p)}
                            className="h-4 w-4 accent-violet-600"
                          />
                          <span>{p === "INSTAGRAM" ? "Instagram" : "Facebook"}</span>
                        </label>
                      ))}
                    </div>
                    {adBillingMode === "PREPAID_WALLET" && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-3 py-1 text-[10.5px] font-bold text-violet-800">
                        <Wallet className="h-3.5 w-3.5" />
                        <span>
                          Reserve: {formatCurrency(previewReserveCents, walletCurrency, user.locale)}
                          {feePercent > 0 ? ` (incl. ${feePercent}% fee)` : ""}
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Dynamic Channel Setup Panel: GOOGLE ADS */}
              {isGoogleAd && (
                <div className="jelly-card-lime space-y-3 rounded-[24px] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-900">
                        Google Ads Setup &amp; ROI Tracking
                      </span>
                      <p className="text-[11px] text-slate-700">
                        {googleAdsCaps?.apiReady
                          ? `Google Ads API connected (${googleAdsCaps.customerId}). Metrics sync on refresh.`
                          : googleAdsCaps?.connected
                            ? `Google Ads token saved (${googleAdsCaps.customerId || "No Customer ID"}). Add OAuth token & Customer ID for auto-sync, or track ROI via UTM + manual metrics.`
                            : "Track Search, Display & Performance Max ROI locally with auto-generated UTM links, or connect Google Ads in Integrations."}
                      </p>
                    </div>
                    {!googleAdsCaps?.apiReady && (
                      <Link
                        href="/integrations"
                        className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
                      >
                        <span>Connect Google Ads</span>
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-800">Campaign Format</label>
                      <select
                        value={googleCampaignFormat}
                        onChange={(e) => setGoogleCampaignFormat(e.target.value as GoogleFormatValue)}
                        className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                      >
                        <option value="SEARCH">Search Ads</option>
                        <option value="DISPLAY">Display Network</option>
                        <option value="PERFORMANCE_MAX">Performance Max</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-800">Objective</label>
                      <select
                        value={adObjective}
                        onChange={(e) => setAdObjective(e.target.value as AdObjectiveValue)}
                        className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                      >
                        <option value="TRAFFIC">Traffic</option>
                        <option value="CONVERSIONS">Conversions</option>
                        <option value="LEAD_GENERATION">Lead Generation</option>
                        <option value="BRAND_AWARENESS">Brand Awareness</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-800">
                        Daily Budget ({currencyMeta.symbol})
                      </label>
                      <input
                        type="number"
                        min="0"
                        step={currencyMeta.decimals === 0 ? "1" : "0.01"}
                        value={adDailyBudgetMajor}
                        onChange={(e) => setAdDailyBudgetMajor(e.target.value)}
                        className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                </div>
              )}

              {!isAd && (
                <div className="jelly-card-violet flex flex-col gap-3 rounded-[24px] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <label htmlFor="wizard-budget" className="block text-xs font-extrabold text-slate-900">
                      Planned Budget ({currencyMeta.code} {currencyMeta.symbol})
                    </label>
                    <p className="text-[11px] text-slate-600">
                      {isWhatsApp
                        ? "Optional — actual WhatsApp Cloud API charges come per delivered message from your Wallet."
                        : "Optional planning budget tracked alongside this campaign."}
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
              )}
            </div>
          )}

          {/* STEP 2: CREATIVE & COPY */}
          {step === 2 && (
            <div className="jelly-surface space-y-5 p-5 sm:p-7">
              {/* Inline AI Copywriter Card */}
              <div className="jelly-dark-berry space-y-3 rounded-[26px] p-4 sm:p-5 text-white">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Wand2 className="h-4 w-4 text-amber-300" />
                    <span className="jelly-text-display text-base sm:text-lg">
                      Write {CHANNEL_LABEL_MAP[channel]} Copy with Cielora AI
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
                        if (!aiGenerating && !socialPackGenerating) {
                          if (isSocial) void handleGenerateSocialPack();
                          else void handleGenerateAiCopy();
                        }
                      }
                    }}
                    placeholder={
                      isSocial
                        ? "Describe your post idea, e.g. Launching our festive diamond earrings collection"
                        : isAd
                          ? "Describe your ad offer, e.g. Book a free dental checkup this week"
                          : "Describe your offer, e.g. Download Apna POS and get 7 days free trial"
                    }
                    className="jelly-input-dark flex-1 rounded-full px-4 py-2.5 text-xs placeholder:text-violet-200/80"
                  />
                  {isSocial ? (
                    <button
                      type="button"
                      disabled={socialPackGenerating || aiGenerating}
                      onClick={handleGenerateSocialPack}
                      className="jelly-pill-mint inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-xs whitespace-nowrap disabled:opacity-60"
                    >
                      {socialPackGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                      <span>{socialPackGenerating ? "Creating..." : "Generate Post + Tags"}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={aiGenerating}
                      onClick={handleGenerateAiCopy}
                      className="jelly-pill-mint inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-xs whitespace-nowrap disabled:opacity-60"
                    >
                      {aiGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                      <span>{aiGenerating ? "Writing..." : "Generate 3 Texts"}</span>
                    </button>
                  )}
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

              {/* Paid Ads Headline, Destination URL, UTM, CTA & Targeting */}
              {isAd && (
                <div className="jelly-card-amber space-y-3 rounded-[24px] p-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-extrabold text-slate-900">
                        Ad Headline {isGoogleAd ? "(max 90 chars)" : "(max 120 chars)"}
                      </label>
                      <input
                        type="text"
                        maxLength={isGoogleAd ? 90 : 120}
                        value={adHeadline}
                        onChange={(e) => setAdHeadline(e.target.value)}
                        placeholder={name || "e.g., Festive Sale — Up to 30% Off"}
                        className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-extrabold text-slate-900">
                        Call To Action
                      </label>
                      <select
                        value={adCallToAction}
                        onChange={(e) => setAdCallToAction(e.target.value)}
                        className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                      >
                        {AD_CTA_OPTIONS.map((cta) => (
                          <option key={cta.value} value={cta.value}>{cta.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-extrabold text-slate-900">
                      Destination URL (Landing Page)
                    </label>
                    <input
                      type="url"
                      value={adDestinationUrl}
                      onChange={(e) => setAdDestinationUrl(e.target.value)}
                      placeholder="https://yourbrand.com/offer"
                      className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                    />
                    {utmPreviewUrl && (
                      <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-white bg-white/85 px-3 py-1.5 text-[10.5px]">
                        <Link2 className="h-3.5 w-3.5 shrink-0 text-violet-600" />
                        <span className="min-w-0 flex-1 truncate font-mono text-slate-700">
                          {utmPreviewUrl}
                        </span>
                        <button
                          type="button"
                          onClick={copyUtm}
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 font-bold text-violet-700 hover:bg-violet-200"
                        >
                          <Copy className="h-3 w-3" />
                          <span>{copiedUtm ? "Copied" : "Copy UTM"}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className={isGoogleAd ? "sm:col-span-1" : ""}>
                      <label className="mb-1 block text-[11px] font-extrabold text-slate-900">
                        Target Countries (ISO-2)
                      </label>
                      <input
                        type="text"
                        value={adCountriesInput}
                        onChange={(e) => setAdCountriesInput(e.target.value)}
                        placeholder="IN, US"
                        className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                      />
                    </div>
                    {isMetaAd ? (
                      <>
                        <div>
                          <label className="mb-1 block text-[11px] font-extrabold text-slate-900">Age Min</label>
                          <input
                            type="number"
                            min="18"
                            max="65"
                            value={adAgeMin}
                            onChange={(e) => setAdAgeMin(e.target.value)}
                            className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-extrabold text-slate-900">Age Max</label>
                          <input
                            type="number"
                            min="18"
                            max="65"
                            value={adAgeMax}
                            onChange={(e) => setAdAgeMax(e.target.value)}
                            className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                          />
                        </div>
                      </>
                    ) : (
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[11px] font-extrabold text-slate-900">
                          Target Keywords (comma-separated)
                        </label>
                        <input
                          type="text"
                          value={googleKeywords}
                          onChange={(e) => setGoogleKeywords(e.target.value)}
                          placeholder="diamond rings online, festive jewellery gift"
                          className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                        />
                      </div>
                    )}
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

              {/* Media Upload / Carousel Picker */}
              {isSocial && socialPostType === "CAROUSEL" && !isLinkedIn ? (
                <div className="space-y-2.5 rounded-[22px] border-2 border-white bg-white/75 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900">
                      Carousel Slides ({carouselUrls.length}/10)
                    </span>
                    <input
                      ref={carouselInputRef}
                      type="file"
                      multiple
                      accept="image/png,image/jpeg,image/webp,video/mp4,video/quicktime"
                      onChange={handleCarouselUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingMedia || carouselUrls.length >= 10}
                      onClick={() => carouselInputRef.current?.click()}
                      className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px]"
                    >
                      <UploadCloud className="h-3.5 w-3.5 text-violet-600" />
                      <span>{uploadingMedia ? "Uploading..." : "Upload slides"}</span>
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={carouselDraftUrl}
                      onChange={(e) => setCarouselDraftUrl(e.target.value)}
                      placeholder="Paste public https:// slide image or video URL"
                      className="jelly-input flex-1 rounded-xl px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const clean = carouselDraftUrl.trim();
                        if (/^https:\/\//i.test(clean) && carouselUrls.length < 10) {
                          setCarouselUrls((prev) => [...prev, clean]);
                          setCarouselDraftUrl("");
                        }
                      }}
                      className="jelly-btn-violet cursor-pointer rounded-xl px-4 py-2 text-xs text-white"
                    >
                      Add
                    </button>
                  </div>
                  {carouselUrls.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {carouselUrls.map((u, idx) => (
                        <div key={`${u}-${idx}`} className="relative h-16 w-16 overflow-hidden rounded-xl border border-violet-200 bg-slate-50">
                          <img src={u} alt={`Slide ${idx + 1}`} className="h-full w-full object-cover" />
                          <button
                            type="button"
                            onClick={() => setCarouselUrls((prev) => prev.filter((_, i) => i !== idx))}
                            className="absolute top-0.5 right-0.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-white/95 text-rose-600 shadow"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900">
                      {isSocial ? "Post Media" : "Header Media"}
                    </span>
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
                      {isSocial && !isLinkedIn && (
                        <button
                          type="button"
                          onClick={() => setMediaType("VIDEO")}
                          className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold ${mediaType === "VIDEO" ? "jelly-pill-active text-white" : "text-slate-600"}`}
                        >
                          Video
                        </button>
                      )}
                    </div>
                  </div>

                  {mediaType !== "NONE" && (
                    <div className="space-y-2.5 rounded-[22px] border-2 border-white bg-white/70 p-3.5">
                      <div className="flex flex-wrap items-center gap-3">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept={
                            mediaType === "VIDEO"
                              ? "video/mp4,video/quicktime,video/webm"
                              : "image/png,image/jpeg,image/webp,image/gif"
                          }
                          onChange={handleMediaPick}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={uploadingMedia}
                          onClick={() => fileInputRef.current?.click()}
                          className="flex h-[74px] w-[132px] cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-violet-300 bg-violet-50/70 text-[11px] font-extrabold text-violet-700 hover:bg-violet-100/70"
                        >
                          <UploadCloud className="h-5 w-5" />
                          <span>{uploadingMedia ? "Uploading..." : mediaType === "VIDEO" ? "Upload video" : "Upload image"}</span>
                        </button>

                        {mediaUrl && (
                          <div className="relative h-[74px] w-[132px] overflow-hidden rounded-2xl border-2 border-white bg-black shadow-sm">
                            {mediaType === "VIDEO" ? (
                              <video src={mediaUrl} muted className="h-full w-full object-cover" />
                            ) : (
                              <img src={mediaUrl} alt="Campaign creative" className="h-full w-full object-cover" />
                            )}
                            <button
                              type="button"
                              onClick={() => setMediaUrl("")}
                              aria-label="Remove media"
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
                          placeholder={
                            mediaType === "VIDEO"
                              ? "Public https:// MP4 or MOV URL"
                              : "Public https:// JPEG or PNG URL"
                          }
                          className="jelly-input min-w-[200px] flex-1 rounded-xl px-3.5 py-2 text-xs"
                        />
                      </div>
                      {mediaType === "IMAGE" && (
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
                      )}
                      {usingLocalMedia && (isWhatsApp || isSocial || isMetaAd) && (
                        <p className="flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-800">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {isWhatsApp
                              ? "Meta template review requires a public HTTPS JPEG/PNG URL (not a local data URL)."
                              : `Live publishing to ${CHANNEL_LABEL_MAP[channel]} requires a public HTTPS URL (local presets/data URLs work for drafts & previews only).`}
                          </span>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Message Body Composer + AI Polish Strip */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="wizard-body" className="text-xs font-extrabold text-slate-900">
                    {isSocial ? "Post Caption" : isAd ? "Primary Ad Text" : "Message Copy"}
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
                    {!isSocial && !isAd && (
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
                    )}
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
                        : isSocial
                          ? "Write a scroll-stopping caption for your audience..."
                          : isAd
                            ? "Write your primary ad message highlighting the main benefit and CTA..."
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

              {/* Social Extras: Hashtags, First Comment, Link URL, Location, Collaborators */}
              {isSocial && (
                <div className="jelly-card-violet space-y-3 rounded-[24px] p-4">
                  <div>
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1 text-xs font-extrabold text-slate-900">
                        <Hash className="h-3.5 w-3.5 text-violet-600" />
                        <span>Hashtags ({hashtags.length}/30)</span>
                      </label>
                      {!isLinkedIn && (
                        <div className="flex items-center gap-1 text-[10.5px] font-bold">
                          {(["CAPTION", "FIRST_COMMENT"] as const).map((pl) => (
                            <button
                              key={pl}
                              type="button"
                              onClick={() => setHashtagPlacement(pl)}
                              className={`cursor-pointer rounded-full px-2.5 py-0.5 ${
                                hashtagPlacement === pl
                                  ? "bg-violet-600 text-white"
                                  : "bg-white text-slate-600"
                              }`}
                            >
                              {pl === "CAPTION" ? "In Caption" : "In First Comment"}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={hashtagInput}
                        onChange={(e) => setHashtagInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === ",") {
                            e.preventDefault();
                            addHashtagsFromInput();
                          }
                        }}
                        placeholder="Add tags separated by spaces or commas"
                        className="jelly-input flex-1 rounded-xl px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        onClick={addHashtagsFromInput}
                        className="jelly-pill cursor-pointer rounded-xl px-4 py-2 text-xs"
                      >
                        Add
                      </button>
                    </div>
                    {hashtags.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {hashtags.map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-violet-700 ring-1 ring-violet-200"
                          >
                            <span>{tag}</span>
                            <button
                              type="button"
                              onClick={() => setHashtags((prev) => prev.filter((t) => t !== tag))}
                              className="cursor-pointer text-slate-400 hover:text-rose-600"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {(channel === "FACEBOOK" || isLinkedIn) && (
                      <div>
                        <label className="mb-1 inline-flex items-center gap-1 text-[11px] font-extrabold text-slate-800">
                          <Globe className="h-3.5 w-3.5 text-violet-600" />
                          <span>Article / Offer Link (optional)</span>
                        </label>
                        <input
                          type="url"
                          value={socialLinkUrl}
                          onChange={(e) => setSocialLinkUrl(e.target.value)}
                          placeholder="https://yourbrand.com/launch"
                          className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                        />
                      </div>
                    )}
                    {!isLinkedIn && (
                      <div>
                        <label className="mb-1 inline-flex items-center gap-1 text-[11px] font-extrabold text-slate-800">
                          <MapPin className="h-3.5 w-3.5 text-violet-600" />
                          <span>Location Name (optional)</span>
                        </label>
                        <input
                          type="text"
                          value={locationName}
                          onChange={(e) => setLocationName(e.target.value)}
                          placeholder="e.g., Mumbai, India"
                          className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                        />
                      </div>
                    )}
                    {channel === "INSTAGRAM" && (
                      <div>
                        <label className="mb-1 block text-[11px] font-extrabold text-slate-800">
                          Collaborators (up to 3 @handles)
                        </label>
                        <input
                          type="text"
                          value={collaboratorsInput}
                          onChange={(e) => setCollaboratorsInput(e.target.value)}
                          placeholder="brandpartner, creatorhandle"
                          className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                        />
                      </div>
                    )}
                  </div>

                  {!isLinkedIn && (
                    <div>
                      <label className="mb-1 block text-[11px] font-extrabold text-slate-800">
                        First Comment (auto-posted after publish)
                      </label>
                      <input
                        type="text"
                        value={firstComment}
                        onChange={(e) => setFirstComment(e.target.value)}
                        placeholder="e.g., Which style is your favorite? Drop a comment below!"
                        className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                      />
                    </div>
                  )}

                  {socialPostType === "REEL" && channel === "INSTAGRAM" && (
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-800">
                      <input
                        type="checkbox"
                        checked={shareToFeed}
                        onChange={(e) => setShareToFeed(e.target.checked)}
                        className="h-4 w-4 accent-fuchsia-600"
                      />
                      <span>Also share Reel to main Instagram profile grid</span>
                    </label>
                  )}
                </div>
              )}

              {!isAd && (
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
                    placeholder={
                      isSocial
                        ? "Optional callout line below caption"
                        : "e.g., Cielora Studio · Reply STOP to opt out"
                    }
                    className="jelly-input w-full rounded-2xl px-4 py-2.5 text-xs"
                  />
                </div>
              )}

              {!isAd && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-900">
                      {isGoogleAd ? "Sitelinks (up to 3)" : "Call-to-Action Buttons (up to 3)"}
                    </span>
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
              )}
            </div>
          )}

          {/* STEP 3: REVIEW & ACTION */}
          {step === 3 && (
            <div className="jelly-surface space-y-5 p-5 sm:p-7">
              <div>
                <h2 className="jelly-text-display text-xl text-slate-900">
                  {isSocial
                    ? `Schedule or Publish to ${CHANNEL_LABEL_MAP[channel]}`
                    : isMetaAd
                      ? adBillingMode === "TRACK_ONLY"
                        ? "Review & Activate Meta Ads Tracker"
                        : "Review & Launch Live Meta Ad"
                      : isGoogleAd
                        ? "Review & Activate Google Ads Tracker"
                        : isWhatsApp
                          ? usingQrChannel
                            ? "Review & Save QR WhatsApp Campaign"
                            : "Submit to Meta Message Templates"
                          : "Review & Save Campaign"}
                </h2>
                <p className="text-xs font-medium text-slate-600">
                  {isSocial
                    ? "Your post stays synced with Social Content Studio & Publish Calendar (updates in-place on edit)."
                    : isMetaAd
                      ? adBillingMode === "PREPAID_WALLET"
                        ? "Hard spend cap enforced via Meta Marketing API with automatic wallet reserve and low-balance auto-pause."
                        : adBillingMode === "OWN_ACCOUNT"
                          ? "Meta bills your connected Ad Account directly — insights sync inside Campaigns and Ads Manager."
                          : "Saves in Ads Manager with zero charge so you can log spend, conversions & ROAS using your UTM link."
                      : isGoogleAd
                        ? "Saves in Ads Manager with zero charge and generates a ready-to-paste UTM tracking URL for Google Ads."
                        : isWhatsApp
                          ? usingQrChannel
                            ? "QR Phone campaigns don't need Meta approval. Save now and pick Enter Numbers, CRM, or Groups to send directly."
                            : "First submit your template for Meta review. Once Approved, click Send Campaign to choose recipients and bill per delivered message."
                          : "Verify your campaign summary before saving as draft."}
                </p>
              </div>

              {/* Readiness Checklist */}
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

              {/* Social Publish Mode & Schedule Picker */}
              {isSocial && (
                <div className="jelly-card-violet space-y-3 rounded-[24px] p-4">
                  <span className="block text-xs font-extrabold uppercase tracking-wider text-violet-800">
                    When should this post go out?
                  </span>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {(
                      [
                        { id: "DRAFT" as const, title: "Save as Draft", sub: "Keep in Content Studio to refine later" },
                        { id: "SCHEDULE" as const, title: "Schedule", sub: "Auto-publish on date & time" },
                        { id: "SEND_NOW" as const, title: "Publish Now", sub: `Dispatch live to ${CHANNEL_LABEL_MAP[channel]}` },
                      ]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSocialPublishMode(opt.id)}
                        className={`flex cursor-pointer flex-col gap-1 rounded-[18px] border-2 bg-white/90 p-3 text-left transition ${
                          socialPublishMode === opt.id
                            ? "border-violet-600 ring-2 ring-violet-500/30"
                            : "border-white hover:border-violet-200"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold text-slate-900">{opt.title}</span>
                          {socialPublishMode === opt.id && <Check className="h-4 w-4 text-violet-600" strokeWidth={3} />}
                        </div>
                        <span className="text-[10.5px] text-slate-600">{opt.sub}</span>
                      </button>
                    ))}
                  </div>
                  {socialPublishMode === "SCHEDULE" && (
                    <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-800">
                          Date ({user.timezone})
                        </label>
                        <input
                          type="date"
                          value={scheduleDate}
                          onChange={(e) => setScheduleDate(e.target.value)}
                          className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-800">
                          Time ({user.timezone})
                        </label>
                        <input
                          type="time"
                          value={scheduleTime}
                          onChange={(e) => setScheduleTime(e.target.value)}
                          className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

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
                ) : isSocial ? (
                  <div>
                    <span className="text-[10.5px] font-bold uppercase text-violet-600">Format</span>
                    <div className="mt-1 font-extrabold text-slate-900">{isLinkedIn ? "POST" : socialPostType}</div>
                  </div>
                ) : isAd ? (
                  <div>
                    <span className="text-[10.5px] font-bold uppercase text-violet-600">Billing</span>
                    <div className="mt-1 font-extrabold text-slate-900">
                      {adBillingMode === "PREPAID_WALLET"
                        ? "Prepaid Wallet"
                        : adBillingMode === "OWN_ACCOUNT"
                          ? "My Account"
                          : "Track Only"}
                    </div>
                  </div>
                ) : (
                  <div>
                    <span className="text-[10.5px] font-bold uppercase text-violet-600">Buttons</span>
                    <div className="mt-1 font-extrabold text-slate-900">{actions.filter((a) => a.label.trim()).length} CTA</div>
                  </div>
                )}
                <div>
                  <span className="text-[10.5px] font-bold uppercase text-violet-600">
                    {isAd ? "Daily Budget" : "Budget"}
                  </span>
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
                    <div className="font-extrabold text-slate-900">Sync with Social Content Studio &amp; Publish Calendar</div>
                    <div className="text-slate-600">Updates the linked post in place on edits (never creates duplicates).</div>
                  </div>
                  <input type="checkbox" checked={createLinkedSocialPost} onChange={(e) => setCreateLinkedSocialPost(e.target.checked)} className="h-5 w-5 accent-fuchsia-600" />
                </label>
              )}

              {isAd && adBillingMode === "TRACK_ONLY" && (
                <label className="jelly-card-amber flex cursor-pointer items-center justify-between gap-3 rounded-[22px] p-4 text-xs">
                  <div>
                    <div className="font-extrabold text-slate-900">Link Ad entry in Ads Manager</div>
                    <div className="text-slate-600">Zero charge — track spend, clicks, conversions &amp; ROAS alongside this campaign.</div>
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
                  {!(isSocial && socialPublishMode === "DRAFT") && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSubmit("DRAFT")}
                      className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2.5 text-xs disabled:opacity-60"
                    >
                      <FileText className="h-4 w-4 text-violet-600" />
                      <span>Save Draft</span>
                    </button>
                  )}
                  {renderPrimaryStep3Button()}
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
              mediaUrl={
                socialPostType === "CAROUSEL" && carouselUrls[0]
                  ? carouselUrls[0]
                  : mediaUrl
              }
              actions={actions}
              locale={user.locale}
              timezone={user.timezone}
              templateName={isWhatsApp ? derivedTemplateSlug : null}
              socialPostType={isSocial ? (isLinkedIn ? "POST" : socialPostType) : undefined}
              hashtags={isSocial ? hashtags : undefined}
              carouselCount={isSocial && socialPostType === "CAROUSEL" ? carouselUrls.length : undefined}
              adHeadline={isAd ? adHeadline : undefined}
              adDestinationUrl={isAd ? adDestinationUrl : undefined}
              adCtaLabel={isMetaAd ? adCallToAction : undefined}
              googleFormat={isGoogleAd ? googleCampaignFormat : undefined}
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
              mediaUrl={
                socialPostType === "CAROUSEL" && carouselUrls[0]
                  ? carouselUrls[0]
                  : mediaUrl
              }
              actions={actions}
              locale={user.locale}
              timezone={user.timezone}
              templateName={isWhatsApp ? derivedTemplateSlug : null}
              socialPostType={isSocial ? (isLinkedIn ? "POST" : socialPostType) : undefined}
              hashtags={isSocial ? hashtags : undefined}
              carouselCount={isSocial && socialPostType === "CAROUSEL" ? carouselUrls.length : undefined}
              adHeadline={isAd ? adHeadline : undefined}
              adDestinationUrl={isAd ? adDestinationUrl : undefined}
              adCtaLabel={isMetaAd ? adCallToAction : undefined}
              googleFormat={isGoogleAd ? googleCampaignFormat : undefined}
            />
          </div>
        </div>
      )}
    </div>
  );
}
