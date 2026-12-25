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
  "#22C55E",
  "#0EA5E9",
  "#F59E0B",
  "#F43F5E",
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

function easeOutWheel(t: number): number {
  // Smooth quartic-plus deceleration with a thrilling slow final tail
  const inv = 1 - t;
  return 1 - inv * inv * inv * inv * (0.35 + 0.65 * inv);
}

export function ConfettiBurst({ active }: { active: boolean }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: 34 }, (_, i) => {
        const spread = ((i % 17) - 8) * 26;
        const drift = ((i * 37) % 90) - 45;
        const delay = (i % 9) * 55;
        const dur = 1.45 + (i % 5) * 0.22;
        return {
          id: i,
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
      className="pointer-events-none absolute inset-x-0 top-0 z-30 h-full overflow-hidden"
    >
      {pieces.map((p) => (
        <span key={p.id} className="jelly-confetti-piece" style={p.style} />
      ))}
    </div>
  );
}

export default function SpinWheelVisual({
  slices,
  rotationDeg,
  spinId = 0,
  durationMs = 4600,
  spinning,
  soundEnabled = true,
  buttonLabel = "SPIN",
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

  const discRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef<HTMLDivElement | null>(null);
  const currentAngleRef = useRef(rotationDeg);
  const soundEnabledRef = useRef(soundEnabled);
  const onSpinCompleteRef = useRef(onSpinComplete);
  const lastHandledSpinIdRef = useRef(0);

  soundEnabledRef.current = soundEnabled;
  onSpinCompleteRef.current = onSpinComplete;

  // Keep resting DOM transform in sync when idle (e.g., initial render or reset)
  useEffect(() => {
    if (spinId === 0 && discRef.current) {
      currentAngleRef.current = rotationDeg;
      discRef.current.style.transform = `rotate3d(0, 0, 1, ${rotationDeg.toFixed(2)}deg)`;
    }
  }, [rotationDeg, spinId]);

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

    if (reduced || durationMs <= 0 || Math.abs(totalDelta) < 0.1) {
      currentAngleRef.current = targetAngle;
      discEl.style.transform = `rotate3d(0, 0, 1, ${targetAngle.toFixed(2)}deg)`;
      if (pointerEl) {
        pointerEl.style.transform = "translate3d(-50%, 0, 0) rotate3d(0, 0, 1, 0deg)";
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
    const peakDegPerSec = Math.max(1, (Math.abs(totalDelta) * 4.65) / (durationMs / 1000));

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
      discEl.style.transform = `rotate3d(0, 0, 1, ${angle.toFixed(2)}deg)`;

      // Detect exact slice divider peg crossings underneath the top pointer (0 deg)
      const pegIndex = Math.floor((angle + 0.001) / sliceAngle);
      if (pegIndex > lastPegIndex) {
        lastPegIndex = pegIndex;
        // Clockwise wheel pushes the bottom tip of the top pointer RIGHT (negative Z rotation)
        const kick = 13 + speedNorm * 15;
        pointerAngle = -Math.min(28, kick);
        pointerVel = 48 + (1 - speedNorm) * 28;
        if (soundEnabledRef.current) {
          spinAudio.playPegTick(speedNorm);
        }
      }

      // Spring-damper physics returns the pointer to 0° smoothly with natural rebound
      const stiffness = 290;
      const damping = 18;
      const accel = -stiffness * pointerAngle - damping * pointerVel;
      pointerVel += accel * dt;
      pointerAngle += pointerVel * dt;
      if (Math.abs(pointerAngle) < 0.08 && Math.abs(pointerVel) < 0.6) {
        pointerAngle = 0;
        pointerVel = 0;
      }

      if (pointerEl) {
        pointerEl.style.transform = `translate3d(-50%, 0, 0) rotate3d(0, 0, 1, ${pointerAngle.toFixed(2)}deg)`;
      }

      if (t >= 1 && !notifiedComplete) {
        notifiedComplete = true;
        onSpinCompleteRef.current?.();
      }

      // Keep settling pointer cleanly for a moment after wheel stops
      if (t < 1 || pointerAngle !== 0 || pointerVel !== 0) {
        rafId = window.requestAnimationFrame(step);
      } else if (pointerEl) {
        pointerEl.style.transform = "translate3d(-50%, 0, 0) rotate3d(0, 0, 1, 0deg)";
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [spinId, rotationDeg, durationMs, sliceAngle]);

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
      {/* Static lightweight radial glow (no animated blur filter repaint!) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -inset-2 rounded-full ${
          spinning ? "jelly-pulse-ring" : "opacity-55"
        }`}
        style={{
          background:
            "radial-gradient(circle, rgba(168,85,247,0.28) 0%, rgba(236,72,153,0.2) 48%, rgba(236,72,153,0) 72%)",
        }}
      />

      {/* Hinged Top Pointer Flapper (zero drop-shadow filter for lag-free 60fps swing) */}
      <div
        ref={pointerRef}
        aria-hidden="true"
        className="spin-pointer-flapper absolute -top-3 left-1/2 z-20"
        style={{ transform: "translate3d(-50%, 0, 0) rotate3d(0, 0, 1, 0deg)" }}
      >
        <svg width="42" height="48" viewBox="0 0 42 48" fill="none">
          <defs>
            <linearGradient id="ptrGrad" x1="21" y1="3" x2="21" y2="42" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FFF59D" />
              <stop offset="0.52" stopColor="#F59E0B" />
              <stop offset="1" stopColor="#EC4899" />
            </linearGradient>
          </defs>
          {/* Cheap baked vector shadow underneath instead of CSS drop-shadow filter */}
          <path
            d="M21 46L6 16C4.1 12.1 6.9 7 11.2 7H30.8C35.1 7 37.9 12.1 36 16L21 46Z"
            fill="rgba(36,11,82,0.26)"
          />
          {/* Pointer blade */}
          <path
            d="M21 42L6 13C4.1 9.3 6.8 4 11.1 4H30.9C35.2 4 37.9 9.3 36 13L21 42Z"
            fill="url(#ptrGrad)"
            stroke="#FFFFFF"
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          {/* Metallic hinge rivet matching transform-origin */}
          <circle cx="21" cy="10.5" r="4.5" fill="#240B52" stroke="#FFFFFF" strokeWidth="2" />
        </svg>
      </div>

      {/* Outer Glossy Jelly Rim */}
      <div className="relative h-full w-full rounded-full border-[7px] border-white bg-gradient-to-br from-[#FDE68A] via-[#F9A8D4] to-[#C4B5FD] p-2 shadow-[inset_0_4px_14px_rgba(255,255,255,0.95),0_20px_42px_-16px_rgba(109,40,217,0.48)]">
        {/* Decorative bulb dots around rim */}
        <div className="pointer-events-none absolute inset-0 rounded-full">
          {Array.from({ length: 12 }, (_, i) => {
            const ang = i * 30;
            const pt = polarToCartesian(50, 50, 48.2, ang);
            return (
              <span
                key={i}
                style={{
                  left: `${pt.x}%`,
                  top: `${pt.y}%`,
                  transform: "translate(-50%, -50%)",
                }}
                className={`absolute h-2.5 w-2.5 rounded-full border border-white/90 ${
                  i % 2 === 0
                    ? "bg-amber-200 shadow-[0_0_6px_#fde68a]"
                    : "bg-white shadow-[0_0_4px_#ffffff]"
                }`}
              />
            );
          })}
        </div>

        {/* GPU-composited Rotating SVG Disc (driven solely by rAF) */}
        <div
          ref={discRef}
          className="spin-wheel-disc h-full w-full overflow-hidden rounded-full border-4 border-white/90 bg-white shadow-inner"
          style={{ transform: `rotate3d(0, 0, 1, ${rotationDeg.toFixed(2)}deg)` }}
        >
          <svg viewBox="0 0 320 320" className="h-full w-full">
            <defs>
              <radialGradient id="wheelGloss" cx="35%" cy="22%" r="72%">
                <stop offset="0%" stopColor="rgba(255,255,255,0.38)" />
                <stop offset="55%" stopColor="rgba(255,255,255,0.05)" />
                <stop offset="100%" stopColor="rgba(15,23,42,0.16)" />
              </radialGradient>
            </defs>

            {safeSlices.map((s, i) => {
              const start = i * sliceAngle;
              const end = start + sliceAngle;
              const mid = start + sliceAngle / 2;
              const labelPos = polarToCartesian(cx, cy, r * 0.61, mid);
              const shortLabel =
                s.label.length > 15 ? `${s.label.slice(0, 14)}…` : s.label;
              return (
                <g key={s.id}>
                  <path
                    d={describeSliceArc(cx, cy, r, start, end)}
                    fill={s.color}
                    stroke="#FFFFFF"
                    strokeWidth="3"
                  />
                  <g
                    transform={`translate(${labelPos.x.toFixed(2)}, ${labelPos.y.toFixed(2)}) rotate(${mid - 90})`}
                  >
                    {/* Crisp SVG contrast stroke instead of heavy CSS text-shadow */}
                    <text
                      x="0"
                      y="0"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#FFFFFF"
                      stroke="rgba(15,23,42,0.28)"
                      strokeWidth="2.4"
                      paintOrder="stroke fill"
                      fontSize={safeSlices.length >= 8 ? "10.5" : "12"}
                      fontWeight="900"
                      letterSpacing="0.02em"
                    >
                      {shortLabel}
                    </text>
                  </g>
                </g>
              );
            })}

            {/* Outer divider pegs visually aligned with pointer ticks */}
            {safeSlices.map((s, i) => {
              const pegPos = polarToCartesian(cx, cy, r - 6, i * sliceAngle);
              return (
                <circle
                  key={`peg-${s.id}`}
                  cx={pegPos.x.toFixed(2)}
                  cy={pegPos.y.toFixed(2)}
                  r="4.2"
                  fill="#FFF8DC"
                  stroke="#240B52"
                  strokeWidth="1.5"
                />
              );
            })}

            <circle cx={cx} cy={cy} r={r} fill="url(#wheelGloss)" pointerEvents="none" />
          </svg>
        </div>

        {/* Center Glossy Spin Button */}
        <button
          type="button"
          disabled={disabled || spinning || !onSpinClick}
          onClick={onSpinClick}
          className="jelly-cta-pill absolute top-1/2 left-1/2 z-10 flex h-20 w-20 -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center justify-center rounded-full border-[5px] border-white bg-gradient-to-br from-[#240B52] via-[#6D28D9] to-[#EC4899] text-[12px] font-black tracking-wide text-white shadow-[inset_0_3px_6px_rgba(255,255,255,0.45),0_12px_24px_-6px_rgba(36,11,82,0.55)] disabled:cursor-default disabled:opacity-90"
        >
          <span>{spinning ? "•••" : buttonLabel.slice(0, 9)}</span>
        </button>
      </div>
    </div>
  );
}
