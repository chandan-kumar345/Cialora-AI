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

/** Split prize text cleanly into 1 or 2 balanced lines for radial SVG slices. */
function splitSliceLabel(label: string, maxCharsPerLine = 13): string[] {
  const trimmed = label.trim();
  if (trimmed.length <= maxCharsPerLine) return [trimmed];
  const words = trimmed.split(/\s+/);
  if (words.length === 1) {
    return [trimmed.slice(0, maxCharsPerLine - 1) + "…"];
  }
  let line1 = "";
  let line2 = "";
  for (const w of words) {
    if (!line1) {
      line1 = w;
    } else if ((line1 + " " + w).length <= maxCharsPerLine) {
      line1 += " " + w;
    } else if (!line2) {
      line2 = w;
    } else {
      line2 += " " + w;
    }
  }
  if (line2.length > maxCharsPerLine + 2) {
    line2 = `${line2.slice(0, maxCharsPerLine + 1)}…`;
  }
  return line2 ? [line1, line2] : [line1];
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
        className="relative h-full w-full rounded-full border-[6px] border-white p-2.5"
        style={{
          background:
            "linear-gradient(145deg, #FEF08A 0%, #F9A8D4 38%, #C4B5FD 72%, #FFFFFF 100%)",
          boxShadow:
            "inset 0 4px 12px rgba(255,255,255,0.96), inset 0 -5px 12px rgba(109,40,217,0.18), 0 0 0 7px rgba(255,255,255,0.28), 0 22px 46px -14px rgba(36,11,82,0.44)",
        }}
      >
        {/* Decorative Marquee Candy Bulbs around Rim */}
        <div className="pointer-events-none absolute inset-0 rounded-full">
          {Array.from({ length: bulbCount }, (_, i) => {
            const ang = i * (360 / bulbCount);
            const pt = polarToCartesian(50, 50, 48.0, ang);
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
                className={`jelly-bulb-chase absolute h-2.5 w-2.5 rounded-full border border-white ${
                  isWarm
                    ? "bg-amber-200 shadow-[0_0_6px_rgba(253,230,138,0.9)]"
                    : "bg-white shadow-[0_0_5px_rgba(255,255,255,0.95)]"
                }`}
              />
            );
          })}
        </div>

        {/* GPU-composited Rotating SVG Disc (driven solely by rAF) */}
        <div
          ref={discRef}
          className="spin-wheel-disc h-full w-full overflow-hidden rounded-full border-[3px] border-white bg-white shadow-[inset_0_0_0_4px_rgba(15,23,42,0.12)]"
          style={{
            transform: `rotate3d(0, 0, 1, ${(rotationDeg + pointerOffsetDeg).toFixed(2)}deg)`,
          }}
        >
          <svg viewBox="0 0 320 320" className="h-full w-full">
            <defs>
              <radialGradient id="wheelGloss" cx="34%" cy="22%" r="72%">
                <stop offset="0%" stopColor="rgba(255,255,255,0.42)" />
                <stop offset="48%" stopColor="rgba(255,255,255,0.08)" />
                <stop offset="100%" stopColor="rgba(26,11,62,0.18)" />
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
              const labelPos = polarToCartesian(cx, cy, r * 0.62, mid);
              const lines = splitSliceLabel(
                s.label,
                safeSlices.length >= 8 ? 11 : 13
              );
              const isWinner = showWinHalo && winningSliceIndex === i;
              // Flip text reading direction for left half if helpful, keep radial outward
              const fontSize = safeSlices.length >= 8 ? "10.2" : "11.8";
              return (
                <g key={s.id}>
                  <path
                    d={describeSliceArc(cx, cy, r, start, end)}
                    fill={s.color}
                    stroke="rgba(255,255,255,0.92)"
                    strokeWidth="2.8"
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
                    transform={`translate(${labelPos.x.toFixed(2)}, ${labelPos.y.toFixed(2)}) rotate(${mid - 90})`}
                  >
                    <text
                      x="0"
                      y={lines.length === 2 ? "-5.5" : "0"}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#FFFFFF"
                      stroke="rgba(15,23,42,0.38)"
                      strokeWidth="2.6"
                      paintOrder="stroke fill"
                      fontSize={fontSize}
                      fontWeight="900"
                      letterSpacing="0.015em"
                    >
                      {lines.map((line, lineIdx) => (
                        <tspan
                          key={lineIdx}
                          x="0"
                          dy={lineIdx === 0 ? "0" : "11.5"}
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
              const pegPos = polarToCartesian(cx, cy, r - 6.5, i * sliceAngle);
              return (
                <circle
                  key={`peg-${s.id}`}
                  cx={pegPos.x.toFixed(2)}
                  cy={pegPos.y.toFixed(2)}
                  r="4.4"
                  fill="#FFF8DC"
                  stroke="#240B52"
                  strokeWidth="1.5"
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
              strokeWidth="2.5"
              pointerEvents="none"
            />
            <circle cx={cx} cy={cy} r={r} fill="url(#wheelGloss)" pointerEvents="none" />
          </svg>
        </div>

        {/* Center Glossy Hub (Merchant Brand Monogram or Classic SPIN Button) */}
        {centerMode === "brand" ? (
          <button
            type="button"
            disabled={disabled || spinning || !onSpinClick}
            onClick={onSpinClick}
            aria-label={spinning ? "Wheel is spinning" : buttonLabel}
            className="jelly-cta-pill jelly-brand-badge absolute top-1/2 left-1/2 z-10 flex h-20 w-20 -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center justify-center rounded-full disabled:cursor-default disabled:opacity-95"
          >
            <span className="flex h-full w-full flex-col items-center justify-center rounded-full bg-gradient-to-br from-[#240B52] via-[#7C3AED] to-[#EC4899] text-white shadow-inner">
              <span className="jelly-text-display text-lg leading-none tracking-wider">
                {spinning ? "•••" : initials}
              </span>
              {!spinning && (
                <span className="mt-0.5 text-[7.5px] font-extrabold uppercase tracking-[0.14em] text-amber-200">
                  SPIN
                </span>
              )}
            </span>
          </button>
        ) : (
          <button
            type="button"
            disabled={disabled || spinning || !onSpinClick}
            onClick={onSpinClick}
            className="jelly-cta-pill absolute top-1/2 left-1/2 z-10 flex h-20 w-20 -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center justify-center rounded-full border-[5px] border-white bg-gradient-to-br from-[#240B52] via-[#6D28D9] to-[#EC4899] text-[12px] font-black tracking-wide text-white shadow-[inset_0_3px_6px_rgba(255,255,255,0.45),0_12px_24px_-6px_rgba(36,11,82,0.55)] disabled:cursor-default disabled:opacity-90"
          >
            <span>{spinning ? "•••" : buttonLabel.slice(0, 9)}</span>
          </button>
        )}
      </div>
    </div>
  );
}
