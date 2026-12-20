"use client";

import React, { useId } from "react";

interface CieloraJellyLogoProps {
  size?: "sm" | "md" | "lg";
  showTagline?: boolean;
  showWordmark?: boolean;
  showIcon?: boolean;
  inkColor?: string;
  mutedColor?: string;
  solidWordmark?: boolean;
  className?: string;
}

export function CieloraJellyLogo({
  size = "md",
  showTagline = false,
  showWordmark = true,
  showIcon,
  inkColor = "#140B34",
  mutedColor = "#5B4A86",
  solidWordmark = false,
  className = "",
}: CieloraJellyLogoProps) {
  const renderIcon = showIcon ?? !showWordmark;
  const uid = useId().replace(/:/g, "");
  const gradMain = `cj-main-${uid}`;
  const gradInner = `cj-inner-${uid}`;
  const gradBar = `cj-bar-${uid}`;
  const gradArrow = `cj-arrow-${uid}`;
  const gradWord = `cj-word-${uid}`;
  const clipC = `cj-clip-${uid}`;
  const glowId = `cj-glow-${uid}`;

  const markSize =
    size === "sm"
      ? "h-9 w-9"
      : size === "lg"
        ? "h-16 w-16"
        : "h-11 w-11";

  const wordSize =
    size === "sm"
      ? "text-[22px] leading-[40px] whitespace-nowrap sm:text-[29px] sm:leading-[46px]"
      : size === "lg"
        ? "text-[36px]"
        : "text-[28px]";

  const tagSize =
    size === "sm"
      ? "text-[8.5px]"
      : size === "lg"
        ? "text-[11px]"
        : "text-[9.5px]";

  return (
    <div
      className={`group inline-flex items-center select-none ${
        size === "lg" ? "gap-3.5" : "gap-2.5"
      } ${className}`}
    >
      {/* Translucent 3D Jelly Emblem shown only in icon-only contexts (e.g. collapsed dock) or explicit showIcon */}
      {renderIcon && (
      <svg
        viewBox="0 0 120 120"
        className={`${markSize} shrink-0 overflow-visible transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-110 group-hover:-rotate-3`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradMain} x1="10%" y1="5%" x2="90%" y2="95%">
            <stop offset="0%" stopColor="#A855F7" />
            <stop offset="48%" stopColor="#6D28D9" />
            <stop offset="100%" stopColor="#0EA5E9" />
          </linearGradient>

          <radialGradient id={gradInner} cx="35%" cy="25%" r="75%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.68" />
            <stop offset="55%" stopColor="#C084FC" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.08" />
          </radialGradient>

          <linearGradient id={gradBar} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="100%" stopColor="#6366F1" />
          </linearGradient>

          <linearGradient id={gradArrow} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#9333EA" />
            <stop offset="55%" stopColor="#7C3AED" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>

          <linearGradient id={gradWord} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#7C3AED" />
            <stop offset="55%" stopColor="#6366F1" />
            <stop offset="100%" stopColor="#0EA5E9" />
          </linearGradient>

          <filter id={glowId} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow
              dx="0"
              dy="6"
              stdDeviation="5"
              floodColor="#6D28D9"
              floodOpacity="0.28"
            />
          </filter>

          <clipPath id={clipC}>
            <path d="M 88 26 A 42 42 0 1 0 88 94 L 71 78 A 20 20 0 1 1 71 42 Z" />
          </clipPath>
        </defs>

        <g filter={`url(#${glowId})`}>
          {/* 3 Plump Jelly Growth Bars inside the C */}
          <rect
            x="40"
            y="60"
            width="11"
            height="17"
            rx="5"
            fill={`url(#${gradBar})`}
            stroke="rgba(255,255,255,0.72)"
            strokeWidth="1.4"
          />
          <rect
            x="55"
            y="50"
            width="11"
            height="27"
            rx="5"
            fill={`url(#${gradBar})`}
            stroke="rgba(255,255,255,0.72)"
            strokeWidth="1.4"
          />
          <rect
            x="70"
            y="40"
            width="11"
            height="37"
            rx="5"
            fill={`url(#${gradBar})`}
            stroke="rgba(255,255,255,0.78)"
            strokeWidth="1.4"
          />

          {/* Tiny specular dots on each jelly bar */}
          <circle cx="44" cy="64" r="1.8" fill="#FFFFFF" opacity="0.85" />
          <circle cx="59" cy="54" r="1.8" fill="#FFFFFF" opacity="0.85" />
          <circle cx="74" cy="44" r="1.8" fill="#FFFFFF" opacity="0.85" />

          {/* Main Translucent Jelly C-Crescent */}
          <path
            d="M 88 26 A 42 42 0 1 0 88 94 L 71 78 A 20 20 0 1 1 71 42 Z"
            fill={`url(#${gradMain})`}
            fillOpacity="0.9"
            stroke="rgba(255,255,255,0.78)"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />

          {/* Clipped glossy jelly refraction inside the C */}
          <g clipPath={`url(#${clipC})`}>
            <path
              d="M 88 26 A 42 42 0 1 0 88 94 L 71 78 A 20 20 0 1 1 71 42 Z"
              fill={`url(#${gradInner})`}
            />
            {/* Top curved specular jelly streak */}
            <path
              d="M 24 44 C 31 23, 55 17, 78 24"
              fill="none"
              stroke="rgba(255,255,255,0.92)"
              strokeWidth="5.5"
              strokeLinecap="round"
            />
            {/* Bottom rim bounce light */}
            <path
              d="M 38 98 C 52 106, 69 103, 81 94"
              fill="none"
              stroke="rgba(255,255,255,0.52)"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          </g>

          {/* Sweeping Glossy Orbit Arrow across the C & bars */}
          <path
            d="M 10 68 C 14 91, 62 79, 96 42"
            fill="none"
            stroke={`url(#${gradArrow})`}
            strokeWidth="7.5"
            strokeLinecap="round"
          />
          <path
            d="M 14 70 C 20 87, 60 76, 92 43"
            fill="none"
            stroke="rgba(255,255,255,0.68)"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          {/* Plump Arrow Head */}
          <path
            d="M 86 35 L 105 31 L 99 50 Z"
            fill="#6D28D9"
            stroke="rgba(255,255,255,0.82)"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />

          {/* 4-Point Jelly Sparkle Star */}
          <path
            d="M 104 8 Q 105.2 17.5, 114 19 Q 105.2 20.5, 104 30 Q 102.8 20.5, 94 19 Q 102.8 17.5, 104 8 Z"
            fill="#8B5CF6"
            stroke="rgba(255,255,255,0.85)"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <circle cx="102.5" cy="17" r="1.5" fill="#FFFFFF" opacity="0.9" />
        </g>
      </svg>
      )}

      {showWordmark && (
        <div className="flex items-center gap-2.5">
          {renderIcon && size !== "sm" && (
            <span
              aria-hidden="true"
              className="h-8 w-px rounded-full opacity-25"
              style={{ backgroundColor: inkColor }}
            />
          )}

          <div className="leading-none">
            <div className={`font-display flex items-baseline gap-1 tracking-tight ${wordSize}`}>
              <span
                className={`transition-colors duration-500 ${solidWordmark ? "font-normal" : "font-black"}`}
                style={{ color: inkColor }}
              >
                Cielora
              </span>
              {solidWordmark ? (
                <span
                  className="font-normal transition-colors duration-500"
                  style={{ color: inkColor }}
                >
                  AI
                </span>
              ) : (
                <span
                  className="bg-clip-text font-black text-transparent"
                  style={{
                    backgroundImage: `linear-gradient(135deg, #7C3AED 0%, #6366F1 55%, #0EA5E9 100%)`,
                  }}
                >
                  AI
                </span>
              )}
            </div>

            {showTagline && (
              <p
                className={`mt-1 font-bold tracking-tight whitespace-nowrap transition-colors duration-500 ${tagSize}`}
                style={{ color: mutedColor }}
              >
                &mdash; Your Business. Beyond the Sky. &mdash;
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
