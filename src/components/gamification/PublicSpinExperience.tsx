"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  Cake,
  Check,
  CheckCircle2,
  Copy,
  Gift,
  Heart,
  MessageCircle,
  Sparkles,
  Users,
} from "lucide-react";
import SpinWheelVisual, {
  ConfettiBurst,
  type WheelSliceVisual,
} from "@/components/gamification/SpinWheelVisual";

export interface PublicSpinCampaignData {
  slug: string;
  businessName: string;
  headline: string;
  subtitle: string;
  buttonLabel: string;
  expiresDays: number;
  cooldownHours: number;
  slices: Array<WheelSliceVisual & { description?: string }>;
}

interface SpinOutcome {
  rewardLabel: string;
  rewardDescription: string;
  couponCode: string;
  isNoPrize: boolean;
  expiresDays: number;
  waStatus: "SENT" | "FAILED" | "NOT_CONFIGURED";
}

function playSoftTick() {
  try {
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(860, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.16);
    setTimeout(() => void ctx.close().catch(() => undefined), 220);
  } catch {
    // Ignore audio errors
  }
}

export default function PublicSpinExperience({
  campaign,
}: {
  campaign: PublicSpinCampaignData;
}) {
  const [step, setStep] = useState<"form" | "wheel" | "result">("form");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [birthday, setBirthday] = useState("");
  const [anniversary, setAnniversary] = useState("");
  const [spouseName, setSpouseName] = useState("");
  const [kidsCount, setKidsCount] = useState("");
  const [familyNote, setFamilyNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [spinning, setSpinning] = useState(false);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [outcome, setOutcome] = useState<SpinOutcome | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleContinueToWheel = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError("Please enter your full name.");
      return;
    }
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15) {
      setError("Please enter a valid WhatsApp phone number with country code.");
      return;
    }
    setStep("wheel");
  };

  const handleSpin = async () => {
    if (spinning || outcome) return;
    setError(null);
    setSpinning(true);
    playSoftTick();

    try {
      const res = await fetch(`/api/spin/${encodeURIComponent(campaign.slug)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          birthday: birthday || null,
          anniversary: anniversary || null,
          spouseName: spouseName.trim() || null,
          kidsCount: kidsCount !== "" ? Math.max(0, Number(kidsCount)) : null,
          familyNote: familyNote.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSpinning(false);
        setError(data.error || "Could not complete spin. Please check your details.");
        return;
      }

      const sliceCount = Math.max(2, campaign.slices.length);
      const sliceAngle = 360 / sliceCount;
      const targetCenterDeg = data.sliceIndex * sliceAngle + sliceAngle / 2;
      // Rotate so target slice center lands directly under top pointer (0 deg)
      const jitter = (Math.random() - 0.5) * Math.min(14, sliceAngle * 0.35);
      const finalRotation = 360 * 6 + (360 - targetCenterDeg) + jitter;

      setRotationDeg(finalRotation);

      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const waitMs = reduced ? 120 : 4750;

      window.setTimeout(() => {
        setSpinning(false);
        setOutcome({
          rewardLabel: data.rewardLabel,
          rewardDescription: data.rewardDescription || "",
          couponCode: data.couponCode,
          isNoPrize: Boolean(data.isNoPrize),
          expiresDays: data.expiresDays || campaign.expiresDays,
          waStatus: data.waStatus || "NOT_CONFIGURED",
        });
        setStep("result");
        if (!data.isNoPrize) {
          setShowConfetti(true);
          playSoftTick();
          window.setTimeout(() => setShowConfetti(false), 2600);
        }
      }, waitMs);
    } catch {
      setSpinning(false);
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

  return (
    <div className="relative min-h-screen overflow-hidden px-4 py-8 sm:py-12 flex items-center justify-center bg-gradient-to-br from-[#F3E8FF] via-[#FCE7F3] to-[#ECFDF5]">
      <ConfettiBurst active={showConfetti} />

      <div className="jelly-studio-canvas w-full max-w-lg space-y-5">
        {/* Header Badge */}
        <div className="text-center space-y-2">
          <span className="jelly-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[11px] font-bold text-violet-800">
            <Gift className="h-3.5 w-3.5 text-pink-500" />
            <span>{campaign.businessName}</span>
          </span>
          <h1 className="jelly-text-display text-[28px] leading-tight text-[#240B52] sm:text-[32px]">
            {campaign.headline}
          </h1>
          <p className="mx-auto max-w-sm text-xs leading-relaxed text-violet-900/75">
            {campaign.subtitle}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="jelly-card-rose flex items-start gap-2 rounded-2xl px-4 py-3 text-xs font-semibold text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {/* STEP 1: Customer Registration Form */}
        {step === "form" && (
          <form onSubmit={handleContinueToWheel} className="jelly-surface space-y-4 p-5 sm:p-6 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-bold text-[#240B52]">
                  Full Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full rounded-2xl border border-violet-200 bg-white px-3.5 py-2.5 text-sm focus:border-violet-500 focus:outline-none"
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
                  className="w-full rounded-2xl border border-violet-200 bg-white px-3.5 py-2.5 text-sm focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 flex items-center gap-1 font-bold text-slate-700">
                  <Cake className="h-3.5 w-3.5 text-pink-500" />
                  Birthday (optional)
                </label>
                <input
                  type="date"
                  value={birthday}
                  onChange={(e) => setBirthday(e.target.value)}
                  className="w-full rounded-2xl border border-violet-100 bg-white/90 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 flex items-center gap-1 font-bold text-slate-700">
                  <Heart className="h-3.5 w-3.5 text-rose-500" />
                  Anniversary (optional)
                </label>
                <input
                  type="date"
                  value={anniversary}
                  onChange={(e) => setAnniversary(e.target.value)}
                  className="w-full rounded-2xl border border-violet-100 bg-white/90 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-violet-100 bg-violet-50/50 p-3.5 space-y-2.5">
              <p className="flex items-center gap-1.5 font-extrabold text-[#240B52]">
                <Users className="h-3.5 w-3.5 text-violet-600" />
                Family Details (optional — for special family offers!)
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <input
                  type="text"
                  value={spouseName}
                  onChange={(e) => setSpouseName(e.target.value)}
                  placeholder="Spouse name"
                  className="sm:col-span-2 rounded-xl border border-violet-100 bg-white px-3 py-2"
                />
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={kidsCount}
                  onChange={(e) => setKidsCount(e.target.value)}
                  placeholder="Kids"
                  className="rounded-xl border border-violet-100 bg-white px-3 py-2"
                />
              </div>
              <input
                type="text"
                maxLength={240}
                value={familyNote}
                onChange={(e) => setFamilyNote(e.target.value)}
                placeholder="Any note (e.g. family size, favourite item)"
                className="w-full rounded-xl border border-violet-100 bg-white px-3 py-2"
              />
            </div>

            <button
              type="submit"
              className="cielora-gradient-btn jelly-cta-pill jelly-text-btn flex w-full cursor-pointer items-center justify-center gap-2 rounded-full py-3.5 text-sm text-white shadow-lg"
            >
              <Sparkles className="h-4 w-4" />
              <span>Unlock &amp; Spin the Wheel</span>
            </button>
          </form>
        )}

        {/* STEP 2: Interactive Spin Wheel */}
        {step === "wheel" && (
          <div className="jelly-surface space-y-5 p-6 text-center">
            <p className="text-xs font-bold text-violet-800">
              Hi <span className="text-pink-600">{name.split(/\s+/)[0]}</span>! Tap{" "}
              <strong>{campaign.buttonLabel}</strong> to reveal your reward.
            </p>
            <SpinWheelVisual
              slices={campaign.slices}
              rotationDeg={rotationDeg}
              spinning={spinning}
              buttonLabel={campaign.buttonLabel}
              onSpinClick={() => void handleSpin()}
              size={310}
            />
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                disabled={spinning}
                onClick={() => void handleSpin()}
                className="cielora-gradient-btn jelly-cta-pill jelly-text-btn cursor-pointer rounded-full px-8 py-3 text-sm text-white shadow-lg disabled:opacity-60"
              >
                {spinning ? "Spinning..." : campaign.buttonLabel}
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Reward Reveal Card */}
        {step === "result" && outcome && (
          <div className="jelly-surface jelly-reward-pop space-y-4 p-6 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 via-pink-500 to-violet-600 text-white shadow-lg">
              <Gift className="h-8 w-8" />
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-pink-600">
                {outcome.isNoPrize ? "Thanks for Playing!" : "Congratulations! You Won"}
              </p>
              <h2 className="jelly-text-display mt-1 text-[30px] text-[#240B52]">
                {outcome.rewardLabel}
              </h2>
              {outcome.rewardDescription && (
                <p className="mt-1 text-xs text-slate-600">{outcome.rewardDescription}</p>
              )}
            </div>

            {!outcome.isNoPrize && (
              <div className="jelly-card-violet rounded-2xl p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-violet-700">
                  Your Coupon Code (valid {outcome.expiresDays} days)
                </p>
                <div className="mt-2 flex items-center justify-center gap-2">
                  <span className="font-mono text-2xl font-black tracking-widest text-[#240B52]">
                    {outcome.couponCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyCoupon()}
                    className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold"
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
                className={`rounded-2xl px-4 py-3 text-xs font-semibold flex items-center justify-center gap-2 ${
                  outcome.waStatus === "SENT"
                    ? "jelly-card-mint text-emerald-900"
                    : "jelly-card-amber text-amber-950"
                }`}
              >
                {outcome.waStatus === "SENT" ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>Reward coupon sent to {phone} on WhatsApp!</span>
                  </>
                ) : (
                  <>
                    <MessageCircle className="h-4 w-4 shrink-0 text-amber-700" />
                    <span>Save or screenshot your coupon above to redeem it at {campaign.businessName}.</span>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        <p className="text-center text-[10.5px] font-medium text-violet-900/50">
          Powered by Cielora AI · Instant Rewards
        </p>
      </div>
    </div>
  );
}
