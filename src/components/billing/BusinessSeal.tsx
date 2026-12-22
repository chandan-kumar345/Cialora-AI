"use client";

import React, { useId } from "react";

export function BusinessSeal({
  label,
  subLabel = "AUTHORIZED",
  color = "#1d4ed8",
  size = 86,
  className = "",
}: {
  label: string;
  subLabel?: string;
  color?: string;
  size?: number;
  className?: string;
}) {
  const reactId = useId().replace(/:/g, "");
  const topPathId = `seal-top-${reactId}`;
  const botPathId = `seal-bot-${reactId}`;
  const cleanLabel = (label || "BUSINESS").trim().toUpperCase().slice(0, 26);
  const year = new Date().getFullYear();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      aria-label={`${label} official seal`}
      className={`select-none pointer-events-none ${className}`}
      style={{ color }}
    >
      <defs>
        <path
          id={topPathId}
          d="M 18,60 A 42,42 0 1,1 102,60"
          fill="none"
        />
        <path
          id={botPathId}
          d="M 102,60 A 42,42 0 1,1 18,60"
          fill="none"
        />
      </defs>

      {/* Outer crisp ring */}
      <circle
        cx="60"
        cy="60"
        r="55"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeOpacity="0.88"
      />
      <circle
        cx="60"
        cy="60"
        r="50"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray="2 2.5"
        strokeOpacity="0.72"
      />
      {/* Inner seal ring */}
      <circle
        cx="60"
        cy="60"
        r="31"
        fill="currentColor"
        fillOpacity="0.05"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeOpacity="0.82"
      />

      {/* Curved business name along top arc */}
      <text
        fill="currentColor"
        fontSize="8.5"
        fontWeight="800"
        letterSpacing="1.6"
        fillOpacity="0.92"
      >
        <textPath href={`#${topPathId}`} startOffset="50%" textAnchor="middle">
          {cleanLabel}
        </textPath>
      </text>

      {/* Curved bottom label */}
      <text
        fill="currentColor"
        fontSize="7.4"
        fontWeight="700"
        letterSpacing="1.5"
        fillOpacity="0.82"
      >
        <textPath href={`#${botPathId}`} startOffset="50%" textAnchor="middle">
          {`• ${subLabel.toUpperCase()} • ${year} •`}
        </textPath>
      </text>

      {/* Center stamp emblem */}
      <text
        x="60"
        y="55"
        textAnchor="middle"
        fill="currentColor"
        fontSize="8"
        fontWeight="900"
        letterSpacing="1.4"
      >
        ★ ★ ★
      </text>
      <text
        x="60"
        y="67"
        textAnchor="middle"
        fill="currentColor"
        fontSize="8.8"
        fontWeight="900"
        letterSpacing="1.2"
      >
        VERIFIED
      </text>
      <text
        x="60"
        y="76"
        textAnchor="middle"
        fill="currentColor"
        fontSize="6.5"
        fontWeight="700"
        letterSpacing="1.4"
        fillOpacity="0.8"
      >
        SIGNED
      </text>
    </svg>
  );
}
