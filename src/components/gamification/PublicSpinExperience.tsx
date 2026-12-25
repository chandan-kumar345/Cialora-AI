"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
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
  ShieldCheck,
  Sparkles,
  Ticket,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import JellyPopGame from "@/components/gamification/JellyPopGame";
import SpinWheelVisual, {
  ConfettiBurst,
  type WheelSliceVisual,
} from "@/components/gamification/SpinWheelVisual";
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
  rewardLabel: string;
  rewardDescription: string;
  couponCode: string;
  isNoPrize: boolean;
  expiresDays: number;
  waStatus: "SENT" | "FAILED" | "NOT_CONFIGURED";
  gameScore?: number | null;
  gameMaxCombo?: number | null;
}

function isSafeHttpUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
}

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
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [birthday, setBirthday] = useState("");
  const [anniversary, setAnniversary] = useState("");
  const [spouseName, setSpouseName] = useState("");
  const [kidsCount, setKidsCount] = useState("");
  const [familyNote, setFamilyNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [stageError, setStageError] = useState<string | null>(null);

  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [showResultModal, setShowResultModal] = useState(false);

  const [soundOn, setSoundOn] = useState(campaign.soundEnabled !== false);
  const soundOnRef = useRef(soundOn);
  soundOnRef.current = soundOn;

  const [requesting, setRequesting] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [jellyActive, setJellyActive] = useState(false);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [spinId, setSpinId] = useState(0);
  const [outcome, setOutcome] = useState<SpinOutcome | null>(null);
  const pendingOutcomeRef = useRef<SpinOutcome | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const [copied, setCopied] = useState(false);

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

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    if (next) {
      spinAudio.unlock();
      if (isJellyGame) spinAudio.playJellyPop(2);
      else spinAudio.playPegTick(0.2);
    }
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

  const revealOutcome = useCallback((finalOutcome: SpinOutcome) => {
    setOutcome(finalOutcome);
    setShowResultModal(true);
    if (finalOutcome.isNoPrize) {
      if (soundOnRef.current) spinAudio.playNoPrizeTone();
    } else {
      if (soundOnRef.current) spinAudio.playWinFanfare();
      setShowConfetti(true);
      window.setTimeout(() => setShowConfetti(false), 2800);
    }
  }, []);

  const handleSpinComplete = useCallback(() => {
    const finalOutcome = pendingOutcomeRef.current;
    if (!finalOutcome) {
      setSpinning(false);
      return;
    }
    pendingOutcomeRef.current = null;
    setSpinning(false);
    revealOutcome(finalOutcome);
  }, [revealOutcome]);

  const submitRewardRequest = useCallback(
    async (extra?: { gameScore?: number; gameMaxCombo?: number }) => {
      const res = await fetch(`/api/spin/${encodeURIComponent(campaign.slug)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          email: fields.showEmail ? email.trim() || null : null,
          birthday: fields.showBirthday ? birthday || null : null,
          anniversary: fields.showAnniversary ? anniversary || null : null,
          spouseName: fields.showFamilyDetails ? spouseName.trim() || null : null,
          kidsCount:
            fields.showFamilyDetails && kidsCount !== ""
              ? Math.max(0, Number(kidsCount))
              : null,
          familyNote: fields.showFamilyDetails ? familyNote.trim() || null : null,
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
      email,
      birthday,
      anniversary,
      spouseName,
      kidsCount,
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
        revealOutcome({
          rewardLabel: data.rewardLabel,
          rewardDescription: data.rewardDescription || "",
          couponCode: data.couponCode,
          isNoPrize: Boolean(data.isNoPrize),
          expiresDays: data.expiresDays || campaign.expiresDays,
          waStatus: data.waStatus || "NOT_CONFIGURED",
          gameScore: result.score,
          gameMaxCombo: result.maxCombo,
        });
      } catch {
        setRequesting(false);
        setStageError("Network error while unlocking your reward. Please try again.");
      }
    },
    [submitRewardRequest, revealOutcome, campaign.expiresDays]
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
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15) {
      setError("Please enter a valid WhatsApp phone number with country code.");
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

    // For Jelly Pop Rush: close popup immediately and launch the arcade round!
    if (isJellyGame) {
      setShowDetailsModal(false);
      if (soundOnRef.current) spinAudio.playSpinStart();
      setJellyActive(true);
      return;
    }

    // For Spin Wheel: fetch server-authoritative slice first, then close & launch wheel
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
      const jitter = (Math.random() - 0.5) * Math.min(12, sliceAngle * 0.3);
      const finalRotation = 360 * 6 + (360 - targetCenterDeg) + jitter;

      pendingOutcomeRef.current = {
        rewardLabel: data.rewardLabel,
        rewardDescription: data.rewardDescription || "",
        couponCode: data.couponCode,
        isNoPrize: Boolean(data.isNoPrize),
        expiresDays: data.expiresDays || campaign.expiresDays,
        waStatus: data.waStatus || "NOT_CONFIGURED",
      };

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

  const copyCoupon = async () => {
    if (!outcome?.couponCode) return;
    try {
      await navigator.clipboard.writeText(outcome.couponCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const spinRuleBadge = campaign.oneTimePerPhone
    ? isJellyGame
      ? "1 play per customer"
      : "1 spin per customer"
    : campaign.cooldownHours > 0
      ? `1 play / ${campaign.cooldownHours}h`
      : "Free instant play";

  const prizeChips = campaign.slices.filter((s) => !s.isNoPrize).slice(0, 6);

  return (
    <div
      className="relative flex min-h-screen flex-col items-center justify-center overflow-x-clip px-4 py-6 sm:px-6 sm:py-10"
      style={{
        background:
          "radial-gradient(ellipse 68% 45% at 10% 8%, rgba(244,114,182,0.28) 0%, transparent 65%), radial-gradient(ellipse 60% 50% at 92% 10%, rgba(167,139,250,0.34) 0%, transparent 68%), radial-gradient(ellipse 60% 45% at 80% 94%, rgba(110,231,183,0.3) 0%, transparent 68%), linear-gradient(155deg, #FAF5FF 0%, #FDF2F8 46%, #ECFDF5 100%)",
      }}
    >
      {/* Static decorative glossy candy orbs */}
      <div
        aria-hidden="true"
        className="animate-jelly-float pointer-events-none absolute top-14 left-[6%] hidden h-16 w-16 rounded-full border-2 border-white/80 opacity-80 lg:block"
        style={{
          background:
            "radial-gradient(circle at 30% 28%, #FFFFFF 0%, #F9A8D4 45%, #EC4899 100%)",
          boxShadow: "0 18px 34px -10px rgba(236,72,153,0.38)",
        }}
      />
      <div
        aria-hidden="true"
        className="animate-jelly-float pointer-events-none absolute right-[7%] bottom-14 hidden h-20 w-20 rounded-full border-2 border-white/80 opacity-80 lg:block"
        style={{
          animationDelay: "1.4s",
          background:
            "radial-gradient(circle at 30% 28%, #FFFFFF 0%, #DDD6FE 42%, #7C3AED 100%)",
          boxShadow: "0 18px 34px -10px rgba(124,58,237,0.36)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[54%] left-[3%] hidden h-10 w-10 rounded-full border-2 border-white/85 opacity-75 xl:block"
        style={{
          background:
            "radial-gradient(circle at 30% 28%, #FFFFFF 0%, #FDE68A 48%, #F59E0B 100%)",
        }}
      />

      <ConfettiBurst active={showConfetti} />

      <div className="relative z-10 w-full max-w-5xl space-y-5">
        {/* Minimal Floating Top Bar */}
        <header className="flex items-center justify-between gap-3">
          <div className="jelly-pill inline-flex min-w-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-extrabold text-[#240B52]">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 to-violet-600 text-white">
              <Gift className="h-3.5 w-3.5" />
            </span>
            <span className="truncate">{campaign.businessName}</span>
          </div>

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
            <span>{soundOn ? "Sound On" : "Muted"}</span>
          </button>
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
              className="shrink-0 cursor-pointer rounded-full p-0.5 text-rose-600 hover:bg-rose-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Main Showcase Stage */}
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
          <main className="jelly-studio-canvas grid grid-cols-1 items-center gap-6 p-5 sm:p-8 lg:grid-cols-12 lg:gap-8">
            {/* Right on Desktop, Top on Mobile: Game Stage */}
            <div className="order-1 flex flex-col items-center lg:order-2 lg:col-span-6">
              <div
                className="relative flex w-full max-w-[400px] flex-col items-center rounded-[38px] border-2 border-white/95 px-4 py-6 sm:p-7"
                style={{
                  background:
                    "radial-gradient(ellipse 80% 42% at 22% 0%, rgba(255,255,255,0.98) 0%, rgba(255,255,255,0) 70%), linear-gradient(155deg, rgba(255,255,255,0.88) 0%, rgba(250,245,255,0.82) 55%, rgba(253,242,248,0.86) 100%)",
                  boxShadow:
                    "inset 0 3px 0 rgba(255,255,255,1), 0 26px 54px -22px rgba(109,40,217,0.34)",
                }}
              >
                {isJellyGame ? (
                  <JellyPopGame
                    active={jellyActive}
                    durationSec={jellyDuration}
                    goalScore={jellyGoal}
                    soundEnabled={soundOn}
                    buttonLabel={campaign.buttonLabel}
                    onRequestPlay={openDetailsOrResult}
                    onComplete={(res) => void handleJellyComplete(res)}
                  />
                ) : (
                  <SpinWheelVisual
                    slices={campaign.slices}
                    rotationDeg={rotationDeg}
                    spinId={spinId}
                    durationMs={4600}
                    spinning={spinning || requesting}
                    soundEnabled={soundOn}
                    buttonLabel={outcome ? "WON!" : campaign.buttonLabel}
                    onSpinClick={openDetailsOrResult}
                    onSpinComplete={handleSpinComplete}
                    size={330}
                  />
                )}

                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {requesting ? (
                    <span className="jelly-pill-active inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[11.5px] font-bold">
                      <Sparkles className="h-3.5 w-3.5" />
                      Unlocking your reward...
                    </span>
                  ) : spinning || jellyActive ? (
                    <span className="jelly-pill-active inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[11.5px] font-bold">
                      <Sparkles className="h-3.5 w-3.5" />
                      {jellyActive
                        ? `Pop fast, ${name.trim().split(/\s+/)[0] || "player"}!`
                        : `Good luck, ${name.trim().split(/\s+/)[0] || "friend"}!`}
                    </span>
                  ) : outcome ? (
                    <button
                      type="button"
                      onClick={() => setShowResultModal(true)}
                      className="jelly-pill-mint inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2 text-xs font-bold"
                    >
                      <Ticket className="h-3.5 w-3.5" />
                      View Coupon: {outcome.couponCode}
                    </button>
                  ) : (
                    <span className="rounded-full bg-white/90 px-3.5 py-1.5 text-[11px] font-bold text-violet-800 ring-1 ring-violet-200/80">
                      Tap <strong>{campaign.buttonLabel}</strong> to enter details &amp;{" "}
                      {isJellyGame ? "play!" : "spin!"}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Left on Desktop: Hero Copy, Prize Chips & Main CTA */}
            <div className="order-2 space-y-5 text-center lg:order-1 lg:col-span-6 lg:text-left">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3.5 py-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-pink-600 shadow-xs ring-1 ring-pink-200/80">
                <Zap className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                <span>
                  {isJellyGame ? "Jelly Pop Rush · Arcade Rewards" : "Instant WhatsApp Rewards"}
                </span>
              </div>

              <div className="space-y-2.5">
                <h1 className="jelly-text-display text-[32px] leading-[1.08] text-[#240B52] sm:text-[42px]">
                  {campaign.headline}
                </h1>
                <p className="mx-auto max-w-md text-[13.5px] leading-relaxed font-medium text-violet-950/75 lg:mx-0">
                  {campaign.subtitle}
                </p>
              </div>

              {prizeChips.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-violet-700/80">
                    What You Can Win
                  </p>
                  <div className="flex flex-wrap justify-center gap-2 lg:justify-start">
                    {prizeChips.map((s) => (
                      <span
                        key={s.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-white bg-white/90 px-3 py-1.5 text-[11px] font-extrabold text-[#240B52] shadow-[0_6px_14px_-8px_rgba(109,40,217,0.22)]"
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

              <div className="flex flex-col items-center gap-2.5 pt-1 sm:flex-row sm:justify-center lg:justify-start">
                <button
                  type="button"
                  disabled={spinning || jellyActive || requesting}
                  onClick={openDetailsOrResult}
                  className="cielora-gradient-btn jelly-cta-pill jelly-text-btn inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full px-8 py-4 text-[15px] text-white shadow-xl disabled:opacity-70 sm:w-auto"
                >
                  {outcome ? (
                    <>
                      <Ticket className="h-5 w-5" />
                      <span>View My Reward</span>
                    </>
                  ) : jellyActive ? (
                    <>
                      <Sparkles className="h-5 w-5" />
                      <span>Pop the Jellies!</span>
                    </>
                  ) : spinning ? (
                    <>
                      <Sparkles className="h-5 w-5" />
                      <span>Spinning Wheel...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-5 w-5" />
                      <span>{campaign.buttonLabel} &amp; Win</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 pt-1 text-[11px] font-semibold text-violet-900/70 lg:justify-start">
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

              {campaign.termsText && (
                <p className="text-[10.5px] leading-relaxed text-violet-900/55">
                  {campaign.termsText}
                </p>
              )}
            </div>
          </main>
        )}

        <footer className="text-center text-[10.5px] font-semibold text-violet-900/45">
          Powered by Cielora AI · Instant Rewards
        </footer>
      </div>

      {/* POPUP 1: ENTER DETAILS TO PLAY */}
      {showDetailsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="spin-details-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A0B3E]/50 p-4 backdrop-blur-[4px]"
          onClick={() => !requesting && setShowDetailsModal(false)}
        >
          <form
            onSubmit={handleSubmitAndPlay}
            onClick={(e) => e.stopPropagation()}
            className="jelly-surface jelly-reward-pop flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden text-xs"
          >
            <div
              className="relative px-6 pt-5 pb-4 text-center"
              style={{
                background:
                  "linear-gradient(145deg, rgba(243,232,255,0.9) 0%, rgba(252,231,243,0.9) 100%)",
              }}
            >
              <button
                type="button"
                disabled={requesting}
                aria-label="Close details popup"
                onClick={() => setShowDetailsModal(false)}
                className="absolute top-3.5 right-3.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/90 text-slate-600 shadow-xs hover:bg-white disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
              <span className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500 via-violet-600 to-amber-400 text-white shadow-md">
                <Gift className="h-6 w-6" />
              </span>
              <h2
                id="spin-details-title"
                className="jelly-text-display text-[22px] leading-tight text-[#240B52]"
              >
                {isJellyGame ? "Enter Details to Play" : "Enter Details to Spin"}
              </h2>
              <p className="mt-1 text-[11.5px] font-medium text-violet-900/75">
                Fill your name &amp; WhatsApp number to{" "}
                {isJellyGame
                  ? `pop jellies for ${jellyDuration}s and win your reward!`
                  : "unlock the wheel and receive your reward!"}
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
                  Full Name <span className="text-rose-500">*</span>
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

              <div>
                <label className="mb-1 block font-bold text-[#240B52]">
                  WhatsApp Number <span className="text-rose-500">*</span>
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-base sm:text-sm"
                />
              </div>

              {fields.showEmail && (
                <div>
                  <label className="mb-1 flex items-center gap-1 font-bold text-slate-700">
                    <Mail className="h-3.5 w-3.5 text-sky-500" />
                    Email Address <span className="font-normal text-slate-400">(optional)</span>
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
                        Birthday <span className="font-normal text-slate-400">(opt.)</span>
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
                        Anniversary <span className="font-normal text-slate-400">(opt.)</span>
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

              {fields.showFamilyDetails && (
                <div className="space-y-2 rounded-2xl border border-violet-200/70 bg-violet-50/55 p-3">
                  <p className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#240B52]">
                    <Users className="h-3.5 w-3.5 text-violet-600" />
                    Family Details
                    <span className="font-normal text-slate-500">(optional)</span>
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={spouseName}
                      onChange={(e) => setSpouseName(e.target.value)}
                      placeholder="Spouse name"
                      className="col-span-2 rounded-xl border border-violet-100 bg-white px-3 py-2 text-base sm:text-xs"
                    />
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={kidsCount}
                      onChange={(e) => setKidsCount(e.target.value)}
                      placeholder="Kids"
                      className="rounded-xl border border-violet-100 bg-white px-2.5 py-2 text-base sm:text-xs"
                    />
                  </div>
                  <input
                    type="text"
                    maxLength={240}
                    value={familyNote}
                    onChange={(e) => setFamilyNote(e.target.value)}
                    placeholder="Family note (e.g., family size, favourite offer)"
                    className="w-full rounded-xl border border-violet-100 bg-white px-3 py-2 text-base sm:text-xs"
                  />
                </div>
              )}
            </div>

            <div className="space-y-2 border-t border-violet-100 bg-white/75 px-5 py-4 sm:px-6">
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
                      ? "Start Jelly Pop Rush!"
                      : "Unlock & Spin Now!"}
                </span>
              </button>
              {campaign.termsText && (
                <p className="text-center text-[10px] text-slate-500">
                  {campaign.termsText}
                </p>
              )}
            </div>
          </form>
        </div>
      )}

      {/* POPUP 2: REWARD REVEAL MODAL */}
      {showResultModal && outcome && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="spin-reward-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A0B3E]/50 p-4 backdrop-blur-[4px]"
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
              className="absolute top-3.5 right-3.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/90 text-slate-600 shadow-xs hover:bg-white"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 via-pink-500 to-violet-600 text-white shadow-lg">
              {isJellyGame ? <Trophy className="h-8 w-8" /> : <Gift className="h-8 w-8" />}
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
                {outcome.isNoPrize ? "Thanks for Playing!" : "Congratulations! You Won"}
              </p>
              <h2
                id="spin-reward-title"
                className="jelly-text-display mt-1 text-[32px] leading-tight text-[#240B52]"
              >
                {outcome.rewardLabel}
              </h2>
              {outcome.rewardDescription && (
                <p className="mt-1 text-xs text-slate-600">{outcome.rewardDescription}</p>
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
                    onClick={() => void copyCoupon()}
                    className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-[11px] font-bold"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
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
                    <span>Coupon sent to {phone} on WhatsApp!</span>
                  </>
                ) : (
                  <>
                    <MessageCircle className="h-4 w-4 shrink-0 text-amber-700" />
                    <span>
                      Save or screenshot your coupon above to redeem at{" "}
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
                onClick={() => setShowResultModal(false)}
                className="jelly-pill cursor-pointer rounded-full px-5 py-2.5 text-xs font-bold"
              >
                Done
              </button>
            </div>

            {campaign.termsText && (
              <p className="text-[10px] text-slate-500">{campaign.termsText}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
