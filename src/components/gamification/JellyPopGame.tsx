"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Flame, Sparkles, Star, Timer, Trophy } from "lucide-react";
import { spinAudio } from "@/lib/spin-audio";

interface JellyFlavor {
  id: string;
  base: string;
  hi: string;
  glow: string;
  ring: string;
}

const JELLY_FLAVORS: JellyFlavor[] = [
  { id: "berry", base: "#EC4899", hi: "#FBCFE8", glow: "rgba(236,72,153,0.42)", ring: "#F9A8D4" },
  { id: "grape", base: "#7C3AED", hi: "#DDD6FE", glow: "rgba(124,58,237,0.42)", ring: "#C4B5FD" },
  { id: "mint", base: "#10B981", hi: "#A7F3D0", glow: "rgba(16,185,129,0.4)", ring: "#6EE7B7" },
  { id: "sky", base: "#0EA5E9", hi: "#BAE6FD", glow: "rgba(14,165,233,0.4)", ring: "#7DD3FC" },
  { id: "mango", base: "#F59E0B", hi: "#FDE68A", glow: "rgba(245,158,11,0.42)", ring: "#FCD34D" },
];

const GOLDEN_FLAVOR: JellyFlavor = {
  id: "gold",
  base: "#F59E0B",
  hi: "#FEF9C3",
  glow: "rgba(250,204,21,0.58)",
  ring: "#FEF08A",
};

interface JellySlot {
  slot: number;
  uid: number;
  flavor: JellyFlavor;
  isGolden: boolean;
  active: boolean;
  bobDur: string;
  bobDelay: string;
}

interface BurstEffect {
  id: number;
  slot: number;
  color: string;
  label: string;
  isGolden: boolean;
}

const SLOT_COUNT = 9; // Crisp 3x3 arcade grid — zero overlap on any mobile screen
const BURST_ANGLES = [0, 60, 120, 180, 240, 300];

function makeSlot(slot: number, uid: number, active = true): JellySlot {
  const isGolden = Math.random() < 0.16;
  const flavor = isGolden
    ? GOLDEN_FLAVOR
    : JELLY_FLAVORS[Math.floor(Math.random() * JELLY_FLAVORS.length)];
  const dur = (2.1 + (slot % 4) * 0.35).toFixed(2);
  const delay = `${(slot * 140) % 700}ms`;
  return { slot, uid, flavor, isGolden, active, bobDur: `${dur}s`, bobDelay: delay };
}

function buildInitialSlots(activeCount = 5): JellySlot[] {
  const activeIndices = new Set<number>();
  if (activeCount >= SLOT_COUNT) {
    for (let i = 0; i < SLOT_COUNT; i++) activeIndices.add(i);
  } else {
    while (activeIndices.size < activeCount) {
      activeIndices.add(Math.floor(Math.random() * SLOT_COUNT));
    }
  }
  return Array.from({ length: SLOT_COUNT }, (_, idx) =>
    makeSlot(idx, idx + 1, activeIndices.has(idx))
  );
}

