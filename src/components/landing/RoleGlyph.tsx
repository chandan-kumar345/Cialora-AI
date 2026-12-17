"use client";

import React from "react";
import type { RoleIconKey } from "./cialoraData";
import { BestIcon } from "./BestIcons";

export function RoleGlyph({
  icon,
  className = "h-5 w-5",
  accentA = "#FFFFFF",
  accentB = "#E9D5FF",
}: {
  icon: RoleIconKey;
  className?: string;
  strokeWidth?: number;
  accentA?: string;
  accentB?: string;
}) {
  return (
    <BestIcon
      icon={icon}
      className={className}
      accentA={accentA}
      accentB={accentB}
    />
  );
}
