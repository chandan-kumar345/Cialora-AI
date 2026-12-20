"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

interface BeadState {
  left: number;
  width: number;
  height: number;
  opacity: number;
  animate: boolean;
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
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [bead, setBead] = useState<BeadState>({
    left: 0,
    width: 0,
    height: 0,
    opacity: 0,
    animate: false,
  });

  const shellRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const linkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const beadVisibleRef = useRef(false);
  const reducedMotionRef = useRef(false);

  // Exact 4-link centered header cadence matching Jellico
  const navItems: NavItem[] = useMemo(
    () =>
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
          ],
    [mode]
  );

  const beadBg = palette.spot;
  // Exact Jellico section highlight behavior: illuminate "Who it becomes" (#who) & "How it splits" (#team),
  // plus What it does (#day) / Questions (#questions) when active on wide desktop or hovered
  const effectiveActiveId =
    mode === "home" && activeId === "boss" ? "team" : activeId;
  const targetBeadId = hoveredId ?? effectiveActiveId ?? null;

  useEffect(() => {
    reducedMotionRef.current = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
  }, []);

  const syncBead = useCallback((id: string | null) => {
    const el = id ? linkRefs.current[id] : null;
    if (!el || el.offsetWidth === 0) {
      beadVisibleRef.current = false;
      setBead((prev) => (prev.opacity === 0 ? prev : { ...prev, opacity: 0, animate: false }));
      return;
    }

    const shouldAnimate = beadVisibleRef.current && !reducedMotionRef.current;
    beadVisibleRef.current = true;
    setBead({
      left: el.offsetLeft,
      width: el.offsetWidth,
      height: el.offsetHeight,
      opacity: 1,
      animate: shouldAnimate,
    });
  }, []);

  useEffect(() => {
    syncBead(targetBeadId);
  }, [targetBeadId, navItems, syncBead]);

  useEffect(() => {
    const handleResize = () => syncBead(targetBeadId);
    window.addEventListener("resize", handleResize);
    let cancelled = false;
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) syncBead(targetBeadId);
      });
    }
    return () => {
      cancelled = true;
      window.removeEventListener("resize", handleResize);
    };
  }, [targetBeadId, syncBead]);

  const handleShellPointerEnter = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || reducedMotionRef.current) return;
    const el = shellRef.current;
    if (!el) return;
    el.dataset.squish = "false";
    // Force reflow so rapid re-entries replay the subtle silicone squish cleanly
    void el.offsetWidth;
    el.dataset.squish = "true";
    el.style.setProperty("--hdr-sheen-o", "1");
  };

  const handleShellPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || reducedMotionRef.current) return;
    const el = shellRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const px = Math.min(Math.max(e.clientX - rect.left, 0), rect.width);
    const py = Math.min(Math.max(e.clientY - rect.top, 0), rect.height);
    const nx = (px / rect.width - 0.5) * 2;
    const ny = (py / rect.height - 0.5) * 2;

    el.style.setProperty("--hdr-mx", `${px.toFixed(1)}px`);
    el.style.setProperty("--hdr-my", `${py.toFixed(1)}px`);
    el.style.setProperty("--hdr-tx", `${(nx * 3.5).toFixed(2)}px`);
    el.style.setProperty("--hdr-ty", `${(ny * 2.2).toFixed(2)}px`);
    el.style.setProperty("--hdr-sheen-o", "1");
  };

  const handleShellPointerLeave = () => {
    setHoveredId(null);
    const el = shellRef.current;
    if (!el) return;
    el.style.setProperty("--hdr-tx", "0px");
    el.style.setProperty("--hdr-ty", "0px");
    el.style.setProperty("--hdr-sheen-o", "0");
  };

  return (
    <header className="fixed inset-x-0 top-[10px] z-50 px-[clamp(12px,3.4vw,48px)] sm:top-[14px]">
      {/* Centered 950px capsule matching Jellico exact geometry & concentric CTA nesting */}
      <div
        ref={shellRef}
        onPointerEnter={handleShellPointerEnter}
        onPointerMove={handleShellPointerMove}
        onPointerLeave={handleShellPointerLeave}
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget && shellRef.current) {
            shellRef.current.dataset.squish = "false";
          }
        }}
        className="goo-navbar-shell mx-auto max-w-[950px]"
        style={
          {
            "--nav-bead-bg": beadBg,
            "--nav-jelly": palette.spot,
          } as React.CSSProperties
        }
      >
        <GooSurface
          variant="light"
          shape="pill"
          jellyColor={palette.spot}
          bulge={1.4}
          className="backdrop-blur-md"
          contentClassName="relative flex h-[54px] items-center justify-between gap-2 pl-4 pr-1.5 sm:h-[64px] sm:gap-3 sm:pl-[28px] sm:pr-[9px]"
        >
          {/* Cursor-following wet-glass specular sheen clipped inside the capsule */}
          <span
            aria-hidden="true"
            className="goo-navbar-sheen pointer-events-none absolute inset-0 rounded-full"
          />

          {/* Left: Clean Chunky Wordmark matching Jellico Header */}
          <Link
            href={mode === "home" ? "#be" : "/"}
            className="jelly-nav-item relative z-10 flex shrink-0 items-center rounded-full focus:outline-none"
          >
            <CieloraJellyLogo
              size="sm"
              showWordmark
              solidWordmark
              showTagline={false}
              inkColor={palette.ink}
              mutedColor={palette.muted}
            />
          </Link>

          {/* Center: Clean Nav Links with Tinted Liquid Bead Highlight */}
          <nav
            ref={navRef}
            aria-label="On this page"
            onPointerLeave={() => setHoveredId(null)}
            className="relative z-10 hidden items-center md:flex"
          >
            <span
              aria-hidden="true"
              className="goo-navbar-bead pointer-events-none absolute top-[2px] bottom-[2px] left-0 rounded-full"
              style={{
                width: `${bead.width}px`,
                opacity: bead.opacity,
                transform: `translate3d(${bead.left}px, 0, 0)`,
                transition: bead.animate
                  ? "transform 240ms cubic-bezier(0.22, 1.38, 0.36, 1), width 220ms cubic-bezier(0.22, 1.38, 0.36, 1), opacity 140ms ease"
                  : "transform 160ms cubic-bezier(0.22, 1.4, 0.36, 1), opacity 140ms ease",
              }}
            />

            {navItems.map((item) => {
              const isActive = effectiveActiveId === item.id;
              return (
                <Link
                  key={item.id}
                  ref={(el) => {
                    linkRefs.current[item.id] = el;
                  }}
                  href={item.href}
                  aria-current={isActive ? "true" : undefined}
                  onPointerEnter={() => setHoveredId(item.id)}
                  onFocus={() => setHoveredId(item.id)}
                  onBlur={() => setHoveredId(null)}
                  className={`jelly-nav-item relative z-10 rounded-full px-[14px] text-[16px] leading-[46px] font-bold tracking-[-0.01em] whitespace-nowrap focus:outline-none lg:px-[17px] lg:text-[17.5px] ${
                    item.hideOnTablet ? "hidden lg:inline-flex" : "inline-flex"
                  }`}
                  style={{
                    color: palette.ink,
                  }}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Right: Glossy Dark Concentric CTA Pill ("Get Cielora" / "Dashboard") */}
          <div className="relative z-10 flex shrink-0 items-center gap-2">
            <Link
              href={isAuthenticated ? "/dashboard" : "/register"}
              className="jelly-cta-pill block rounded-full focus:outline-none"
            >
              <GooSurface
                variant="dark"
                shape="pill"
                jellyColor={palette.spot}
                tintColor={palette.darkPillEdge}
                accentColor={palette.darkPill}
                contentClassName="flex h-[40px] items-center justify-center px-4 sm:h-[46px] sm:px-[24px]"
              >
                <span className="font-display text-[15px] leading-[40px] font-normal tracking-tight whitespace-nowrap text-white sm:text-[19px] sm:leading-[46px]">
                  {isAuthenticated ? "Dashboard" : "Get Cielora"}
                </span>
              </GooSurface>
            </Link>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileOpen}
              className="jelly-nav-item inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/75 bg-white/65 transition-transform active:scale-95 md:hidden"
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
