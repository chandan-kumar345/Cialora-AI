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
  bulge?: number;
  interactive?: boolean;
}

function buildOrganicPath(
  w: number,
  h: number,
  shape: GooShape,
  bulge: number
): string {
  const pad = 2;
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

  const b = Math.min(bulge, shape === "pill" ? 2.2 : 4.2);
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;

  return [
    `M ${x0 + r} ${y0}`,
    `Q ${mx} ${y0 - b}, ${x1 - r} ${y0}`,
    `Q ${x1} ${y0}, ${x1} ${y0 + r}`,
    `Q ${x1 + b * 0.6} ${my}, ${x1} ${y1 - r}`,
    `Q ${x1} ${y1}, ${x1 - r} ${y1}`,
    `Q ${mx} ${y1 + b}, ${x0 + r} ${y1}`,
    `Q ${x0} ${y1}, ${x0} ${y1 - r}`,
    `Q ${x0 - b * 0.6} ${my}, ${x0} ${y0 + r}`,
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
  bulge = 2.0,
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

  // Jellico liquid-glass gradient stops: let pastel sky bleed through!
  const stop0 = isDark
    ? tintColor || "var(--goo-dark-top, #2c1026)"
    : isTinted
      ? tintColor || "rgba(255,255,255,0.62)"
      : "rgba(255, 255, 255, 0.56)";

  const stop1 = isDark
    ? accentColor || "var(--goo-dark-mid, #1d0718)"
    : isTinted
      ? accentColor || "rgba(255,255,255,0.28)"
      : "rgba(255, 255, 255, 0.24)";

  const stop2 = isDark
    ? "var(--goo-dark-bot, #120410)"
    : "rgba(255, 255, 255, 0.44)";

  const rimColor = isDark
    ? "rgba(255, 255, 255, 0.34)"
    : "rgba(255, 255, 255, 0.98)";

  const outerStroke = isDark
    ? "rgba(255, 255, 255, 0.28)"
    : "rgba(255, 255, 255, 0.94)";

  const glint1StartX = Math.max(14, Math.min(34, w * 0.08));
  const glint1EndX = Math.min(w - 36, Math.max(glint1StartX + 24, w * 0.24));
  const glint2StartX = Math.min(w - 22, glint1EndX + 10);
  const glint2EndX = Math.min(w - 14, glint2StartX + 16);
  const glintY = Math.max(6, Math.min(11, h * 0.14));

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
          transform="translate(0, 5)"
          fill={isDark ? "rgba(12, 4, 24, 0.26)" : "rgba(38, 16, 66, 0.07)"}
          style={{ filter: "blur(7px)" }}
        />

        {/* Main translucent goo flesh */}
        <path
          d={path}
          fill={`url(#${fleshId})`}
          stroke={outerStroke}
          strokeWidth="1.4"
        />

        {/* Clipped .rim.wide + .rim + .glint + .glow matching Jellico SVG goo pills */}
        <g clipPath={`url(#${clipId})`}>
          <path
            d={path}
            fill="none"
            stroke={isDark ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.48)"}
            strokeWidth="10"
          />
          <path
            d={path}
            fill="none"
            stroke={rimColor}
            strokeWidth="2.8"
            opacity={isDark ? 0.34 : 0.85}
          />

          {/* Primary curved top-left wet glint */}
          <path
            d={`M ${glint1StartX} ${glintY + 3} Q ${glint1StartX + 10} ${glintY - 1}, ${glint1EndX} ${glintY}`}
            fill="none"
            stroke={isDark ? "rgba(255,255,255,0.68)" : "rgba(255,255,255,0.98)"}
            strokeWidth={shape === "circle" ? "2.4" : "3"}
            strokeLinecap="round"
          />

          {/* Companion short dash glint */}
          {w > 95 && glint2EndX > glint2StartX + 4 && (
            <path
              d={`M ${glint2StartX} ${glintY} L ${glint2EndX} ${glintY}`}
              fill="none"
              stroke={isDark ? "rgba(255,255,255,0.58)" : "rgba(255,255,255,0.94)"}
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          )}

          {/* Subtle glowing bottom edge */}
          {w > 110 && h > 36 && (
            <path
              d={`M ${Math.round(w * 0.24)} ${h - 6.5} L ${Math.round(w * 0.72)} ${h - 6.5}`}
              fill="none"
              stroke={isDark ? "rgba(255,255,255,0.28)" : "rgba(255,255,255,0.88)"}
              strokeWidth="2"
              strokeLinecap="round"
            />
          )}
        </g>
      </svg>

      <div className={`relative z-10 ${contentClassName}`}>{children}</div>
    </div>
  );
}
