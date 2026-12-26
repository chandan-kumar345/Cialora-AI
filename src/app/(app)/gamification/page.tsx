"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  AlertCircle,
  BarChart3,
  Cake,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Gift,
  Heart,
  Link2,
  Lock,
  Mail,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import JellyPopGame from "@/components/gamification/JellyPopGame";
import SpinWheelVisual from "@/components/gamification/SpinWheelVisual";
import { useWorkspace } from "@/components/WorkspaceProvider";
import {
  WHEEL_PRESETS,
  type GamificationGameType,
  type SpinFormFieldsConfig,
  type SpinWheelPreset,
} from "@/lib/gamification-shared";
import { encodeQrMatrix } from "@/lib/qr-encoder";
import { spinAudio } from "@/lib/spin-audio";
import { formatNumber } from "@/lib/format";

interface SpinSlice {
  id: string;
  label: string;
  description?: string;
  color: string;
  weight: number;
  couponPrefix: string;
  isNoPrize?: boolean;
  stockLimit?: number | null;
}

interface SpinCampaignConfig {
  slug: string;
  isActive: boolean;
  gameType: GamificationGameType;
  jellyGoalScore: number;
  jellyDurationSec: number;
  businessName: string;
  headline: string;
  subtitle: string;
  buttonLabel: string;
  oneTimePerPhone: boolean;
  cooldownHours: number;
  expiresDays: number;
  startsAt: string | null;
  endsAt: string | null;
  maxTotalSpins: number | null;
  termsText: string;
  soundEnabled: boolean;
  autoSendWhatsApp: boolean;
  ctaLabel: string | null;
  ctaUrl: string | null;
  formFields: SpinFormFieldsConfig;
  rewardMessageTemplate: string;
  templateName: string | null;
  templateLanguage: string;
  templateCategory: "MARKETING" | "UTILITY";
  providerMode: "AUTO" | "CLOUD_API" | "QR_DEVICE";
  deviceSessionId: string | null;
  slices: SpinSlice[];
}

interface SpinCampaignRow {
  id: string;
  name: string;
  slug: string;
  status: string;
  availabilityStatus?: "LIVE" | "PAUSED" | "SCHEDULED" | "ENDED" | "LIMIT_REACHED";
  leadCount: number;
  entryCount: number;
  waSentCount: number;
  waFailedCount: number;
  stockUsedBySliceId?: Record<string, number>;
  config: SpinCampaignConfig;
}

interface SpinEntryRow {
  campaignId: string;
  entryId: string;
  slug: string;
  name: string;
  phone: string;
  email?: string | null;
  birthday: string | null;
  anniversary: string | null;
  familyDetails: {
    spouseName?: string | null;
    kidsCount?: number | null;
    note?: string | null;
  } | null;
  rewardLabel: string;
  couponCode: string;
  isNoPrize: boolean;
  waStatus: "SENT" | "FAILED" | "NOT_CONFIGURED";
  waProvider: string | null;
  waError: string | null;
  spunAt: string;
}

interface MetaTemplate {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  bodyText: string;
  variableCount: number;
}

interface CapabilitiesPayload {
  channels: {
    whatsappCloud: { connected: boolean; displayName: string | null };
    whatsappQrDevices: Array<{ id: string; label: string; phoneLabel: string | null }>;
  };
}

interface CreateDraftState {
  presetId: SpinWheelPreset["id"];
  gameType: GamificationGameType;
  jellyGoalScore: number;
  jellyDurationSec: number;
  name: string;
  slug: string;
  businessName: string;
  headline: string;
  subtitle: string;
  buttonLabel: string;
  spinRule: "ONCE" | "24H" | "WEEK" | "CUSTOM";
  cooldownHours: number;
  expiresDays: number;
  maxTotalSpins: string;
  startsAt: string;
  endsAt: string;
  termsText: string;
  soundEnabled: boolean;
  autoSendWhatsApp: boolean;
  providerMode: "AUTO" | "CLOUD_API" | "QR_DEVICE";
  templateName: string;
  templateCategory: "UTILITY" | "MARKETING";
  ctaLabel: string;
  ctaUrl: string;
  formFields: SpinFormFieldsConfig;
  slices: SpinSlice[];
}

const SLICE_PALETTE = [
  "#7C3AED",
  "#EC4899",
  "#0EA5E9",
  "#10B981",
  "#F59E0B",
  "#F43F5E",
  "#6366F1",
  "#14B8A6",
  "#84CC16",
  "#64748B",
];

function sanitizeCsvCell(val: string | number | null | undefined): string {
  const s = String(val ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
}

function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function makeSlugPreview(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function buildCreateDraft(preset: SpinWheelPreset, workspaceName: string): CreateDraftState {
  return {
    presetId: preset.id,
    gameType: preset.gameType ?? "SPIN_WHEEL",
    jellyGoalScore: preset.jellyGoalScore ?? 12,
    jellyDurationSec: preset.jellyDurationSec ?? 15,
    name: "",
    slug: "",
    businessName: workspaceName || "Cielora AI",
    headline: preset.headline,
    subtitle: preset.subtitle,
    buttonLabel: preset.buttonLabel,
    spinRule: "24H",
    cooldownHours: 24,
    expiresDays: 7,
    maxTotalSpins: "",
    startsAt: "",
    endsAt: "",
    termsText: preset.termsText,
    soundEnabled: true,
    autoSendWhatsApp: true,
    providerMode: "AUTO",
    templateName: "",
    templateCategory: "UTILITY",
    ctaLabel: "",
    ctaUrl: "",
    formFields: {
      showBirthday: true,
      showAnniversary: true,
      showFamilyDetails: true,
      showEmail: false,
    },
    slices: structuredClone(preset.slices),
  };
}

function QrSvg({ url }: { url: string }) {
  const matrix = useMemo(() => {
    try {
      return encodeQrMatrix(url);
    } catch {
      return null;
    }
  }, [url]);
  if (!matrix) return null;
  const n = matrix.length;
  const quiet = 3;
  const size = n + quiet * 2;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto h-56 w-56" shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#FFFFFF" rx="2" />
      {matrix.map((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect
              key={`${r}-${c}`}
              x={c + quiet}
              y={r + quiet}
              width={1}
              height={1}
              fill="#240B52"
            />
          ) : null
        )
      )}
    </svg>
  );
}

function availabilityBadgeClass(status?: SpinCampaignRow["availabilityStatus"]): string {
  switch (status) {
    case "LIVE":
      return "bg-emerald-100 text-emerald-800";
    case "SCHEDULED":
      return "bg-sky-100 text-sky-800";
    case "ENDED":
    case "LIMIT_REACHED":
      return "bg-amber-100 text-amber-800";
    case "PAUSED":
    default:
      return "bg-slate-200 text-slate-700";
  }
}

