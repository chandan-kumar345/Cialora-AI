"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { spinAudio } from "@/lib/spin-audio";

export interface WheelSliceVisual {
  id: string;
  label: string;
  color: string;
  isNoPrize?: boolean;
}

const CONFETTI_COLORS = [
  "#7C3AED",
  "#EC4899",
  "#10B981",
  "#0EA5E9",
  "#F59E0B",
  "#F43F5E",
  "#FF7F50",
  "#A78BFA",
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeSliceArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? "0" : "1";
  return [
    `M ${cx} ${cy}`,
    `L ${start.x.toFixed(2)} ${start.y.toFixed(2)}`,
    `A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
    "Z",
  ].join(" ");
}

/**
 * Dramatic fast-launch, long suspenseful deceleration tail (60fps GPU-friendly),
 * inspired by Knowwu's 8s cubic-bezier(.1, -.01, 0, 1) with a crisp peg settle.
 */
function easeOutWheel(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv * inv * inv * (0.28 + 0.72 * inv);
}

/** Split prize text into balanced 1–3 lines WITHOUT ever dropping characters. */
function splitSliceLabel(label: string, targetLines: 1 | 2 | 3): string[] {
  const cleaned = label.trim().replace(/\s+/g, " ");
  if (!cleaned) return [""];
  const words = cleaned.split(" ");
  if (targetLines === 1 || words.length === 1) return [cleaned];

  if (targetLines === 2 || words.length === 2) {
    let bestIdx = 1;
    let bestMax = Infinity;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(" ");
      const b = words.slice(i).join(" ");
      const m = Math.max(a.length, b.length);
      if (m < bestMax) {
        bestMax = m;
        bestIdx = i;
      }
    }
    return [words.slice(0, bestIdx).join(" "), words.slice(bestIdx).join(" ")];
  }

  // Balanced 3-line split for long multi-word labels on narrow slices
  let bestI = 1;
  let bestJ = 2;
  let bestMax = Infinity;
  for (let i = 1; i < words.length - 1; i++) {
    for (let j = i + 1; j < words.length; j++) {
      const a = words.slice(0, i).join(" ");
      const b = words.slice(i, j).join(" ");
      const c = words.slice(j).join(" ");
      const m = Math.max(a.length, b.length, c.length);
      if (m < bestMax) {
        bestMax = m;
        bestI = i;
        bestJ = j;
      }
    }
  }
  return [
    words.slice(0, bestI).join(" "),
    words.slice(bestI, bestJ).join(" "),
    words.slice(bestJ).join(" "),
  ];
}

/** Estimate bold SVG glyph width in ems so text never clips center hub or outer rim. */
function estimateTextEm(line: string): number {
  let em = 0;
  for (const ch of line) {
    if (ch === " ") em += 0.3;
    else if (/[ilIjft.,:'!|]/.test(ch)) em += 0.36;
    else if (/[mwMW]/.test(ch)) em += 0.88;
    else if (/[A-Z0-9₹%$€£]/.test(ch)) em += 0.67;
    else em += 0.56;
  }
  return Math.max(1, em);
}

/**
 * Pick the line count (1, 2, or 3) and fontSize that maximizes legibility while
 * fitting strictly inside the radial corridor (hub -> outer pegs) AND angular chord.
 */
function layoutSliceLabel(
  label: string,
  sliceCount: number
): { lines: string[]; fontSize: number; lineHeight: number } {
  const maxRadialWidth = 86; // SVG units inside r=46..134 (safe from hub & pegs)
  const sliceRad = (2 * Math.PI) / sliceCount;
  // Available height inside the wedge at inner-mid radius (~r=74) with border padding
  const innerChord = 2 * 74 * Math.sin(sliceRad / 2) - 8;
  const wordCount = label.trim().split(/\s+/).filter(Boolean).length;
  const candidates: Array<1 | 2 | 3> =
    wordCount >= 3 ? [1, 2, 3] : wordCount === 2 ? [1, 2] : [1];

  let best = { lines: [label.trim()], fontSize: 8.5, lineHeight: 9.8 };

  for (const n of candidates) {
    const lines = splitSliceLabel(label, n);
    const maxEm = Math.max(...lines.map(estimateTextEm));
    const sizeByWidth = maxRadialWidth / maxEm;
    const sizeByHeight = innerChord / (lines.length * 1.18);
    const fontSize = Math.min(13.8, sizeByWidth, sizeByHeight);
    if (fontSize > best.fontSize) {
      best = {
        lines,
        fontSize,
        lineHeight: fontSize * 1.16,
      };
    }
  }

  const finalSize = Math.max(7.2, Math.min(13.8, best.fontSize));
  return {
    lines: best.lines,
    fontSize: Number(finalSize.toFixed(2)),
    lineHeight: Number((finalSize * 1.16).toFixed(2)),
  };
}

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "★";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function ConfettiBurst({ active }: { active: boolean }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: 42 }, (_, i) => {
        const spread = ((i % 21) - 10) * 24;
        const drift = ((i * 37) % 110) - 55;
        const delay = (i % 10) * 48;
        const dur = 1.5 + (i % 5) * 0.24;
        const shape =
          i % 4 === 0
            ? "jelly-confetti-star"
            : i % 3 === 0
              ? "jelly-confetti-circle"
              : "";
        return {
          id: i,
          shape,
          style: {
            "--cf-x": `${spread}px`,
            "--cf-drift": `${drift}px`,
            "--cf-delay": `${delay}ms`,
            "--cf-dur": `${dur}s`,
            backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
          } as React.CSSProperties,
        };
      }),
    []
  );

  if (!active) return null;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[520px] overflow-hidden"
    >
      {pieces.map((p) => (
        <span
          key={p.id}
          className={`jelly-confetti-piece ${p.shape}`}
          style={p.style}
        />
      ))}
    </div>
  );
}

export default function SpinWheelVisual({
  slices,
  rotationDeg,
  spinId = 0,
  durationMs = 5800,
  spinning,
  soundEnabled = true,
  buttonLabel = "SPIN",
  centerMode = "button",
  brandName,
  logoUrl,
  pointerPosition = "top",
  winningSliceIndex = null,
  disabled = false,
  onSpinClick,
  onSpinComplete,
  size = 330,
}: {
  slices: WheelSliceVisual[];
  rotationDeg: number;
  /** Increment on every new spin so rAF starts cleanly without snapping back */
  spinId?: number;
  durationMs?: number;
  spinning: boolean;
  soundEnabled?: boolean;
  buttonLabel?: string;
  /** "button" shows clickable SPIN label; "brand" shows glossy merchant monogram hub */
  centerMode?: "button" | "brand";
  brandName?: string;
  logoUrl?: string | null;
  /** "top" (classic 12 o'clock) or "left" (Knowwu-style 9 o'clock dart) */
  pointerPosition?: "top" | "left";
  /** Highlights the winning slice gently after spin completes */
  winningSliceIndex?: number | null;
  disabled?: boolean;
  onSpinClick?: () => void;
  onSpinComplete?: () => void;
  size?: number;
}) {
  const safeSlices = useMemo(
    () =>
      slices.length >= 2
        ? slices
        : [
            { id: "a", label: "10% OFF", color: "#7C3AED" },
            { id: "b", label: "FREE GIFT", color: "#EC4899" },
          ],
    [slices]
  );

  const sliceAngle = 360 / safeSlices.length;
  const cx = 160;
  const cy = 160;
  const r = 148;
  // Constant visual offset so external callers always target 0 deg (top)
  const pointerOffsetDeg = pointerPosition === "left" ? -90 : 0;

  const discRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef<HTMLDivElement | null>(null);
  const currentAngleRef = useRef(rotationDeg);
  const soundEnabledRef = useRef(soundEnabled);
  const onSpinCompleteRef = useRef(onSpinComplete);
  const lastHandledSpinIdRef = useRef(0);
  const pointerOffsetRef = useRef(pointerOffsetDeg);

  soundEnabledRef.current = soundEnabled;
  onSpinCompleteRef.current = onSpinComplete;
  pointerOffsetRef.current = pointerOffsetDeg;

  const formatPointerTransform = (kickDeg: number) =>
    pointerPosition === "left"
      ? `translate3d(0, -50%, 0) rotate3d(0, 0, 1, ${kickDeg.toFixed(2)}deg)`
      : `translate3d(-50%, 0, 0) rotate3d(0, 0, 1, ${kickDeg.toFixed(2)}deg)`;

  // Keep resting DOM transform in sync when idle (e.g., initial render or reset)
  useEffect(() => {
    if (spinId === 0 && discRef.current) {
      currentAngleRef.current = rotationDeg;
      discRef.current.style.transform = `rotate3d(0, 0, 1, ${(
        rotationDeg + pointerOffsetRef.current
      ).toFixed(2)}deg)`;
    }
  }, [rotationDeg, spinId, pointerPosition]);

  // Single-source-of-truth 60fps rAF loop driving disc rotation, hinged
  // pointer spring-damper physics, AND peg-click audio with zero React re-renders.
  useEffect(() => {
    if (spinId <= 0 || spinId === lastHandledSpinIdRef.current) return;
    lastHandledSpinIdRef.current = spinId;

    const discEl = discRef.current;
    const pointerEl = pointerRef.current;
    if (!discEl) return;

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const startAngle = currentAngleRef.current;
    const targetAngle = rotationDeg;
    const totalDelta = targetAngle - startAngle;
    const offset = pointerOffsetRef.current;

    if (reduced || durationMs <= 0 || Math.abs(totalDelta) < 0.1) {
      currentAngleRef.current = targetAngle;
      discEl.style.transform = `rotate3d(0, 0, 1, ${(targetAngle + offset).toFixed(2)}deg)`;
      if (pointerEl) {
        pointerEl.style.transform = formatPointerTransform(0);
      }
      const timer = window.setTimeout(() => onSpinCompleteRef.current?.(), 90);
      return () => window.clearTimeout(timer);
    }

    let rafId = 0;
    let startedAt = 0;
    let lastFrameAt = 0;
    let lastPegIndex = Math.floor((startAngle + 0.001) / sliceAngle);
    let pointerAngle = 0;
    let pointerVel = 0;
    let notifiedComplete = false;
    let prevAngle = startAngle;

    // Estimate peak angular velocity (deg/s) for velocity-scaled audio & pointer kick
    const peakDegPerSec = Math.max(1, (Math.abs(totalDelta) * 5.2) / (durationMs / 1000));

    const step = (now: number) => {
      if (!startedAt) {
        startedAt = now;
        lastFrameAt = now;
      }
      const dt = Math.min(0.033, Math.max(0.001, (now - lastFrameAt) / 1000));
      lastFrameAt = now;

      const t = Math.min(1, (now - startedAt) / durationMs);
      const eased = easeOutWheel(t);
      const angle = startAngle + totalDelta * eased;
      const degPerSec = Math.abs(angle - prevAngle) / dt;
      prevAngle = angle;
      currentAngleRef.current = angle;

      const speedNorm = Math.min(1, degPerSec / peakDegPerSec);

      // Rotate wheel disc directly on GPU compositor layer
      discEl.style.transform = `rotate3d(0, 0, 1, ${(angle + offset).toFixed(2)}deg)`;

      // Detect exact slice divider peg crossings underneath the pointer
      const pegIndex = Math.floor((angle + 0.001) / sliceAngle);
      if (pegIndex > lastPegIndex) {
        lastPegIndex = pegIndex;
        // Clockwise rotation flicks the pointer tip in direction of travel
        const kick = 13 + speedNorm * 15;
        pointerAngle = -Math.min(28, kick);
        pointerVel = 52 + (1 - speedNorm) * 28;
        if (soundEnabledRef.current) {
          spinAudio.playPegTick(speedNorm);
        }
      }

      // Spring-damper physics returns the pointer to 0° smoothly with natural rebound
      const stiffness = 295;
      const damping = 18;
      const accel = -stiffness * pointerAngle - damping * pointerVel;
      pointerVel += accel * dt;
      pointerAngle += pointerVel * dt;
      if (Math.abs(pointerAngle) < 0.08 && Math.abs(pointerVel) < 0.6) {
        pointerAngle = 0;
        pointerVel = 0;
      }

      if (pointerEl) {
        pointerEl.style.transform = formatPointerTransform(pointerAngle);
      }

      if (t >= 1 && !notifiedComplete) {
        notifiedComplete = true;
        onSpinCompleteRef.current?.();
      }

      if (t < 1 || pointerAngle !== 0 || pointerVel !== 0) {
        rafId = window.requestAnimationFrame(step);
      } else if (pointerEl) {
        pointerEl.style.transform = formatPointerTransform(0);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [spinId, rotationDeg, durationMs, sliceAngle, pointerPosition]);

  const showWinHalo = !spinning && winningSliceIndex !== null;
  const bulbCount = 16;
  const initials = brandName ? getInitials(brandName) : "★";

  return (
    <div
      className="relative mx-auto flex items-center justify-center select-none"
      style={{
        width: size,
        maxWidth: "100%",
        aspectRatio: "1 / 1",
        contain: "layout style",
      }}
    >
      {/* Ambient Radial Aura / Winning Halo (GPU opacity+scale only) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -inset-3 rounded-full ${
          showWinHalo
            ? "jelly-win-halo"
            : spinning
              ? "jelly-pulse-ring"
              : "opacity-60"
        }`}
        style={{
          background: showWinHalo
            ? "radial-gradient(circle, rgba(254,240,138,0.52) 0%, rgba(244,114,182,0.34) 48%, rgba(236,72,153,0) 74%)"
            : "radial-gradient(circle, rgba(255,255,255,0.44) 0%, rgba(244,114,182,0.22) 48%, rgba(168,85,247,0) 74%)",
        }}
      />

      {/* Hinged Jelly Pointer Flapper (Top or Left 9 o'clock) */}
      {pointerPosition === "left" ? (
        <div
          ref={pointerRef}
          aria-hidden="true"
          className="spin-pointer-flapper absolute top-1/2 -left-3.5 z-20"
          style={{
            transformOrigin: "20% 50%",
            transform: "translate3d(0, -50%, 0) rotate3d(0, 0, 1, 0deg)",
          }}
        >
          <svg width="46" height="40" viewBox="0 0 46 40" fill="none">
            <defs>
              <linearGradient
                id="ptrGradLeft"
                x1="4"
                y1="20"
                x2="42"
                y2="20"
                gradientUnits="userSpaceOnUse"
              >
                <stop stopColor="#431880" />
                <stop offset="0.52" stopColor="#240B52" />
                <stop offset="1" stopColor="#EC4899" />
              </linearGradient>
            </defs>
            <path
              d="M44 21L13 6C9.2 4.2 4.5 6.9 4.5 11.2V30.8C4.5 35.1 9.2 37.8 13 36L44 21Z"
              fill="rgba(26,11,62,0.28)"
            />
            <path
              d="M41 19L12 5C8.3 3.2 4 5.9 4 10.1V27.9C4 32.1 8.3 34.8 12 33L41 19Z"
              fill="url(#ptrGradLeft)"
              stroke="#FFFFFF"
              strokeWidth="3.2"
              strokeLinejoin="round"
            />
            <circle cx="11" cy="19" r="4.2" fill="#FDE68A" stroke="#FFFFFF" strokeWidth="2" />
          </svg>
        </div>
      ) : (
        <div
          ref={pointerRef}
          aria-hidden="true"
          className="spin-pointer-flapper absolute -top-3 left-1/2 z-20"
          style={{
            transformOrigin: "50% 22%",
            transform: "translate3d(-50%, 0, 0) rotate3d(0, 0, 1, 0deg)",
          }}
        >
          <svg width="42" height="48" viewBox="0 0 42 48" fill="none">
            <defs>
              <linearGradient
                id="ptrGradTop"
                x1="21"
                y1="3"
                x2="21"
                y2="42"
                gradientUnits="userSpaceOnUse"
              >
                <stop stopColor="#FFF59D" />
                <stop offset="0.52" stopColor="#F59E0B" />
                <stop offset="1" stopColor="#EC4899" />
              </linearGradient>
            </defs>
            <path
              d="M21 46L6 16C4.1 12.1 6.9 7 11.2 7H30.8C35.1 7 37.9 12.1 36 16L21 46Z"
              fill="rgba(36,11,82,0.26)"
            />
            <path
              d="M21 42L6 13C4.1 9.3 6.8 4 11.1 4H30.9C35.2 4 37.9 9.3 36 13L21 42Z"
              fill="url(#ptrGradTop)"
              stroke="#FFFFFF"
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
            <circle cx="21" cy="10.5" r="4.5" fill="#240B52" stroke="#FFFFFF" strokeWidth="2" />
          </svg>
        </div>
      )}

      {/* Multi-Ring Translucent 3D Jelly Outer Rim */}
      <div
        className="relative h-full w-full rounded-full border-[5px] border-white p-1.5"
        style={{
          background:
            "linear-gradient(145deg, #FEF08A 0%, #F9A8D4 38%, #C4B5FD 72%, #FFFFFF 100%)",
          boxShadow:
            "inset 0 3px 10px rgba(255,255,255,0.96), inset 0 -4px 10px rgba(109,40,217,0.18), 0 0 0 6px rgba(255,255,255,0.28), 0 22px 46px -14px rgba(36,11,82,0.44)",
        }}
      >
        {/* Decorative Marquee Candy Bulbs around Rim */}
        <div className="pointer-events-none absolute inset-0 rounded-full">
          {Array.from({ length: bulbCount }, (_, i) => {
            const ang = i * (360 / bulbCount);
            const pt = polarToCartesian(50, 50, 48.6, ang);
            const isWarm = i % 2 === 0;
            return (
              <span
                key={i}
                style={
                  {
                    left: `${pt.x}%`,
                    top: `${pt.y}%`,
                    transform: "translate(-50%, -50%)",
                    "--jb-dur": spinning ? "0.9s" : "2.6s",
                    "--jb-delay": `${(i % 4) * (spinning ? 180 : 420)}ms`,
                  } as React.CSSProperties
                }
                className={`jelly-bulb-chase absolute h-2 w-2 rounded-full border border-white/90 ${
                  isWarm
                    ? "bg-amber-200 shadow-[0_0_5px_rgba(253,230,138,0.9)]"
                    : "bg-white shadow-[0_0_4px_rgba(255,255,255,0.95)]"
                }`}
              />
            );
          })}
        </div>

        {/* GPU-composited Rotating SVG Disc (driven solely by rAF) */}
        <div
          ref={discRef}
          className="spin-wheel-disc h-full w-full overflow-hidden rounded-full border-[2.5px] border-white bg-white shadow-[inset_0_0_0_3px_rgba(15,23,42,0.12)]"
          style={{
            transform: `rotate3d(0, 0, 1, ${(rotationDeg + pointerOffsetDeg).toFixed(2)}deg)`,
          }}
        >
          <svg viewBox="0 0 320 320" className="h-full w-full">
            <defs>
              <radialGradient id="wheelGloss" cx="34%" cy="22%" r="72%">
                <stop offset="0%" stopColor="rgba(255,255,255,0.34)" />
                <stop offset="48%" stopColor="rgba(255,255,255,0.06)" />
                <stop offset="100%" stopColor="rgba(26,11,62,0.16)" />
              </radialGradient>
              <radialGradient id="wheelWinGlow" cx="50%" cy="50%" r="55%">
                <stop offset="0%" stopColor="rgba(255,255,255,0.68)" />
                <stop offset="100%" stopColor="rgba(254,240,138,0.34)" />
              </radialGradient>
            </defs>

            {safeSlices.map((s, i) => {
              const start = i * sliceAngle;
              const end = start + sliceAngle;
              const mid = start + sliceAngle / 2;
              const labelPos = polarToCartesian(cx, cy, 91, mid);
              const { lines, fontSize, lineHeight } = layoutSliceLabel(
                s.label,
                safeSlices.length
              );
              const isWinner = showWinHalo && winningSliceIndex === i;
              // Right-side-up text directly beneath the active pointer
              const textRotateDeg = pointerPosition === "left" ? mid + 90 : mid - 90;
              const startY = -((lines.length - 1) * lineHeight) / 2;
              return (
                <g key={s.id}>
                  <path
                    d={describeSliceArc(cx, cy, r, start, end)}
                    fill={s.color}
                    stroke="rgba(255,255,255,0.92)"
                    strokeWidth="2.6"
                  />
                  {isWinner && (
                    <path
                      d={describeSliceArc(cx, cy, r, start, end)}
                      fill="url(#wheelWinGlow)"
                      stroke="#FEF08A"
                      strokeWidth="3.5"
                    />
                  )}
                  <g
                    transform={`translate(${labelPos.x.toFixed(2)}, ${labelPos.y.toFixed(2)}) rotate(${textRotateDeg.toFixed(2)})`}
                  >
                    <text
                      x="0"
                      y={startY.toFixed(2)}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#FFFFFF"
                      stroke="rgba(15,23,42,0.34)"
                      strokeWidth="1.9"
                      paintOrder="stroke fill"
                      fontSize={fontSize}
                      fontWeight="800"
                      fontFamily="var(--font-sans)"
                      letterSpacing="0.01em"
                    >
                      {lines.map((line, lineIdx) => (
                        <tspan
                          key={lineIdx}
                          x="0"
                          dy={lineIdx === 0 ? "0" : `${lineHeight}`}
                        >
                          {line}
                        </tspan>
                      ))}
                    </text>
                  </g>
                </g>
              );
            })}

            {/* Outer divider pegs visually aligned with pointer ticks */}
            {safeSlices.map((s, i) => {
              const pegPos = polarToCartesian(cx, cy, r - 4.5, i * sliceAngle);
              return (
                <circle
                  key={`peg-${s.id}`}
                  cx={pegPos.x.toFixed(2)}
                  cy={pegPos.y.toFixed(2)}
                  r="3.5"
                  fill="#FFF8DC"
                  stroke="#240B52"
                  strokeWidth="1.4"
                />
              );
            })}

            {/* Subtle inner candy bevel ring */}
            <circle
              cx={cx}
              cy={cy}
              r={r - 1.5}
              fill="none"
              stroke="rgba(255,255,255,0.45)"
              strokeWidth="2"
              pointerEvents="none"
            />
            <circle cx={cx} cy={cy} r={r} fill="url(#wheelGloss)" pointerEvents="none" />
          </svg>
        </div>

        {/* Center Glossy Hub — compact 21% ratio so slice labels have full breathing room */}
        {centerMode === "brand" ? (
          <button
            type="button"
            disabled={disabled || spinning || !onSpinClick}
            onClick={onSpinClick}
            aria-label={spinning ? "Wheel is spinning" : buttonLabel}
            className="jelly-cta-pill jelly-brand-badge absolute top-1/2 left-1/2 z-10 flex h-[21%] min-h-[54px] w-[21%] min-w-[54px] max-h-[72px] max-w-[72px] -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center justify-center rounded-full disabled:cursor-default disabled:opacity-95"
          >
            <span className="flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-[#240B52] via-[#7C3AED] to-[#EC4899] text-white shadow-inner">
              {logoUrl && !spinning ? (
                <img
                  src={logoUrl}
                  alt={brandName || "Brand logo"}
                  className="h-full w-full bg-white object-cover"
                />
              ) : (
                <>
                  <span className="jelly-text-display text-[15px] leading-none tracking-wide sm:text-[17px]">
                    {spinning ? "•••" : initials}
                  </span>
                  {!spinning && (
                    <span className="mt-0.5 font-sans text-[7px] font-black uppercase tracking-[0.12em] text-amber-200">
                      SPIN
                    </span>
                  )}
                </>
              )}
            </span>
          </button>
        ) : (
          <button
            type="button"
            disabled={disabled || spinning || !onSpinClick}
            onClick={onSpinClick}
            className="jelly-cta-pill absolute top-1/2 left-1/2 z-10 flex h-[22%] min-h-[56px] w-[22%] min-w-[56px] max-h-[74px] max-w-[74px] -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center justify-center rounded-full border-[4px] border-white bg-gradient-to-br from-[#240B52] via-[#6D28D9] to-[#EC4899] font-sans text-[11px] font-black tracking-wide text-white shadow-[inset_0_3px_6px_rgba(255,255,255,0.45),0_12px_24px_-6px_rgba(36,11,82,0.55)] disabled:cursor-default disabled:opacity-90"
          >
            <span>{spinning ? "•••" : buttonLabel.slice(0, 9)}</span>
          </button>
        )}
      </div>
    </div>
  );
}