export default function JellyPopGame({
  active,
  durationSec = 15,
  goalScore = 12,
  soundEnabled = true,
  buttonLabel = "PLAY NOW",
  compact = false,
  onRequestPlay,
  onComplete,
}: {
  active: boolean;
  durationSec?: number;
  goalScore?: number;
  soundEnabled?: boolean;
  buttonLabel?: string;
  compact?: boolean;
  onRequestPlay?: () => void;
  onComplete?: (result: { score: number; maxCombo: number; hitGoal: boolean }) => void;
}) {
  const safeDuration = Math.max(8, Math.min(45, durationSec));
  const safeGoal = Math.max(3, Math.min(100, goalScore));

  const [slots, setSlots] = useState<JellySlot[]>(() => [
    makeSlot(0, 1, true),
    makeSlot(1, 2, false),
    makeSlot(2, 3, true),
    makeSlot(3, 4, true),
    makeSlot(4, 5, true),
    makeSlot(5, 6, false),
    makeSlot(6, 7, false),
    makeSlot(7, 8, true),
    makeSlot(8, 9, true),
  ]);
  const [bursts, setBursts] = useState<BurstEffect[]>([]);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [timeLeft, setTimeLeft] = useState(safeDuration);

  const uidRef = useRef(20);
  const scoreRef = useRef(0);
  const maxComboRef = useRef(0);
  const comboRef = useRef(0);
  const lastPopAtRef = useRef(0);
  const soundRef = useRef(soundEnabled);
  const finishedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  const timersRef = useRef<number[]>([]);

  soundRef.current = soundEnabled;
  onCompleteRef.current = onComplete;

  const clearScheduledTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }, []);

  // Reset & run arcade round whenever `active` flips true
  useEffect(() => {
    clearScheduledTimers();
    if (!active) {
      setTimeLeft(safeDuration);
      setScore(0);
      setCombo(0);
      finishedRef.current = false;
      return;
    }

    finishedRef.current = false;
    scoreRef.current = 0;
    comboRef.current = 0;
    maxComboRef.current = 0;
    lastPopAtRef.current = 0;
    setScore(0);
    setCombo(0);
    setTimeLeft(safeDuration);
    setBursts([]);
    setSlots(buildInitialSlots(6));

    const startedAt = Date.now();
    let lastShownSec = safeDuration;

    const interval = window.setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
      const remaining = Math.max(0, safeDuration - elapsedSec);
      if (remaining !== lastShownSec) {
        lastShownSec = remaining;
        setTimeLeft(remaining);
        if (soundRef.current && remaining <= 3 && remaining > 0) {
          spinAudio.playCountdownTick(false);
        }
      }
      if (remaining <= 0 && !finishedRef.current) {
        finishedRef.current = true;
        window.clearInterval(interval);
        if (soundRef.current) spinAudio.playCountdownTick(true);
        const finalScore = scoreRef.current;
        onCompleteRef.current?.({
          score: finalScore,
          maxCombo: maxComboRef.current,
          hitGoal: finalScore >= safeGoal,
        });
      }
    }, 120);

    // Periodically keep at least 5 juicy jellies alive & refresh idle slots for arcade pace
    const spawner = window.setInterval(() => {
      setSlots((prev) => {
        const activeCount = prev.filter((s) => s.active).length;
        if (activeCount >= 6) return prev;
        const inactive = prev.filter((s) => !s.active);
        if (inactive.length === 0) return prev;
        const pick = inactive[Math.floor(Math.random() * inactive.length)];
        uidRef.current += 1;
        return prev.map((s) =>
          s.slot === pick.slot ? makeSlot(s.slot, uidRef.current, true) : s
        );
      });
    }, 450);

    return () => {
      window.clearInterval(interval);
      window.clearInterval(spawner);
      clearScheduledTimers();
    };
  }, [active, safeDuration, safeGoal, clearScheduledTimers]);

  const handleTapSlot = (item: JellySlot) => {
    if (!active) {
      onRequestPlay?.();
      return;
    }
    if (!item.active || finishedRef.current) return;

    const now = performance.now();
    const nextCombo = now - lastPopAtRef.current <= 1150 ? comboRef.current + 1 : 1;
    lastPopAtRef.current = now;
    comboRef.current = nextCombo;
    if (nextCombo > maxComboRef.current) maxComboRef.current = nextCombo;

    const pts = item.isGolden ? 3 : 1;
    scoreRef.current += pts;
    setScore(scoreRef.current);
    setCombo(nextCombo);

    if (soundRef.current) {
      if (item.isGolden) spinAudio.playGoldenJellyPop();
      else spinAudio.playJellyPop(nextCombo);
    }

    const burstId = uidRef.current + 10000;
    uidRef.current += 1;
    setBursts((prev) => [
      ...prev.slice(-8),
      {
        id: burstId,
        slot: item.slot,
        color: item.flavor.base,
        label: item.isGolden ? `+${pts} ★` : `+${pts}`,
        isGolden: item.isGolden,
      },
    ]);

    // Remove popped jelly immediately and respawn a fresh candy swiftly
    setSlots((prev) =>
      prev.map((s) => (s.slot === item.slot ? { ...s, active: false } : s))
    );

    const respawnTimer = window.setTimeout(() => {
      if (finishedRef.current) return;
      uidRef.current += 1;
      setSlots((prev) =>
        prev.map((s) =>
          s.slot === item.slot ? makeSlot(s.slot, uidRef.current, true) : s
        )
      );
    }, 240 + Math.floor(Math.random() * 240));
    timersRef.current.push(respawnTimer);

    const cleanupTimer = window.setTimeout(() => {
      setBursts((prev) => prev.filter((b) => b.id !== burstId));
    }, 640);
    timersRef.current.push(cleanupTimer);
  };

  const timeFraction = Math.max(0, Math.min(1, timeLeft / safeDuration));
  const goalFraction = Math.max(0, Math.min(1, score / safeGoal));
  const hitGoal = score >= safeGoal;

  return (
    <div className="w-full space-y-3 select-none">
      {/* Live HUD Strip */}
      <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold">
        <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-3 py-1 text-[#240B52] shadow-xs ring-1 ring-violet-100 tabular-nums">
          <Trophy className={`h-3.5 w-3.5 ${hitGoal ? "text-emerald-500" : "text-amber-500"}`} />
          {score}/{safeGoal}
        </span>

        {combo >= 2 && active ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-pink-500 to-amber-500 px-2.5 py-1 text-[10.5px] font-black text-white shadow-xs">
            <Flame className="h-3 w-3" />x{combo}
          </span>
        ) : (
          <span className="text-[10px] font-bold text-violet-800/70">
            {active ? "Tap fast! ★ = +3" : `Pop ${safeGoal} jellies in ${safeDuration}s`}
          </span>
        )}

        <span
          className={`inline-flex items-center gap-1 rounded-full px-3 py-1 shadow-xs ring-1 tabular-nums ${
            active && timeLeft <= 3
              ? "bg-rose-100 text-rose-700 ring-rose-200"
              : "bg-white/95 text-[#240B52] ring-violet-100"
          }`}
        >
          <Timer className="h-3.5 w-3.5" />
          {timeLeft}s
        </span>
      </div>

      {/* Timer Bar (GPU scaleX) */}
      <div className="h-2 w-full overflow-hidden rounded-full bg-violet-100/90">
        <div
          className={`h-full w-full origin-left rounded-full transition-transform duration-150 ${
            active && timeLeft <= 3
              ? "bg-rose-500"
              : "bg-gradient-to-r from-violet-500 via-pink-500 to-amber-400"
          }`}
          style={{ transform: `scaleX(${timeFraction})` }}
        />
      </div>

      {/* Goal Progress Strip */}
      {active && (
        <div className="flex items-center gap-2 text-[10px] font-bold">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-emerald-100/90">
            <div
              className="h-full w-full origin-left rounded-full bg-gradient-to-r from-emerald-400 to-teal-500 transition-transform duration-150"
              style={{ transform: `scaleX(${goalFraction})` }}
            />
          </div>
          <span className={hitGoal ? "text-emerald-700" : "text-slate-500"}>
            {hitGoal ? "Goal Hit! Bonus Ready" : "Target"}
          </span>
        </div>
      )}

      {/* 3x3 Glossy Jelly Candy Arena */}
      <div
        className={`relative grid grid-cols-3 rounded-[28px] border-2 border-white/95 ${
          compact ? "gap-2 p-2.5" : "gap-3 p-3.5 sm:p-4"
        }`}
        style={{
          background:
            "radial-gradient(ellipse 85% 45% at 15% 0%, rgba(255,255,255,0.96) 0%, rgba(255,255,255,0) 68%), linear-gradient(155deg, #F5F3FF 0%, #FDF2F8 54%, #ECFDF5 100%)",
          boxShadow: "inset 0 4px 14px rgba(109,40,217,0.1)",
        }}
      >
        {slots.map((item) => {
          const slotBursts = bursts.filter((b) => b.slot === item.slot);
          return (
            <div
              key={item.slot}
              className={`relative flex items-center justify-center rounded-2xl bg-white/55 ${
                compact ? "h-[68px]" : "h-[86px] sm:h-[98px]"
              }`}
            >
              {item.active && (
                <button
                  key={item.uid}
                  type="button"
                  onClick={() => handleTapSlot(item)}
                  aria-label={
                    item.isGolden
                      ? "Pop Golden Star Jelly for 3 points"
                      : "Pop jelly candy for 1 point"
                  }
                  style={
                    {
                      "--jb-dur": item.bobDur,
                      "--jb-delay": item.bobDelay,
                      background: `radial-gradient(circle at 32% 24%, #FFFFFF 0%, ${item.flavor.hi} 26%, ${item.flavor.base} 78%)`,
                      boxShadow: `inset 0 -7px 14px rgba(20,10,50,0.22), inset 0 3px 6px rgba(255,255,255,0.85), 0 12px 22px -8px ${item.flavor.glow}`,
                      borderColor: "rgba(255,255,255,0.9)",
                    } as React.CSSProperties
                  }
                  className={`jelly-arcade-bob relative flex cursor-pointer items-center justify-center rounded-[44%_44%_48%_48%/54%_54%_42%_42%] border-2 transition-opacity ${
                    compact ? "h-12 w-12" : "h-15 w-15 sm:h-16 sm:w-16"
                  }`}
                >
                  {/* Glossy specular candy glint */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-[16%] left-[22%] h-[22%] w-[36%] -rotate-18 rounded-full bg-white/80"
                  />
                  {item.isGolden ? (
                    <Star
                      className={`${compact ? "h-5 w-5" : "h-6 w-6"} fill-white text-white`}
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="mt-1.5 flex items-center gap-1.5"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-[#240B52]/65" />
                      <span className="h-1.5 w-1.5 rounded-full bg-[#240B52]/65" />
                    </span>
                  )}
                </button>
              )}

              {/* Burst Droplets & Floating Score Pill */}
              {slotBursts.map((b) => (
                <React.Fragment key={b.id}>
                  {BURST_ANGLES.map((deg) => {
                    const rad = (deg * Math.PI) / 180;
                    const dist = compact ? 22 : 30;
                    return (
                      <span
                        key={deg}
                        aria-hidden="true"
                        className="jelly-pop-burst h-2.5 w-2.5 rounded-full"
                        style={
                          {
                            backgroundColor: b.color,
                            "--jp-x": `${(Math.cos(rad) * dist).toFixed(1)}px`,
                            "--jp-y": `${(Math.sin(rad) * dist).toFixed(1)}px`,
                          } as React.CSSProperties
                        }
                      />
                    );
                  })}
                  <span
                    aria-hidden="true"
                    className={`jelly-score-float absolute top-1/2 left-1/2 z-20 rounded-full px-2 py-0.5 text-[11px] font-black text-white shadow-sm ${
                      b.isGolden ? "bg-amber-500" : "bg-[#240B52]"
                    }`}
                  >
                    {b.label}
                  </span>
                </React.Fragment>
              ))}
            </div>
          );
        })}

        {/* Idle Overlay Prompt */}
        {!active && onRequestPlay && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <button
              type="button"
              onClick={onRequestPlay}
              className="jelly-cta-pill pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border-2 border-white bg-gradient-to-r from-[#240B52] via-[#7C3AED] to-[#EC4899] px-5 py-2.5 text-xs font-black text-white shadow-xl"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {buttonLabel}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
