"use client";

import React, { useMemo } from "react";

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
          color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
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
  spinning,
  buttonLabel = "SPIN",
  disabled = false,
  onSpinClick,
  size = 330,
}: {
  slices: WheelSliceVisual[];
  rotationDeg: number;
  spinning: boolean;
  buttonLabel?: string;
  disabled?: boolean;
  onSpinClick?: () => void;
  size?: number;
}) {
  const safeSlices =
    slices.length >= 2
      ? slices
      : [
          { id: "a", label: "10% OFF", color: "#7C3AED" },
          { id: "b", label: "FREE GIFT", color: "#EC4899" },
        ];
  const sliceAngle = 360 / safeSlices.length;
  const cx = 160;
  const cy = 160;
  const r = 148;

  return (
    <div
      className="relative mx-auto flex items-center justify-center select-none"
      style={{ width: size, maxWidth: "100%", aspectRatio: "1 / 1" }}
    >
      {/* Ambient pulsing glow ring behind wheel */}
      <div
        aria-hidden="true"
        className={`absolute inset-2 rounded-full bg-gradient-to-tr from-violet-400/35 via-pink-400/35 to-emerald-300/35 blur-xl ${
          spinning ? "jelly-pulse-ring" : ""
        }`}
      />

      {/* Top Pointer Flap */}
      <div
        aria-hidden="true"
        className={`absolute -top-2.5 left-1/2 z-20 -translate-x-1/2 drop-shadow-[0_6px_12px_rgba(36,11,82,0.42)] ${
          spinning ? "spin-pointer-tick" : ""
        }`}
      >
        <svg width="38" height="44" viewBox="0 0 38 44" fill="none">
          <path
            d="M19 41L4 12C2.2 8.4 4.8 4 8.9 4H29.1C33.2 4 35.8 8.4 34 12L19 41Z"
            fill="url(#ptrGrad)"
            stroke="#FFFFFF"
            strokeWidth="3.5"
          />
          <defs>
            <linearGradient id="ptrGrad" x1="19" y1="4" x2="19" y2="41">
              <stop stopColor="#FFF59D" />
              <stop offset="0.55" stopColor="#F59E0B" />
              <stop offset="1" stopColor="#EC4899" />
            </linearGradient>
          </defs>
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
                    ? "bg-amber-200 shadow-[0_0_8px_#fde68a]"
                    : "bg-white shadow-[0_0_6px_#ffffff]"
                }`}
              />
            );
          })}
        </div>

        {/* Rotating SVG Disc */}
        <div
          className="spin-wheel-disc h-full w-full overflow-hidden rounded-full border-4 border-white/90 bg-white shadow-inner"
          style={{ transform: `rotate(${rotationDeg}deg)` }}
        >
          <svg viewBox="0 0 320 320" className="h-full w-full">
            <defs>
              <radialGradient id="wheelGloss" cx="35%" cy="22%" r="72%">
                <stop offset="0%" stopColor="rgba(255,255,255,0.42)" />
                <stop offset="55%" stopColor="rgba(255,255,255,0.06)" />
                <stop offset="100%" stopColor="rgba(15,23,42,0.16)" />
              </radialGradient>
            </defs>

            {safeSlices.map((s, i) => {
              const start = i * sliceAngle;
              const end = start + sliceAngle;
              const mid = start + sliceAngle / 2;
              const labelPos = polarToCartesian(cx, cy, r * 0.62, mid);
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
                    <text
                      x="0"
                      y="0"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#FFFFFF"
                      fontSize={safeSlices.length >= 8 ? "10.5" : "12"}
                      fontWeight="900"
                      style={{
                        textShadow: "0 1px 3px rgba(0,0,0,0.35)",
                        letterSpacing: "0.02em",
                      }}
                    >
                      {shortLabel}
                    </text>
                  </g>
                </g>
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
