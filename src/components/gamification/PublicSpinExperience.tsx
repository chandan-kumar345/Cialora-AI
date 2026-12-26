"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Cake,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Gift,
  Heart,
  Mail,
  MessageCircle,
  Plus,
  Share2,
  ShieldCheck,
  Sparkles,
  Store,
  Ticket,
  Trash2,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import JellyPopGame from "@/components/gamification/JellyPopGame";
import SpinWheelVisual, {
  ConfettiBurst,
  type WheelSliceVisual,
} from "@/components/gamification/SpinWheelVisual";
import {
  COUNTRY_DIAL_CODES,
  parseTermsBullets,
  type SpinFamilyMember,
} from "@/lib/gamification-shared";
import { spinAudio } from "@/lib/spin-audio";

export interface PublicSpinCampaignData {
  slug: string;
  gameType?: "SPIN_WHEEL" | "JELLY_POP";
  jellyGoalScore?: number;
  jellyDurationSec?: number;
  businessName: string;
  headline: string;
  subtitle: string;
  buttonLabel: string;
  expiresDays: number;
  oneTimePerPhone?: boolean;
  cooldownHours: number;
  termsText?: string;
  soundEnabled?: boolean;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  formFields?: {
    showBirthday: boolean;
    showAnniversary: boolean;
    showFamilyDetails: boolean;
    showEmail: boolean;
  };
  availability?: {
    available: boolean;
    status: "LIVE" | "PAUSED" | "SCHEDULED" | "ENDED" | "LIMIT_REACHED";
    message: string | null;
  };
  slices: Array<WheelSliceVisual & { description?: string }>;
}

interface SpinOutcome {
  entryId?: string;
  rewardLabel: string;
  rewardDescription: string;
  couponCode: string;
  isNoPrize: boolean;
  expiresDays: number;
  waStatus: "SENT" | "FAILED" | "NOT_CONFIGURED";
  sliceColor?: string;
  wonAt?: string;
  gameScore?: number | null;
  gameMaxCombo?: number | null;
}

interface SavedWalletReward {
  id: string;
  rewardLabel: string;
  rewardDescription: string;
  couponCode: string;
  isNoPrize: boolean;
  expiresDays: number;
  waStatus: "SENT" | "FAILED" | "NOT_CONFIGURED";
  sliceColor: string;
  wonAt: string;
  playerName: string;
}

function isSafeHttpUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
}

function getBrandInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "★";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatExpiryDate(wonAtIso: string, expiresDays: number): string {
  const base = Date.parse(wonAtIso);
  if (!Number.isFinite(base)) return `${expiresDays} days`;
  const exp = new Date(base + expiresDays * 86_400_000);
  return exp.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}

function getWalletStorageKey(slug: string): string {
  return `cielora_spin_wallet_v1:${slug}`;
}

function SparkleStar({ className = "", delay = "0s" }: { className?: string; delay?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="currentColor"
      style={{ animationDelay: delay }}
      className={`jelly-sparkle-twinkle pointer-events-none ${className}`}
    >
      <path d="M12 1.5C13 7.6 16.4 11 22.5 12C16.4 13 13 16.4 12 22.5C11 16.4 7.6 13 1.5 12C7.6 11 11 7.6 12 1.5Z" />
    </svg>
  );
}

const DEFAULT_TERMS_LIST = [
  "One reward per eligible customer visit",
  "Offers cannot be combined with other active promos",
  "Show your coupon code or mobile number at billing",
];

