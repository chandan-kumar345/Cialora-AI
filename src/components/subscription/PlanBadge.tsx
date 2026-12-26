"use client";

import React from "react";
import { Crown, Rocket, Sparkles } from "lucide-react";
import type { PlanTier } from "@/lib/subscription-plans";

const TIER_STYLES: Record<
  PlanTier,
  { cls: string; label: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  STARTER: {
    cls: "border-white bg-gradient-to-r from-sky-500 to-violet-500 text-white",
    label: "Starter",
    Icon: Rocket,
  },
  PRO: {
    cls: "border-white bg-gradient-to-r from-pink-500 via-fuchsia-500 to-violet-600 text-white",
    label: "Pro",
    Icon: Sparkles,
  },
  ENTERPRISE: {
    cls: "border-white bg-gradient-to-r from-emerald-500 via-teal-500 to-indigo-600 text-white",
    label: "Enterprise",
    Icon: Crown,
  },
};

export function PlanBadge({
  tier,
  size = "sm",
}: {
  tier: string;
  size?: "xs" | "sm" | "md";
}) {
  const normalized: PlanTier =
    tier === "ENTERPRISE" ? "ENTERPRISE" : tier === "PRO" ? "PRO" : "STARTER";
  const cfg = TIER_STYLES[normalized];
  const Icon = cfg.Icon;
  const pad =
    size === "xs"
      ? "px-2 py-0.5 text-[9.5px]"
      : size === "md"
        ? "px-3.5 py-1.5 text-xs"
        : "px-2.5 py-1 text-[10.5px]";

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-black shadow-xs ${pad} ${cfg.cls}`}
    >
      <Icon className={size === "xs" ? "h-2.5 w-2.5" : "h-3 w-3"} />
      <span>{cfg.label}</span>
    </span>
  );
}
