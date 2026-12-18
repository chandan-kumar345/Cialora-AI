"use client";

import React, { useEffect, useId, useRef, useState } from "react";

type GooVariant = "light" | "dark" | "tinted";
type GooShape = "pill" | "card" | "circle";

interface GooSurfaceProps {
  children: React.ReactNode;
  variant?: GooVariant;
  shape?: GooShape;
  className?: string;
  contentClassName?: string;
  tintColor?: string;
  accentColor?: string;
  /** Active palette highlight color (Jellico `--jelly`) used for colored inner rim, glow & dark rim */
  jellyColor?: string;
  bulge?: number;
  interactive?: boolean;
}

function buildOrganicPath(
  w: number,
  h: number,
  shape: GooShape,
  bulge: number
): string {
  const pad = 1.5;
  const x0 = pad;
  const y0 = pad;
  const x1 = Math.max(w - pad, x0 + 8);
  const y1 = Math.max(h - pad, y0 + 8);
  const iw = x1 - x0;
  const ih = y1 - y0;

  if (shape === "circle") {
    const r = Math.min(iw, ih) / 2;
    const cx = w / 2;
    const cy = h / 2;
    return [
      `M ${cx} ${cy - r}`,
      `C ${cx + r * 0.58} ${cy - r}, ${cx + r} ${cy - r * 0.58}, ${cx + r} ${cy}`,
      `C ${cx + r} ${cy + r * 0.58}, ${cx + r * 0.58} ${cy + r}, ${cx} ${cy + r}`,
      `C ${cx - r * 0.58} ${cy + r}, ${cx - r} ${cy + r * 0.58}, ${cx - r} ${cy}`,
      `C ${cx - r} ${cy - r * 0.58}, ${cx - r * 0.58} ${cy - r}, ${cx} ${cy - r} Z`,
    ].join(" ");
  }

  const r =
    shape === "pill"
      ? Math.min(ih / 2, iw / 2)
      : Math.min(30, ih * 0.28, iw * 0.14);

  const b = Math.min(bulge, shape === "pill" ? 1.8 : 3.6);
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;

  return [
    `M ${x0 + r} ${y0}`,
    `Q ${mx} ${y0 - b}, ${x1 - r} ${y0}`,
    `Q ${x1} ${y0}, ${x1} ${y0 + r}`,
    `Q ${x1 + b * 0.55} ${my}, ${x1} ${y1 - r}`,
    `Q ${x1} ${y1}, ${x1 - r} ${y1}`,
    `Q ${mx} ${y1 + b}, ${x0 + r} ${y1}`,
    `Q ${x0} ${y1}, ${x0} ${y1 - r}`,
    `Q ${x0 - b * 0.55} ${my}, ${x0} ${y0 + r}`,
    `Q ${x0} ${y0}, ${x0 + r} ${y0} Z`,
  ].join(" ");
}

