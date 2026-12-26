"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ExternalLink,
  Gift,
  ImagePlus,
  MessageCircle,
  Plus,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import JellyPopGame from "@/components/gamification/JellyPopGame";
import SpinWheelVisual, { ConfettiBurst } from "@/components/gamification/SpinWheelVisual";
import { useWorkspace } from "@/components/WorkspaceProvider";
import {
  BOOSTER_OPTIONS,
  DEFAULT_BILL_RULES,
  DEFAULT_BONUS_SPINS,
  DEFAULT_CHANNEL_TEMPLATES,
  DEFAULT_CHANNEL_TOGGLES,
  DEFAULT_FORM_FIELDS,
  OBJECTIVE_OPTIONS,
  ORDER_TYPE_OPTIONS,
  REWARD_TYPE_OPTIONS,
  TRIGGER_OPTIONS,
  WHEEL_PRESETS,
  getTopRewardLabel,
  parseTermsBullets,
  renderGamificationMessage,
  slugifySpinSlug,
  type GamificationOrderType,
  type SpinBillTier,
  type SpinCampaignConfig,
  type SpinChannelTemplates,
  type SpinRewardType,
  type SpinSlice,
} from "@/lib/gamification-shared";
import { spinAudio } from "@/lib/spin-audio";

interface TermItem {
  id: string;
  enabled: boolean;
  text: string;
}

interface MetaTemplate {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  bodyText: string;
}

interface CapabilitiesPayload {
  channels: {
    whatsappCloud: { connected: boolean; displayName: string | null };
    whatsappQrDevices: Array<{ id: string; label: string; phoneLabel: string | null }>;
  };
}

const STEPS = [
  { id: 1, title: "Objective", subtitle: "Set your campaign goals." },
  { id: 2, title: "Trigger", subtitle: "Set timing and data rules." },
  { id: 3, title: "Rewards", subtitle: "Configure prizes and probabilities." },
  { id: 4, title: "Launch Rules", subtitle: "Set safety and redemption rules." },
  { id: 5, title: "Channels", subtitle: "Setup WhatsApp & notification templates." },
  { id: 6, title: "Review", subtitle: "Validate and prepare to launch." },
] as const;

const SLICE_PALETTE = [
  "#2bb0a3",
  "#59c5bd",
  "#f2c14e",
  "#f29e4c",
  "#ef7d57",
  "#cf5c78",
  "#7e57c2",
  "#4caf50",
  "#0ea5e9",
  "#ec4899",
];

function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function termsToItems(termsText: string | undefined): TermItem[] {
  const bullets = parseTermsBullets(termsText);
  if (bullets.length === 0) {
    return [
      { id: "t1", enabled: true, text: "Minimum Purchase Required" },
      { id: "t2", enabled: true, text: "Offers Cannot Be Combined" },
      { id: "t3", enabled: true, text: "Reward Applicable For One-Time Use Only" },
    ];
  }
  return bullets.map((text, idx) => ({
    id: `t${idx + 1}`,
    enabled: true,
    text,
  }));
}

function buildDefaultConfig(workspaceName: string): SpinCampaignConfig {
  const preset = WHEEL_PRESETS[0];
  return {
    slug: "",
    isActive: true,
    isDraft: false,
    gameType: "SPIN_WHEEL",
    jellyGoalScore: 12,
    jellyDurationSec: 15,
    businessName: workspaceName || "Cielora AI",
    headline: preset.headline,
    subtitle: preset.subtitle,
    promotionHeadline: "Surprise Bonus Unlocked — Spin Away!",
    buttonLabel: "Spin The Wheel",
    objective: "REPEAT_VISITS",
    triggerMode: "AFTER_BILL",
    boosterRule: "ALWAYS_ON",
    boosterMinBill: null,
    orderTypes: ["DELIVERY", "TAKE_AWAY", "DINE_IN"],
    outcomeStyle: "MIXED",
    primaryColor: "#e43f84",
    secondaryColor: "#ff7f50",
    textColor: "#ffffff",
    logoUrl: null,
    customerAssignment: "ALL",
    assignedCustomers: "",
    redeemMode: "NEXT_VISIT",
    topPrizeThreshold: 0,
    maxWinsPerDay: 0,
    maxClaimsPerCustomer: 0,
    billRules: DEFAULT_BILL_RULES.map((r) => ({ ...r })),
    bonusSpins: DEFAULT_BONUS_SPINS.map((b) => ({ ...b })),
    spinsPerBillLimit: 1,
    spinsPerDayLimit: 1,
    spinsPerCustomerLimit: 1,
    allowedOutlets: "",
    allowedCustomerTags: "",
    firstTimeOnly: false,
    repeatOnly: false,
    blockPromoStacking: true,
    expiryUnit: "DAYS",
    remindBefore: 2,
    reminderUnit: "DAYS",
    channelTemplates: { ...DEFAULT_CHANNEL_TEMPLATES },
    channelToggles: { ...DEFAULT_CHANNEL_TOGGLES },
    oneTimePerPhone: false,
    cooldownHours: 24,
    expiresDays: 15,
    startsAt: null,
    endsAt: null,
    maxTotalSpins: null,
    termsText:
      "Minimum Purchase Required\nOffers Cannot Be Combined\nReward Applicable For One-Time Use Only",
    soundEnabled: true,
    autoSendWhatsApp: true,
    ctaLabel: null,
    ctaUrl: null,
    formFields: { ...DEFAULT_FORM_FIELDS },
    rewardMessageTemplate: DEFAULT_CHANNEL_TEMPLATES.earned,
    templateName: null,
    templateLanguage: "en_US",
    templateCategory: "UTILITY",
    providerMode: "AUTO",
    deviceSessionId: null,
    slices: structuredClone(preset.slices),
  };
}