export default function GamificationPage() {
  const { user } = useWorkspace();
  const [tab, setTab] = useState<"wheel" | "whatsapp" | "entries">("wheel");
  const [campaigns, setCampaigns] = useState<SpinCampaignRow[]>([]);
  const [entries, setEntries] = useState<SpinEntryRow[]>([]);
  const [stats, setStats] = useState({
    activeWheels: 0,
    totalSpins: 0,
    rewardsWon: 0,
    waSent: 0,
    waFailed: 0,
  });
  const [caps, setCaps] = useState<CapabilitiesPayload | null>(null);
  const [templates, setTemplates] = useState<MetaTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [origin, setOrigin] = useState("https://cielora-ai.vercel.app");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftConfig, setDraftConfig] = useState<SpinCampaignConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [creating, setCreating] = useState(false);
  const [showNewModal, setShowNewModal] = useState(false);
  const [createSlugTouched, setCreateSlugTouched] = useState(false);
  const [createDraft, setCreateDraft] = useState<CreateDraftState>(() =>
    buildCreateDraft(WHEEL_PRESETS[0], "Cielora AI")
  );
  const [showQrModal, setShowQrModal] = useState(false);
  const [showPreviewDetailsModal, setShowPreviewDetailsModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [previewRot, setPreviewRot] = useState(0);
  const [previewSpinId, setPreviewSpinId] = useState(0);
  const [previewSpinning, setPreviewSpinning] = useState(false);
  const [previewJellyActive, setPreviewJellyActive] = useState(false);
  const [previewJellyResult, setPreviewJellyResult] = useState<string | null>(null);
  const previewSoundRef = useRef(true);
  const [previewSoundOn, setPreviewSoundOn] = useState(true);

  const [tplSubmitting, setTplSubmitting] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") setOrigin(window.location.origin);
  }, []);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? null : c)), 5000);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [gRes, capRes, tRes] = await Promise.all([
        fetch("/api/gamification", { cache: "no-store" }),
        fetch("/api/messaging/capabilities", { cache: "no-store" }),
        fetch("/api/messaging/whatsapp-templates", { cache: "no-store" }),
      ]);
      if (gRes.ok) {
        const d = await gRes.json();
        const list = (d.campaigns ?? []) as SpinCampaignRow[];
        setCampaigns(list);
        setEntries((d.entries ?? []) as SpinEntryRow[]);
        setStats(
          d.stats ?? { activeWheels: 0, totalSpins: 0, rewardsWon: 0, waSent: 0, waFailed: 0 }
        );
        setSelectedId((prev) => {
          const still = prev && list.some((c) => c.id === prev);
          return still ? prev : (list[0]?.id ?? null);
        });
      }
      if (capRes.ok) setCaps((await capRes.json()) as CapabilitiesPayload);
      if (tRes.ok) {
        const td = await tRes.json();
        setTemplates(Array.isArray(td.templates) ? td.templates : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const selectedCampaign = useMemo(
    () => campaigns.find((c) => c.id === selectedId) ?? null,
    [campaigns, selectedId]
  );

  useEffect(() => {
    if (selectedCampaign) {
      setDraftName(selectedCampaign.name);
      const cloned = structuredClone(selectedCampaign.config);
      setDraftConfig(cloned);
      setPreviewSoundOn(cloned.soundEnabled !== false);
      previewSoundRef.current = cloned.soundEnabled !== false;
    } else {
      setDraftConfig(null);
    }
  }, [selectedCampaign?.id]);

  const openNewModal = () => {
    setError(null);
    setCreateSlugTouched(false);
    setCreateDraft(buildCreateDraft(WHEEL_PRESETS[0], user.workspaceName || "Cielora AI"));
    setShowNewModal(true);
  };

  const applyPresetToCreate = (preset: SpinWheelPreset) => {
    setCreateDraft((prev) => ({
      ...prev,
      presetId: preset.id,
      ...(preset.gameType ? { gameType: preset.gameType } : {}),
      ...(preset.jellyGoalScore ? { jellyGoalScore: preset.jellyGoalScore } : {}),
      ...(preset.jellyDurationSec ? { jellyDurationSec: preset.jellyDurationSec } : {}),
      headline: preset.headline,
      subtitle: preset.subtitle,
      buttonLabel: preset.buttonLabel,
      termsText: preset.termsText,
      slices: structuredClone(preset.slices),
    }));
  };

  const shareUrl = draftConfig ? `${origin}/spin/${draftConfig.slug}` : "";

  const campaignEntries = useMemo(
    () =>
      selectedCampaign
        ? entries.filter((e) => e.campaignId === selectedCampaign.id)
        : entries,
    [entries, selectedCampaign]
  );

  const totalSliceWeight = useMemo(
    () => (draftConfig ? draftConfig.slices.reduce((acc, s) => acc + Math.max(0, s.weight), 0) : 0),
    [draftConfig]
  );

  const handleCreateWheel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createDraft.name.trim().length < 2) {
      setError("Please enter a campaign name (at least 2 characters).");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const oneTime = createDraft.spinRule === "ONCE";
      const cooldownHours =
        createDraft.spinRule === "24H"
          ? 24
          : createDraft.spinRule === "WEEK"
            ? 168
            : createDraft.spinRule === "CUSTOM"
              ? Math.max(0, Number(createDraft.cooldownHours) || 0)
              : 0;
      const maxSpinsNum = createDraft.maxTotalSpins.trim()
        ? Math.max(1, Math.floor(Number(createDraft.maxTotalSpins)))
        : null;

      const res = await fetch("/api/gamification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: createDraft.name.trim(),
          slug: createDraft.slug.trim() || undefined,
          gameType: createDraft.gameType,
          jellyGoalScore: Math.max(3, Math.min(100, Math.floor(Number(createDraft.jellyGoalScore) || 12))),
          jellyDurationSec: Math.max(8, Math.min(45, Math.floor(Number(createDraft.jellyDurationSec) || 15))),
          businessName: createDraft.businessName.trim() || user.workspaceName || "Cielora AI",
          headline: createDraft.headline.trim(),
          subtitle: createDraft.subtitle.trim(),
          buttonLabel: createDraft.buttonLabel.trim() || "SPIN NOW",
          oneTimePerPhone: oneTime,
          cooldownHours,
          expiresDays: Math.max(1, Math.min(365, Math.floor(Number(createDraft.expiresDays) || 7))),
          maxTotalSpins: Number.isFinite(maxSpinsNum as number) ? maxSpinsNum : null,
          startsAt: createDraft.startsAt ? new Date(createDraft.startsAt).toISOString() : null,
          endsAt: createDraft.endsAt ? new Date(createDraft.endsAt).toISOString() : null,
          termsText: createDraft.termsText.trim(),
          soundEnabled: createDraft.soundEnabled,
          autoSendWhatsApp: createDraft.autoSendWhatsApp,
          providerMode: createDraft.providerMode,
          templateName: createDraft.templateName.trim() || null,
          templateCategory: createDraft.templateCategory,
          ctaLabel: createDraft.ctaLabel.trim() || null,
          ctaUrl: createDraft.ctaUrl.trim() || null,
          formFields: createDraft.formFields,
          slices: createDraft.slices,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create Spin & Win wheel.");
        return;
      }
      setShowNewModal(false);
      await loadAll();
      setSelectedId(data.id);
      setTab("wheel");
      showNotice(`Created "${data.name}"! Share /spin/${data.slug} with customers.`);
    } finally {
      setCreating(false);
    }
  };

  const handleDuplicateWheel = async () => {
    if (!selectedCampaign || !draftConfig) return;
    setDuplicating(true);
    setError(null);
    try {
      const res = await fetch("/api/gamification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${selectedCampaign.name} Copy`.slice(0, 100),
          gameType: draftConfig.gameType,
          jellyGoalScore: draftConfig.jellyGoalScore,
          jellyDurationSec: draftConfig.jellyDurationSec,
          businessName: draftConfig.businessName,
          headline: draftConfig.headline,
          subtitle: draftConfig.subtitle,
          buttonLabel: draftConfig.buttonLabel,
          oneTimePerPhone: draftConfig.oneTimePerPhone,
          cooldownHours: draftConfig.cooldownHours,
          expiresDays: draftConfig.expiresDays,
          maxTotalSpins: draftConfig.maxTotalSpins,
          startsAt: draftConfig.startsAt,
          endsAt: draftConfig.endsAt,
          termsText: draftConfig.termsText,
          soundEnabled: draftConfig.soundEnabled,
          autoSendWhatsApp: draftConfig.autoSendWhatsApp,
          ctaLabel: draftConfig.ctaLabel,
          ctaUrl: draftConfig.ctaUrl,
          formFields: draftConfig.formFields,
          rewardMessageTemplate: draftConfig.rewardMessageTemplate,
          templateName: draftConfig.templateName,
          templateLanguage: draftConfig.templateLanguage,
          templateCategory: draftConfig.templateCategory,
          providerMode: draftConfig.providerMode,
          deviceSessionId: draftConfig.deviceSessionId,
          slices: draftConfig.slices,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not duplicate wheel.");
        return;
      }
      await loadAll();
      setSelectedId(data.id);
      showNotice(`Duplicated as "${data.name}".`);
    } finally {
      setDuplicating(false);
    }
  };

  const handleSaveConfig = async () => {
    if (!selectedCampaign || !draftConfig) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/gamification", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selectedCampaign.id,
          name: draftName.trim() || selectedCampaign.name,
          ...draftConfig,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save wheel configuration.");
        return;
      }
      showNotice("Spin & Win configuration saved!");
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteWheel = async (id: string) => {
    setError(null);
    const res = await fetch(`/api/gamification/${id}`, { method: "DELETE" });
    if (!res.ok) {
      setError("Could not delete wheel.");
      return;
    }
    showNotice("Spin & Win wheel deleted.");
    await loadAll();
  };

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
      showNotice("Share link copied to clipboard!");
    } catch {
      // Ignore
    }
  };

  const handleCreateRewardMetaTemplate = async () => {
    if (!draftConfig) return;
    setTplSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/messaging/whatsapp-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `spin_reward_${draftConfig.slug.replace(/-/g, "_").slice(0, 24)}`,
          language: draftConfig.templateLanguage || "en_US",
          category: draftConfig.templateCategory || "UTILITY",
          bodyText:
            "Hi {{1}}! Congrats! You spun our Spin & Win wheel and won: {{2}}. Your coupon code is {{3}}. Valid for {{4}} days. Show this message to redeem!",
          footerText: draftConfig.businessName || user.workspaceName || "Cielora AI",
          sampleValues: ["Aarav", "10% OFF", "WIN10-7K4M", String(draftConfig.expiresDays)],
          links: [],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Meta rejected the reward template.");
        return;
      }
      setDraftConfig((prev) =>
        prev
          ? {
              ...prev,
              templateName: data.template.name,
              templateLanguage: data.template.language,
              providerMode: "CLOUD_API",
              autoSendWhatsApp: true,
            }
          : prev
      );
      showNotice(
        `Meta template "${data.template.name}" submitted (${data.template.status}). Click Save Settings to bind it!`
      );
      await loadAll();
    } finally {
      setTplSubmitting(false);
    }
  };

  const handleResendWa = async (entry: SpinEntryRow) => {
    setResendingId(entry.entryId);
    setError(null);
    try {
      const res = await fetch(`/api/gamification/${entry.campaignId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryId: entry.entryId }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data?.waResult?.error || data.error || "WhatsApp resend failed.");
        return;
      }
      showNotice(`WhatsApp reward resent to ${entry.phone}!`);
      await loadAll();
    } finally {
      setResendingId(null);
    }
  };

  const exportEntriesCsv = () => {
    const header = [
      "Name",
      "Phone",
      "Email",
      "Birthday",
      "Anniversary",
      "Spouse",
      "Kids",
      "Family Note",
      "Reward",
      "Coupon",
      "WhatsApp Status",
      "Spun At",
    ];
    const rows = campaignEntries.map((e) => [
      sanitizeCsvCell(e.name),
      sanitizeCsvCell(e.phone),
      sanitizeCsvCell(e.email ?? ""),
      sanitizeCsvCell(e.birthday ?? ""),
      sanitizeCsvCell(e.anniversary ?? ""),
      sanitizeCsvCell(e.familyDetails?.spouseName ?? ""),
      sanitizeCsvCell(e.familyDetails?.kidsCount ?? ""),
      sanitizeCsvCell(e.familyDetails?.note ?? ""),
      sanitizeCsvCell(e.rewardLabel),
      sanitizeCsvCell(e.couponCode),
      sanitizeCsvCell(e.waStatus),
      sanitizeCsvCell(e.spunAt),
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `spin-win-leads.csv`;
    a.click();
    URL.revokeObjectURL(url);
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

  const handlePreviewSpinComplete = useCallback(() => {
    setPreviewSpinning(false);
    if (previewSoundRef.current) {
      spinAudio.playWinFanfare();
    }
  }, []);

  const addSlice = () => {
    if (!draftConfig || draftConfig.slices.length >= 10) return;
    const idx = draftConfig.slices.length;
    setDraftConfig({
      ...draftConfig,
      slices: [
        ...draftConfig.slices,
        {
          id: `s${Date.now().toString(36)}`,
          label: "5% OFF",
          description: "Special bonus reward!",
          color: SLICE_PALETTE[idx % SLICE_PALETTE.length],
          weight: 10,
          couponPrefix: "BONUS",
          isNoPrize: false,
          stockLimit: null,
        },
      ],
    });
  };

  const updateSlice = (idx: number, patch: Partial<SpinSlice>) => {
    if (!draftConfig) return;
    setDraftConfig({
      ...draftConfig,
      slices: draftConfig.slices.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    });
  };

  const removeSlice = (idx: number) => {
    if (!draftConfig || draftConfig.slices.length <= 2) return;
    setDraftConfig({
      ...draftConfig,
      slices: draftConfig.slices.filter((_, i) => i !== idx),
    });
  };

  const waPreviewText = useMemo(() => {
    if (!draftConfig) return "";
    return draftConfig.rewardMessageTemplate
      .replace(/\{\{\s*first_?name\s*\}\}/gi, "Aarav")
      .replace(/\{\{\s*name\s*\}\}/gi, "Aarav Mehta")
      .replace(/\{\{\s*reward\s*\}\}/gi, draftConfig.slices[0]?.label || "10% OFF")
      .replace(/\{\{\s*coupon\s*\}\}/gi, `${draftConfig.slices[0]?.couponPrefix || "WIN"}-7K4M`)
      .replace(/\{\{\s*business\s*\}\}/gi, draftConfig.businessName || "Cielora AI")
      .replace(/\{\{\s*validity\s*\}\}/gi, String(draftConfig.expiresDays));
  }, [draftConfig]);

  return (
    <div className="jelly-studio-canvas space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EC4899] via-[#7C3AED] to-[#F59E0B] text-white shadow-[0_10px_24px_-6px_rgba(236,72,153,0.45)]">
            <Gift className="h-6 w-6" strokeWidth={2.2} />
          </span>
          <div>
            <h1 className="jelly-text-display text-[26px] leading-tight text-[#240B52]">
              Gamification · Spin &amp; Win
            </h1>
            <p className="text-xs font-medium text-violet-900/70">
              Collect Name, Phone, Birthday, Anniversary &amp; Family details → Spin Wheel with Sound → Auto-send Reward on WhatsApp.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/gamification/rewards"
            className="jelly-pill inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-bold text-[#240B52]"
          >
            <BarChart3 className="h-4 w-4 text-violet-600" />
            <span>Rewards Dashboard</span>
          </Link>
          <button
            type="button"
            onClick={openNewModal}
            className="cielora-gradient-btn jelly-cta-pill jelly-text-btn inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2.5 text-xs text-white shadow-md"
          >
            <Plus className="h-4 w-4" />
            <span>New Spin Wheel</span>
          </button>
        </div>
      </div>

      {/* Glossy KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="jelly-card-violet rounded-[24px] p-4">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-violet-700">
            Active Wheels
          </p>
          <p className="jelly-text-display mt-1 text-2xl text-[#240B52] tabular-nums">
            {formatNumber(stats.activeWheels, user.locale)}
          </p>
        </div>
        <div className="jelly-card-rose rounded-[24px] p-4">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-rose-700">
            Total Spins / Leads
          </p>
          <p className="jelly-text-display mt-1 text-2xl text-rose-950 tabular-nums">
            {formatNumber(stats.totalSpins, user.locale)}
          </p>
        </div>
        <div className="jelly-card-amber rounded-[24px] p-4">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-amber-800">
            Rewards Won
          </p>
          <p className="jelly-text-display mt-1 text-2xl text-amber-950 tabular-nums">
            {formatNumber(stats.rewardsWon, user.locale)}
          </p>
        </div>
        <div className="jelly-card-mint rounded-[24px] p-4">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-700">
            WhatsApp Delivered
          </p>
          <p className="jelly-text-display mt-1 text-2xl text-emerald-950 tabular-nums">
            {formatNumber(stats.waSent, user.locale)}
            {stats.waFailed > 0 && (
              <span className="ml-2 text-xs font-bold text-rose-600">
                ({stats.waFailed} failed)
              </span>
            )}
          </p>
        </div>
      </div>

      {notice && (
        <div className="jelly-card-mint flex items-center gap-2 rounded-2xl px-4 py-3 text-xs font-bold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="jelly-card-rose flex items-start gap-2 rounded-2xl px-4 py-3 text-xs font-semibold text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="jelly-surface p-12 text-center text-xs text-slate-500">
          Loading Spin &amp; Win wheels...
        </div>
      ) : campaigns.length === 0 ? (
        <div className="jelly-surface flex flex-col items-center justify-center gap-4 p-12 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-pink-500 to-violet-600 text-white shadow-lg">
            <Gift className="h-8 w-8" />
          </span>
          <div>
            <h2 className="jelly-text-display text-2xl text-[#240B52]">
              Launch Your First Spin &amp; Win Wheel
            </h2>
            <p className="mt-1 max-w-md text-xs text-slate-600">
              Pick an industry preset, set your schedule, limits, form fields &amp; WhatsApp reward template, then share your link or QR code.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewModal}
            className="cielora-gradient-btn jelly-cta-pill jelly-text-btn cursor-pointer rounded-full px-7 py-3 text-sm text-white shadow-lg"
          >
            + Create Spin &amp; Win Wheel
          </button>
        </div>
      ) : (
        <>
          {/* Wheel Switcher + Share Link Bar */}
          <div className="jelly-surface flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              {campaigns.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold ${
                    selectedId === c.id ? "jelly-pill-active" : "jelly-pill"
                  }`}
                >
                  <span>{c.name}</span>
                  <span className="rounded-full bg-white/80 px-1.5 py-0.5 text-[9px] font-extrabold text-violet-700">
                    {c.config.gameType === "JELLY_POP" ? "Jelly" : "Wheel"}
                  </span>
                  <span className="opacity-75">({c.entryCount})</span>
                  {c.availabilityStatus && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${availabilityBadgeClass(c.availabilityStatus)}`}
                    >
                      {c.availabilityStatus.replace("_", " ")}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {draftConfig && (
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="max-w-[230px] truncate rounded-full bg-white px-3 py-1.5 font-mono text-violet-800 ring-1 ring-violet-200">
                  {shareUrl}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyShareUrl()}
                  className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 font-bold"
                >
                  {copiedUrl ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedUrl ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  disabled={duplicating}
                  onClick={() => void handleDuplicateWheel()}
                  className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 font-bold disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {duplicating ? "Copying..." : "Duplicate"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowQrModal(true)}
                  className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 font-bold"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  QR
                </button>
                <a
                  href={`/spin/${draftConfig.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="jelly-pill-active inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 font-bold"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open
                </a>
              </div>
            )}
          </div>

          {/* Studio Sub-Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: "wheel" as const, label: "Wheel & Rewards", icon: Sparkles },
                  { id: "whatsapp" as const, label: "WhatsApp Template", icon: MessageCircle },
                  {
                    id: "entries" as const,
                    label: `Customer Entries (${campaignEntries.length})`,
                    icon: Users,
                  },
                ]
              ).map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold ${
                      tab === t.id ? "jelly-pill-active" : "jelly-pill"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {draftConfig && selectedCampaign && tab !== "entries" && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleDeleteWheel(selectedCampaign.id)}
                  className="cursor-pointer rounded-full bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100"
                >
                  Delete
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveConfig()}
                  className="cielora-gradient-btn jelly-cta-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2 text-xs font-bold text-white shadow-md disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{saving ? "Saving..." : "Save Settings"}</span>
                </button>
              </div>
            )}
          </div>

          {/* TAB 1: WHEEL & REWARDS */}
          {tab === "wheel" && draftConfig && (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="space-y-4 xl:col-span-7">
                {/* Identity & Controls */}
                <div className="jelly-surface space-y-4 p-5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="jelly-text-display text-[18px] text-[#240B52]">
                      Wheel Details &amp; Rules
                    </h2>
                    <div className="flex items-center gap-4">
                      <label className="flex cursor-pointer items-center gap-1.5 font-bold text-violet-700">
                        <input
                          type="checkbox"
                          checked={draftConfig.soundEnabled}
                          onChange={(e) => {
                            const next = e.target.checked;
                            setDraftConfig({ ...draftConfig, soundEnabled: next });
                            setPreviewSoundOn(next);
                            previewSoundRef.current = next;
                          }}
                          className="rounded border-violet-300 text-violet-600"
                        />
                        <span>Wheel Sound</span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-1.5 font-bold text-emerald-700">
                        <input
                          type="checkbox"
                          checked={draftConfig.isActive}
                          onChange={(e) =>
                            setDraftConfig({ ...draftConfig, isActive: e.target.checked })
                          }
                          className="rounded border-emerald-300 text-emerald-600"
                        />
                        <span>{draftConfig.isActive ? "Active (Live)" : "Paused"}</span>
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Game Type</label>
                      <select
                        value={draftConfig.gameType}
                        onChange={(e) => {
                          setPreviewJellyActive(false);
                          setPreviewJellyResult(null);
                          setDraftConfig({
                            ...draftConfig,
                            gameType: e.target.value as GamificationGameType,
                          });
                        }}
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2 font-semibold"
                      >
                        <option value="SPIN_WHEEL">Spin &amp; Win Wheel</option>
                        <option value="JELLY_POP">Jelly Pop Rush (Arcade)</option>
                      </select>
                    </div>
                    {draftConfig.gameType === "JELLY_POP" && (
                      <>
                        <div>
                          <label className="mb-1 block font-bold text-slate-700">
                            Target Score (pts)
                          </label>
                          <input
                            type="number"
                            min={3}
                            max={100}
                            value={draftConfig.jellyGoalScore}
                            onChange={(e) =>
                              setDraftConfig({
                                ...draftConfig,
                                jellyGoalScore: Math.max(3, Math.min(100, Number(e.target.value))),
                              })
                            }
                            className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block font-bold text-slate-700">
                            Round Time (sec)
                          </label>
                          <input
                            type="number"
                            min={8}
                            max={45}
                            value={draftConfig.jellyDurationSec}
                            onChange={(e) =>
                              setDraftConfig({
                                ...draftConfig,
                                jellyDurationSec: Math.max(8, Math.min(45, Number(e.target.value))),
                              })
                            }
                            className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                          />
                        </div>
                      </>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Campaign Name</label>
                      <input
                        type="text"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Public URL Slug</label>
                      <input
                        type="text"
                        value={draftConfig.slug}
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"),
                          })
                        }
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2 font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Business Name</label>
                      <input
                        type="text"
                        value={draftConfig.businessName}
                        onChange={(e) =>
                          setDraftConfig({ ...draftConfig, businessName: e.target.value })
                        }
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Spin Button Text</label>
                      <input
                        type="text"
                        maxLength={24}
                        value={draftConfig.buttonLabel}
                        onChange={(e) =>
                          setDraftConfig({ ...draftConfig, buttonLabel: e.target.value })
                        }
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Headline</label>
                      <input
                        type="text"
                        value={draftConfig.headline}
                        onChange={(e) =>
                          setDraftConfig({ ...draftConfig, headline: e.target.value })
                        }
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Subtitle</label>
                      <input
                        type="text"
                        value={draftConfig.subtitle}
                        onChange={(e) =>
                          setDraftConfig({ ...draftConfig, subtitle: e.target.value })
                        }
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                      />
                    </div>
                  </div>

                  {/* Spin Frequency & Limits */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Limit per Phone
                      </label>
                      <select
                        value={
                          draftConfig.oneTimePerPhone
                            ? "ONCE"
                            : draftConfig.cooldownHours === 24
                              ? "24"
                              : draftConfig.cooldownHours === 168
                                ? "168"
                                : "CUSTOM"
                        }
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === "ONCE") {
                            setDraftConfig({ ...draftConfig, oneTimePerPhone: true, cooldownHours: 0 });
                          } else if (v === "24" || v === "168") {
                            setDraftConfig({
                              ...draftConfig,
                              oneTimePerPhone: false,
                              cooldownHours: Number(v),
                            });
                          } else {
                            setDraftConfig({
                              ...draftConfig,
                              oneTimePerPhone: false,
                              cooldownHours: draftConfig.cooldownHours || 12,
                            });
                          }
                        }}
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2 font-semibold"
                      >
                        <option value="ONCE">Once only (lifetime)</option>
                        <option value="24">Once every 24h</option>
                        <option value="168">Once every 7 days</option>
                        <option value="CUSTOM">Custom hours</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Coupon Validity (days)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={draftConfig.expiresDays}
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            expiresDays: Math.max(1, Number(e.target.value)),
                          })
                        }
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Max Total Spins (opt.)
                      </label>
                      <input
                        type="number"
                        min={1}
                        placeholder="Unlimited"
                        value={draftConfig.maxTotalSpins ?? ""}
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            maxTotalSpins: e.target.value
                              ? Math.max(1, Math.floor(Number(e.target.value)))
                              : null,
                          })
                        }
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                      />
                    </div>
                  </div>

                  {!draftConfig.oneTimePerPhone &&
                    draftConfig.cooldownHours !== 24 &&
                    draftConfig.cooldownHours !== 168 && (
                      <div className="max-w-[200px]">
                        <label className="mb-1 block font-bold text-slate-700">
                          Custom Cooldown (hours, 0 = unlimited)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={8760}
                          value={draftConfig.cooldownHours}
                          onChange={(e) =>
                            setDraftConfig({
                              ...draftConfig,
                              cooldownHours: Math.max(0, Number(e.target.value)),
                            })
                          }
                          className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                        />
                      </div>
                    )}

                  {/* Schedule Window */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 flex items-center gap-1 font-bold text-slate-700">
                        <CalendarClock className="h-3.5 w-3.5 text-sky-600" />
                        Start Date &amp; Time (optional)
                      </label>
                      <input
                        type="datetime-local"
                        value={isoToLocalInput(draftConfig.startsAt)}
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            startsAt: e.target.value ? new Date(e.target.value).toISOString() : null,
                          })
                        }
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 flex items-center gap-1 font-bold text-slate-700">
                        <CalendarClock className="h-3.5 w-3.5 text-rose-500" />
                        End Date &amp; Time (optional)
                      </label>
                      <input
                        type="datetime-local"
                        value={isoToLocalInput(draftConfig.endsAt)}
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            endsAt: e.target.value ? new Date(e.target.value).toISOString() : null,
                          })
                        }
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                      />
                    </div>
                  </div>

                  {/* Customer Form Fields Toggle */}
                  <div className="rounded-2xl border border-violet-100 bg-violet-50/50 p-3.5 space-y-2">
                    <p className="font-extrabold text-[#240B52]">Customer Form Fields</p>
                    <div className="flex flex-wrap gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10.5px] font-bold text-slate-600 ring-1 ring-slate-200">
                        <Lock className="h-3 w-3" /> Name (Required)
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10.5px] font-bold text-slate-600 ring-1 ring-slate-200">
                        <Lock className="h-3 w-3" /> WhatsApp Number (Required)
                      </span>
                      {(
                        [
                          { key: "showBirthday" as const, label: "Birthday" },
                          { key: "showAnniversary" as const, label: "Anniversary" },
                          { key: "showFamilyDetails" as const, label: "Family Details" },
                          { key: "showEmail" as const, label: "Email" },
                        ]
                      ).map((f) => (
                        <label
                          key={f.key}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-bold ring-1 ${
                            draftConfig.formFields[f.key]
                              ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                              : "bg-white text-slate-500 ring-slate-200"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={draftConfig.formFields[f.key]}
                            onChange={(e) =>
                              setDraftConfig({
                                ...draftConfig,
                                formFields: {
                                  ...draftConfig.formFields,
                                  [f.key]: e.target.checked,
                                },
                              })
                            }
                          />
                          {f.label}
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Post-Spin CTA + Terms */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 flex items-center gap-1 font-bold text-slate-700">
                        <Link2 className="h-3.5 w-3.5 text-violet-600" />
                        Post-Spin CTA Label (optional)
                      </label>
                      <input
                        type="text"
                        maxLength={48}
                        value={draftConfig.ctaLabel || ""}
                        onChange={(e) =>
                          setDraftConfig({ ...draftConfig, ctaLabel: e.target.value || null })
                        }
                        placeholder="e.g., Follow us on Instagram"
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Post-Spin CTA Link (https://)
                      </label>
                      <input
                        type="url"
                        value={draftConfig.ctaUrl || ""}
                        onChange={(e) =>
                          setDraftConfig({ ...draftConfig, ctaUrl: e.target.value || null })
                        }
                        placeholder="https://instagram.com/yourbrand"
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      Terms &amp; Conditions (optional)
                    </label>
                    <input
                      type="text"
                      maxLength={320}
                      value={draftConfig.termsText || ""}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, termsText: e.target.value })
                      }
                      placeholder="e.g., One coupon per visit. Valid on dine-in & takeaway."
                      className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                    />
                  </div>
                </div>

                {/* Slices Editor with Live Win % and Stock Limits */}
                <div className="jelly-surface space-y-3 p-5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="jelly-text-display text-[18px] text-[#240B52]">
                        Reward Slices ({draftConfig.slices.length}/10)
                      </h2>
                      <p className="text-[10.5px] text-slate-500">
                        Set each slice&apos;s weight for win odds (%) and optional stock limit.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={draftConfig.slices.length >= 10}
                      onClick={addSlice}
                      className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-[11px] font-bold disabled:opacity-45"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Slice
                    </button>
                  </div>

                  {totalSliceWeight === 0 && (
                    <div className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200">
                      All slice weights are 0. Give at least one slice a positive weight so prizes can be drawn accurately.
                    </div>
                  )}

                  <div className="space-y-2.5">
                    {draftConfig.slices.map((s, idx) => {
                      const pct =
                        totalSliceWeight > 0
                          ? ((Math.max(0, s.weight) / totalSliceWeight) * 100).toFixed(1)
                          : "0.0";
                      const used = selectedCampaign?.stockUsedBySliceId?.[s.id] ?? 0;
                      const outOfStock =
                        typeof s.stockLimit === "number" && s.stockLimit > 0 && used >= s.stockLimit;

                      return (
                        <div
                          key={s.id}
                          className="space-y-2 rounded-2xl border border-white bg-white/85 p-3 shadow-xs"
                        >
                          <div className="grid grid-cols-12 items-center gap-2">
                            <input
                              type="color"
                              value={s.color}
                              onChange={(e) => updateSlice(idx, { color: e.target.value })}
                              className="col-span-2 h-8 w-full cursor-pointer rounded-lg border-0 bg-transparent p-0 sm:col-span-1"
                              title="Slice color"
                            />
                            <input
                              type="text"
                              value={s.label}
                              onChange={(e) => updateSlice(idx, { label: e.target.value })}
                              placeholder="Reward label"
                              className="col-span-6 rounded-xl border border-violet-100 bg-slate-50 px-2.5 py-1.5 font-bold sm:col-span-4"
                            />
                            <input
                              type="text"
                              maxLength={10}
                              value={s.couponPrefix}
                              onChange={(e) =>
                                updateSlice(idx, { couponPrefix: e.target.value.toUpperCase() })
                              }
                              placeholder="Prefix"
                              className="col-span-4 rounded-xl border border-violet-100 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] sm:col-span-2"
                            />
                            <div className="col-span-6 flex items-center gap-1 sm:col-span-3">
                              <span className="text-[10px] font-semibold text-slate-500">Wt:</span>
                              <input
                                type="number"
                                min={0}
                                max={1000}
                                value={s.weight}
                                onChange={(e) =>
                                  updateSlice(idx, { weight: Math.max(0, Number(e.target.value)) })
                                }
                                className="w-full rounded-xl border border-violet-100 bg-slate-50 px-2 py-1.5 tabular-nums"
                              />
                              <span className="shrink-0 rounded-full bg-violet-100 px-1.5 py-0.5 text-[9.5px] font-extrabold text-violet-800 tabular-nums">
                                {pct}%
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={draftConfig.slices.length <= 2}
                              onClick={() => removeSlice(idx)}
                              className="col-span-6 flex cursor-pointer items-center justify-center rounded-xl bg-rose-50 py-1.5 text-rose-600 hover:bg-rose-100 disabled:opacity-40 sm:col-span-2"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <input
                              type="text"
                              value={s.description || ""}
                              onChange={(e) => updateSlice(idx, { description: e.target.value })}
                              placeholder="Short reward description"
                              className="min-w-[160px] flex-1 rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1 text-[11px]"
                            />
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-semibold text-slate-500">
                                Stock:
                              </span>
                              <input
                                type="number"
                                min={1}
                                placeholder="∞"
                                value={s.stockLimit ?? ""}
                                onChange={(e) =>
                                  updateSlice(idx, {
                                    stockLimit: e.target.value
                                      ? Math.max(1, Math.floor(Number(e.target.value)))
                                      : null,
                                  })
                                }
                                className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] tabular-nums"
                              />
                              {typeof s.stockLimit === "number" && s.stockLimit > 0 && (
                                <span
                                  className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-bold tabular-nums ${
                                    outOfStock
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-emerald-50 text-emerald-700"
                                  }`}
                                >
                                  {used}/{s.stockLimit}
                                </span>
                              )}
                            </div>
                            <label className="flex cursor-pointer items-center gap-1.5 text-[10.5px] font-semibold text-slate-600">
                              <input
                                type="checkbox"
                                checked={Boolean(s.isNoPrize)}
                                onChange={(e) => updateSlice(idx, { isNoPrize: e.target.checked })}
                              />
                              No prize
                            </label>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Sticky Phone-Framed Live Customer Preview */}
              <aside className="xl:col-span-5">
                <div className="sticky top-24 space-y-3">
                  <div className="flex items-center justify-between px-1">
                    <span className="jelly-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10.5px] font-bold text-violet-800">
                      <Sparkles className="h-3 w-3 text-pink-500" />
                      Customer Screen Preview
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !previewSoundOn;
                        setPreviewSoundOn(next);
                        previewSoundRef.current = next;
                        if (next) {
                          spinAudio.unlock();
                          spinAudio.playPegTick(0.25);
                        }
                      }}
                      className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-bold"
                    >
                      {previewSoundOn ? (
                        <Volume2 className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <VolumeX className="h-3.5 w-3.5 text-slate-500" />
                      )}
                      {previewSoundOn ? "Sound" : "Muted"}
                    </button>
                  </div>

                  {/* Mock Customer Card mirroring /spin/[slug] */}
                  <div
                    className="mx-auto max-w-[360px] overflow-hidden rounded-[34px] border-[5px] border-white p-4 text-center shadow-[0_24px_50px_-18px_rgba(109,40,217,0.38)] space-y-3"
                    style={{
                      background:
                        "radial-gradient(ellipse 75% 45% at 15% 0%, rgba(244,114,182,0.28) 0%, transparent 65%), radial-gradient(ellipse 70% 45% at 90% 96%, rgba(110,231,183,0.28) 0%, transparent 68%), linear-gradient(155deg, #FAF5FF 0%, #FDF2F8 52%, #ECFDF5 100%)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-extrabold text-[#240B52] shadow-xs">
                        <Gift className="h-3 w-3 text-pink-500" />
                        {draftConfig.businessName}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-1 text-[9.5px] font-bold text-violet-700">
                        {previewSoundOn ? "🔊 Sound" : "🔇 Muted"}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <h3 className="jelly-text-display text-[19px] leading-tight text-[#240B52]">
                        {draftConfig.headline}
                      </h3>
                      <p className="line-clamp-2 text-[10.5px] text-violet-950/70">
                        {draftConfig.subtitle}
                      </p>
                    </div>

                    <div className="rounded-[28px] border border-white bg-white/80 px-2.5 py-4 shadow-inner">
                      {draftConfig.gameType === "JELLY_POP" ? (
                        <JellyPopGame
                          active={previewJellyActive}
                          durationSec={draftConfig.jellyDurationSec}
                          goalScore={draftConfig.jellyGoalScore}
                          soundEnabled={previewSoundOn}
                          buttonLabel={draftConfig.buttonLabel}
                          compact
                          onRequestPlay={() => {
                            if (previewSoundOn) {
                              spinAudio.unlock();
                              spinAudio.playSpinStart();
                            }
                            setPreviewJellyResult(null);
                            setPreviewJellyActive(true);
                          }}
                          onComplete={(res) => {
                            setPreviewJellyActive(false);
                            setPreviewJellyResult(
                              `Score: ${res.score} pts · Max x${res.maxCombo}${res.hitGoal ? " (Goal Hit!)" : ""}`
                            );
                            if (previewSoundRef.current) spinAudio.playWinFanfare();
                          }}
                        />
                      ) : (
                        <SpinWheelVisual
                          slices={draftConfig.slices}
                          rotationDeg={previewRot}
                          spinId={previewSpinId}
                          durationMs={5200}
                          spinning={previewSpinning}
                          soundEnabled={previewSoundOn}
                          buttonLabel={draftConfig.buttonLabel}
                          brandName={draftConfig.businessName}
                          pointerPosition="left"
                          centerMode="brand"
                          onSpinClick={triggerPreviewSpin}
                          onSpinComplete={handlePreviewSpinComplete}
                          size={248}
                        />
                      )}
                    </div>

                    {previewJellyResult && draftConfig.gameType === "JELLY_POP" && (
                      <p className="rounded-full bg-emerald-100 px-3 py-1 text-[10px] font-extrabold text-emerald-800">
                        {previewJellyResult}
                      </p>
                    )}

                    <div className="flex flex-wrap justify-center gap-1">
                      {draftConfig.slices
                        .filter((s) => !s.isNoPrize)
                        .slice(0, 4)
                        .map((s) => (
                          <span
                            key={s.id}
                            className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[9.5px] font-bold text-[#240B52] ring-1 ring-violet-100"
                          >
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: s.color }}
                            />
                            {s.label}
                          </span>
                        ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                      <button
                        type="button"
                        disabled={draftConfig.gameType === "JELLY_POP" ? previewJellyActive : previewSpinning}
                        onClick={() => {
                          if (draftConfig.gameType === "JELLY_POP") {
                            if (previewSoundOn) {
                              spinAudio.unlock();
                              spinAudio.playSpinStart();
                            }
                            setPreviewJellyResult(null);
                            setPreviewJellyActive(true);
                          } else {
                            triggerPreviewSpin();
                          }
                        }}
                        className="cielora-gradient-btn jelly-cta-pill cursor-pointer rounded-full px-4 py-2 text-[11px] font-bold text-white shadow-md disabled:opacity-60"
                      >
                        {draftConfig.gameType === "JELLY_POP"
                          ? previewJellyActive
                            ? "Playing..."
                            : "Test Play"
                          : previewSpinning
                            ? "Spinning..."
                            : "Test Spin"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowPreviewDetailsModal(true)}
                        className="jelly-pill cursor-pointer rounded-full px-3.5 py-2 text-[11px] font-bold"
                      >
                        Preview Popup
                      </button>
                    </div>
                  </div>
                  <p className="text-center text-[10.5px] text-slate-500">
                    Preview only — does not record leads or send WhatsApp messages.
                  </p>
                </div>
              </aside>
            </div>
          )}

          {/* TAB 2: WHATSAPP REWARD TEMPLATE */}
          {tab === "whatsapp" && draftConfig && (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="jelly-surface space-y-4 p-5 text-xs xl:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="jelly-text-display text-[19px] text-[#240B52]">
                    WhatsApp Reward Message &amp; Meta Template
                  </h2>
                  <label className="flex cursor-pointer items-center gap-2 font-bold text-emerald-700">
                    <input
                      type="checkbox"
                      checked={draftConfig.autoSendWhatsApp}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, autoSendWhatsApp: e.target.checked })
                      }
                      className="rounded border-emerald-300 text-emerald-600"
                    />
                    <span>{draftConfig.autoSendWhatsApp ? "Auto-send ON" : "Auto-send OFF"}</span>
                  </label>
                </div>

                {/* Sender Mode */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {(
                    [
                      { id: "AUTO" as const, title: "Auto", desc: "Cloud API preferred, else QR" },
                      {
                        id: "CLOUD_API" as const,
                        title: "Meta Cloud API",
                        desc: caps?.channels.whatsappCloud.connected ? "Connected" : "Not connected",
                      },
                      {
                        id: "QR_DEVICE" as const,
                        title: "QR Device",
                        desc: `${caps?.channels.whatsappQrDevices.length ?? 0} linked`,
                      },
                    ]
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setDraftConfig({ ...draftConfig, providerMode: m.id })}
                      className={`flex cursor-pointer flex-col items-start gap-0.5 rounded-2xl border-2 p-3 text-left transition ${
                        draftConfig.providerMode === m.id
                          ? "border-emerald-500 bg-emerald-50 shadow-xs"
                          : "border-white bg-white/85 hover:border-emerald-200"
                      }`}
                    >
                      <span className="font-extrabold text-[#140D33]">{m.title}</span>
                      <span className="text-[10.5px] text-slate-500">{m.desc}</span>
                    </button>
                  ))}
                </div>

                {draftConfig.providerMode === "QR_DEVICE" &&
                  (caps?.channels.whatsappQrDevices.length ?? 0) > 0 && (
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Linked QR Device</label>
                      <select
                        value={draftConfig.deviceSessionId || caps!.channels.whatsappQrDevices[0].id}
                        onChange={(e) =>
                          setDraftConfig({ ...draftConfig, deviceSessionId: e.target.value })
                        }
                        className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                      >
                        {caps!.channels.whatsappQrDevices.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                {/* Meta Template Generator */}
                <div className="jelly-card-violet space-y-3 rounded-2xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-emerald-600" />
                      <span className="font-extrabold text-[#240B52]">Meta Approved Template</span>
                    </div>
                    <select
                      value={draftConfig.templateCategory}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          templateCategory: e.target.value as "MARKETING" | "UTILITY",
                        })
                      }
                      className="rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-[11px] font-bold"
                    >
                      <option value="UTILITY">Utility</option>
                      <option value="MARKETING">Marketing</option>
                    </select>
                  </div>

                  <p className="text-[11px] leading-relaxed text-violet-900/75">
                    Submit a dedicated Meta template with <code>&#123;&#123;1&#125;&#125;</code> Name,{" "}
                    <code>&#123;&#123;2&#125;&#125;</code> Reward, <code>&#123;&#123;3&#125;&#125;</code> Coupon Code,{" "}
                    <code>&#123;&#123;4&#125;&#125;</code> Validity days so new customers reliably receive their reward outside the 24h window.
                  </p>

                  <div className="flex flex-wrap gap-2">
                    <select
                      value={draftConfig.templateName || ""}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, templateName: e.target.value || null })
                      }
                      className="min-w-[200px] flex-1 rounded-xl border border-violet-200 bg-white px-3 py-2 font-mono text-[11px]"
                    >
                      <option value="">No template (Direct / QR text)</option>
                      {templates.map((t) => (
                        <option key={`${t.id}-${t.language}`} value={t.name}>
                          {t.name} ({t.status} · {t.category})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={tplSubmitting || !caps?.channels.whatsappCloud.connected}
                      onClick={() => void handleCreateRewardMetaTemplate()}
                      className="jelly-pill-active inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-[11px] font-bold disabled:opacity-50"
                    >
                      <Send className="h-3 w-3" />
                      {tplSubmitting ? "Submitting..." : "Create on Meta"}
                    </button>
                  </div>
                </div>

                {/* Custom Reward Message Body */}
                <div>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <label className="font-bold text-slate-700">
                      Reward Message Body (Direct / QR)
                    </label>
                    <div className="flex flex-wrap gap-1">
                      {[
                        "{{first_name}}",
                        "{{reward}}",
                        "{{coupon}}",
                        "{{business}}",
                        "{{validity}}",
                      ].map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() =>
                            setDraftConfig({
                              ...draftConfig,
                              rewardMessageTemplate: `${draftConfig.rewardMessageTemplate} ${tag}`,
                            })
                          }
                          className="cursor-pointer rounded-full bg-violet-100 px-2 py-0.5 font-mono text-[10px] font-bold text-violet-700 hover:bg-violet-200"
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    rows={4}
                    value={draftConfig.rewardMessageTemplate}
                    onChange={(e) =>
                      setDraftConfig({ ...draftConfig, rewardMessageTemplate: e.target.value })
                    }
                    className="w-full rounded-2xl border border-violet-200 bg-white px-3.5 py-2.5"
                  />
                </div>
              </div>

              <aside className="xl:col-span-5">
                <div className="sticky top-24 jelly-surface p-5">
                  <p className="jelly-text-display mb-3 text-[17px] text-[#240B52]">
                    WhatsApp Reward Preview
                  </p>
                  <div className="overflow-hidden rounded-[24px] border-4 border-slate-900 bg-[#ECE5DD] shadow-xl">
                    <div className="flex items-center gap-2 bg-[#075E54] px-3.5 py-2.5 text-white">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-xs font-black">
                        {(draftConfig.businessName || "C")[0]}
                      </span>
                      <span className="text-xs font-bold">{draftConfig.businessName}</span>
                    </div>
                    <div className="p-4">
                      <div className="max-w-[92%] rounded-2xl rounded-tl-sm bg-white p-3.5 text-xs leading-relaxed text-slate-900 shadow-sm">
                        <p className="whitespace-pre-wrap">{waPreviewText}</p>
                        <p className="mt-1.5 text-right text-[9.5px] text-slate-400">Just now</p>
                      </div>
                    </div>
                  </div>
                </div>
              </aside>
            </div>
          )}

          {/* TAB 3: ENTRIES & LEADS */}
          {tab === "entries" && (
            <div className="jelly-surface space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="jelly-text-display text-[19px] text-[#240B52]">
                  Customer Entries &amp; Family Details
                </h2>
                <button
                  type="button"
                  disabled={campaignEntries.length === 0}
                  onClick={exportEntriesCsv}
                  className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold disabled:opacity-45"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
              </div>

              {campaignEntries.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-violet-200 bg-white/60 p-10 text-center text-xs text-slate-600">
                  No customers have spun this wheel yet. Copy the share link or QR code above to start collecting leads!
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11.5px]">
                    <thead className="border-b border-violet-100 text-slate-500">
                      <tr>
                        <th className="py-2 pr-3 font-bold">Customer</th>
                        <th className="py-2 pr-3 font-bold">Special Dates</th>
                        <th className="py-2 pr-3 font-bold">Family Details</th>
                        <th className="py-2 pr-3 font-bold">Reward / Coupon</th>
                        <th className="py-2 pr-3 font-bold">WhatsApp</th>
                        <th className="py-2 font-bold">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-violet-100/70">
                      {campaignEntries.map((e) => (
                        <tr key={e.entryId}>
                          <td className="py-2.5 pr-3">
                            <p className="font-bold text-[#140D33]">{e.name}</p>
                            <p className="font-mono text-[10.5px] text-slate-500">{e.phone}</p>
                            {e.email && (
                              <p className="flex items-center gap-1 text-[10px] text-slate-500">
                                <Mail className="h-2.5 w-2.5 text-sky-500" />
                                {e.email}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 text-[10.5px] text-slate-600">
                            {e.birthday && (
                              <span className="flex items-center gap-1">
                                <Cake className="h-3 w-3 text-pink-500" />
                                {e.birthday}
                              </span>
                            )}
                            {e.anniversary && (
                              <span className="flex items-center gap-1">
                                <Heart className="h-3 w-3 text-rose-500" />
                                {e.anniversary}
                              </span>
                            )}
                            {!e.birthday && !e.anniversary && "—"}
                          </td>
                          <td className="py-2.5 pr-3 text-[10.5px] text-slate-600">
                            {e.familyDetails
                              ? [
                                  e.familyDetails.spouseName &&
                                    `Spouse: ${e.familyDetails.spouseName}`,
                                  typeof e.familyDetails.kidsCount === "number" &&
                                    `Kids: ${e.familyDetails.kidsCount}`,
                                  e.familyDetails.note,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")
                              : "—"}
                          </td>
                          <td className="py-2.5 pr-3">
                            <p className="font-bold text-violet-800">{e.rewardLabel}</p>
                            <p className="font-mono text-[10.5px] text-slate-600">{e.couponCode}</p>
                          </td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                e.waStatus === "SENT"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : e.waStatus === "FAILED"
                                    ? "bg-rose-100 text-rose-700"
                                    : "bg-slate-200 text-slate-600"
                              }`}
                            >
                              {e.waStatus}
                            </span>
                            {e.waError && (
                              <p
                                className="mt-0.5 max-w-[180px] truncate text-[10px] text-rose-600"
                                title={e.waError}
                              >
                                {e.waError}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5">
                            {!e.isNoPrize && e.waStatus !== "SENT" && (
                              <button
                                type="button"
                                disabled={resendingId === e.entryId}
                                onClick={() => void handleResendWa(e)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-[10.5px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                {resendingId === e.entryId ? (
                                  <RefreshCw className="h-3 w-3 animate-spin" />
                                ) : (
                                  <RotateCcw className="h-3 w-3" />
                                )}
                                Send WA
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Portaled Modals — escape .jelly-studio-canvas isolation so they sit cleanly above AppShell header */}
      {(showNewModal || showPreviewDetailsModal || showQrModal) &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            {/* Enhanced Create Spin & Win Modal */}
            {showNewModal && (
              <div
                className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
                onClick={() => setShowNewModal(false)}
              >
          <form
            onSubmit={handleCreateWheel}
            onClick={(e) => e.stopPropagation()}
            className="jelly-surface jelly-reward-pop flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden text-xs"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-violet-100 px-6 py-4">
              <div>
                <h3 className="jelly-text-display text-xl text-[#240B52]">
                  Create Spin &amp; Win Wheel
                </h3>
                <p className="text-[11px] text-slate-600">
                  Start with a preset and configure rules, form fields, sound &amp; WhatsApp delivery.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="cursor-pointer rounded-full p-1.5 text-slate-500 hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Modal Body */}
            <div className="space-y-4 overflow-y-auto px-6 py-4">
              {error && (
                <div
                  role="alert"
                  className="jelly-card-rose flex items-start gap-2 rounded-2xl px-4 py-2.5 text-xs font-semibold text-rose-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}
              {/* 1. Game Type + Starter Presets */}
              <div className="space-y-2.5">
                <p className="font-extrabold text-[#240B52]">1. Choose Game &amp; Starter Preset</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() =>
                      setCreateDraft((prev) => ({
                        ...prev,
                        gameType: "SPIN_WHEEL",
                        ...(prev.presetId === "jelly"
                          ? {
                              presetId: WHEEL_PRESETS[0].id,
                              headline: WHEEL_PRESETS[0].headline,
                              subtitle: WHEEL_PRESETS[0].subtitle,
                              buttonLabel: WHEEL_PRESETS[0].buttonLabel,
                              termsText: WHEEL_PRESETS[0].termsText,
                              slices: structuredClone(WHEEL_PRESETS[0].slices),
                            }
                          : {}),
                      }))
                    }
                    className={`cursor-pointer rounded-2xl border-2 p-3 text-left transition ${
                      createDraft.gameType === "SPIN_WHEEL"
                        ? "border-violet-600 bg-violet-50 shadow-xs"
                        : "border-white bg-white/80 hover:border-violet-200"
                    }`}
                  >
                    <p className="font-extrabold text-[#240B52]">🎡 Spin &amp; Win Wheel</p>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      Classic glossy spinning wheel with sound &amp; weighted slices
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const jellyPreset = WHEEL_PRESETS.find((p) => p.id === "jelly");
                      if (jellyPreset) applyPresetToCreate(jellyPreset);
                      else setCreateDraft((prev) => ({ ...prev, gameType: "JELLY_POP" }));
                    }}
                    className={`cursor-pointer rounded-2xl border-2 p-3 text-left transition ${
                      createDraft.gameType === "JELLY_POP"
                        ? "border-pink-500 bg-pink-50 shadow-xs"
                        : "border-white bg-white/80 hover:border-pink-200"
                    }`}
                  >
                    <p className="font-extrabold text-[#240B52]">🍬 Jelly Pop Rush</p>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      Tap bouncing 3D jelly candies &amp; Golden Stars to win rewards!
                    </p>
                  </button>
                </div>

                {createDraft.gameType === "JELLY_POP" && (
                  <div className="grid grid-cols-2 gap-3 rounded-2xl border border-pink-200/70 bg-pink-50/50 p-3">
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Target Score (pts)
                      </label>
                      <input
                        type="number"
                        min={3}
                        max={100}
                        value={createDraft.jellyGoalScore}
                        onChange={(e) =>
                          setCreateDraft({
                            ...createDraft,
                            jellyGoalScore: Math.max(3, Math.min(100, Number(e.target.value))),
                          })
                        }
                        className="w-full rounded-xl border border-pink-200 bg-white px-3 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Round Time (sec)
                      </label>
                      <input
                        type="number"
                        min={8}
                        max={45}
                        value={createDraft.jellyDurationSec}
                        onChange={(e) =>
                          setCreateDraft({
                            ...createDraft,
                            jellyDurationSec: Math.max(8, Math.min(45, Number(e.target.value))),
                          })
                        }
                        className="w-full rounded-xl border border-pink-200 bg-white px-3 py-1.5"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {WHEEL_PRESETS.filter((p) => p.id !== "jelly").map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyPresetToCreate(p)}
                      className={`cursor-pointer rounded-2xl border-2 p-2.5 text-left transition ${
                        createDraft.presetId === p.id
                          ? "border-violet-600 bg-violet-50 shadow-xs"
                          : "border-white bg-white/80 hover:border-violet-200"
                      }`}
                    >
                      <p className="font-extrabold text-[#240B52]">{p.label}</p>
                      <p className="mt-0.5 text-[10px] leading-snug text-slate-500">{p.tagline}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. Identity */}
              <div className="space-y-2.5">
                <p className="font-extrabold text-[#240B52]">2. Campaign Identity &amp; Branding</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      Campaign Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={createDraft.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCreateDraft((prev) => ({
                          ...prev,
                          name: val,
                          slug: createSlugTouched ? prev.slug : makeSlugPreview(val),
                        }));
                      }}
                      placeholder="e.g., Festive Spin & Win Offer"
                      className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      Business / Brand Name
                    </label>
                    <input
                      type="text"
                      value={createDraft.businessName}
                      onChange={(e) =>
                        setCreateDraft({ ...createDraft, businessName: e.target.value })
                      }
                      className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      Custom URL Slug (optional)
                    </label>
                    <input
                      type="text"
                      value={createDraft.slug}
                      onChange={(e) => {
                        setCreateSlugTouched(true);
                        setCreateDraft({
                          ...createDraft,
                          slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"),
                        });
                      }}
                      placeholder="auto-generated"
                      className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2 font-mono text-[11px]"
                    />
                    <p className="mt-0.5 truncate text-[10px] text-violet-700">
                      /spin/{createDraft.slug || makeSlugPreview(createDraft.name) || "your-slug"}
                    </p>
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Spin Button Text</label>
                    <input
                      type="text"
                      maxLength={24}
                      value={createDraft.buttonLabel}
                      onChange={(e) =>
                        setCreateDraft({ ...createDraft, buttonLabel: e.target.value })
                      }
                      className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Headline</label>
                    <input
                      type="text"
                      value={createDraft.headline}
                      onChange={(e) =>
                        setCreateDraft({ ...createDraft, headline: e.target.value })
                      }
                      className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Subtitle</label>
                    <input
                      type="text"
                      value={createDraft.subtitle}
                      onChange={(e) =>
                        setCreateDraft({ ...createDraft, subtitle: e.target.value })
                      }
                      className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                    />
                  </div>
                </div>
              </div>

              {/* 3. Rules, Schedule & Limits */}
              <div className="space-y-2.5">
                <p className="font-extrabold text-[#240B52]">3. Spin Rules, Validity &amp; Schedule</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Limit per Phone</label>
                    <select
                      value={createDraft.spinRule}
                      onChange={(e) =>
                        setCreateDraft({
                          ...createDraft,
                          spinRule: e.target.value as CreateDraftState["spinRule"],
                        })
                      }
                      className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2 font-semibold"
                    >
                      <option value="ONCE">Once Only (Lifetime)</option>
                      <option value="24H">Once every 24 hours</option>
                      <option value="WEEK">Once every 7 days</option>
                      <option value="CUSTOM">Custom cooldown</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      Coupon Validity (days)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={createDraft.expiresDays}
                      onChange={(e) =>
                        setCreateDraft({
                          ...createDraft,
                          expiresDays: Math.max(1, Number(e.target.value)),
                        })
                      }
                      className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      Max Total Spins (opt.)
                    </label>
                    <input
                      type="number"
                      min={1}
                      placeholder="Unlimited"
                      value={createDraft.maxTotalSpins}
                      onChange={(e) =>
                        setCreateDraft({ ...createDraft, maxTotalSpins: e.target.value })
                      }
                      className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                    />
                  </div>
                </div>
                {createDraft.spinRule === "CUSTOM" && (
                  <div className="max-w-[200px]">
                    <label className="mb-1 block font-bold text-slate-700">
                      Cooldown Hours (0 = unlimited)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={8760}
                      value={createDraft.cooldownHours}
                      onChange={(e) =>
                        setCreateDraft({
                          ...createDraft,
                          cooldownHours: Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                    />
                  </div>
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      Start Date &amp; Time (optional)
                    </label>
                    <input
                      type="datetime-local"
                      value={createDraft.startsAt}
                      onChange={(e) =>
                        setCreateDraft({ ...createDraft, startsAt: e.target.value })
                      }
                      className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      End Date &amp; Time (optional)
                    </label>
                    <input
                      type="datetime-local"
                      value={createDraft.endsAt}
                      onChange={(e) =>
                        setCreateDraft({ ...createDraft, endsAt: e.target.value })
                      }
                      className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                    />
                  </div>
                </div>
              </div>

              {/* 4. Customer Form Fields */}
              <div className="space-y-2">
                <p className="font-extrabold text-[#240B52]">4. Customer Details to Collect</p>
                <div className="flex flex-wrap gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10.5px] font-bold text-slate-600 ring-1 ring-slate-200">
                    <Lock className="h-3 w-3" /> Full Name *
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10.5px] font-bold text-slate-600 ring-1 ring-slate-200">
                    <Lock className="h-3 w-3" /> WhatsApp Number *
                  </span>
                  {(
                    [
                      { key: "showBirthday" as const, label: "Birthday" },
                      { key: "showAnniversary" as const, label: "Anniversary" },
                      { key: "showFamilyDetails" as const, label: "Family Details" },
                      { key: "showEmail" as const, label: "Email" },
                    ]
                  ).map((f) => (
                    <label
                      key={f.key}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-bold ring-1 ${
                        createDraft.formFields[f.key]
                          ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                          : "bg-white text-slate-500 ring-slate-200"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={createDraft.formFields[f.key]}
                        onChange={(e) =>
                          setCreateDraft({
                            ...createDraft,
                            formFields: {
                              ...createDraft.formFields,
                              [f.key]: e.target.checked,
                            },
                          })
                        }
                      />
                      {f.label}
                    </label>
                  ))}
                </div>
              </div>

              {/* 5. Sound & WhatsApp Delivery */}
              <div className="space-y-2.5 rounded-2xl border border-violet-100 bg-violet-50/50 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-extrabold text-[#240B52]">5. Sound &amp; WhatsApp Reward</p>
                  <div className="flex items-center gap-4">
                    <label className="flex cursor-pointer items-center gap-1.5 font-bold text-violet-800">
                      <input
                        type="checkbox"
                        checked={createDraft.soundEnabled}
                        onChange={(e) =>
                          setCreateDraft({ ...createDraft, soundEnabled: e.target.checked })
                        }
                      />
                      Sound Effects
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5 font-bold text-emerald-800">
                      <input
                        type="checkbox"
                        checked={createDraft.autoSendWhatsApp}
                        onChange={(e) =>
                          setCreateDraft({ ...createDraft, autoSendWhatsApp: e.target.checked })
                        }
                      />
                      Auto-send WhatsApp
                    </label>
                  </div>
                </div>
                {createDraft.autoSendWhatsApp && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <select
                      value={createDraft.providerMode}
                      onChange={(e) =>
                        setCreateDraft({
                          ...createDraft,
                          providerMode: e.target.value as CreateDraftState["providerMode"],
                        })
                      }
                      className="rounded-xl border border-violet-200 bg-white px-3 py-2 font-semibold"
                    >
                      <option value="AUTO">Auto (Cloud API / QR)</option>
                      <option value="CLOUD_API">Meta Cloud API</option>
                      <option value="QR_DEVICE">Linked QR Device</option>
                    </select>
                    <select
                      value={createDraft.templateCategory}
                      onChange={(e) =>
                        setCreateDraft({
                          ...createDraft,
                          templateCategory: e.target.value as "UTILITY" | "MARKETING",
                        })
                      }
                      className="rounded-xl border border-violet-200 bg-white px-3 py-2 font-semibold"
                    >
                      <option value="UTILITY">Utility Template</option>
                      <option value="MARKETING">Marketing Template</option>
                    </select>
                    <select
                      value={createDraft.templateName}
                      onChange={(e) =>
                        setCreateDraft({ ...createDraft, templateName: e.target.value })
                      }
                      className="rounded-xl border border-violet-200 bg-white px-3 py-2 font-mono text-[10.5px]"
                    >
                      <option value="">Direct / QR text (or bind later)</option>
                      {templates.map((t) => (
                        <option key={`${t.id}-${t.language}`} value={t.name}>
                          {t.name} ({t.status})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* 6. Bonus CTA & Terms */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Post-Spin Bonus Button (opt.)
                  </label>
                  <input
                    type="text"
                    maxLength={48}
                    value={createDraft.ctaLabel}
                    onChange={(e) => setCreateDraft({ ...createDraft, ctaLabel: e.target.value })}
                    placeholder="e.g., Follow us on Instagram"
                    className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Bonus Button Link (https://)
                  </label>
                  <input
                    type="url"
                    value={createDraft.ctaUrl}
                    onChange={(e) => setCreateDraft({ ...createDraft, ctaUrl: e.target.value })}
                    placeholder="https://instagram.com/yourbrand"
                    className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Terms &amp; Conditions (optional)
                </label>
                <input
                  type="text"
                  maxLength={320}
                  value={createDraft.termsText}
                  onChange={(e) => setCreateDraft({ ...createDraft, termsText: e.target.value })}
                  className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                />
              </div>

              {/* Preset Slices Preview */}
              <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-white bg-white/75 p-3">
                <span className="mr-1 text-[10.5px] font-bold text-slate-500">
                  Starting Slices ({createDraft.slices.length}):
                </span>
                {createDraft.slices.map((s) => (
                  <span
                    key={s.id}
                    className="rounded-full px-2.5 py-0.5 text-[10px] font-extrabold text-white"
                    style={{ backgroundColor: s.color }}
                  >
                    {s.label}
                  </span>
                ))}
                <span className="ml-auto text-[10px] text-slate-500">
                  Fine-tune odds &amp; stock after creating
                </span>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-2 border-t border-violet-100 bg-white/60 px-6 py-3.5">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="jelly-pill cursor-pointer rounded-full px-4 py-2 font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="cielora-gradient-btn jelly-cta-pill cursor-pointer rounded-full px-6 py-2 font-bold text-white shadow-md disabled:opacity-60"
              >
                {creating ? "Creating..." : "Create Wheel"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Preview of Customer Enter Details Popup */}
      {showPreviewDetailsModal && draftConfig && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-[#1A0B3E]/50 p-4 backdrop-blur-[4px]"
          onClick={() => setShowPreviewDetailsModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="jelly-surface jelly-reward-pop w-full max-w-md overflow-hidden text-xs"
          >
            <div
              className="relative px-6 pt-5 pb-4 text-center"
              style={{
                background:
                  "linear-gradient(145deg, rgba(243,232,255,0.92) 0%, rgba(252,231,243,0.92) 100%)",
              }}
            >
              <button
                type="button"
                onClick={() => setShowPreviewDetailsModal(false)}
                className="absolute top-3.5 right-3.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/90 text-slate-600 shadow-xs"
              >
                <X className="h-4 w-4" />
              </button>
              <span className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500 via-violet-600 to-amber-400 text-white shadow-md">
                <Gift className="h-5 w-5" />
              </span>
              <h3 className="jelly-text-display text-xl text-[#240B52]">
                Enter Details to Spin
              </h3>
              <p className="mt-0.5 text-[11px] text-violet-900/75">
                Live preview of the popup customers see when tapping {draftConfig.buttonLabel}.
              </p>
            </div>
            <div className="space-y-3 px-6 py-4">
              <div className="rounded-2xl border border-violet-200 bg-white px-3.5 py-2.5 text-slate-400">
                Full Name *
              </div>
              <div className="rounded-2xl border border-violet-200 bg-white px-3.5 py-2.5 text-slate-400">
                WhatsApp Number *
              </div>
              {draftConfig.formFields.showEmail && (
                <div className="rounded-2xl border border-violet-100 bg-white px-3.5 py-2 text-slate-400">
                  Email Address (optional)
                </div>
              )}
              {(draftConfig.formFields.showBirthday || draftConfig.formFields.showAnniversary) && (
                <div className="grid grid-cols-2 gap-2">
                  {draftConfig.formFields.showBirthday && (
                    <div className="rounded-2xl border border-violet-100 bg-white px-3 py-2 text-slate-400">
                      Birthday (opt.)
                    </div>
                  )}
                  {draftConfig.formFields.showAnniversary && (
                    <div className="rounded-2xl border border-violet-100 bg-white px-3 py-2 text-slate-400">
                      Anniversary (opt.)
                    </div>
                  )}
                </div>
              )}
              {draftConfig.formFields.showFamilyDetails && (
                <div className="rounded-2xl border border-violet-100 bg-violet-50/55 p-3 text-[11px] text-violet-900/70">
                  Family Details (Spouse, Kids, Note — optional)
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowPreviewDetailsModal(false);
                  triggerPreviewSpin();
                }}
                className="cielora-gradient-btn jelly-cta-pill jelly-text-btn w-full cursor-pointer rounded-full py-3 text-sm text-white shadow-lg"
              >
                Unlock &amp; Spin Now! (Test)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QR Share Modal */}
      {showQrModal && draftConfig && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          onClick={() => setShowQrModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="jelly-surface jelly-reward-pop w-full max-w-sm space-y-4 p-6 text-center"
          >
            <h3 className="jelly-text-display text-xl text-[#240B52]">Scan to Spin &amp; Win</h3>
            <div className="rounded-2xl border border-violet-100 bg-white p-3">
              <QrSvg url={shareUrl} />
            </div>
            <p className="break-all font-mono text-[11px] text-violet-800">{shareUrl}</p>
            <button
              type="button"
              onClick={() => setShowQrModal(false)}
              className="jelly-pill-active cursor-pointer rounded-full px-6 py-2 text-xs font-bold"
            >
              Close
            </button>
          </div>
        </div>
      )}
          </>,
          document.body
        )}
    </div>
  );
}
