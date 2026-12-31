"use client";

import React from "react";

export function InstagramBrandBadge({
  size = "md",
  className = "",
}: {
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}) {
  const dim =
    size === "xs"
      ? "h-5 w-5 rounded-[6px]"
      : size === "sm"
        ? "h-7 w-7 rounded-[9px]"
        : size === "lg"
          ? "h-14 w-14 rounded-[18px]"
          : "h-9 w-9 rounded-[11px]";

  const gradId = `igGrad_${size}`;
  const topGradId = `igTopGrad_${size}`;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden shadow-sm ${dim} ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <defs>
          <radialGradient id={gradId} cx="30%" cy="107%" r="150%">
            <stop offset="0%" stopColor="#FDF497" />
            <stop offset="5%" stopColor="#FDF497" />
            <stop offset="45%" stopColor="#FD5949" />
            <stop offset="60%" stopColor="#D6249F" />
            <stop offset="90%" stopColor="#285AEB" />
          </radialGradient>
          <radialGradient id={topGradId} cx="28%" cy="-10%" r="72%">
            <stop offset="0%" stopColor="#4E60D3" stopOpacity="0.88" />
            <stop offset="55%" stopColor="#8F39CE" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#D6249F" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="64" height="64" fill={`url(#${gradId})`} />
        <rect width="64" height="64" fill={`url(#${topGradId})`} />
        <rect
          x="13.5"
          y="13.5"
          width="37"
          height="37"
          rx="11"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="4.6"
        />
        <circle
          cx="32"
          cy="32"
          r="9.2"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="4.6"
        />
        <circle cx="42.4" cy="21.6" r="2.6" fill="#FFFFFF" />
      </svg>
    </span>
  );
}

export function FacebookBrandBadge({
  size = "md",
  className = "",
}: {
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}) {
  const dim =
    size === "xs"
      ? "h-5 w-5 rounded-md"
      : size === "sm"
        ? "h-7 w-7 rounded-lg"
        : size === "lg"
          ? "h-14 w-14 rounded-2xl"
          : "h-9 w-9 rounded-xl";

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center bg-[#1877F2] text-white shadow-xs ${dim} ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" fill="currentColor" className="h-[68%] w-[68%]">
        <path d="M13.8 21v-7.6h2.55l.38-2.96H13.8V8.55c0-.86.24-1.44 1.47-1.44h1.57V4.46c-.27-.04-1.2-.12-2.29-.12-2.27 0-3.82 1.38-3.82 3.92v2.18H8.15v2.96h2.58V21h3.07Z" />
      </svg>
    </span>
  );
}

export function MetaBrandEmblem({
  className = "h-12 w-16",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 64 38"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="metaLoopGrad" x1="4" y1="6" x2="60" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0EA5E9" />
          <stop offset="50%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#7C3AED" />
        </linearGradient>
      </defs>
      <path
        d="M17.5 8C10.5 8 5.5 14.5 5.5 21.8C5.5 27.6 9.2 31.2 13.9 31.2C18.8 31.2 22.8 26.2 28.4 17.5L31.4 12.9C35.2 7.4 39.2 5.2 44.3 5.2C51.9 5.2 58.5 12.1 58.5 20.6C58.5 27.2 54.4 31.4 49.1 31.4C44.2 31.4 40.3 27.2 35.6 19.6L32.8 15.1"
        stroke="url(#metaLoopGrad)"
        strokeWidth="5.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M32 18.8C27.2 26.6 22.8 31.2 16.5 31.2"
        stroke="url(#metaLoopGrad)"
        strokeWidth="5.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function LinkedInBrandBadge({
  size = "md",
  className = "",
}: {
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}) {
  const dim =
    size === "xs"
      ? "h-5 w-5 rounded-md"
      : size === "sm"
        ? "h-7 w-7 rounded-lg"
        : size === "lg"
          ? "h-14 w-14 rounded-2xl"
          : "h-9 w-9 rounded-xl";

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center bg-[#0A66C2] text-white shadow-xs ${dim} ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" fill="currentColor" className="h-[62%] w-[62%]">
        <path d="M6.94 8.5H3.56V19.5H6.94V8.5ZM5.25 3.5C4.14 3.5 3.25 4.39 3.25 5.5C3.25 6.6 4.14 7.5 5.25 7.5C6.35 7.5 7.25 6.6 7.25 5.5C7.25 4.39 6.35 3.5 5.25 3.5ZM20.44 13.02C20.44 9.88 18.76 8.22 16.06 8.22C14.34 8.22 13.43 9.18 12.96 9.93V8.5H9.6C9.64 9.48 9.6 19.5 9.6 19.5H12.98V13.36C12.98 13.02 13.01 12.69 13.11 12.45C13.38 11.78 13.99 11.09 15.02 11.09C16.37 11.09 16.95 12.11 16.95 13.6V19.5H20.33L20.44 13.02Z" />
      </svg>
    </span>
  );
}
