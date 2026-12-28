"use client";

import React from "react";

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
      {/* 3D Candy-Jelly C + AI Spark Brand Icon */}
      {renderIcon && (
        <img
          src="/images/cielora-icon.png"
          alt="Cielora AI"
          draggable={false}
          className={`${markSize} shrink-0 rounded-[24%] object-cover shadow-[0_6px_14px_-6px_rgba(91,33,182,0.34)] transition-transform duration-300 ease-[cubic-bezier(0.22,1.3,0.36,1)] group-hover:scale-105 group-hover:-rotate-3`}
        />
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
