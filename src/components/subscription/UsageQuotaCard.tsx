"use client";

import React from "react";
import { QUOTA_LABELS, type QuotaKey } from "@/lib/subscription-plans";

export interface QuotaMetricItem {
  key: QuotaKey;
  used: number;
  limit: number | null;
  percentUsed: number;
  isWarning: boolean;
  isExceeded: boolean;
}

export function UsageQuotaCard({
  item,
  delayMs = 0,
}: {
  item: QuotaMetricItem;
  delayMs?: number;
}) {
  const meta = QUOTA_LABELS[item.key];
  const unlimited = item.limit === null;
  const ratio = unlimited ? 0.14 : Math.max(item.used > 0 ? 0.04 : 0, item.percentUsed / 100);

  const barTone = item.isExceeded
    ? "bg-gradient-to-r from-rose-500 to-pink-600"
    : item.isWarning
      ? "bg-gradient-to-r from-amber-400 to-orange-500"
      : unlimited
        ? "bg-gradient-to-r from-emerald-400 to-teal-500"
        : "bg-gradient-to-r from-violet-500 to-fuchsia-500";

  const surfaceTone = item.isExceeded
    ? "jelly-card-rose"
    : item.isWarning
      ? "jelly-card-amber"
      : unlimited
        ? "jelly-card-mint"
        : "jelly-card-violet";

  return (
    <div
      style={{ "--je-delay": `${Math.min(delayMs, 280)}ms` } as React.CSSProperties}
      className={`${surfaceTone} jelly-card-enter jelly-hover-lift rounded-[24px] p-4`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[11px] font-extrabold text-[#240B52]">
          {meta.label}
        </span>
        <span className="shrink-0 rounded-full bg-white/80 px-2 py-0.5 text-[9.5px] font-bold text-slate-500">
          {meta.period}
        </span>
      </div>

      <div className="mt-2 flex items-baseline justify-between gap-1">
        <p className="jelly-text-display text-[20px] text-[#240B52] tabular-nums">
          {item.used}
          <span className="ml-1 font-sans text-xs font-bold text-slate-500">
            / {unlimited ? "Unlimited" : item.limit}
          </span>
        </p>
        {!unlimited && (
          <span
            className={`text-[10.5px] font-black tabular-nums ${
              item.isExceeded
                ? "text-rose-700"
                : item.isWarning
                  ? "text-amber-800"
                  : "text-violet-700"
            }`}
          >
            {item.percentUsed}%
          </span>
        )}
      </div>

      <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/90">
        <div
          className={`h-full origin-left rounded-full transition-transform duration-300 ${barTone}`}
          style={{ transform: `scaleX(${Math.min(1, ratio)})` }}
        />
      </div>

      {item.isExceeded && (
        <p className="mt-1.5 text-[10px] font-bold text-rose-700">
          Limit reached — upgrade to keep creating.
        </p>
      )}
    </div>
  );
}
