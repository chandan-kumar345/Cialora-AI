"use client";

import React, { useId } from "react";
import type { RoleIconKey } from "./cialoraData";

/**
 * High-craft glossy multi-tone SVG icons sculpted specifically for Cielora's
 * marketing workflows (Campaigns, Viral Reels, Ads Run, Messaging, Automation,
 * Leads, Promotion, Social Studio, Analytics, etc.).
 */
export function BestIcon({
  icon,
  className = "h-5 w-5",
  accentA = "#7C3AED",
  accentB = "#EC4899",
}: {
  icon: RoleIconKey;
  className?: string;
  accentA?: string;
  accentB?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const gradId = `bi-${uid}`;

  const renderGlyph = () => {
    switch (icon) {
      case "megaphone":
        return (
          <>
            <path
              d="M4 10.5a2 2 0 0 1 2-2h3.6l7.8-3.4A1.5 1.5 0 0 1 19.5 6.5v11a1.5 1.5 0 0 1-2.1 1.4L9.6 15.5H6a2 2 0 0 1-2-2v-3Z"
              fill={`url(#${gradId})`}
              stroke="rgba(255,255,255,0.88)"
              strokeWidth="1.4"
            />
            <path
              d="M6.8 15.5 8.5 20a1.3 1.3 0 0 0 2.4-.2l.7-3.6"
              fill={accentB}
              stroke="rgba(255,255,255,0.8)"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </>
        );
      case "reels":
        return (
          <>
            <rect
              x="4"
              y="3.5"
              width="16"
              height="17"
              rx="4.5"
              fill={`url(#${gradId})`}
              stroke="rgba(255,255,255,0.9)"
              strokeWidth="1.4"
            />
            <path
              d="M4.5 8h15M8.5 4l2 4M13.5 4l2 4"
              stroke="rgba(255,255,255,0.85)"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <path
              d="M10.2 11.2 15.5 14l-5.3 2.8v-5.6Z"
              fill="#FFFFFF"
              stroke="#FFFFFF"
              strokeWidth="1"
              strokeLinejoin="round"
            />
          </>
        );
      case "ads":
        return (
          <>
            <circle
              cx="11.5"
              cy="12.5"
              r="8.2"
              fill={`url(#${gradId})`}
              stroke="rgba(255,255,255,0.9)"
              strokeWidth="1.4"
            />
            <circle
              cx="11.5"
              cy="12.5"
              r="4.6"
              fill="rgba(255,255,255,0.28)"
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
            <path
              d="m13 11 7-7M15.5 4H20v4.5"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        );
      case "message":
        return (
          <>
            <path
              d="M12 3.5c5.2 0 9 3.6 9 8s-3.8 8-9 8c-1.5 0-2.9-.3-4.1-.8L4 20.5l1-3.6C4 15.4 3 13.6 3 11.5c0-4.4 3.8-8 9-8Z"
              fill={`url(#${gradId})`}
              stroke="rgba(255,255,255,0.88)"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <circle cx="8.5" cy="11.5" r="1.35" fill="#FFFFFF" />
            <circle cx="12" cy="11.5" r="1.35" fill="#FFFFFF" />
            <circle cx="15.5" cy="11.5" r="1.35" fill="#FFFFFF" />
          </>
        );
      case "automation":
        return (
          <>
            <path
              d="m7.5 8-3.8 4 3.8 4M16.5 8l3.8 4-3.8 4"
              stroke={`url(#${gradId})`}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle
              cx="12"
              cy="12"
              r="4.2"
              fill={`url(#${gradId})`}
              stroke="#FFFFFF"
              strokeWidth="1.4"
            />
            <circle cx="10.8" cy="10.8" r="1.1" fill="#FFFFFF" />
          </>
        );
      case "leads":
        return (
          <>
            <path
              d="M6.5 5v6.8a5.5 5.5 0 0 0 11 0V5h-3.6v6.8a1.9 1.9 0 0 1-3.8 0V5H6.5Z"
              fill={`url(#${gradId})`}
              stroke="rgba(255,255,255,0.9)"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <path
              d="M6.5 8h3.6M13.9 8h3.6"
              stroke="#FFFFFF"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </>
        );
      case "promotion":
        return (
          <>
            <path
              d="M12 2.8 14.5 5l3.3-.4.8 3.2 2.8 1.7-1.1 3.1 1.1 3.1-2.8 1.7-.8 3.2-3.3-.4-2.5 2.2-2.5-2.2-3.3.4-.8-3.2-2.8-1.7 1.1-3.1-1.1-3.1 2.8-1.7.8-3.2 3.3.4L12 2.8Z"
              fill={`url(#${gradId})`}
              stroke="rgba(255,255,255,0.9)"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
            <path
              d="m9.5 14.5 5-5"
              stroke="#FFFFFF"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <circle cx="9.6" cy="9.6" r="1.2" fill="#FFFFFF" />
            <circle cx="14.4" cy="14.4" r="1.2" fill="#FFFFFF" />
          </>
        );
      case "social":
        return (
          <>
            <rect
              x="3.5"
              y="4.5"
              width="17"
              height="15"
              rx="4.8"
              fill={`url(#${gradId})`}
              stroke="rgba(255,255,255,0.9)"
              strokeWidth="1.4"
            />
            <circle
              cx="12"
              cy="12"
              r="3.8"
              fill="rgba(255,255,255,0.28)"
              stroke="#FFFFFF"
              strokeWidth="1.7"
            />
            <circle cx="17" cy="7.6" r="1.2" fill="#FFFFFF" />
          </>
        );
      case "chart":
        return (
          <>
            <rect
              x="3.5"
              y="3.5"
              width="17"
              height="17"
              rx="4.5"
              fill={`url(#${gradId})`}
              stroke="rgba(255,255,255,0.88)"
              strokeWidth="1.4"
            />
            <rect x="7" y="12" width="2.6" height="5" rx="1.2" fill="#FFFFFF" />
            <rect x="10.8" y="9" width="2.6" height="8" rx="1.2" fill="#FFFFFF" />
            <rect x="14.6" y="6.8" width="2.6" height="10.2" rx="1.2" fill="#FFFFFF" />
          </>
        );
      case "pen":
        return (
          <>
            <path
              d="m12 3 6.5 7.5-4 10.5h-5l-4-10.5L12 3Z"
              fill={`url(#${gradId})`}
              stroke="rgba(255,255,255,0.88)"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <path d="M12 3v7.5" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="12" cy="11.8" r="1.5" fill="#FFFFFF" />
          </>
        );
      case "mail":
        return (
          <>
            <rect
              x="3"
              y="5"
              width="18"
              height="14"
              rx="4"
              fill={`url(#${gradId})`}
              stroke="rgba(255,255,255,0.88)"
              strokeWidth="1.4"
            />
            <path
              d="m4.5 7 7.5 6 7.5-6"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        );
      case "zap":
        return (
          <path
            d="M13.5 2.5 4.8 13.5h6.2l-1.5 8 9.7-11h-6.2l.5-8Z"
            fill={`url(#${gradId})`}
            stroke="rgba(255,255,255,0.9)"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        );
      case "palette":
        return (
          <>
            <path
              d="M12 3.2c4.9 0 8.8 3.6 8.8 8.2 0 2.6-1.8 4-4 4h-1.3c-.9 0-1.5.7-1.3 1.6.3 1.2-.6 2.8-2.2 2.8-4.9 0-8.8-3.8-8.8-8.4S7.1 3.2 12 3.2Z"
              fill={`url(#${gradId})`}
              stroke="rgba(255,255,255,0.9)"
              strokeWidth="1.4"
            />
            <circle cx="8.2" cy="10.4" r="1.3" fill="#FFFFFF" />
            <circle cx="12" cy="7.6" r="1.3" fill="#FFFFFF" />
            <circle cx="15.8" cy="10.4" r="1.3" fill="#FFFFFF" />
          </>
        );
      case "globe":
        return (
          <>
            <circle
              cx="12"
              cy="12"
              r="8.8"
              fill={`url(#${gradId})`}
              stroke="rgba(255,255,255,0.9)"
              strokeWidth="1.4"
            />
            <ellipse
              cx="12"
              cy="12"
              rx="4.2"
              ry="8.6"
              fill="none"
              stroke="rgba(255,255,255,0.85)"
              strokeWidth="1.4"
            />
            <path d="M3.6 12h16.8" stroke="rgba(255,255,255,0.85)" strokeWidth="1.4" />
          </>
        );
      case "heart":
        return (
          <path
            d="M12 20.4s-7.5-4.7-7.5-10.2A4.6 4.6 0 0 1 12 6.8a4.6 4.6 0 0 1 7.5 3.4c0 5.5-7.5 10.2-7.5 10.2Z"
            fill={`url(#${gradId})`}
            stroke="rgba(255,255,255,0.9)"
            strokeWidth="1.4"
          />
        );
      case "rocket":
        return (
          <>
            <path
              d="M12 2.8c3.6 2.8 4.8 7 4.4 11.4l2.4 2.8-3.8.6-1 2.4h-4l-1-2.4-3.8-.6 2.4-2.8C7.2 9.8 8.4 5.6 12 2.8Z"
              fill={`url(#${gradId})`}
              stroke="rgba(255,255,255,0.9)"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <circle cx="12" cy="10.2" r="2" fill="#FFFFFF" />
          </>
        );
      case "search":
        return (
          <>
            <circle
              cx="10.5"
              cy="10.5"
              r="6.8"
              fill={`url(#${gradId})`}
              stroke="rgba(255,255,255,0.9)"
              strokeWidth="1.6"
            />
            <path
              d="m15.6 15.6 4.6 4.6"
              stroke={accentB}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          </>
        );
      case "crown":
        return (
          <path
            d="M3.8 18.2 5 8.2l4.5 4L12 5.5l2.5 6.7 4.5-4 1.2 10H3.8Z"
            fill={`url(#${gradId})`}
            stroke="rgba(255,255,255,0.9)"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        );
      case "bot":
      default:
        return (
          <>
            <rect
              x="4"
              y="6.5"
              width="16"
              height="12.5"
              rx="5"
              fill={`url(#${gradId})`}
              stroke="rgba(255,255,255,0.9)"
              strokeWidth="1.4"
            />
            <path d="M12 3.2v3.3" stroke={accentA} strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="9.2" cy="12.6" r="1.5" fill="#FFFFFF" />
            <circle cx="14.8" cy="12.6" r="1.5" fill="#FFFFFF" />
          </>
        );
    }
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${className} shrink-0 overflow-visible`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={accentA} />
          <stop offset="100%" stopColor={accentB} />
        </linearGradient>
      </defs>
      {renderGlyph()}
    </svg>
  );
}