export function GooSurface({
  children,
  variant = "light",
  shape = "card",
  className = "",
  contentClassName = "",
  tintColor,
  accentColor,
  jellyColor,
  bulge = 1.6,
  interactive = false,
}: GooSurfaceProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/:/g, "");
  const [size, setSize] = useState<{ w: number; h: number }>({
    w: shape === "circle" ? 56 : 360,
    h: shape === "pill" ? 64 : shape === "circle" ? 56 : 160,
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({
          w: Math.round(rect.width),
          h: Math.round(rect.height),
        });
      }
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { w, h } = size;
  const path = buildOrganicPath(w, h, shape, bulge);

  const clipId = `goo-clip-${uid}`;
  const fleshId = `goo-flesh-${uid}`;

  const isDark = variant === "dark";
  const isTinted = variant === "tinted";
  const resolvedJelly = jellyColor || "var(--goo-jelly, #FF5C9E)";

  // Exact Jellico vertical linearGradient stops (.s0, .s1, .s2)
  const stop0 = isDark
    ? tintColor || "var(--goo-dark-top, #510E31)"
    : isTinted
      ? tintColor || "rgba(255, 255, 255, 0.72)"
      : `color-mix(in srgb, ${resolvedJelly} 12%, rgba(255, 255, 255, 0.76))`;

  const stop1 = isDark
    ? accentColor || "var(--goo-dark-mid, #260516)"
    : isTinted
      ? accentColor || "rgba(255, 255, 255, 0.34)"
      : `color-mix(in srgb, ${resolvedJelly} 18%, rgba(255, 255, 255, 0.42))`;

  const stop2 = isDark
    ? tintColor || "var(--goo-dark-top, #510E31)"
    : `color-mix(in srgb, ${resolvedJelly} 10%, rgba(255, 255, 255, 0.72))`;

  const outerStroke = isDark
    ? "rgba(255, 255, 255, 0.24)"
    : "rgba(255, 255, 255, 0.92)";

  // Top-left curved specular glint coordinates matching Jellico SVG pills
  const rCorner = shape === "circle" ? Math.min(w, h) / 2 : shape === "pill" ? h / 2 : 28;
  const gY = Math.max(5.5, Math.min(8.5, h * 0.125));
  const gStart = Math.max(12, Math.min(34, rCorner * 0.92));
  const gArcLen = Math.min(118, Math.max(22, (w - gStart * 2) * 0.26));
  const g1End = Math.min(w - gStart - 18, gStart + gArcLen);
  const g2Start = Math.min(w - gStart - 10, g1End + 11);
  const g2End = Math.min(w - gStart - 4, g2Start + 9);

  return (
    <div
      ref={containerRef}
      className={`goo-surface relative isolate ${
        !isDark ? "backdrop-blur-md" : ""
      } ${
        interactive
          ? "goo-interactive transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 active:scale-[0.985]"
          : ""
      } ${className}`}
    >
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${w} ${h}`}
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 -z-10 h-full w-full overflow-visible"
      >
        <defs>
          <clipPath id={clipId}>
            <path d={path} />
          </clipPath>
          <linearGradient id={fleshId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={stop0} />
            <stop offset="55%" stopColor={stop1} />
            <stop offset="100%" stopColor={stop2} />
          </linearGradient>
        </defs>

        {/* Soft ambient shadow */}
        <path
          d={path}
          transform="translate(0, 4)"
          fill={isDark ? "rgba(12, 4, 24, 0.24)" : "rgba(28, 12, 48, 0.06)"}
          style={{ filter: "blur(6px)" }}
        />

        {/* Main translucent goo flesh */}
        <path
          d={path}
          fill={`url(#${fleshId})`}
          stroke={outerStroke}
          strokeWidth="1.25"
        />

        {/* Jellico Clipped Dual Rim (.rim.wide + .rim) + Specular .glint + Bottom .glow */}
        <g clipPath={`url(#${clipId})`}>
          {/* Outer wide chromatic jelly caustic halo */}
          <path
            d={path}
            fill="none"
            stroke={resolvedJelly}
            strokeWidth={isDark ? 12 : 15}
            opacity={isDark ? 0.22 : 0.14}
            strokeLinecap="round"
          />

          {/* Crisp chromatic inner rim */}
          <path
            d={path}
            fill="none"
            stroke={resolvedJelly}
            strokeWidth={isDark ? 4 : 5}
            opacity={isDark ? 0.6 : 0.34}
            strokeLinecap="round"
          />

          {/* Primary curved top-left wet specular glint */}
          {shape === "circle" ? (
            <path
              d={`M ${w * 0.24} ${h * 0.2} A ${w * 0.36} ${h * 0.36} 0 0 1 ${w * 0.56} ${h * 0.14}`}
              fill="none"
              stroke={isDark ? "rgba(255,255,255,0.62)" : "rgba(255,255,255,0.98)"}
              strokeWidth={isDark ? "3" : "3.6"}
              strokeLinecap="round"
            />
          ) : (
            <path
              d={`M ${gStart} ${gY + 1.5} Q ${gStart + 12} ${gY - 0.8}, ${g1End} ${gY}`}
              fill="none"
              stroke={isDark ? "rgba(255,255,255,0.56)" : "rgba(255,255,255,0.98)"}
              strokeWidth={isDark ? "3.4" : "4.2"}
              strokeLinecap="round"
            />
          )}

          {/* Companion short dash glint dot */}
          {shape !== "circle" && w > 86 && g2End > g2Start + 2 && (
            <path
              d={`M ${g2Start} ${gY} L ${g2End} ${gY}`}
              fill="none"
              stroke={isDark ? "rgba(255,255,255,0.52)" : "rgba(255,255,255,0.95)"}
              strokeWidth={isDark ? "3.2" : "4"}
              strokeLinecap="round"
            />
          )}

          {/* Bottom inner refraction glow */}
          {w > 96 && h > 36 && (
            <path
              d={`M ${Math.round(w * 0.2)} ${h - 5} L ${Math.round(w * 0.8)} ${h - 5}`}
              fill="none"
              stroke={isDark ? resolvedJelly : "rgba(255, 255, 255, 0.92)"}
              strokeWidth={isDark ? "3.8" : "5"}
              opacity={isDark ? 0.55 : 0.44}
              strokeLinecap="round"
            />
          )}
        </g>
      </svg>

      <div className={`relative z-10 ${contentClassName}`}>{children}</div>
    </div>
  );
}