export default function PublicSpinExperience({
  campaign,
}: {
  campaign: PublicSpinCampaignData;
}) {
  const isJellyGame = campaign.gameType === "JELLY_POP";
  const jellyGoal = campaign.jellyGoalScore ?? 12;
  const jellyDuration = campaign.jellyDurationSec ?? 15;

  const fields = campaign.formFields ?? {
    showBirthday: true,
    showAnniversary: true,
    showFamilyDetails: true,
    showEmail: false,
  };
  const isAvailable = campaign.availability ? campaign.availability.available : true;

  const [name, setName] = useState("");
  const [dialCode, setDialCode] = useState("+91");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [birthday, setBirthday] = useState("");
  const [anniversary, setAnniversary] = useState("");
  const [familyMembers, setFamilyMembers] = useState<SpinFamilyMember[]>([]);
  const [familyNote, setFamilyNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [stageError, setStageError] = useState<string | null>(null);

  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [showResultModal, setShowResultModal] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [soundOn, setSoundOn] = useState(campaign.soundEnabled !== false);
  const soundOnRef = useRef(soundOn);
  soundOnRef.current = soundOn;

  const [requesting, setRequesting] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [jellyActive, setJellyActive] = useState(false);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [spinId, setSpinId] = useState(0);
  const [winningSliceIndex, setWinningSliceIndex] = useState<number | null>(null);
  const [outcome, setOutcome] = useState<SpinOutcome | null>(null);
  const pendingOutcomeRef = useRef<(SpinOutcome & { sliceIndex?: number }) | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [walletRewards, setWalletRewards] = useState<SavedWalletReward[]>([]);
  const [walletPulse, setWalletPulse] = useState(false);

  const heroCardRef = useRef<HTMLDivElement | null>(null);
  const walletSectionRef = useRef<HTMLElement | null>(null);
  const sheenRafRef = useRef<number>(0);

  // Hydrate browser-local customer rewards wallet (strictly client-local, no PII exposure)
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(getWalletStorageKey(campaign.slug));
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        setWalletRewards(parsed.slice(0, 12) as SavedWalletReward[]);
      }
    } catch {
      // Ignore storage access errors in private browsing
    }
  }, [campaign.slug]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const persistWalletReward = useCallback(
    (entry: SavedWalletReward) => {
      setWalletRewards((prev) => {
        const next = [entry, ...prev.filter((r) => r.couponCode !== entry.couponCode)].slice(0, 12);
        try {
          window.localStorage.setItem(getWalletStorageKey(campaign.slug), JSON.stringify(next));
        } catch {
          // Ignore quota/storage errors
        }
        return next;
      });
      setWalletPulse(true);
      window.setTimeout(() => setWalletPulse(false), 900);
    },
    [campaign.slug]
  );

  // Cleanup pending pointer sheen animation frame on unmount
  useEffect(() => {
    return () => {
      if (sheenRafRef.current) {
        window.cancelAnimationFrame(sheenRafRef.current);
      }
    };
  }, []);

  // Close popups cleanly with Escape key
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      if (showDetailsModal && !requesting) setShowDetailsModal(false);
      if (showResultModal) setShowResultModal(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showDetailsModal, showResultModal, requesting]);

  // Pointer-tracking specular sheen driven by CSS vars via rAF (zero React re-renders)
  const handleHeroPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = heroCardRef.current;
    if (!el || e.pointerType === "touch") return;
    const clientX = e.clientX;
    const clientY = e.clientY;
    if (sheenRafRef.current) return;
    sheenRafRef.current = window.requestAnimationFrame(() => {
      sheenRafRef.current = 0;
      const rect = el.getBoundingClientRect();
      el.style.setProperty("--jm-mx", `${(clientX - rect.left).toFixed(1)}px`);
      el.style.setProperty("--jm-my", `${(clientY - rect.top).toFixed(1)}px`);
      el.style.setProperty("--jm-sheen-o", "1");
    });
  };

  const handleHeroPointerLeave = () => {
    if (heroCardRef.current) {
      heroCardRef.current.style.setProperty("--jm-sheen-o", "0");
    }
  };

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    if (next) {
      spinAudio.unlock();
      if (isJellyGame) spinAudio.playJellyPop(2);
      else spinAudio.playPegTick(0.2);
    }
  };

  const handleShareGame = async () => {
    const shareUrl = typeof window !== "undefined" ? window.location.href : "";
    if (!shareUrl) return;
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({
          title: campaign.headline,
          text: `Try ${campaign.businessName}'s ${isJellyGame ? "Jelly Pop Rush" : "Spin & Win"} and unlock instant rewards!`,
          url: shareUrl,
        });
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("Game link copied.");
    } catch {
      showToast("Copy the link from your address bar.");
    }
  };

  const scrollToWallet = () => {
    walletSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    setWalletPulse(true);
    window.setTimeout(() => setWalletPulse(false), 900);
  };

  const openDetailsOrResult = () => {
    if (!isAvailable || spinning || jellyActive || requesting) return;
    if (outcome) {
      setShowResultModal(true);
      return;
    }
    setError(null);
    setStageError(null);
    if (soundOn) spinAudio.unlock();
    setShowDetailsModal(true);
  };

  const revealOutcome = useCallback(
    (finalOutcome: SpinOutcome, landedIndex?: number) => {
      const wonAt = finalOutcome.wonAt || new Date().toISOString();
      const enriched: SpinOutcome = { ...finalOutcome, wonAt };
      setOutcome(enriched);
      if (typeof landedIndex === "number") {
        setWinningSliceIndex(landedIndex);
      }
      setShowResultModal(true);
      persistWalletReward({
        id: enriched.entryId || `${Date.now()}`,
        rewardLabel: enriched.rewardLabel,
        rewardDescription: enriched.rewardDescription,
        couponCode: enriched.couponCode,
        isNoPrize: enriched.isNoPrize,
        expiresDays: enriched.expiresDays,
        waStatus: enriched.waStatus,
        sliceColor: enriched.sliceColor || "#7C3AED",
        wonAt,
        playerName: name.trim() || "Winner",
      });
      if (enriched.isNoPrize) {
        if (soundOnRef.current) spinAudio.playNoPrizeTone();
      } else {
        if (soundOnRef.current) spinAudio.playWinFanfare();
        setShowConfetti(true);
        window.setTimeout(() => setShowConfetti(false), 3100);
      }
    },
    [name, persistWalletReward]
  );

  const handleSpinComplete = useCallback(() => {
    const finalOutcome = pendingOutcomeRef.current;
    if (!finalOutcome) {
      setSpinning(false);
      return;
    }
    const { sliceIndex, ...rest } = finalOutcome;
    pendingOutcomeRef.current = null;
    setSpinning(false);
    revealOutcome(rest, sliceIndex);
  }, [revealOutcome]);

  const buildFullPhone = () => {
    const raw = phone.trim();
    if (raw.startsWith("+")) return raw;
    const digits = raw.replace(/\D/g, "");
    const dialDigits = dialCode.replace(/\D/g, "");
    if (digits.startsWith(dialDigits) && digits.length > 10) {
      return `+${digits}`;
    }
    return `${dialCode}${digits}`;
  };

  const submitRewardRequest = useCallback(
    async (extra?: { gameScore?: number; gameMaxCombo?: number }) => {
      const cleanedMembers = fields.showFamilyDetails
        ? familyMembers
            .map((m) => ({
              name: m.name.trim(),
              relation: m.relation,
              occasionDate: m.occasionDate?.trim() || null,
            }))
            .filter((m) => m.name.length > 0)
        : [];
      const firstSpouse =
        cleanedMembers.find((m) => m.relation === "Spouse")?.name || null;
      const kidsFromMembers = cleanedMembers.filter((m) => m.relation === "Child").length;

      const res = await fetch(`/api/spin/${encodeURIComponent(campaign.slug)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: buildFullPhone(),
          email: fields.showEmail ? email.trim() || null : null,
          birthday: fields.showBirthday ? birthday || null : null,
          anniversary: fields.showAnniversary ? anniversary || null : null,
          spouseName: firstSpouse,
          kidsCount: kidsFromMembers > 0 ? kidsFromMembers : null,
          familyNote: fields.showFamilyDetails ? familyNote.trim() || null : null,
          ...(cleanedMembers.length > 0 ? { familyMembers: cleanedMembers } : {}),
          ...(typeof extra?.gameScore === "number" ? { gameScore: extra.gameScore } : {}),
          ...(typeof extra?.gameMaxCombo === "number"
            ? { gameMaxCombo: extra.gameMaxCombo }
            : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, data };
    },
    [
      campaign.slug,
      name,
      phone,
      dialCode,
      email,
      birthday,
      anniversary,
      familyMembers,
      familyNote,
      fields.showEmail,
      fields.showBirthday,
      fields.showAnniversary,
      fields.showFamilyDetails,
    ]
  );

  const handleJellyComplete = useCallback(
    async (result: { score: number; maxCombo: number; hitGoal: boolean }) => {
      setJellyActive(false);
      setRequesting(true);
      setStageError(null);
      try {
        const { ok, data } = await submitRewardRequest({
          gameScore: result.score,
          gameMaxCombo: result.maxCombo,
        });
        setRequesting(false);
        if (!ok) {
          setStageError(
            data.error || "Could not unlock your reward. Please check your phone number."
          );
          return;
        }
        const landedSlice = campaign.slices[data.sliceIndex];
        revealOutcome(
          {
            entryId: data.entryId,
            rewardLabel: data.rewardLabel,
            rewardDescription: data.rewardDescription || "",
            couponCode: data.couponCode,
            isNoPrize: Boolean(data.isNoPrize),
            expiresDays: data.expiresDays || campaign.expiresDays,
            waStatus: data.waStatus || "NOT_CONFIGURED",
            sliceColor: landedSlice?.color || "#7C3AED",
            gameScore: result.score,
            gameMaxCombo: result.maxCombo,
          },
          typeof data.sliceIndex === "number" ? data.sliceIndex : undefined
        );
      } catch {
        setRequesting(false);
        setStageError("Network error while unlocking your reward. Please try again.");
      }
    },
    [submitRewardRequest, revealOutcome, campaign.expiresDays, campaign.slices]
  );

  const handleSubmitAndPlay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (spinning || jellyActive || requesting || outcome) return;
    setError(null);
    setStageError(null);

    if (name.trim().length < 2) {
      setError("Please enter your full name.");
      return;
    }
    const fullPhone = buildFullPhone();
    const digits = fullPhone.replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15) {
      setError("Please enter a valid WhatsApp mobile number.");
      return;
    }
    if (
      fields.showEmail &&
      email.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      setError("Please enter a valid email address or leave it blank.");
      return;
    }

    if (soundOn) {
      spinAudio.unlock();
    }

    if (isJellyGame) {
      setShowDetailsModal(false);
      if (soundOnRef.current) spinAudio.playSpinStart();
      setJellyActive(true);
      return;
    }

    setRequesting(true);
    try {
      const { ok, data } = await submitRewardRequest();
      if (!ok) {
        setRequesting(false);
        setError(data.error || "Could not complete spin. Please check your details.");
        return;
      }

      const sliceCount = Math.max(2, campaign.slices.length);
      const sliceAngle = 360 / sliceCount;
      const targetCenterDeg = data.sliceIndex * sliceAngle + sliceAngle / 2;
      const jitter = (Math.random() - 0.5) * Math.min(10, sliceAngle * 0.28);
      const finalRotation = 360 * 7 + (360 - targetCenterDeg) + jitter;
      const landedSlice = campaign.slices[data.sliceIndex];

      pendingOutcomeRef.current = {
        entryId: data.entryId,
        sliceIndex: data.sliceIndex,
        rewardLabel: data.rewardLabel,
        rewardDescription: data.rewardDescription || "",
        couponCode: data.couponCode,
        isNoPrize: Boolean(data.isNoPrize),
        expiresDays: data.expiresDays || campaign.expiresDays,
        waStatus: data.waStatus || "NOT_CONFIGURED",
        sliceColor: landedSlice?.color || "#7C3AED",
      };

      setWinningSliceIndex(null);
      setRequesting(false);
      setShowDetailsModal(false);
      setSpinning(true);
      if (soundOnRef.current) spinAudio.playSpinStart();
      setRotationDeg(finalRotation);
      setSpinId((prev) => prev + 1);
    } catch {
      setRequesting(false);
      setError("Network error. Please try spinning again.");
    }
  };

  const copyCode = async (code: string, key: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedKey(key);
      showToast(`Copied code: ${code}`);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      showToast("Could not copy automatically.");
    }
  };

  const addFamilyMember = () => {
    if (familyMembers.length >= 3) return;
    setFamilyMembers((prev) => [
      ...prev,
      {
        name: "",
        relation: prev.length === 0 ? "Spouse" : "Child",
        occasionDate: "",
      },
    ]);
  };

  const updateFamilyMember = (idx: number, patch: Partial<SpinFamilyMember>) => {
    setFamilyMembers((prev) =>
      prev.map((m, i) => (i === idx ? { ...m, ...patch } : m))
    );
  };

  const removeFamilyMember = (idx: number) => {
    setFamilyMembers((prev) => prev.filter((_, i) => i !== idx));
  };

  const spinRuleBadge = campaign.oneTimePerPhone
    ? isJellyGame
      ? "1 play per customer"
      : "1 spin per customer"
    : campaign.cooldownHours > 0
      ? `1 play / ${campaign.cooldownHours}h`
      : "Free instant play";

  const livePrizeSlices = useMemo(
    () => campaign.slices.filter((s) => !s.isNoPrize),
    [campaign.slices]
  );
  const termsBullets = useMemo(() => {
    const parsed = parseTermsBullets(campaign.termsText);
    return parsed.length > 0 ? parsed : DEFAULT_TERMS_LIST;
  }, [campaign.termsText]);
  const brandInitials = useMemo(
    () => getBrandInitials(campaign.businessName),
    [campaign.businessName]
  );
  const firstName = name.trim().split(/\s+/)[0] || "";
  const walletCount = walletRewards.filter((r) => !r.isNoPrize).length;

  return (
    <div
      className="relative flex min-h-screen flex-col items-center overflow-x-clip px-4 py-5 sm:px-6 sm:py-8"
      style={{
        background:
          "radial-gradient(ellipse 68% 45% at 10% 6%, rgba(244,114,182,0.28) 0%, transparent 65%), radial-gradient(ellipse 60% 50% at 92% 8%, rgba(167,139,250,0.34) 0%, transparent 68%), radial-gradient(ellipse 60% 45% at 82% 94%, rgba(110,231,183,0.32) 0%, transparent 68%), linear-gradient(155deg, #FAF5FF 0%, #FDF2F8 46%, #ECFDF5 100%)",
      }}
    >
      {/* Ambient Glossy Candy Orbs */}
      <div
        aria-hidden="true"
        className="animate-jelly-float pointer-events-none absolute top-16 left-[4%] hidden h-16 w-16 rounded-full border-2 border-white/85 opacity-80 xl:block"
        style={{
          background:
            "radial-gradient(circle at 30% 28%, #FFFFFF 0%, #F9A8D4 44%, #EC4899 100%)",
          boxShadow: "0 18px 34px -10px rgba(236,72,153,0.38)",
        }}
      />
      <div
        aria-hidden="true"
        className="animate-jelly-float pointer-events-none absolute right-[5%] bottom-24 hidden h-20 w-20 rounded-full border-2 border-white/85 opacity-80 xl:block"
        style={{
          animationDelay: "1.4s",
          background:
            "radial-gradient(circle at 30% 28%, #FFFFFF 0%, #DDD6FE 42%, #7C3AED 100%)",
          boxShadow: "0 18px 34px -10px rgba(124,58,237,0.36)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[54%] left-[2%] hidden h-10 w-10 rounded-full border-2 border-white/90 opacity-75 2xl:block"
        style={{
          background:
            "radial-gradient(circle at 30% 28%, #FFFFFF 0%, #FDE68A 48%, #F59E0B 100%)",
        }}
      />

      <ConfettiBurst active={showConfetti} />

      {/* Floating Jelly Toast */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="jelly-toast-pop fixed bottom-6 left-1/2 z-[70] inline-flex items-center gap-2 rounded-full border-2 border-white bg-[#240B52]/95 px-5 py-2.5 text-xs font-extrabold text-white shadow-[0_18px_36px_-10px_rgba(36,11,82,0.5)] backdrop-blur-md"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-300" />
          <span>{toastMsg}</span>
        </div>
      )}

      <div className="relative z-10 w-full max-w-5xl space-y-5">
        {/* Top Action Bar with Knowwu-style Share Game Pill */}
        <header className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="jelly-pill inline-flex min-w-0 items-center gap-2 rounded-full px-3.5 py-2 text-xs font-extrabold text-[#240B52]">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 to-violet-600 text-[10px] font-black text-white">
              {brandInitials}
            </span>
            <span className="truncate">{campaign.businessName}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleShareGame()}
              className="jelly-share-pill inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-[11.5px] font-extrabold text-white"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>Share game</span>
            </button>
            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={soundOn ? "Mute game sounds" : "Enable game sounds"}
              className="jelly-pill inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-[11.5px] font-bold text-violet-900"
            >
              {soundOn ? (
                <Volume2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <VolumeX className="h-4 w-4 text-slate-500" />
              )}
              <span className="hidden sm:inline">{soundOn ? "Sound On" : "Muted"}</span>
            </button>
          </div>
        </header>

        {stageError && (
          <div
            role="alert"
            className="jelly-card-rose mx-auto flex max-w-2xl items-start justify-between gap-3 rounded-2xl px-4 py-3 text-xs font-semibold text-rose-800"
          >
            <span className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{stageError}</span>
            </span>
            <button
              type="button"
              onClick={() => setStageError(null)}
              aria-label="Dismiss error"
              className="shrink-0 cursor-pointer rounded-full p-0.5 text-rose-600 hover:bg-rose-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {!isAvailable ? (
          <div className="jelly-surface mx-auto max-w-md space-y-3 p-8 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 text-amber-700 shadow-inner">
              <Clock className="h-8 w-8" />
            </div>
            <h1 className="jelly-text-display text-2xl text-[#240B52]">
              {campaign.availability?.status === "SCHEDULED"
                ? "Coming Soon!"
                : campaign.availability?.status === "ENDED"
                  ? "Campaign Ended"
                  : campaign.availability?.status === "LIMIT_REACHED"
                    ? "All Rewards Claimed"
                    : "Temporarily Paused"}
            </h1>
            <p className="text-xs leading-relaxed text-slate-600">
              {campaign.availability?.message ||
                "This gamification offer is not active right now."}
            </p>
          </div>
        ) : (
          <>
            {/* ROW 1: Eligibility Summary Card (Left) + Jelly Spin Hero Card (Right) */}
            <main className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12 lg:gap-6">
              {/* Eligibility & Greeting Summary Card (Knowwu .pf-profile-summary in Jelly Morphism) */}
              <section
                aria-label="Eligibility summary"
                style={{ "--je-delay": "0ms" } as React.CSSProperties}
                className="jelly-card-enter jelly-surface space-y-4 p-5 sm:p-6 lg:col-span-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1.5">
                    <h2 className="jelly-text-display text-[24px] leading-tight text-[#240B52] sm:text-[26px]">
                      {firstName ? `Hello, ${firstName}!` : "Hello"}
                    </h2>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-pink-50 px-3 py-1 text-[11px] font-bold text-pink-700 ring-1 ring-pink-200/80">
                      <span aria-hidden="true">🎉</span>
                      <span>
                        {outcome
                          ? "Reward unlocked in your wallet!"
                          : spinning || jellyActive
                            ? "Bonus unlocked — good luck!"
                            : `${isJellyGame ? "Play" : "Spin"} when eligible to unlock a surprise reward`}
                      </span>
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={scrollToWallet}
                    aria-label="View my rewards wallet"
                    className={`jelly-pill inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-[11px] font-extrabold text-[#240B52] ${
                      walletPulse ? "jelly-wallet-badge-pop" : ""
                    }`}
                  >
                    <Wallet className="h-3.5 w-3.5 text-violet-600" />
                    <span>My Rewards</span>
                    {walletCount > 0 && (
                      <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 to-violet-600 px-1 text-[9.5px] font-black text-white">
                        {walletCount}
                      </span>
                    )}
                  </button>
                </div>

                <p className="text-[12.5px] leading-relaxed font-medium text-violet-950/75">
                  Share your name and mobile number to unlock{" "}
                  {isJellyGame ? "Jelly Pop Rush" : "Spin & Win"} and receive your
                  instant reward code on WhatsApp.
                </p>

                {/* Dashed Jelly Unlock Count Callout */}
                <div className="jelly-dashed-unlock flex items-center gap-3 rounded-[18px] px-4 py-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500 to-orange-400 text-white shadow-sm">
                    <Gift className="h-5 w-5" />
                  </span>
                  <p className="text-[12.5px] leading-snug font-bold text-[#240B52]">
                    <span className="text-pink-600">
                      {livePrizeSlices.length} live rewards
                    </span>{" "}
                    are configured across the {isJellyGame ? "game" : "wheel"} for
                    your next {isJellyGame ? "play" : "spin"}.
                  </p>
                </div>

                {/* Primary Eligibility CTA */}
                <button
                  type="button"
                  disabled={spinning || jellyActive || requesting}
                  onClick={openDetailsOrResult}
                  className="cielora-gradient-btn jelly-cta-pill jelly-btn-shimmer jelly-text-btn relative flex w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-full px-6 py-3.5 text-[14.5px] text-white shadow-xl disabled:opacity-70"
                >
                  {outcome ? (
                    <>
                      <Ticket className="h-4 w-4" />
                      <span>View My Reward</span>
                    </>
                  ) : jellyActive ? (
                    <>
                      <Zap className="h-4 w-4" />
                      <span>Pop the Jellies!</span>
                    </>
                  ) : spinning ? (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>Spinning Wheel...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>Share Details &amp; {isJellyGame ? "Play" : "Spin"}</span>
                    </>
                  )}
                </button>

                {/* Live Prize Preview Chips */}
                {livePrizeSlices.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-violet-700/80">
                      What You Can Win
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {livePrizeSlices.slice(0, 8).map((s) => (
                        <span
                          key={s.id}
                          className="inline-flex items-center gap-1.5 rounded-full border border-white bg-white/90 px-2.5 py-1 text-[10.5px] font-extrabold text-[#240B52] shadow-[0_6px_14px_-8px_rgba(109,40,217,0.22)]"
                        >
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: s.color }}
                          />
                          {s.label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Meta Badges */}
                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 border-t border-violet-100/80 pt-3 text-[11px] font-semibold text-violet-900/70">
                  <span className="inline-flex items-center gap-1">
                    <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                    Coupon on WhatsApp
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5 text-violet-600" />
                    {spinRuleBadge}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-pink-500" />
                    Valid {campaign.expiresDays} days
                  </span>
                </div>
              </section>

              {/* Hero Jelly Morphism Spin & Win Card (Knowwu .spinwin-customer-card upgraded) */}
              <section
                ref={heroCardRef}
                onPointerMove={handleHeroPointerMove}
                onPointerLeave={handleHeroPointerLeave}
                style={{ "--je-delay": "70ms" } as React.CSSProperties}
                className="jelly-card-enter jelly-spin-hero-card flex flex-col items-center px-5 py-6 text-center text-white sm:px-7 sm:py-8 lg:col-span-7"
              >
                {/* Pointer-tracking glossy sheen (CSS vars only) */}
                <div aria-hidden="true" className="jelly-hero-stage-sheen" />

                {/* Merchant Circular Emblem Flanked by Twinkling 4-Point Sparkles */}
                <div className="relative z-10 flex items-center justify-center">
                  <SparkleStar
                    className="absolute -top-2 -left-11 h-5 w-5 text-amber-200/90"
                    delay="0s"
                  />
                  <SparkleStar
                    className="absolute top-3 -right-11 h-4 w-4 text-white/90"
                    delay="1.3s"
                  />
                  <SparkleStar
                    className="absolute -bottom-1 -left-7 h-3 w-3 text-pink-100/90"
                    delay="0.7s"
                  />
                  <div className="jelly-brand-badge flex h-20 w-20 items-center justify-center rounded-full">
                    <div className="flex h-full w-full items-center justify-center rounded-full bg-gradient-to-br from-[#240B52] via-[#7C3AED] to-[#EC4899] text-white">
                      <span className="jelly-text-display text-2xl tracking-wide">
                        {brandInitials}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Headline & Subtitle */}
                <div className="relative z-10 mt-4 max-w-md space-y-1.5">
                  <h1 className="jelly-text-display text-[26px] leading-[1.12] text-white drop-shadow-[0_3px_10px_rgba(36,11,82,0.28)] sm:text-[32px]">
                    {campaign.headline}
                  </h1>
                  <p className="text-[13px] leading-relaxed font-medium text-white/90">
                    {campaign.subtitle}
                  </p>
                </div>

                {/* Wheel / Arcade Stage */}
                <div className="relative z-10 mt-6 flex w-full flex-col items-center px-3">
                  {isJellyGame ? (
                    <div className="w-full max-w-[360px] rounded-[30px] border-2 border-white/85 bg-white/90 p-3 text-slate-900 shadow-[0_20px_40px_-16px_rgba(36,11,82,0.4)]">
                      <JellyPopGame
                        active={jellyActive}
                        durationSec={jellyDuration}
                        goalScore={jellyGoal}
                        soundEnabled={soundOn}
                        buttonLabel={campaign.buttonLabel}
                        onRequestPlay={openDetailsOrResult}
                        onComplete={(res) => void handleJellyComplete(res)}
                      />
                    </div>
                  ) : (
                    <SpinWheelVisual
                      slices={campaign.slices}
                      rotationDeg={rotationDeg}
                      spinId={spinId}
                      durationMs={5800}
                      spinning={spinning || requesting}
                      soundEnabled={soundOn}
                      buttonLabel={outcome ? "WON!" : campaign.buttonLabel}
                      centerMode="brand"
                      brandName={campaign.businessName}
                      pointerPosition="left"
                      winningSliceIndex={winningSliceIndex}
                      onSpinClick={openDetailsOrResult}
                      onSpinComplete={handleSpinComplete}
                      size={312}
                    />
                  )}

                  {/* Dedicated White Gloss "SPIN THE WHEEL" Button (Knowwu signature CTA) */}
                  <button
                    type="button"
                    disabled={spinning || jellyActive || requesting}
                    onClick={openDetailsOrResult}
                    className="jelly-spin-white-cta jelly-btn-shimmer mt-7 inline-flex w-full max-w-[290px] cursor-pointer items-center justify-center gap-2 rounded-full px-7 py-3.5 text-[14.5px] uppercase disabled:cursor-default disabled:opacity-80"
                  >
                    {requesting ? (
                      <>
                        <Sparkles className="h-4 w-4 text-violet-600" />
                        <span>Unlocking...</span>
                      </>
                    ) : spinning ? (
                      <>
                        <Sparkles className="h-4 w-4 text-pink-500" />
                        <span>Spinning...</span>
                      </>
                    ) : jellyActive ? (
                      <>
                        <Zap className="h-4 w-4 text-amber-500" />
                        <span>Pop the Jellies!</span>
                      </>
                    ) : outcome ? (
                      <>
                        <Ticket className="h-4 w-4 text-emerald-600" />
                        <span>View Reward · {outcome.couponCode}</span>
                      </>
                    ) : (
                      <span>
                        {campaign.buttonLabel || "Spin the Wheel"}
                      </span>
                    )}
                  </button>

                  {/* Dynamic Bonus Status Caption */}
                  <p className="mt-3 text-[12.5px] font-bold text-white/95 drop-shadow-[0_1px_4px_rgba(36,11,82,0.28)]">
                    {outcome
                      ? outcome.isNoPrize
                        ? "Thanks for playing — see you next time!"
                        : `You won "${outcome.rewardLabel}"! Saved in My Rewards.`
                      : spinning
                        ? `Good luck${firstName ? `, ${firstName}` : ""} — watch the pointer!`
                        : jellyActive
                          ? `Pop fast${firstName ? `, ${firstName}` : ""} to hit ${jellyGoal} pts!`
                          : "Surprise Bonus Unlocked — Spin Away!"}
                  </p>
                </div>

                {/* Frosted Jelly Glass Terms & Conditions Card */}
                <div className="jelly-frosted-terms relative z-10 mt-6 w-full rounded-[22px] p-4 text-left">
                  <p className="text-[12.5px] font-extrabold tracking-wide text-white">
                    Terms &amp; Conditions:
                  </p>
                  <ul className="mt-2 space-y-1.5 text-[11.5px] leading-snug text-white/90">
                    {termsBullets.map((item, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span
                          aria-hidden="true"
                          className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-200"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            </main>

            {/* ROW 2: My Play & Earn Rewards Wallet + How to Claim Your Rewards */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:gap-6">
              {/* My Play & Earn Rewards Jelly Wallet */}
              <section
                ref={walletSectionRef}
                id="my-rewards-wallet"
                aria-label="My Play and Earn Rewards"
                style={{ "--je-delay": "140ms" } as React.CSSProperties}
                className="jelly-card-enter jelly-surface space-y-4 p-5 sm:p-6 lg:col-span-7"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-pink-600">
                      Your Rewards Wallet
                    </p>
                    <h2 className="jelly-text-display mt-0.5 text-[22px] leading-tight text-[#240B52]">
                      My Play &amp; Earn Rewards
                    </h2>
                    <p className="mt-0.5 text-[12px] font-medium text-violet-950/65">
                      All rewards won with {campaign.businessName} on this device
                    </p>
                  </div>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-100 to-pink-100 text-violet-700 ring-2 ring-white">
                    <Wallet className="h-5 w-5" />
                  </span>
                </div>

                {walletRewards.length === 0 ? (
                  <div className="jelly-card-violet flex flex-col items-center justify-center gap-2 rounded-[22px] border-2 border-dashed border-violet-200/90 px-5 py-8 text-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-pink-500 shadow-sm">
                      <Gift className="h-6 w-6" />
                    </span>
                    <p className="max-w-xs text-[12.5px] font-bold text-[#240B52]">
                      Your Spin &amp; Win rewards will appear here after you win.
                    </p>
                    <button
                      type="button"
                      onClick={openDetailsOrResult}
                      className="jelly-pill mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-[11px] font-extrabold text-[#240B52]"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-pink-500" />
                      <span>Try Your Luck Now</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {walletRewards.map((item, idx) => (
                      <div
                        key={`${item.id}-${item.couponCode}`}
                        style={{ "--jt-delay": `${Math.min(idx * 55, 220)}ms` } as React.CSSProperties}
                        className="jelly-ticket-reveal jelly-card-violet flex flex-col gap-3 rounded-[22px] p-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-white text-white shadow-sm"
                            style={{ backgroundColor: item.sliceColor || "#7C3AED" }}
                          >
                            {item.isNoPrize ? (
                              <Sparkles className="h-5 w-5" />
                            ) : (
                              <Ticket className="h-5 w-5" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[14px] font-extrabold text-[#240B52]">
                              {item.rewardLabel}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10.5px] font-semibold text-violet-900/70">
                              {!item.isNoPrize && (
                                <span className="font-mono font-black tracking-wider text-violet-800">
                                  {item.couponCode}
                                </span>
                              )}
                              <span>
                                · Valid till {formatExpiryDate(item.wonAt, item.expiresDays)}
                              </span>
                              {item.waStatus === "SENT" && (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[9.5px] font-bold text-emerald-800">
                                  Sent on WhatsApp
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {!item.isNoPrize && (
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void copyCode(item.couponCode, `wallet:${item.couponCode}`)
                              }
                              className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold text-[#240B52]"
                            >
                              {copiedKey === `wallet:${item.couponCode}` ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOutcome({
                                  entryId: item.id,
                                  rewardLabel: item.rewardLabel,
                                  rewardDescription: item.rewardDescription,
                                  couponCode: item.couponCode,
                                  isNoPrize: item.isNoPrize,
                                  expiresDays: item.expiresDays,
                                  waStatus: item.waStatus,
                                  sliceColor: item.sliceColor,
                                  wonAt: item.wonAt,
                                });
                                setShowResultModal(true);
                              }}
                              className="jelly-btn-violet cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-bold text-white"
                            >
                              View
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* How to Claim Your Rewards 3-Step Jelly Card */}
              <section
                aria-label="How to claim your rewards"
                style={{ "--je-delay": "210ms" } as React.CSSProperties}
                className="jelly-card-enter jelly-card-amber space-y-4 rounded-[30px] p-5 sm:p-6 lg:col-span-5"
              >
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-amber-700">
                    Quick Redemption Guide
                  </p>
                  <h2 className="jelly-text-display mt-0.5 text-[21px] leading-tight text-[#240B52]">
                    How to Claim Your Rewards?
                  </h2>
                  <p className="mt-1 text-[12px] leading-relaxed font-medium text-amber-950/75">
                    Simply share your mobile number with our staff during checkout and
                    unlock exclusive perks instantly.
                  </p>
                </div>

                <ol className="space-y-2.5">
                  <li className="flex items-center gap-3 rounded-2xl border border-white bg-white/85 px-3.5 py-3 shadow-xs">
                    <span className="jelly-step-orb flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black text-white">
                      1
                    </span>
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-extrabold text-[#240B52]">
                        Enter Your Details
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Add your name &amp; WhatsApp number to unlock the game.
                      </p>
                    </div>
                  </li>
                  <li className="flex items-center gap-3 rounded-2xl border border-white bg-white/85 px-3.5 py-3 shadow-xs">
                    <span className="jelly-step-orb flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black text-white">
                      2
                    </span>
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-extrabold text-[#240B52]">
                        {isJellyGame ? "Pop & Unlock Coupon" : "Spin & Win Coupon"}
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Your prize is saved instantly to your Rewards Wallet &amp; WhatsApp.
                      </p>
                    </div>
                  </li>
                  <li className="flex items-center gap-3 rounded-2xl border border-white bg-white/85 px-3.5 py-3 shadow-xs">
                    <span className="jelly-step-orb flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black text-white">
                      3
                    </span>
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-extrabold text-[#240B52]">
                        Show at Checkout
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Share your code or mobile number at billing to redeem.
                      </p>
                    </div>
                  </li>
                </ol>

                {campaign.ctaLabel && isSafeHttpUrl(campaign.ctaUrl) && (
                  <a
                    href={campaign.ctaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="jelly-pill-active inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-xs font-bold text-white"
                  >
                    <Store className="h-3.5 w-3.5" />
                    <span>{campaign.ctaLabel}</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </section>
            </div>
          </>
        )}

        <footer className="flex flex-col items-center gap-2 pt-2 pb-4 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-white bg-white/75 px-4 py-1.5 text-[11px] font-bold text-violet-900/70 shadow-xs">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 to-pink-500 text-[9px] font-black text-white">
              C
            </span>
            <span>Powered by Cielora AI · Instant Rewards</span>
          </div>
          <button
            type="button"
            onClick={() => void handleShareGame()}
            className="cursor-pointer text-[11px] font-bold text-violet-700/80 underline-offset-4 hover:text-pink-600 hover:underline"
          >
            Share this game with friends
          </button>
        </footer>
      </div>

      {/* POPUP 1: ENTER DETAILS TO UNLOCK SPIN & WIN */}
      {showDetailsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="spin-details-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A0B3E]/52 p-4 backdrop-blur-[5px]"
          onClick={() => !requesting && setShowDetailsModal(false)}
        >
          <form
            onSubmit={handleSubmitAndPlay}
            onClick={(e) => e.stopPropagation()}
            className="jelly-surface jelly-modal-sheet flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden text-xs"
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
                disabled={requesting}
                aria-label="Close details popup"
                onClick={() => setShowDetailsModal(false)}
                className="jelly-btn-icon absolute top-3.5 right-3.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-600 disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
              <span className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500 via-violet-600 to-orange-400 text-white shadow-md">
                <Gift className="h-6 w-6" />
              </span>
              <h2
                id="spin-details-title"
                className="jelly-text-display text-[21px] leading-tight text-[#240B52]"
              >
                {isJellyGame
                  ? "Enter your details to play"
                  : "Enter your details to unlock Spin & Win"}
              </h2>
              <p className="mt-1 text-[11.5px] font-medium text-violet-900/75">
                Your instant reward coupon will be saved to My Rewards &amp; sent on
                WhatsApp.
              </p>
            </div>

            <div className="space-y-3.5 overflow-y-auto px-5 py-4 sm:px-6">
              {error && (
                <div
                  role="alert"
                  className="jelly-card-rose flex items-start gap-2 rounded-2xl px-3.5 py-2.5 text-[11.5px] font-semibold text-rose-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label className="mb-1 block font-bold text-[#240B52]">
                  Mobile Number <span className="text-rose-500">*</span>
                </label>
                <div className="flex gap-2">
                  <select
                    aria-label="Country dial code"
                    value={dialCode}
                    onChange={(e) => setDialCode(e.target.value)}
                    className="jelly-input w-[112px] shrink-0 rounded-2xl px-2.5 py-2.5 text-base sm:text-xs"
                  >
                    {COUNTRY_DIAL_CODES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="98765 43210"
                    className="jelly-input min-w-0 flex-1 rounded-2xl px-3.5 py-2.5 text-base sm:text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-[#240B52]">
                  Customer Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your full name"
                  className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-base sm:text-sm"
                />
              </div>

              {fields.showEmail && (
                <div>
                  <label className="mb-1 flex items-center gap-1 font-bold text-slate-700">
                    <Mail className="h-3.5 w-3.5 text-sky-500" />
                    Email Address{" "}
                    <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="jelly-input w-full rounded-2xl px-3.5 py-2 text-base sm:text-xs"
                  />
                </div>
              )}

              {(fields.showBirthday || fields.showAnniversary) && (
                <div
                  className={`grid grid-cols-1 gap-3 ${
                    fields.showBirthday && fields.showAnniversary ? "sm:grid-cols-2" : ""
                  }`}
                >
                  {fields.showBirthday && (
                    <div>
                      <label className="mb-1 flex items-center gap-1 font-bold text-slate-700">
                        <Cake className="h-3.5 w-3.5 text-pink-500" />
                        Birthday{" "}
                        <span className="font-normal text-slate-400">(opt.)</span>
                      </label>
                      <input
                        type="date"
                        value={birthday}
                        onChange={(e) => setBirthday(e.target.value)}
                        className="jelly-input w-full rounded-2xl px-3 py-2 text-base sm:text-xs"
                      />
                    </div>
                  )}
                  {fields.showAnniversary && (
                    <div>
                      <label className="mb-1 flex items-center gap-1 font-bold text-slate-700">
                        <Heart className="h-3.5 w-3.5 text-rose-500" />
                        Anniversary{" "}
                        <span className="font-normal text-slate-400">(opt.)</span>
                      </label>
                      <input
                        type="date"
                        value={anniversary}
                        onChange={(e) => setAnniversary(e.target.value)}
                        className="jelly-input w-full rounded-2xl px-3 py-2 text-base sm:text-xs"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Dynamic Family Occasions Repeater (0/3, matching Knowwu preview) */}
              {fields.showFamilyDetails && (
                <div className="space-y-2.5 rounded-2xl border border-violet-200/80 bg-violet-50/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#240B52]">
                      <Users className="h-3.5 w-3.5 text-violet-600" />
                      <span>Family occasions</span>
                      <span className="font-normal text-slate-500">Optional</span>
                    </p>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-violet-700 ring-1 ring-violet-200/80">
                      {familyMembers.length}/3
                    </span>
                  </div>

                  {familyMembers.map((member, idx) => (
                    <div
                      key={idx}
                      className="space-y-2 rounded-xl border border-white bg-white/95 p-2.5 shadow-xs"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={member.name}
                          onChange={(e) =>
                            updateFamilyMember(idx, { name: e.target.value })
                          }
                          placeholder="Family member name"
                          className="min-w-0 flex-1 rounded-xl border border-violet-100 bg-violet-50/40 px-2.5 py-1.5 text-base sm:text-xs"
                        />
                        <button
                          type="button"
                          aria-label="Remove family member"
                          onClick={() => removeFamilyMember(idx)}
                          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          aria-label="Relation"
                          value={member.relation}
                          onChange={(e) =>
                            updateFamilyMember(idx, {
                              relation: e.target.value as SpinFamilyMember["relation"],
                            })
                          }
                          className="rounded-xl border border-violet-100 bg-violet-50/40 px-2 py-1.5 text-base sm:text-xs"
                        >
                          <option value="Spouse">Spouse</option>
                          <option value="Child">Child</option>
                          <option value="Parent">Parent</option>
                          <option value="Sibling">Sibling</option>
                          <option value="Other">Other</option>
                        </select>
                        <input
                          type="date"
                          aria-label="Occasion date"
                          value={member.occasionDate || ""}
                          onChange={(e) =>
                            updateFamilyMember(idx, { occasionDate: e.target.value })
                          }
                          className="rounded-xl border border-violet-100 bg-violet-50/40 px-2 py-1.5 text-base sm:text-xs"
                        />
                      </div>
                    </div>
                  ))}

                  {familyMembers.length < 3 && (
                    <button
                      type="button"
                      onClick={addFamilyMember}
                      className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-violet-300 bg-white/80 py-2 text-[11px] font-bold text-violet-700 hover:bg-white"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add another family member</span>
                    </button>
                  )}

                  <input
                    type="text"
                    maxLength={240}
                    value={familyNote}
                    onChange={(e) => setFamilyNote(e.target.value)}
                    placeholder="Occasion note (optional, e.g., favourite treat)"
                    className="w-full rounded-xl border border-violet-100 bg-white px-3 py-2 text-base sm:text-xs"
                  />
                </div>
              )}
            </div>

            <div className="space-y-2 border-t border-violet-100 bg-white/80 px-5 py-4 sm:px-6">
              <button
                type="submit"
                disabled={requesting}
                className="cielora-gradient-btn jelly-cta-pill jelly-text-btn flex w-full cursor-pointer items-center justify-center gap-2 rounded-full py-3.5 text-sm text-white shadow-lg disabled:opacity-65"
              >
                <Sparkles className="h-4 w-4" />
                <span>
                  {requesting
                    ? "Unlocking..."
                    : isJellyGame
                      ? "Share Details & Play"
                      : "Share Details & Spin"}
                </span>
              </button>
              <p className="text-center text-[10px] text-slate-500">
                {termsBullets[0]}
              </p>
            </div>
          </form>
        </div>
      )}

      {/* POPUP 2: CELEBRATION REWARD REVEAL MODAL */}
      {showResultModal && outcome && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="spin-reward-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A0B3E]/55 p-4 backdrop-blur-[5px]"
          onClick={() => setShowResultModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="jelly-surface jelly-reward-pop relative w-full max-w-md space-y-4 overflow-hidden p-6 text-center"
          >
            <button
              type="button"
              aria-label="Close reward popup"
              onClick={() => setShowResultModal(false)}
              className="jelly-btn-icon absolute top-3.5 right-3.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="relative mx-auto flex h-18 w-18 items-center justify-center">
              {!outcome.isNoPrize && (
                <span
                  aria-hidden="true"
                  className="jelly-win-halo absolute inset-0 rounded-full"
                  style={{
                    background:
                      "radial-gradient(circle, rgba(253,224,71,0.55) 0%, rgba(236,72,153,0.28) 55%, rgba(236,72,153,0) 75%)",
                  }}
                />
              )}
              <div className="relative flex h-16 w-16 items-center justify-center rounded-full border-4 border-white bg-gradient-to-br from-amber-300 via-pink-500 to-violet-600 text-white shadow-lg">
                {isJellyGame ? (
                  <Trophy className="h-8 w-8" />
                ) : (
                  <Gift className="h-8 w-8" />
                )}
              </div>
            </div>

            {isJellyGame && typeof outcome.gameScore === "number" && (
              <div className="inline-flex items-center gap-2 rounded-full bg-violet-100 px-3.5 py-1 text-[11px] font-extrabold text-violet-900">
                <span>Score: {outcome.gameScore} pts</span>
                {typeof outcome.gameMaxCombo === "number" && outcome.gameMaxCombo >= 2 && (
                  <span>· Max x{outcome.gameMaxCombo}</span>
                )}
                {outcome.gameScore >= jellyGoal && (
                  <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[9.5px] text-white">
                    Goal Hit!
                  </span>
                )}
              </div>
            )}

            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-widest text-pink-600">
                {outcome.isNoPrize
                  ? "Thanks for Playing!"
                  : "Congratulations! You Won"}
              </p>
              <h2
                id="spin-reward-title"
                className="jelly-text-display mt-1 text-[30px] leading-tight text-[#240B52]"
              >
                {outcome.rewardLabel}
              </h2>
              {outcome.rewardDescription && (
                <p className="mt-1 text-xs text-slate-600">
                  {outcome.rewardDescription}
                </p>
              )}
            </div>

            {!outcome.isNoPrize && (
              <div className="jelly-card-violet rounded-2xl border-2 border-dashed border-violet-300 p-4">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-violet-700">
                  Your Coupon Code · Valid {outcome.expiresDays} Days
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                  <span className="font-mono text-2xl font-black tracking-widest text-[#240B52]">
                    {outcome.couponCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyCode(outcome.couponCode, "modal")}
                    className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-[11px] font-bold"
                  >
                    {copiedKey === "modal" ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {!outcome.isNoPrize && (
              <div
                className={`flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs font-semibold ${
                  outcome.waStatus === "SENT"
                    ? "jelly-card-mint text-emerald-900"
                    : "jelly-card-amber text-amber-950"
                }`}
              >
                {outcome.waStatus === "SENT" ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>Coupon sent to {buildFullPhone()} on WhatsApp!</span>
                  </>
                ) : (
                  <>
                    <MessageCircle className="h-4 w-4 shrink-0 text-amber-700" />
                    <span>
                      Saved in My Rewards below — show your code at{" "}
                      {campaign.businessName}.
                    </span>
                  </>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {campaign.ctaLabel && isSafeHttpUrl(campaign.ctaUrl) && (
                <a
                  href={campaign.ctaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="cielora-gradient-btn jelly-cta-pill inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-bold text-white shadow-md"
                >
                  <span>{campaign.ctaLabel}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowResultModal(false);
                  window.setTimeout(scrollToWallet, 120);
                }}
                className="jelly-btn-violet inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-bold text-white"
              >
                <Wallet className="h-3.5 w-3.5" />
                <span>My Rewards</span>
              </button>
              <button
                type="button"
                onClick={() => setShowResultModal(false)}
                className="jelly-pill cursor-pointer rounded-full px-5 py-2.5 text-xs font-bold"
              >
                Done
              </button>
            </div>

            {termsBullets[0] && (
              <p className="text-[10px] text-slate-500">{termsBullets[0]}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
