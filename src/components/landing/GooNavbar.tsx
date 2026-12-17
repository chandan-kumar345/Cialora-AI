"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { CieloraJellyLogo } from "./CieloraJellyLogo";
import { GooSurface } from "./GooSurface";
import type { RolePalette } from "./cialoraData";

export interface NavItem {
  id: string;
  label: string;
  href: string;
  hideOnTablet?: boolean;
}

export function GooNavbar({
  activeId,
  palette,
  isAuthenticated = false,
  mode = "home",
}: {
  activeId?: string;
  palette: RolePalette;
  isAuthenticated?: boolean;
  mode?: "home" | "subpage";
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  // Exact 4-link centered header cadence matching Jellico
  const navItems: NavItem[] =
    mode === "home"
      ? [
          { id: "who", label: "Who it becomes", href: "#who" },
          { id: "day", label: "What it does", href: "#day", hideOnTablet: true },
          { id: "team", label: "How it splits", href: "#team" },
          { id: "questions", label: "Questions", href: "#questions", hideOnTablet: true },
        ]
      : [
          { id: "home", label: "Overview", href: "/" },
          { id: "features", label: "Modules", href: "/features" },
          { id: "use-cases", label: "Playbooks", href: "/use-cases" },
          { id: "pricing", label: "Pricing", href: "/pricing" },
        ];

  const beadBg = palette.spot;

  return (
    <header className="fixed inset-x-0 top-[14px] z-50 px-4 sm:px-6">
      {/* Centered 950px capsule exactly matching Jellico's floating header width */}
      <div className="mx-auto max-w-[950px]">
        <GooSurface
          variant="light"
          shape="pill"
          bulge={1.6}
          className="backdrop-blur-md"
          contentClassName="flex h-[58px] items-center justify-between gap-2 px-4 sm:h-[64px] sm:px-7"
        >
          {/* Left: Official Cielora AI Jelly Logo */}
          <Link
            href={mode === "home" ? "#be" : "/"}
            className="flex shrink-0 items-center rounded-full py-1 focus:outline-none"
          >
            <CieloraJellyLogo
              size="sm"
              showWordmark
              showTagline={false}
              inkColor={palette.ink}
              mutedColor={palette.muted}
            />
          </Link>

          {/* Center: 4 Clean Links with Pastel Translucent .bead Highlight */}
          <nav
            aria-label="On this page"
            className="hidden items-center md:flex"
          >
            {navItems.map((item) => {
              const isActive =
                activeId === item.id ||
                (mode === "home" && activeId === "boss" && item.id === "team");
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  aria-current={isActive ? "true" : undefined}
                  className={`relative rounded-full px-4 py-2 text-[14.5px] font-semibold tracking-tight whitespace-nowrap transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    item.hideOnTablet ? "hidden lg:inline-flex" : "inline-flex"
                  }`}
                  style={{
                    color: palette.ink,
                    backgroundColor: isActive ? beadBg : "transparent",
                    boxShadow: isActive
                      ? "inset 0 1px 0 rgba(255,255,255,0.72), 0 2px 10px -2px rgba(15,23,42,0.06)"
                      : "none",
                  }}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Right: Glossy Dark Goo CTA Pill ("Get Cielora") */}
          <div className="flex shrink-0 items-center gap-2">
            <Link
              href={isAuthenticated ? "/dashboard" : "/register"}
              className="block focus:outline-none"
            >
              <GooSurface
                variant="dark"
                shape="pill"
                interactive
                tintColor={palette.darkPillEdge}
                accentColor={palette.darkPill}
                contentClassName="flex h-[42px] items-center justify-center px-5 sm:h-[46px] sm:px-6"
              >
                <span className="font-display text-[15px] font-extrabold tracking-tight text-white">
                  {isAuthenticated ? "Dashboard" : "Get Cielora"}
                </span>
              </GooSurface>
            </Link>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileOpen}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/75 bg-white/65 transition-transform active:scale-95 md:hidden"
              style={{ color: palette.ink }}
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </GooSurface>

        {/* Mobile Drawer Menu */}
        {mobileOpen && (
          <div className="mt-2 md:hidden">
            <GooSurface
              variant="light"
              shape="card"
              className="backdrop-blur-lg"
              contentClassName="p-3"
            >
              <div className="grid grid-cols-2 gap-1.5">
                {navItems.map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className="rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition-colors"
                    style={{
                      color: palette.ink,
                      backgroundColor:
                        activeId === item.id
                          ? beadBg
                          : "rgba(255,255,255,0.65)",
                    }}
                  >
                    {item.label}
                  </Link>
                ))}
                <Link
                  href="/features"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-2xl bg-white/65 px-3.5 py-2.5 text-sm font-semibold"
                  style={{ color: palette.ink }}
                >
                  Modules
                </Link>
                <Link
                  href="/pricing"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-2xl bg-white/65 px-3.5 py-2.5 text-sm font-semibold"
                  style={{ color: palette.ink }}
                >
                  Pricing
                </Link>
                {!isAuthenticated && (
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    className="rounded-2xl bg-white/65 px-3.5 py-2.5 text-sm font-semibold"
                    style={{ color: palette.ink }}
                  >
                    Sign in
                  </Link>
                )}
              </div>
            </GooSurface>
          </div>
        )}
      </div>
    </header>
  );
}