export default function GamificationWizard({
  mode,
  campaignId,
  initialName,
  initialConfig,
}: {
  mode: "create" | "edit";
  campaignId?: string;
  initialName?: string;
  initialConfig?: SpinCampaignConfig;
}) {
  const router = useRouter();
  const { user } = useWorkspace();

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [name, setName] = useState(initialName || "");
  const [slugTouched, setSlugTouched] = useState(mode === "edit");
  const [config, setConfig] = useState<SpinCampaignConfig>(() =>
    initialConfig ? structuredClone(initialConfig) : buildDefaultConfig(user.workspaceName || "Cielora AI")
  );
  const [termsItems, setTermsItems] = useState<TermItem[]>(() =>
    termsToItems(initialConfig?.termsText)
  );
  const [channelTab, setChannelTab] = useState<keyof SpinChannelTemplates>("earned");

  const [caps, setCaps] = useState<CapabilitiesPayload | null>(null);
  const [templates, setTemplates] = useState<MetaTemplate[]>([]);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [tplSubmitting, setTplSubmitting] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [publishedInfo, setPublishedInfo] = useState<{
    id: string;
    name: string;
    slug: string;
    gameType: string;
  } | null>(null);

  // Live wheel preview state
  const [previewRot, setPreviewRot] = useState(0);
  const [previewSpinId, setPreviewSpinId] = useState(0);
  const [previewSpinning, setPreviewSpinning] = useState(false);
  const [previewJellyActive, setPreviewJellyActive] = useState(false);
  const [previewSoundOn, setPreviewSoundOn] = useState(config.soundEnabled !== false);
  const previewSoundRef = useRef(previewSoundOn);
  previewSoundRef.current = previewSoundOn;

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void (async () => {
      const [capRes, tplRes] = await Promise.all([
        fetch("/api/messaging/capabilities", { cache: "no-store" }),
        fetch("/api/messaging/whatsapp-templates", { cache: "no-store" }),
      ]);
      if (capRes.ok) setCaps((await capRes.json()) as CapabilitiesPayload);
      if (tplRes.ok) {
        const td = await tplRes.json();
        setTemplates(Array.isArray(td.templates) ? td.templates : []);
      }
    })();
  }, []);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? null : c)), 4500);
  }, []);

  const patchConfig = (patch: Partial<SpinCampaignConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  };

  const toggleOrderType = (ot: GamificationOrderType) => {
    setConfig((prev) => {
      const cur = prev.orderTypes ?? ["DELIVERY", "TAKE_AWAY", "DINE_IN"];
      const exists = cur.includes(ot);
      const next = exists ? cur.filter((x) => x !== ot) : [...cur, ot];
      if (next.length === 0) return prev; // require at least one order type
      return { ...prev, orderTypes: next };
    });
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      setError("Please upload a PNG, JPG, WEBP, or GIF image (SVG is disabled for security).");
      return;
    }
    if (file.size > 150 * 1024) {
      setError("Logo image must be under 150 KB, or paste an https:// image URL.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        patchConfig({ logoUrl: reader.result });
        setError(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const applyPreset = (presetId: string) => {
    const preset = WHEEL_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setConfig((prev) => ({
      ...prev,
      gameType: preset.gameType ?? "SPIN_WHEEL",
      jellyGoalScore: preset.jellyGoalScore ?? prev.jellyGoalScore,
      jellyDurationSec: preset.jellyDurationSec ?? prev.jellyDurationSec,
      headline: preset.headline,
      subtitle: preset.subtitle,
      buttonLabel: preset.buttonLabel,
      slices: structuredClone(preset.slices),
    }));
    setTermsItems(termsToItems(preset.termsText));
    showNotice(`Applied "${preset.label}" template!`);
  };

  const compiledTerms = useMemo(
    () =>
      termsItems
        .filter((t) => t.enabled && t.text.trim().length > 0)
        .map((t) => t.text.trim())
        .join("\n"),
    [termsItems]
  );

  const totalWeight = useMemo(
    () => config.slices.reduce((sum, s) => sum + Math.max(0, s.weight), 0),
    [config.slices]
  );

  const activeRewardCount = useMemo(
    () => config.slices.filter((s) => !s.isNoPrize && s.rewardType !== "NO_WIN").length,
    [config.slices]
  );

  const leadCaptureCount = useMemo(() => {
    const ff = config.formFields;
    return [
      ff.requirePhone !== false,
      ff.requireName !== false,
      ff.showEmail,
      ff.showBirthday,
      ff.showAnniversary,
      ff.showFamilyDetails,
    ].filter(Boolean).length;
  }, [config.formFields]);

  const activeBonusCount = useMemo(
    () => (config.bonusSpins ?? []).filter((b) => b.enabled).length,
    [config.bonusSpins]
  );

  const topRewardLabel = useMemo(() => getTopRewardLabel(config.slices), [config.slices]);

  const channelPreviewText = useMemo(() => {
    const tpls = config.channelTemplates ?? DEFAULT_CHANNEL_TEMPLATES;
    const raw = tpls[channelTab] || DEFAULT_CHANNEL_TEMPLATES[channelTab];
    return renderGamificationMessage(raw, {
      name: "Aarav Mehta",
      reward: config.slices[0]?.label || "10% OFF",
      coupon: `${config.slices[0]?.couponPrefix || "WIN"}-7K4M`,
      business: config.businessName || user.workspaceName || "Cielora AI",
      validity: config.expiresDays,
    });
  }, [config, channelTab, user.workspaceName]);

  const buildPayload = (isDraft: boolean) => {
    const effectiveName = name.trim() || config.headline.trim() || "Spin & Win Game";
    const tpls = config.channelTemplates ?? DEFAULT_CHANNEL_TEMPLATES;
    return {
      ...(mode === "edit" && campaignId ? { id: campaignId } : {}),
      name: effectiveName.slice(0, 100),
      slug: (config.slug || slugifySpinSlug(effectiveName)).trim() || undefined,
      isDraft,
      isActive: !isDraft,
      gameType: config.gameType,
      jellyGoalScore: config.jellyGoalScore,
      jellyDurationSec: config.jellyDurationSec,
      businessName: config.businessName.trim() || user.workspaceName || "Cielora AI",
      headline: config.headline.trim() || "Spin & Win Exciting Rewards!",
      subtitle: config.subtitle.trim(),
      promotionHeadline: config.promotionHeadline?.trim() || "Surprise Bonus Unlocked — Spin Away!",
      buttonLabel: config.buttonLabel.trim() || "Spin The Wheel",
      objective: config.objective ?? "REPEAT_VISITS",
      triggerMode: config.triggerMode ?? "AFTER_BILL",
      boosterRule: config.boosterRule ?? "ALWAYS_ON",
      boosterMinBill: config.boosterRule === "MIN_BILL" ? Number(config.boosterMinBill || 0) : null,
      orderTypes:
        config.orderTypes && config.orderTypes.length > 0
          ? config.orderTypes
          : ["DELIVERY", "TAKE_AWAY", "DINE_IN"],
      outcomeStyle: config.outcomeStyle ?? "MIXED",
      primaryColor: config.primaryColor ?? "#e43f84",
      secondaryColor: config.secondaryColor ?? "#ff7f50",
      textColor: config.textColor ?? "#ffffff",
      logoUrl: config.logoUrl ?? null,
      customerAssignment: config.customerAssignment ?? "ALL",
      assignedCustomers: config.assignedCustomers ?? "",
      redeemMode: config.redeemMode ?? "NEXT_VISIT",
      topPrizeThreshold: Number(config.topPrizeThreshold || 0),
      maxWinsPerDay: Number(config.maxWinsPerDay || 0),
      maxClaimsPerCustomer: Number(config.maxClaimsPerCustomer || 0),
      billRules: config.billRules ?? DEFAULT_BILL_RULES,
      bonusSpins: config.bonusSpins ?? DEFAULT_BONUS_SPINS,
      spinsPerBillLimit: Number(config.spinsPerBillLimit || 1),
      spinsPerDayLimit: Number(config.spinsPerDayLimit || 0),
      spinsPerCustomerLimit: Number(config.spinsPerCustomerLimit || 0),
      allowedOutlets: config.allowedOutlets ?? "",
      allowedCustomerTags: config.allowedCustomerTags ?? "",
      firstTimeOnly: Boolean(config.firstTimeOnly),
      repeatOnly: Boolean(config.repeatOnly),
      blockPromoStacking: config.blockPromoStacking !== false,
      expiryUnit: config.expiryUnit ?? "DAYS",
      remindBefore: Number(config.remindBefore ?? 2),
      reminderUnit: config.reminderUnit ?? "DAYS",
      channelTemplates: tpls,
      channelToggles: config.channelToggles ?? DEFAULT_CHANNEL_TOGGLES,
      oneTimePerPhone: config.oneTimePerPhone,
      cooldownHours: Number(config.cooldownHours || 0),
      expiresDays: Math.max(1, Number(config.expiresDays || 7)),
      startsAt: config.startsAt || null,
      endsAt: config.endsAt || null,
      maxTotalSpins: config.maxTotalSpins ?? null,
      termsText: compiledTerms,
      soundEnabled: config.soundEnabled !== false,
      autoSendWhatsApp: config.autoSendWhatsApp !== false,
      ctaLabel: config.ctaLabel?.trim() || null,
      ctaUrl: config.ctaUrl?.trim() || null,
      formFields: config.formFields,
      rewardMessageTemplate: tpls.earned || config.rewardMessageTemplate,
      templateName: config.templateName?.trim() || null,
      templateLanguage: config.templateLanguage || "en_US",
      templateCategory: config.templateCategory || "UTILITY",
      providerMode: config.providerMode || "AUTO",
      deviceSessionId: config.deviceSessionId || null,
      slices: config.slices.map((s) => ({
        ...s,
        isNoPrize: s.isNoPrize || s.rewardType === "NO_WIN",
      })),
    };
  };

  const handlePersist = async (asDraft: boolean) => {
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setError("Please enter a Program / Campaign Name (at least 2 characters) in Step 1.");
      setStep(1);
      return;
    }
    setError(null);
    if (asDraft) setSaving(true);
    else setPublishing(true);

    try {
      const targetMethod = mode === "edit" && campaignId ? "PATCH" : "POST";
      const res = await fetch("/api/gamification", {
        method: targetMethod,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload(asDraft)),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not save gamification campaign.");
        return;
      }

      const nowStr = new Date().toLocaleTimeString("en-IN", {
        hour: "numeric",
        minute: "2-digit",
      });
      setSyncedAt(nowStr);
      patchConfig({ slug: data.slug, isDraft: asDraft, isActive: !asDraft });

      if (asDraft) {
        showNotice(`Draft saved at ${nowStr}!`);
        if (mode === "create" && data.id) {
          router.replace(`/gamification/${data.id}/edit`);
        }
      } else {
        setPublishedInfo({
          id: data.id || campaignId || "",
          name: data.name || trimmedName,
          slug: data.slug,
          gameType: config.gameType,
        });
      }
    } finally {
      setSaving(false);
      setPublishing(false);
    }
  };

  const handleCreateMetaTemplate = async () => {
    setTplSubmitting(true);
    setError(null);
    try {
      const safeSlug = (config.slug || slugifySpinSlug(name || "spin")).replace(/-/g, "_").slice(0, 24);
      const res = await fetch("/api/messaging/whatsapp-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `spin_reward_${safeSlug}`,
          language: config.templateLanguage || "en_US",
          category: config.templateCategory || "UTILITY",
          bodyText:
            "Hi {{1}}! Congrats! You played our game and won: {{2}}. Your coupon code is {{3}}. Valid for {{4}} days. Show this message to redeem!",
          footerText: config.businessName || user.workspaceName || "Cielora AI",
          sampleValues: ["Aarav", "10% OFF", "WIN10-7K4M", String(config.expiresDays)],
          links: [],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Meta rejected the reward template.");
        return;
      }
      patchConfig({
        templateName: data.template.name,
        templateLanguage: data.template.language,
        providerMode: "CLOUD_API",
        autoSendWhatsApp: true,
      });
      showNotice(`Submitted template "${data.template.name}" (${data.template.status}).`);
    } finally {
      setTplSubmitting(false);
    }
  };

  const triggerPreviewSpin = () => {
    if (previewSpinning) return;
    if (previewSoundOn) {
      spinAudio.unlock();
      spinAudio.playSpinStart();
    }
    setPreviewSpinning(true);
    setPreviewRot((r) => r + 360 * 5 + 90 + Math.floor(Math.random() * 360));
    setPreviewSpinId((id) => id + 1);
  };

  const updateSlice = (idx: number, patch: Partial<SpinSlice>) => {
    setConfig((prev) => ({
      ...prev,
      slices: prev.slices.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  };

  const addSlice = () => {
    if (config.slices.length >= 10) return;
    const idx = config.slices.length;
    setConfig((prev) => ({
      ...prev,
      slices: [
        ...prev.slices,
        {
          id: `s${Date.now().toString(36)}`,
          label: "5% OFF",
          description: "Bonus offer on next order!",
          color: SLICE_PALETTE[idx % SLICE_PALETTE.length],
          weight: 10,
          couponPrefix: "BONUS",
          isNoPrize: false,
          rewardType: "PERCENT_OFF",
          rewardValue: 5,
          minBillAmount: 0,
        },
      ],
    }));
  };

  const removeSlice = (idx: number) => {
    if (config.slices.length <= 2) return;
    setConfig((prev) => ({
      ...prev,
      slices: prev.slices.filter((_, i) => i !== idx),
    }));
  };

  const updateBillTier = (idx: number, patch: Partial<SpinBillTier>) => {
    setConfig((prev) => ({
      ...prev,
      billRules: (prev.billRules ?? DEFAULT_BILL_RULES).map((r, i) =>
        i === idx ? { ...r, ...patch } : r
      ),
    }));
  };

  const addBillTier = () => {
    const list = config.billRules ?? DEFAULT_BILL_RULES;
    const lastMax = list[list.length - 1]?.maxBill ?? 2000;
    patchConfig({
      billRules: [
        ...list,
        {
          id: `tier-${Date.now().toString(36)}`,
          minBill: lastMax + 1,
          maxBill: null,
          spinsAwarded: 2,
        },
      ],
    });
  };

  const removeBillTier = (idx: number) => {
    const list = config.billRules ?? DEFAULT_BILL_RULES;
    if (list.length <= 1) return;
    patchConfig({ billRules: list.filter((_, i) => i !== idx) });
  };

  const resetWizard = () => {
    const fresh = initialConfig
      ? structuredClone(initialConfig)
      : buildDefaultConfig(user.workspaceName || "Cielora AI");
    setConfig(fresh);
    setName(initialName || "");
    setTermsItems(termsToItems(fresh.termsText));
    setStep(1);
    setError(null);
    showNotice("Form reset.");
  };

  const heroPrimary = config.primaryColor || "#e43f84";
  const heroSecondary = config.secondaryColor || "#ff7f50";
  const heroText = config.textColor || "#ffffff";
  const selectedObjectiveTitle =
    OBJECTIVE_OPTIONS.find((o) => o.id === config.objective)?.title || "Drive Repeat Visits";
  const selectedTriggerTitle =
    TRIGGER_OPTIONS.find((t) => t.id === config.triggerMode)?.title || "After Bill";
  const selectedBoosterTitle =
    BOOSTER_OPTIONS.find((b) => b.id === config.boosterRule)?.title || "Always On";
  const activeOrderTypesLabel = (config.orderTypes ?? ["DELIVERY", "TAKE_AWAY", "DINE_IN"])
    .map((id) => ORDER_TYPE_OPTIONS.find((o) => o.id === id)?.label || id)
    .join(", ");

  return (
    <div className="jelly-studio-canvas space-y-5">
      {/* Top 6-Step Progress Bar */}
      <div className="jelly-surface px-4 py-4 sm:px-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Link
              href={mode === "edit" && campaignId ? `/gamification/${campaignId}` : "/gamification"}
              className="jelly-pill jelly-pill-sans inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold text-[#240B52]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{mode === "edit" ? "Dashboard" : "All Games"}</span>
            </Link>
            <h1 className="jelly-text-display text-[20px] text-[#240B52] sm:text-[22px]">
              {mode === "edit" ? `Edit: ${name || "Game"}` : "Create Gamification"}
            </h1>
          </div>
          {syncedAt && (
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-[10.5px] font-bold text-emerald-700 ring-1 ring-emerald-200">
              Draft synced at {syncedAt}
            </span>
          )}
        </div>

        <ol className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {STEPS.map((s) => {
            const done = step > s.id;
            const active = step === s.id;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setStep(s.id)}
                  className={`flex w-full cursor-pointer flex-col items-center gap-1 rounded-2xl px-2 py-2 text-center transition ${
                    active
                      ? "bg-gradient-to-br from-pink-500/15 to-violet-500/15 ring-2 ring-pink-400"
                      : done
                        ? "bg-emerald-50/80 ring-1 ring-emerald-200"
                        : "bg-white/65 hover:bg-white"
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-black ${
                      done
                        ? "bg-emerald-500 text-white"
                        : active
                          ? "bg-gradient-to-br from-pink-500 to-violet-600 text-white shadow-sm"
                          : "bg-slate-200 text-slate-500"
                    }`}
                  >
                    {done ? <Check className="h-4 w-4" /> : s.id}
                  </span>
                  <span
                    className={`text-[11px] font-extrabold ${
                      active ? "text-[#240B52]" : done ? "text-emerald-800" : "text-slate-500"
                    }`}
                  >
                    {s.title}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {error && (
        <div
          role="alert"
          className="jelly-card-rose flex items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs font-bold text-rose-800"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="cursor-pointer rounded-full p-1 hover:bg-rose-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {notice && (
        <div className="jelly-card-mint flex items-center gap-2 rounded-2xl px-4 py-3 text-xs font-bold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          {notice}
        </div>
      )}

      {/* Main 2-Column Builder + Sticky Preview */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* LEFT: Active Wizard Step */}
        <div className="space-y-4 xl:col-span-8">
          <div className="jelly-surface space-y-5 p-4 sm:p-6">
            {/* Step Header & Quick Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-violet-100 pb-4">
              <div>
                <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-violet-700">
                  Step {step} of 6
                </span>
                <h2 className="jelly-text-display mt-1 text-[22px] text-[#240B52]">
                  {STEPS[step - 1].subtitle}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {step > 1 && (
                  <button
                    type="button"
                    onClick={() => setStep((s) => Math.max(1, s - 1) as 1 | 2 | 3 | 4 | 5 | 6)}
                    className="jelly-pill jelly-pill-sans inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-2 text-xs font-bold"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving || publishing}
                  onClick={() => void handlePersist(true)}
                  className="jelly-pill jelly-pill-sans inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5 text-violet-600" />
                  {saving ? "Saving..." : "Save Draft"}
                </button>
                {step < 6 ? (
                  <button
                    type="button"
                    onClick={() => setStep((s) => Math.min(6, s + 1) as 1 | 2 | 3 | 4 | 5 | 6)}
                    className="cielora-gradient-btn jelly-cta-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white"
                  >
                    <span>Next Step</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={publishing || saving}
                    onClick={() => void handlePersist(false)}
                    className="jelly-pill-mint inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2 font-sans text-xs font-black text-white disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{publishing ? "Publishing..." : mode === "edit" ? "Update & Go Live" : "Live Now"}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Persistent Order-Type Chips + Utility Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {ORDER_TYPE_OPTIONS.map((ot) => {
                  const active = (config.orderTypes ?? []).includes(ot.id);
                  return (
                    <button
                      key={ot.id}
                      type="button"
                      onClick={() => toggleOrderType(ot.id)}
                      className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[11px] font-extrabold transition ${
                        active
                          ? "bg-emerald-500 text-white shadow-sm"
                          : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {ot.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {config.slug && (
                  <a
                    href={`/spin/${config.slug}?preview=1`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Customer Preview
                  </a>
                )}
                {mode === "edit" && campaignId && (
                  <Link
                    href={`/gamification/${campaignId}`}
                    className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-3 py-1.5 text-[11px] font-bold text-violet-800 hover:bg-violet-100"
                  >
                    <BarChart3 className="h-3 w-3" />
                    Analytics
                  </Link>
                )}
                <button
                  type="button"
                  onClick={resetWizard}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              </div>
            </div>

            {/* ================= STEP 1: OBJECTIVE ================= */}
            {step === 1 && (
              <div className="space-y-5 text-xs">
                {/* Game Type + Starter Presets */}
                <div className="space-y-2">
                  <p className="font-extrabold text-[#240B52]">Game Type &amp; Quick Presets</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => patchConfig({ gameType: "SPIN_WHEEL", buttonLabel: "Spin The Wheel" })}
                      className={`cursor-pointer rounded-2xl border-2 px-4 py-2 text-xs font-extrabold transition ${
                        config.gameType === "SPIN_WHEEL"
                          ? "border-pink-400 bg-pink-50 text-pink-700"
                          : "border-slate-200 bg-white text-slate-600"
                      }`}
                    >
                      Spin &amp; Win Wheel
                    </button>
                    <button
                      type="button"
                      onClick={() => patchConfig({ gameType: "JELLY_POP", buttonLabel: "Play Now" })}
                      className={`cursor-pointer rounded-2xl border-2 px-4 py-2 text-xs font-extrabold transition ${
                        config.gameType === "JELLY_POP"
                          ? "border-violet-400 bg-violet-50 text-violet-700"
                          : "border-slate-200 bg-white text-slate-600"
                      }`}
                    >
                      Jelly Pop Rush Arcade
                    </button>
                    <span className="mx-1 self-center text-slate-300">|</span>
                    {WHEEL_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyPreset(p.id)}
                        className="cursor-pointer rounded-full border border-violet-200 bg-white px-3 py-1.5 text-[11px] font-bold text-violet-800 hover:bg-violet-50"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Choose Objective */}
                <div className="space-y-2">
                  <p className="flex items-center gap-1.5 font-extrabold text-[#240B52]">
                    <Sparkles className="h-4 w-4 text-pink-500" />
                    Choose Objective
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {OBJECTIVE_OPTIONS.map((obj) => {
                      const active = config.objective === obj.id;
                      return (
                        <button
                          key={obj.id}
                          type="button"
                          onClick={() => patchConfig({ objective: obj.id })}
                          className={`cursor-pointer rounded-2xl border-2 p-3.5 text-left transition ${
                            active
                              ? "border-emerald-500 bg-emerald-50/70 shadow-sm"
                              : "border-slate-200/80 bg-white hover:border-violet-200"
                          }`}
                        >
                          <p className="text-[12.5px] font-extrabold text-[#240B52]">
                            {obj.title}
                          </p>
                          <p className="mt-1 text-[11px] leading-snug text-slate-600">
                            {obj.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Select Trigger */}
                <div className="space-y-2">
                  <p className="flex items-center gap-1.5 font-extrabold text-[#240B52]">
                    <Zap className="h-4 w-4 text-amber-500" />
                    Select Trigger
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {TRIGGER_OPTIONS.map((tr) => {
                      const active = config.triggerMode === tr.id;
                      return (
                        <button
                          key={tr.id}
                          type="button"
                          onClick={() => patchConfig({ triggerMode: tr.id })}
                          className={`cursor-pointer rounded-2xl border-2 p-4 text-left transition ${
                            active
                              ? "border-emerald-500 bg-emerald-50/70 shadow-sm"
                              : "border-slate-200/80 bg-white hover:border-violet-200"
                          }`}
                        >
                          <p className="text-[13px] font-extrabold text-[#240B52]">
                            {tr.title}
                          </p>
                          <p className="mt-1 text-[11px] text-slate-600">{tr.description}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Program Details */}
                <div className="space-y-3 rounded-3xl border border-violet-100 bg-white/80 p-4">
                  <p className="font-extrabold text-[#240B52]">Program Details</p>

                  {/* Logo Upload */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/40 p-3.5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-white bg-white shadow-sm">
                        {config.logoUrl ? (
                          <img
                            src={config.logoUrl}
                            alt="Brand logo preview"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <ImagePlus className="h-6 w-6 text-slate-400" />
                        )}
                      </div>
                      <div>
                        <p className="font-bold text-[#240B52]">Brand Logo</p>
                        <p className="text-[10.5px] text-slate-500">
                          PNG/JPG/WEBP under 150 KB, or paste an https:// URL.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="cursor-pointer rounded-full border border-emerald-400 bg-white px-3.5 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-50"
                      >
                        Upload Logo
                      </button>
                      {config.logoUrl && (
                        <button
                          type="button"
                          onClick={() => patchConfig({ logoUrl: null })}
                          className="cursor-pointer rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-600"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <input
                      type="url"
                      value={config.logoUrl?.startsWith("data:") ? "" : config.logoUrl || ""}
                      onChange={(e) => patchConfig({ logoUrl: e.target.value || null })}
                      placeholder="https://yourbrand.com/logo.png (optional)"
                      className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Program Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => {
                          const v = e.target.value;
                          setName(v);
                          if (!slugTouched) patchConfig({ slug: slugifySpinSlug(v) });
                          if (mode === "create" && !initialConfig) {
                            patchConfig({ headline: v || "Spin & Win Exciting Rewards!" });
                          }
                        }}
                        placeholder="e.g., Branch 1 Spin & Win"
                        className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Share URL Slug
                      </label>
                      <input
                        type="text"
                        value={config.slug}
                        onChange={(e) => {
                          setSlugTouched(true);
                          patchConfig({ slug: slugifySpinSlug(e.target.value) });
                        }}
                        placeholder="branch-1-spin-win"
                        className="jelly-input w-full rounded-2xl px-3.5 py-2.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Business Name
                      </label>
                      <input
                        type="text"
                        value={config.businessName}
                        onChange={(e) => patchConfig({ businessName: e.target.value })}
                        className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Headline
                      </label>
                      <input
                        type="text"
                        value={config.headline}
                        onChange={(e) => patchConfig({ headline: e.target.value })}
                        className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Sub Headline
                      </label>
                      <input
                        type="text"
                        value={config.subtitle}
                        onChange={(e) => patchConfig({ subtitle: e.target.value })}
                        className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Promotion Headline
                      </label>
                      <input
                        type="text"
                        value={config.promotionHeadline || ""}
                        onChange={(e) => patchConfig({ promotionHeadline: e.target.value })}
                        placeholder="Surprise Bonus Unlocked — Spin Away!"
                        className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Button Label
                      </label>
                      <input
                        type="text"
                        value={config.buttonLabel}
                        onChange={(e) => patchConfig({ buttonLabel: e.target.value })}
                        className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Outcome Style
                      </label>
                      <select
                        value={config.outcomeStyle || "MIXED"}
                        onChange={(e) =>
                          patchConfig({
                            outcomeStyle: e.target.value as SpinCampaignConfig["outcomeStyle"],
                          })
                        }
                        className="jelly-input w-full rounded-2xl px-3 py-2.5 text-xs"
                      >
                        <option value="ALL_WIN">All Win (Guaranteed Prize)</option>
                        <option value="MIXED">Mixed Outcomes</option>
                        <option value="GRAND_PRIZE">Grand Prize Focus</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Play Mode
                      </label>
                      <div className="jelly-input flex items-center rounded-2xl px-3.5 py-2.5 text-xs font-bold text-violet-900">
                        {selectedTriggerTitle}
                      </div>
                    </div>
                  </div>

                  {/* Theme Colors */}
                  <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Primary Color
                      </label>
                      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-2.5 py-1.5">
                        <input
                          type="color"
                          value={heroPrimary}
                          onChange={(e) => patchConfig({ primaryColor: e.target.value })}
                          className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent"
                        />
                        <input
                          type="text"
                          value={heroPrimary}
                          onChange={(e) => patchConfig({ primaryColor: e.target.value })}
                          className="w-full font-mono text-xs outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Secondary Color
                      </label>
                      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-2.5 py-1.5">
                        <input
                          type="color"
                          value={heroSecondary}
                          onChange={(e) => patchConfig({ secondaryColor: e.target.value })}
                          className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent"
                        />
                        <input
                          type="text"
                          value={heroSecondary}
                          onChange={(e) => patchConfig({ secondaryColor: e.target.value })}
                          className="w-full font-mono text-xs outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Text Color
                      </label>
                      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-2.5 py-1.5">
                        <input
                          type="color"
                          value={heroText}
                          onChange={(e) => patchConfig({ textColor: e.target.value })}
                          className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent"
                        />
                        <input
                          type="text"
                          value={heroText}
                          onChange={(e) => patchConfig({ textColor: e.target.value })}
                          className="w-full font-mono text-xs outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {config.gameType === "JELLY_POP" && (
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="mb-1 block font-bold text-slate-700">
                          Jelly Target Score
                        </label>
                        <input
                          type="number"
                          min={3}
                          max={100}
                          value={config.jellyGoalScore}
                          onChange={(e) =>
                            patchConfig({ jellyGoalScore: Math.max(3, Number(e.target.value) || 12) })
                          }
                          className="jelly-input w-full rounded-2xl px-3.5 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-bold text-slate-700">
                          Round Duration (sec)
                        </label>
                        <input
                          type="number"
                          min={8}
                          max={45}
                          value={config.jellyDurationSec}
                          onChange={(e) =>
                            patchConfig({ jellyDurationSec: Math.max(8, Number(e.target.value) || 15) })
                          }
                          className="jelly-input w-full rounded-2xl px-3.5 py-2 text-xs"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ================= STEP 2: TRIGGER ================= */}
            {step === 2 && (
              <div className="space-y-5 text-xs">
                <div className="space-y-2">
                  <p className="font-extrabold text-[#240B52]">Optional Booster Rule</p>
                  <p className="text-[11px] text-slate-500">
                    Use one booster only when you want extra control.
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {BOOSTER_OPTIONS.map((b) => {
                      const active = config.boosterRule === b.id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => patchConfig({ boosterRule: b.id })}
                          className={`cursor-pointer rounded-2xl border-2 p-3.5 text-left transition ${
                            active
                              ? "border-emerald-500 bg-emerald-50/70"
                              : "border-slate-200 bg-white hover:border-violet-200"
                          }`}
                        >
                          <p className="font-extrabold text-[#240B52]">{b.title}</p>
                          <p className="mt-1 text-[10.5px] leading-snug text-slate-600">
                            {b.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                  {config.boosterRule === "MIN_BILL" && (
                    <div className="mt-2 max-w-xs">
                      <label className="mb-1 block font-bold text-slate-700">
                        Minimum Bill Amount (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={config.boosterMinBill ?? ""}
                        onChange={(e) =>
                          patchConfig({
                            boosterMinBill: e.target.value ? Number(e.target.value) : null,
                          })
                        }
                        placeholder="e.g., 499"
                        className="jelly-input w-full rounded-2xl px-3.5 py-2 text-xs"
                      />
                    </div>
                  )}
                </div>

                <div className="jelly-card-violet rounded-2xl p-4">
                  <p className="text-[10px] font-black uppercase tracking-wider text-violet-700">
                    Trigger Summary
                  </p>
                  <p className="mt-1 text-[15px] font-extrabold text-[#240B52]">
                    {selectedTriggerTitle} + {selectedBoosterTitle}
                    {config.boosterRule === "MIN_BILL" && config.boosterMinBill
                      ? ` (₹${config.boosterMinBill}+)`
                      : ""}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-600">
                    Game unlocks according to the selected entry mode and booster.
                  </p>
                </div>

                {/* Lead Capture Field Chips */}
                <div className="space-y-2">
                  <p className="font-extrabold text-[#240B52]">Lead Capture Fields</p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      {
                        label: "Mobile Number",
                        active: config.formFields.requirePhone !== false,
                        onToggle: () =>
                          patchConfig({
                            formFields: {
                              ...config.formFields,
                              requirePhone: config.formFields.requirePhone === false,
                            },
                          }),
                      },
                      {
                        label: "Customer Name",
                        active: config.formFields.requireName !== false,
                        onToggle: () =>
                          patchConfig({
                            formFields: {
                              ...config.formFields,
                              requireName: config.formFields.requireName === false,
                            },
                          }),
                      },
                      {
                        label: "Email Address",
                        active: config.formFields.showEmail,
                        onToggle: () =>
                          patchConfig({
                            formFields: {
                              ...config.formFields,
                              showEmail: !config.formFields.showEmail,
                            },
                          }),
                      },
                      {
                        label: "Birthday",
                        active: config.formFields.showBirthday,
                        onToggle: () =>
                          patchConfig({
                            formFields: {
                              ...config.formFields,
                              showBirthday: !config.formFields.showBirthday,
                            },
                          }),
                      },
                      {
                        label: "Anniversary",
                        active: config.formFields.showAnniversary,
                        onToggle: () =>
                          patchConfig({
                            formFields: {
                              ...config.formFields,
                              showAnniversary: !config.formFields.showAnniversary,
                            },
                          }),
                      },
                      {
                        label: "Family Information",
                        active: config.formFields.showFamilyDetails,
                        onToggle: () =>
                          patchConfig({
                            formFields: {
                              ...config.formFields,
                              showFamilyDetails: !config.formFields.showFamilyDetails,
                            },
                          }),
                      },
                    ].map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={chip.onToggle}
                        className={`cursor-pointer rounded-full border-2 px-3.5 py-1.5 text-[11.5px] font-bold transition ${
                          chip.active
                            ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 bg-white text-slate-600"
                        }`}
                      >
                        {chip.active ? "✓ " : "+ "}
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Customer Assignment */}
                <div className="space-y-2">
                  <p className="font-extrabold text-[#240B52]">Customer Assignment</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => patchConfig({ customerAssignment: "ALL" })}
                      className={`cursor-pointer rounded-full px-4 py-2 text-[11.5px] font-extrabold ${
                        config.customerAssignment !== "SELECTED"
                          ? "bg-emerald-500 text-white"
                          : "border border-slate-200 bg-white text-slate-600"
                      }`}
                    >
                      All customers
                    </button>
                    <button
                      type="button"
                      onClick={() => patchConfig({ customerAssignment: "SELECTED" })}
                      className={`cursor-pointer rounded-full px-4 py-2 text-[11.5px] font-extrabold ${
                        config.customerAssignment === "SELECTED"
                          ? "bg-emerald-500 text-white"
                          : "border border-slate-200 bg-white text-slate-600"
                      }`}
                    >
                      Selected customers
                    </button>
                  </div>
                  {config.customerAssignment === "SELECTED" && (
                    <textarea
                      rows={3}
                      value={config.assignedCustomers || ""}
                      onChange={(e) => patchConfig({ assignedCustomers: e.target.value })}
                      placeholder="Enter phone numbers or customer IDs separated by commas or new lines"
                      className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                    />
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl border border-violet-100 bg-white/90 p-3.5">
                    <p className="text-[10px] font-extrabold uppercase text-slate-400">
                      Lead Capture Summary
                    </p>
                    <p className="mt-1 font-extrabold text-[#240B52]">
                      {leadCaptureCount} field{leadCaptureCount === 1 ? "" : "s"} active
                    </p>
                  </div>
                  <div className="rounded-2xl border border-violet-100 bg-white/90 p-3.5">
                    <p className="text-[10px] font-extrabold uppercase text-slate-400">
                      Assignment
                    </p>
                    <p className="mt-1 font-extrabold text-[#240B52]">
                      {config.customerAssignment === "SELECTED"
                        ? "Selected customers"
                        : "All customers"}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-violet-100 bg-white/90 p-3.5">
                    <p className="text-[10px] font-extrabold uppercase text-slate-400">
                      Order Types
                    </p>
                    <p className="mt-1 font-extrabold text-[#240B52]">
                      {activeOrderTypesLabel}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* ================= STEP 3: REWARDS ================= */}
            {step === 3 && (
              <div className="space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11.5px] font-semibold text-slate-600">
                    Total Weight: <strong className="text-[#240B52]">{totalWeight}</strong> ·{" "}
                    {config.slices.length}/10 segments
                  </p>
                  <button
                    type="button"
                    disabled={config.slices.length >= 10}
                    onClick={addSlice}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border-2 border-emerald-400 bg-emerald-50 px-4 py-1.5 text-xs font-extrabold text-emerald-800 hover:bg-emerald-100 disabled:opacity-45"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Segment
                  </button>
                </div>

                <div className="space-y-3">
                  {config.slices.map((s, idx) => {
                    const pct =
                      totalWeight > 0 ? Math.round((Math.max(0, s.weight) / totalWeight) * 100) : 0;
                    return (
                      <div
                        key={s.id}
                        className="space-y-3 rounded-2xl border border-violet-100 bg-white/95 p-4 shadow-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="h-5 w-5 rounded-md border border-white shadow-sm"
                              style={{ backgroundColor: s.color }}
                            />
                            <div>
                              <p className="text-[13px] font-extrabold text-[#240B52]">
                                {s.label || `Segment ${idx + 1}`}
                              </p>
                              <p className="text-[10.5px] text-slate-500">
                                {pct}% chance · {s.description || "Reward"}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={config.slices.length <= 2}
                            onClick={() => removeSlice(idx)}
                            className="cursor-pointer rounded-xl bg-rose-50 p-2 text-rose-600 hover:bg-rose-100 disabled:opacity-40"
                            aria-label="Remove segment"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                          <div>
                            <label className="mb-0.5 block text-[10.5px] font-bold text-slate-500">
                              Wheel Label
                            </label>
                            <input
                              type="text"
                              value={s.label}
                              onChange={(e) => updateSlice(idx, { label: e.target.value })}
                              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
                            />
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10.5px] font-bold text-slate-500">
                              Reward Type
                            </label>
                            <select
                              value={s.rewardType || (s.isNoPrize ? "NO_WIN" : "PERCENT_OFF")}
                              onChange={(e) => {
                                const rt = e.target.value as SpinRewardType;
                                updateSlice(idx, { rewardType: rt, isNoPrize: rt === "NO_WIN" });
                              }}
                              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-bold"
                            >
                              {REWARD_TYPE_OPTIONS.map((rt) => (
                                <option key={rt.id} value={rt.id}>
                                  {rt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10.5px] font-bold text-slate-500">
                              Reward Value
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={s.rewardValue ?? 0}
                              onChange={(e) =>
                                updateSlice(idx, { rewardValue: Math.max(0, Number(e.target.value) || 0) })
                              }
                              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10.5px] font-bold text-slate-500">
                              Reward Description
                            </label>
                            <input
                              type="text"
                              value={s.description || ""}
                              onChange={(e) => updateSlice(idx, { description: e.target.value })}
                              placeholder="Shown when customer wins"
                              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                            />
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10.5px] font-bold text-slate-500">
                              Min Bill Amount (₹)
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={s.minBillAmount ?? 0}
                              onChange={(e) =>
                                updateSlice(idx, { minBillAmount: Math.max(0, Number(e.target.value) || 0) })
                              }
                              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10.5px] font-bold text-slate-500">
                              Chance Weight ({pct}%)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={1000}
                              value={s.weight}
                              onChange={(e) =>
                                updateSlice(idx, { weight: Math.max(0, Number(e.target.value) || 0) })
                              }
                              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10.5px] font-bold text-slate-500">
                              Segment Color
                            </label>
                            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1">
                              <input
                                type="color"
                                value={s.color}
                                onChange={(e) => updateSlice(idx, { color: e.target.value })}
                                className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent"
                              />
                              <input
                                type="text"
                                value={s.color}
                                onChange={(e) => updateSlice(idx, { color: e.target.value })}
                                className="w-full bg-transparent font-mono text-xs outline-none"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10.5px] font-bold text-slate-500">
                              Coupon Prefix
                            </label>
                            <input
                              type="text"
                              value={s.couponPrefix}
                              onChange={(e) =>
                                updateSlice(idx, {
                                  couponPrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10),
                                })
                              }
                              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs"
                            />
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10.5px] font-bold text-slate-500">
                              Stock Limit (blank = ∞)
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={s.stockLimit ?? ""}
                              onChange={(e) =>
                                updateSlice(idx, {
                                  stockLimit: e.target.value ? Math.max(1, Math.floor(Number(e.target.value))) : null,
                                })
                              }
                              placeholder="Unlimited"
                              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs tabular-nums"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ================= STEP 4: LAUNCH RULES ================= */}
            {step === 4 && (
              <div className="space-y-5 text-xs">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="jelly-card-violet rounded-2xl p-4">
                    <p className="text-[10px] font-black uppercase text-violet-700">Reward Style</p>
                    <p className="mt-1 text-base font-extrabold text-[#240B52]">
                      {config.outcomeStyle === "ALL_WIN"
                        ? "All Win"
                        : config.outcomeStyle === "GRAND_PRIZE"
                          ? "Grand Prize Focus"
                          : "Mixed Outcomes"}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      Use Try Again carefully so the wheel feels generous.
                    </p>
                  </div>
                  <div className="jelly-card-mint rounded-2xl p-4">
                    <p className="text-[10px] font-black uppercase text-emerald-700">Redeem Mode</p>
                    <p className="mt-1 text-base font-extrabold text-[#240B52]">
                      {config.redeemMode === "SAME_VISIT" ? "Redeem Same Visit" : "Redeem Next Visit"}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      Choose whether rewards close the current order or drive return visits.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Redeem Mode</label>
                    <select
                      value={config.redeemMode || "NEXT_VISIT"}
                      onChange={(e) =>
                        patchConfig({ redeemMode: e.target.value as SpinCampaignConfig["redeemMode"] })
                      }
                      className="jelly-input w-full rounded-2xl px-3 py-2 text-xs"
                    >
                      <option value="NEXT_VISIT">Redeem Next Visit</option>
                      <option value="SAME_VISIT">Redeem Same Visit</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Top Prize Threshold (₹)</label>
                    <input
                      type="number"
                      min={0}
                      value={config.topPrizeThreshold ?? 0}
                      onChange={(e) =>
                        patchConfig({ topPrizeThreshold: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="jelly-input w-full rounded-2xl px-3 py-2 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Max Wins Per Day (0 = ∞)</label>
                    <input
                      type="number"
                      min={0}
                      value={config.maxWinsPerDay ?? 0}
                      onChange={(e) =>
                        patchConfig({ maxWinsPerDay: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
                      }
                      className="jelly-input w-full rounded-2xl px-3 py-2 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Max Claims / Customer (0 = ∞)</label>
                    <input
                      type="number"
                      min={0}
                      value={config.maxClaimsPerCustomer ?? 0}
                      onChange={(e) =>
                        patchConfig({ maxClaimsPerCustomer: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
                      }
                      className="jelly-input w-full rounded-2xl px-3 py-2 text-xs tabular-nums"
                    />
                  </div>
                </div>

                {/* Control who gets a spin — Bill Tiers */}
                <div className="space-y-3 rounded-2xl border border-violet-100 bg-white/90 p-4">
                  <div>
                    <p className="font-extrabold text-[#240B52]">Control who gets a spin</p>
                    <p className="text-[11px] text-slate-500">
                      Set spins earned from the bill amount. Keep ranges non-overlapping.
                    </p>
                  </div>
                  <div className="space-y-2">
                    {(config.billRules ?? DEFAULT_BILL_RULES).map((tier, idx) => (
                      <div
                        key={tier.id}
                        className="grid grid-cols-1 gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 sm:grid-cols-12 sm:items-end"
                      >
                        <div className="sm:col-span-4">
                          <label className="mb-0.5 block text-[10px] font-bold text-slate-500">
                            Min Bill (₹)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={tier.minBill}
                            onChange={(e) =>
                              updateBillTier(idx, { minBill: Math.max(0, Number(e.target.value) || 0) })
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label className="mb-0.5 block text-[10px] font-bold text-slate-500">
                            Max Bill (blank = ∞)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={tier.maxBill ?? ""}
                            placeholder="No limit"
                            onChange={(e) =>
                              updateBillTier(idx, {
                                maxBill: e.target.value ? Math.max(0, Number(e.target.value)) : null,
                              })
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="mb-0.5 block text-[10px] font-bold text-slate-500">
                            Spins Awarded
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={tier.spinsAwarded}
                            onChange={(e) =>
                              updateBillTier(idx, {
                                spinsAwarded: Math.max(1, Math.min(20, Math.floor(Number(e.target.value) || 1))),
                              })
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => removeBillTier(idx)}
                          className="flex h-8 cursor-pointer items-center justify-center rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 sm:col-span-1"
                          aria-label="Delete bill tier"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={addBillTier}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-violet-200 bg-white px-3.5 py-1.5 text-[11px] font-bold text-violet-700 hover:bg-violet-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add bill rule
                  </button>
                </div>

                {/* Advanced Bonus Spins */}
                <div className="space-y-2.5 rounded-2xl border border-violet-100 bg-white/90 p-4">
                  <div>
                    <p className="font-extrabold text-[#240B52]">Advanced bonus spins</p>
                    <p className="text-[11px] text-slate-500">
                      Enable behaviour-based bonuses added on top of the bill tier.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {(config.bonusSpins ?? DEFAULT_BONUS_SPINS).map((bonus, idx) => (
                      <div
                        key={bonus.key}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5"
                      >
                        <label className="flex cursor-pointer items-center gap-2 font-bold text-[#240B52]">
                          <input
                            type="checkbox"
                            checked={bonus.enabled}
                            onChange={(e) => {
                              const next = (config.bonusSpins ?? DEFAULT_BONUS_SPINS).map((b, i) =>
                                i === idx ? { ...b, enabled: e.target.checked } : b
                              );
                              patchConfig({ bonusSpins: next });
                            }}
                          />
                          <span>{bonus.label}</span>
                        </label>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-semibold text-slate-500">Bonus</span>
                          <input
                            type="number"
                            min={1}
                            max={10}
                            value={bonus.bonusSpins}
                            onChange={(e) => {
                              const next = (config.bonusSpins ?? DEFAULT_BONUS_SPINS).map((b, i) =>
                                i === idx
                                  ? { ...b, bonusSpins: Math.max(1, Math.min(10, Math.floor(Number(e.target.value) || 1))) }
                                  : b
                              );
                              patchConfig({ bonusSpins: next });
                            }}
                            className="w-14 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-center text-xs tabular-nums"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Limits, Schedule & Cooldown */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Spins Per Bill Limit</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={config.spinsPerBillLimit ?? 1}
                      onChange={(e) =>
                        patchConfig({ spinsPerBillLimit: Math.max(1, Number(e.target.value) || 1) })
                      }
                      className="jelly-input w-full rounded-2xl px-3 py-2 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Cooldown Hours</label>
                    <input
                      type="number"
                      min={0}
                      max={8760}
                      value={config.cooldownHours}
                      onChange={(e) =>
                        patchConfig({ cooldownHours: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="jelly-input w-full rounded-2xl px-3 py-2 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Max Total Plays (blank = ∞)</label>
                    <input
                      type="number"
                      min={1}
                      value={config.maxTotalSpins ?? ""}
                      onChange={(e) =>
                        patchConfig({
                          maxTotalSpins: e.target.value ? Math.max(1, Math.floor(Number(e.target.value))) : null,
                        })
                      }
                      className="jelly-input w-full rounded-2xl px-3 py-2 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Allowed Outlets</label>
                    <input
                      type="text"
                      value={config.allowedOutlets || ""}
                      onChange={(e) => patchConfig({ allowedOutlets: e.target.value })}
                      placeholder="e.g., Main Branch, Mall Kiosk"
                      className="jelly-input w-full rounded-2xl px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Allowed Customer Tags</label>
                    <input
                      type="text"
                      value={config.allowedCustomerTags || ""}
                      onChange={(e) => patchConfig({ allowedCustomerTags: e.target.value })}
                      placeholder="e.g., VIP, Regular"
                      className="jelly-input w-full rounded-2xl px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Starts / Ends Window</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="datetime-local"
                        value={isoToLocalInput(config.startsAt)}
                        onChange={(e) =>
                          patchConfig({
                            startsAt: e.target.value ? new Date(e.target.value).toISOString() : null,
                          })
                        }
                        className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[10px]"
                      />
                      <input
                        type="datetime-local"
                        value={isoToLocalInput(config.endsAt)}
                        onChange={(e) =>
                          patchConfig({
                            endsAt: e.target.value ? new Date(e.target.value).toISOString() : null,
                          })
                        }
                        className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[10px]"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-bold text-[#240B52]">
                    <input
                      type="checkbox"
                      checked={Boolean(config.oneTimePerPhone)}
                      onChange={(e) => patchConfig({ oneTimePerPhone: e.target.checked })}
                    />
                    One-time play per phone
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-bold text-[#240B52]">
                    <input
                      type="checkbox"
                      checked={Boolean(config.firstTimeOnly)}
                      onChange={(e) => patchConfig({ firstTimeOnly: e.target.checked })}
                    />
                    First-time customers only
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-bold text-[#240B52]">
                    <input
                      type="checkbox"
                      checked={Boolean(config.repeatOnly)}
                      onChange={(e) => patchConfig({ repeatOnly: e.target.checked })}
                    />
                    Repeat customers only
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-bold text-[#240B52]">
                    <input
                      type="checkbox"
                      checked={config.blockPromoStacking !== false}
                      onChange={(e) => patchConfig({ blockPromoStacking: e.target.checked })}
                    />
                    Block promo stacking
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-bold text-[#240B52]">
                    <input
                      type="checkbox"
                      checked={config.soundEnabled !== false}
                      onChange={(e) => {
                        patchConfig({ soundEnabled: e.target.checked });
                        setPreviewSoundOn(e.target.checked);
                      }}
                    />
                    Sound effects enabled
                  </label>
                </div>

                {/* Terms & Conditions List Builder */}
                <div className="space-y-2.5 rounded-2xl border border-violet-100 bg-white/90 p-4">
                  <p className="font-extrabold text-[#240B52]">Terms &amp; Conditions</p>
                  <div className="space-y-2">
                    {termsItems.map((term, idx) => (
                      <div key={term.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={term.enabled}
                          onChange={(e) =>
                            setTermsItems((prev) =>
                              prev.map((t, i) => (i === idx ? { ...t, enabled: e.target.checked } : t))
                            )
                          }
                        />
                        <input
                          type="text"
                          value={term.text}
                          onChange={(e) =>
                            setTermsItems((prev) =>
                              prev.map((t, i) => (i === idx ? { ...t, text: e.target.value } : t))
                            )
                          }
                          className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setTermsItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="cursor-pointer rounded-lg px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-50"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setTermsItems((prev) => [
                        ...prev,
                        { id: `t${Date.now().toString(36)}`, enabled: true, text: "" },
                      ])
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-emerald-400 bg-emerald-50 px-3.5 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Term
                  </button>
                </div>
              </div>
            )}

            {/* ================= STEP 5: CHANNELS ================= */}
            {step === 5 && (
              <div className="space-y-5 text-xs">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Reward Expires In</label>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={config.expiresDays}
                      onChange={(e) =>
                        patchConfig({ expiresDays: Math.max(1, Math.floor(Number(e.target.value) || 7)) })
                      }
                      className="jelly-input w-full rounded-2xl px-3 py-2 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Expiry Unit</label>
                    <select
                      value={config.expiryUnit || "DAYS"}
                      onChange={(e) =>
                        patchConfig({ expiryUnit: e.target.value as "DAYS" | "HOURS" })
                      }
                      className="jelly-input w-full rounded-2xl px-3 py-2 text-xs"
                    >
                      <option value="DAYS">Days</option>
                      <option value="HOURS">Hours</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Remind Before</label>
                    <input
                      type="number"
                      min={0}
                      max={90}
                      value={config.remindBefore ?? 2}
                      onChange={(e) =>
                        patchConfig({ remindBefore: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
                      }
                      className="jelly-input w-full rounded-2xl px-3 py-2 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Reminder Unit</label>
                    <select
                      value={config.reminderUnit || "DAYS"}
                      onChange={(e) =>
                        patchConfig({ reminderUnit: e.target.value as "DAYS" | "HOURS" })
                      }
                      className="jelly-input w-full rounded-2xl px-3 py-2 text-xs"
                    >
                      <option value="DAYS">Days</option>
                      <option value="HOURS">Hours</option>
                    </select>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <p className="font-extrabold text-[#240B52]">When will this message send?</p>
                  <p className="mt-0.5 text-[11px] font-semibold text-emerald-700">
                    Immediately after a Spin result
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Customers receive the configured WhatsApp message with coupon code and validity.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">WhatsApp Sender Mode</label>
                    <select
                      value={config.providerMode}
                      onChange={(e) =>
                        patchConfig({
                          providerMode: e.target.value as SpinCampaignConfig["providerMode"],
                        })
                      }
                      className="jelly-input w-full rounded-2xl px-3 py-2 text-xs"
                    >
                      <option value="AUTO">Auto (Cloud API → QR Device)</option>
                      <option value="CLOUD_API">WhatsApp Cloud API</option>
                      <option value="QR_DEVICE">Linked WhatsApp QR Device</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Auto-Send Status</label>
                    <label className="jelly-input flex cursor-pointer items-center gap-2 rounded-2xl px-3.5 py-2 text-xs">
                      <input
                        type="checkbox"
                        checked={config.autoSendWhatsApp !== false}
                        onChange={(e) => patchConfig({ autoSendWhatsApp: e.target.checked })}
                      />
                      <span>Send reward automatically on WhatsApp</span>
                    </label>
                  </div>
                </div>

                {/* Event Tabs: EARNED / REDEMPTION / REMINDER / EXPIRY */}
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ["earned", "EARNED"],
                        ["redemption", "REDEMPTION"],
                        ["reminder", "REMINDER"],
                        ["expiry", "EXPIRY"],
                      ] as Array<[keyof SpinChannelTemplates, string]>
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setChannelTab(key)}
                        className={`cursor-pointer rounded-full px-4 py-1.5 text-[11px] font-extrabold ${
                          channelTab === key
                            ? "bg-emerald-500 text-white shadow-sm"
                            : "border border-slate-200 bg-white text-slate-600"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <textarea
                    rows={4}
                    value={(config.channelTemplates ?? DEFAULT_CHANNEL_TEMPLATES)[channelTab]}
                    onChange={(e) =>
                      patchConfig({
                        channelTemplates: {
                          ...(config.channelTemplates ?? DEFAULT_CHANNEL_TEMPLATES),
                          [channelTab]: e.target.value,
                        },
                        ...(channelTab === "earned" ? { rewardMessageTemplate: e.target.value } : {}),
                      })
                    }
                    className="jelly-input w-full rounded-2xl p-3.5 text-xs leading-relaxed"
                  />

                  <div className="flex flex-wrap gap-1.5">
                    {["{{first_name}}", "{{reward}}", "{{coupon}}", "{{business}}", "{{validity}}"].map(
                      (tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() =>
                            patchConfig({
                              channelTemplates: {
                                ...(config.channelTemplates ?? DEFAULT_CHANNEL_TEMPLATES),
                                [channelTab]: `${(config.channelTemplates ?? DEFAULT_CHANNEL_TEMPLATES)[channelTab]} ${tag}`,
                              },
                            })
                          }
                          className="cursor-pointer rounded-full bg-violet-100 px-2.5 py-1 font-mono text-[10.5px] font-bold text-violet-800 hover:bg-violet-200"
                        >
                          + {tag}
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Meta Template Bind */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-violet-100 bg-violet-50/50 p-3.5">
                  <div className="min-w-0">
                    <p className="font-bold text-[#240B52]">Meta Cloud API Template (Optional)</p>
                    <p className="text-[10.5px] text-slate-500">
                      {caps?.channels.whatsappCloud.connected
                        ? `Connected: ${caps.channels.whatsappCloud.displayName || "WhatsApp Cloud"}`
                        : "Connect Cloud API or QR Device in Integrations to send live."}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={config.templateName || ""}
                      onChange={(e) => patchConfig({ templateName: e.target.value || null })}
                      className="rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 text-[11px]"
                    >
                      <option value="">Plain text message</option>
                      {templates.map((t) => (
                        <option key={t.id} value={t.name}>
                          {t.name} ({t.status})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={tplSubmitting}
                      onClick={() => void handleCreateMetaTemplate()}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <Send className="h-3 w-3" />
                      {tplSubmitting ? "Submitting..." : "Submit Utility Template"}
                    </button>
                  </div>
                </div>

                {/* Channel Utility Toggles */}
                <div className="space-y-2">
                  <p className="font-extrabold text-[#240B52]">
                    How should customers stay informed?
                  </p>
                  {[
                    { key: "whatsappUtility" as const, label: "WhatsApp Utility" },
                    { key: "smsUtility" as const, label: "SMS Utility (Coming soon / Log only)" },
                    { key: "email" as const, label: "Email Notification (Optional)" },
                  ].map((ch) => (
                    <label
                      key={ch.key}
                      className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2.5 font-bold text-[#240B52]"
                    >
                      <span>{ch.label}</span>
                      <input
                        type="checkbox"
                        checked={(config.channelToggles ?? DEFAULT_CHANNEL_TOGGLES)[ch.key]}
                        onChange={(e) =>
                          patchConfig({
                            channelToggles: {
                              ...(config.channelToggles ?? DEFAULT_CHANNEL_TOGGLES),
                              [ch.key]: e.target.checked,
                            },
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* ================= STEP 6: REVIEW ================= */}
            {step === 6 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-2xl border border-violet-100 bg-white p-4 shadow-xs">
                    <p className="text-[10px] font-black uppercase text-pink-600">Program</p>
                    <p className="mt-1 text-sm font-extrabold text-[#240B52]">
                      {name || config.headline}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">
                      {config.subtitle}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-violet-100 bg-white p-4 shadow-xs">
                    <p className="text-[10px] font-black uppercase text-violet-600">Objective</p>
                    <p className="mt-1 text-sm font-extrabold text-[#240B52]">
                      {selectedObjectiveTitle}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">{activeOrderTypesLabel}</p>
                  </div>
                  <div className="rounded-2xl border border-violet-100 bg-white p-4 shadow-xs">
                    <p className="text-[10px] font-black uppercase text-amber-600">Trigger Setup</p>
                    <p className="mt-1 text-sm font-extrabold text-[#240B52]">
                      {selectedTriggerTitle} + {selectedBoosterTitle}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {leadCaptureCount} lead capture field(s)
                    </p>
                  </div>
                  <div className="rounded-2xl border border-violet-100 bg-white p-4 shadow-xs">
                    <p className="text-[10px] font-black uppercase text-emerald-600">
                      {config.gameType === "JELLY_POP" ? "Game" : "Wheel"}
                    </p>
                    <p className="mt-1 text-sm font-extrabold text-[#240B52]">
                      {config.slices.length} segments
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {totalWeight} total chance weight
                    </p>
                  </div>
                  <div className="rounded-2xl border border-violet-100 bg-white p-4 shadow-xs">
                    <p className="text-[10px] font-black uppercase text-sky-600">Bill Rules</p>
                    <p className="mt-1 text-sm font-extrabold text-[#240B52]">
                      {(config.billRules ?? []).length} tiers configured
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {(config.billRules ?? [])
                        .map((t) => `₹${t.minBill}${t.maxBill ? `–${t.maxBill}` : "+"}: ${t.spinsAwarded}`)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-violet-100 bg-white p-4 shadow-xs">
                    <p className="text-[10px] font-black uppercase text-orange-600">Bonus Spins</p>
                    <p className="mt-1 text-sm font-extrabold text-[#240B52]">
                      {activeBonusCount} active bonus{activeBonusCount === 1 ? "" : "es"}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {activeBonusCount > 0 ? "Added on top of bill tier" : "None enabled"}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-violet-100 bg-white p-4 shadow-xs">
                    <p className="text-[10px] font-black uppercase text-rose-600">Expiry</p>
                    <p className="mt-1 text-sm font-extrabold text-[#240B52]">
                      {config.expiresDays} {(config.expiryUnit || "DAYS").toLowerCase()}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Reminder {config.remindBefore ?? 2}{" "}
                      {(config.reminderUnit || "DAYS").toLowerCase()} before
                    </p>
                  </div>
                  <div className="rounded-2xl border border-violet-100 bg-white p-4 shadow-xs">
                    <p className="text-[10px] font-black uppercase text-indigo-600">Channels</p>
                    <p className="mt-1 text-sm font-extrabold text-[#240B52]">
                      {config.autoSendWhatsApp !== false ? "WhatsApp Ready" : "Manual"}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Sender: {config.providerMode}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-3 border-t border-violet-100 pt-4">
                  <button
                    type="button"
                    disabled={saving || publishing}
                    onClick={() => void handlePersist(true)}
                    className="jelly-pill jelly-pill-sans inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-3 text-xs font-bold"
                  >
                    <Save className="h-4 w-4 text-violet-600" />
                    {saving ? "Saving..." : "Save as Draft"}
                  </button>
                  <button
                    type="button"
                    disabled={publishing || saving}
                    onClick={() => void handlePersist(false)}
                    className="jelly-pill-mint inline-flex cursor-pointer items-center gap-2 rounded-full px-7 py-3 font-sans text-sm font-black text-white shadow-lg disabled:opacity-60"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>
                      {publishing
                        ? "Publishing..."
                        : mode === "edit"
                          ? "Save & Publish Live"
                          : "Live Now"}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Sticky Live Customer Preview OR Channel Mock Preview */}
        <aside className="xl:col-span-4">
          <div className="sticky top-24 space-y-4">
            {step === 5 ? (
              <div className="jelly-surface space-y-3 p-5 text-center">
                <p className="text-xs font-extrabold uppercase tracking-wider text-violet-700">
                  Channel Mock Preview
                </p>
                <div className="mx-auto max-w-[270px] rounded-[34px] border-[6px] border-pink-300/80 bg-[#ECE5DD] p-3.5 text-left shadow-xl">
                  <div className="mb-3 flex items-center gap-2 rounded-2xl bg-white px-3 py-2 shadow-xs">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-[10px] font-black text-white">
                      <MessageCircle className="h-3.5 w-3.5" />
                    </span>
                    <span className="truncate text-[11px] font-extrabold text-[#240B52]">
                      {config.businessName || "Cielora AI"} ✓
                    </span>
                  </div>
                  <div className="rounded-2xl rounded-tl-sm bg-white p-3 text-[11.5px] leading-relaxed whitespace-pre-wrap text-slate-800 shadow-xs">
                    {channelPreviewText}
                    <p className="mt-2 text-right text-[9.5px] text-slate-400">
                      Powered by Cielora AI · Now
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {/* Live Themed Customer Preview Card */}
                <div
                  className="overflow-hidden rounded-[32px] border-[4px] border-white p-5 text-center shadow-[0_24px_50px_-18px_rgba(36,11,82,0.34)]"
                  style={{
                    background: `radial-gradient(ellipse 75% 42% at 18% 0%, rgba(255,255,255,0.44) 0%, rgba(255,255,255,0) 64%), linear-gradient(148deg, ${heroPrimary} 0%, ${heroPrimary} 26%, ${heroSecondary} 100%)`,
                    color: heroText,
                  }}
                >
                  <div className="mb-2 flex items-center justify-between text-[10px] font-bold opacity-90">
                    <span>Live Preview</span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !previewSoundOn;
                        setPreviewSoundOn(next);
                        previewSoundRef.current = next;
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white/25 px-2 py-0.5 backdrop-blur-sm"
                    >
                      {previewSoundOn ? (
                        <Volume2 className="h-3 w-3" />
                      ) : (
                        <VolumeX className="h-3 w-3" />
                      )}
                      {previewSoundOn ? "Sound" : "Muted"}
                    </button>
                  </div>

                  <h3 className="jelly-text-display text-[20px] leading-tight">
                    {config.headline || name || "Spin & Win"}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-[11px] opacity-90">
                    {config.subtitle}
                  </p>

                  <div className="mt-4 pl-2 pr-1">
                    {config.gameType === "JELLY_POP" ? (
                      <div className="rounded-3xl bg-white/90 p-2.5 text-slate-900">
                        <JellyPopGame
                          active={previewJellyActive}
                          durationSec={config.jellyDurationSec}
                          goalScore={config.jellyGoalScore}
                          soundEnabled={previewSoundOn}
                          buttonLabel={config.buttonLabel}
                          compact
                          onRequestPlay={() => setPreviewJellyActive(true)}
                          onComplete={() => setPreviewJellyActive(false)}
                        />
                      </div>
                    ) : (
                      <SpinWheelVisual
                        slices={config.slices}
                        rotationDeg={previewRot}
                        spinId={previewSpinId}
                        durationMs={4600}
                        spinning={previewSpinning}
                        soundEnabled={previewSoundOn}
                        buttonLabel={config.buttonLabel}
                        centerMode="brand"
                        brandName={config.businessName}
                        logoUrl={config.logoUrl}
                        pointerPosition="left"
                        onSpinClick={triggerPreviewSpin}
                        onSpinComplete={() => {
                          setPreviewSpinning(false);
                          if (previewSoundRef.current) spinAudio.playWinFanfare();
                        }}
                        size={274}
                      />
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={previewSpinning || previewJellyActive}
                    onClick={() => {
                      if (config.gameType === "JELLY_POP") setPreviewJellyActive(true);
                      else triggerPreviewSpin();
                    }}
                    className="jelly-spin-white-cta jelly-pill-sans mt-5 w-full max-w-[220px] cursor-pointer rounded-full px-5 py-2.5 text-[12px] font-black uppercase disabled:opacity-70"
                    style={{ color: heroPrimary }}
                  >
                    {previewSpinning ? "Spinning..." : config.buttonLabel || "Spin The Wheel"}
                  </button>

                  <p className="mt-2.5 text-[11px] font-bold opacity-95">
                    {config.promotionHeadline || "Surprise Bonus Unlocked — Spin Away!"}
                  </p>

                  <div className="jelly-frosted-terms mt-4 rounded-2xl p-3 text-left text-[10px]">
                    <p className="font-extrabold">Terms &amp; Conditions:</p>
                    <ul className="mt-1 space-y-0.5 opacity-90">
                      <li>• Valid for: {activeOrderTypesLabel}</li>
                      {parseTermsBullets(compiledTerms)
                        .slice(0, 3)
                        .map((line, i) => (
                          <li key={i}>• {line}</li>
                        ))}
                    </ul>
                  </div>
                </div>

                {/* Program Snapshot Card */}
                <div className="jelly-surface space-y-2.5 p-4 text-xs">
                  <p className="text-[13px] font-extrabold text-[#240B52]">Program Snapshot</p>
                  <div className="divide-y divide-violet-100 text-[11.5px]">
                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-slate-500">Order Types</span>
                      <span className="font-bold text-[#240B52]">{activeOrderTypesLabel}</span>
                    </div>
                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-slate-500">Winning Rewards</span>
                      <span className="font-bold text-[#240B52]">{activeRewardCount} active</span>
                    </div>
                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-slate-500">Top Reward</span>
                      <span className="font-bold text-[#240B52]">{topRewardLabel}</span>
                    </div>
                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-slate-500">Lead Capture</span>
                      <span className="font-bold text-[#240B52]">
                        {leadCaptureCount} fields selected
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-slate-500">Expiry Alert</span>
                      <span className="font-bold text-emerald-700">
                        {(config.remindBefore ?? 0) > 0 ? "Enabled" : "Disabled"}
                      </span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </aside>
      </div>

      {/* PUBLISH CELEBRATION MODAL (mirrors Knowwu Step 8!) */}
      {publishedInfo && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A0B3E]/55 p-4 backdrop-blur-[6px]"
        >
          <ConfettiBurst active />
          <div className="jelly-surface jelly-reward-pop relative z-10 w-full max-w-sm space-y-4 p-7 text-center">
            <button
              type="button"
              aria-label="Close"
              onClick={() => router.push(`/gamification/${publishedInfo.id}`)}
              className="jelly-btn-icon absolute top-3.5 right-3.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-500"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-amber-300 via-pink-500 to-violet-600 text-3xl text-white shadow-lg">
              🎉
            </div>
            <div>
              <h2 className="jelly-text-display text-[26px] leading-tight text-pink-600">
                {publishedInfo.gameType === "JELLY_POP"
                  ? "Jelly Pop Rush is Live!"
                  : "Spin & Win is Live!"}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Your gamification campaign <strong>“{publishedInfo.name}”</strong> has
                been published successfully. Get ready to thrill your customers and
                boost sales!
              </p>
            </div>
            <button
              type="button"
              onClick={() => router.push(`/gamification/${publishedInfo.id}`)}
              className="jelly-pill-mint inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full px-6 py-3.5 font-sans text-sm font-black text-white shadow-lg"
            >
              <span>Go to Dashboard</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <a
              href={`/spin/${publishedInfo.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-bold text-violet-700 hover:underline"
            >
              <Gift className="h-3.5 w-3.5" />
              Open Public Link (/spin/{publishedInfo.slug})
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
