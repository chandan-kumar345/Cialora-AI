"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
} from "lucide-react";
import {
  PALETTES,
  RoleIconKey,
  RolePalette,
} from "@/components/landing/cialoraData";
import { CieloraJellyLogo } from "@/components/landing/CieloraJellyLogo";
import { GooSurface } from "@/components/landing/GooSurface";
import { JellyCanvas } from "@/components/landing/JellyCanvas";
import { clamp, hexToRgb, rgbCss } from "@/components/landing/jellyRenderer";
import { SplitHeadline } from "@/components/landing/SplitTextReveal";
import { GLOBAL_COUNTRIES, GLOBAL_CURRENCIES } from "@/lib/format";
import { isSafeRedirectPath } from "@/lib/security";

function easeOutCubic(x: number): number {
  const c = clamp(x, 0, 1);
  const inv = 1 - c;
  return 1 - inv * inv * inv;
}

const AUTH_PREWARM_ICONS: RoleIconKey[] = ["megaphone", "reels", "ads", "leads"];

const AUTH_NAV_LINKS = [
  { id: "features", label: "Modules", href: "/features" },
  { id: "pricing", label: "Pricing", href: "/pricing" },
];

type AuthMode = "login" | "register" | "forgot" | "reset";

interface AuthShowcasePreset {
  id: string;
  label: string;
  word: string;
  icon: RoleIconKey;
  palette: RolePalette;
}

const AUTH_CAPABILITIES: AuthShowcasePreset[] = [
  {
    id: "campaigns",
    label: "Campaigns",
    word: "CAMPAIGNS",
    icon: "megaphone",
    palette: PALETTES.lavender,
  },
  {
    id: "reels",
    label: "Viral Reels",
    word: "REELS",
    icon: "reels",
    palette: PALETTES.rose,
  },
  {
    id: "ads",
    label: "Ads Run",
    word: "ADS RUN",
    icon: "ads",
    palette: PALETTES.ice,
  },
  {
    id: "leads",
    label: "Leads & Auto",
    word: "LEADS",
    icon: "leads",
    palette: PALETTES.mint,
  },
];

export function AuthExperience({
  initialMode = "login",
  resetToken = "",
}: {
  initialMode?: AuthMode;
  resetToken?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [linkedinEnabled, setLinkedinEnabled] = useState(false);

  // Interactive Jelly Auth Showcase state
  const [capIdx, setCapIdx] = useState(0);
  const [morphSignal, setMorphSignal] = useState(0);

  // Full-viewport wavelength background color transition synced to jelly center
  const [settledBg, setSettledBg] = useState(AUTH_CAPABILITIES[0].palette.bg);
  const [wavePalette, setWavePalette] = useState<RolePalette>(
    AUTH_CAPABILITIES[0].palette
  );
  const waveCanvasRef = useRef<HTMLCanvasElement>(null);
  const jellyBoxRef = useRef<HTMLDivElement>(null);
  const waveInitRef = useRef(true);
  const waveAnimRef = useRef({
    progress: 1,
    toPal: AUTH_CAPABILITIES[0].palette,
    toRgb: hexToRgb(AUTH_CAPABILITIES[0].palette.bg),
    spotRgb: hexToRgb(AUTH_CAPABILITIES[0].palette.spot),
    headerFired: true,
    rafId: 0,
    originX: 400,
    originY: 360,
  });

  // Header shell sheen, squish & hover liquid bead state
  const headerShellRef = useRef<HTMLDivElement>(null);
  const navLinkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [hoveredNavId, setHoveredNavId] = useState<string | null>(null);
  const [navBead, setNavBead] = useState({
    left: 0,
    width: 0,
    opacity: 0,
    animate: false,
  });
  const beadVisibleRef = useRef(false);
  const reducedMotionRef = useRef(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  const [fullName, setFullName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [country, setCountry] = useState("US");
  const [currency, setCurrency] = useState("USD");
  const [locale, setLocale] = useState("en-US");
  const [timezone, setTimezone] = useState("UTC");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const activeCap = AUTH_CAPABILITIES[capIdx];
  const palette = wavePalette;

  useEffect(() => {
    reducedMotionRef.current = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
  }, []);

  const syncNavBead = useCallback((id: string | null) => {
    const el = id ? navLinkRefs.current[id] : null;
    if (!el || el.offsetWidth === 0) {
      beadVisibleRef.current = false;
      setNavBead((prev) =>
        prev.opacity === 0 ? prev : { ...prev, opacity: 0, animate: false }
      );
      return;
    }
    const shouldAnimate = beadVisibleRef.current && !reducedMotionRef.current;
    beadVisibleRef.current = true;
    setNavBead({
      left: el.offsetLeft,
      width: el.offsetWidth,
      opacity: 1,
      animate: shouldAnimate,
    });
  }, []);

  useEffect(() => {
    syncNavBead(hoveredNavId);
  }, [hoveredNavId, syncNavBead]);

  const handleHeaderEnter = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || reducedMotionRef.current) return;
    const el = headerShellRef.current;
    if (!el) return;
    el.dataset.squish = "false";
    void el.offsetWidth;
    el.dataset.squish = "true";
    el.style.setProperty("--hdr-sheen-o", "1");
  };

  const handleHeaderMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || reducedMotionRef.current) return;
    const el = headerShellRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const px = clamp(e.clientX - rect.left, 0, rect.width);
    const py = clamp(e.clientY - rect.top, 0, rect.height);
    const nx = (px / rect.width - 0.5) * 2;
    const ny = (py / rect.height - 0.5) * 2;
    el.style.setProperty("--hdr-mx", `${px.toFixed(1)}px`);
    el.style.setProperty("--hdr-my", `${py.toFixed(1)}px`);
    el.style.setProperty("--hdr-tx", `${(nx * 3.5).toFixed(2)}px`);
    el.style.setProperty("--hdr-ty", `${(ny * 2.2).toFixed(2)}px`);
    el.style.setProperty("--hdr-sheen-o", "1");
  };

  const handleHeaderLeave = () => {
    setHoveredNavId(null);
    const el = headerShellRef.current;
    if (!el) return;
    el.style.setProperty("--hdr-tx", "0px");
    el.style.setProperty("--hdr-ty", "0px");
    el.style.setProperty("--hdr-sheen-o", "0");
  };

  // Launch full-viewport undulating liquid color wave radiating outward from jelly center
  useEffect(() => {
    if (waveInitRef.current) {
      waveInitRef.current = false;
      return;
    }

    const nextPal = activeCap.palette;
    const anim = waveAnimRef.current;
    if (anim.rafId) {
      window.cancelAnimationFrame(anim.rafId);
      anim.rafId = 0;
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setWavePalette(nextPal);
      setSettledBg(nextPal.bg);
      return;
    }

    const canvas = waveCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) {
      setWavePalette(nextPal);
      setSettledBg(nextPal.bg);
      return;
    }

    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Originate wave from the exact screen center of the jelly
    const jellyRect = jellyBoxRef.current?.getBoundingClientRect();
    const wx = jellyRect ? jellyRect.left + jellyRect.width * 0.5 : width * 0.3;
    const wy = jellyRect ? jellyRect.top + jellyRect.height * 0.5 : height * 0.56;

    anim.originX = wx;
    anim.originY = wy;
    anim.progress = 0;
    anim.toPal = nextPal;
    anim.toRgb = hexToRgb(nextPal.bg);
    anim.spotRgb = hexToRgb(nextPal.spot);
    anim.headerFired = false;

    const maxRad =
      Math.max(
        Math.hypot(wx, wy),
        Math.hypot(width - wx, wy),
        Math.hypot(wx, height - wy),
        Math.hypot(width - wx, height - wy)
      ) * 1.12;
    const headerBottomY = width >= 640 ? 78 : 68;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const t = now / 1000;

      const curW = window.innerWidth;
      const curH = window.innerHeight;
      if (
        canvas.width !== Math.round(curW * dpr) ||
        canvas.height !== Math.round(curH * dpr)
      ) {
        canvas.width = Math.round(curW * dpr);
        canvas.height = Math.round(curH * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      anim.progress = clamp(anim.progress + dt * 1.48, 0, 1);
      const wEase = easeOutCubic(anim.progress);
      const baseRad = Math.max(48, 64 + wEase * maxRad);
      const waveAmp = Math.sin(wEase * Math.PI) * Math.min(58, curW * 0.05);

      const count = 48;
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i < count; i++) {
        const theta = (i / count) * Math.PI * 2;
        const ripple =
          Math.sin(theta * 3 + t * 1.8 - wEase * 3.0) * waveAmp +
          Math.cos(theta * 2 - t * 1.2) * (waveAmp * 0.52);
        const rr = Math.max(24, baseRad + ripple);
        pts.push({
          x: wx + Math.cos(theta) * rr,
          y: wy + Math.sin(theta) * rr,
        });
      }

      ctx.clearRect(0, 0, curW, curH);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(
        (pts[count - 1].x + pts[0].x) * 0.5,
        (pts[count - 1].y + pts[0].y) * 0.5
      );
      for (let i = 0; i < count; i++) {
        const nxt = pts[(i + 1) % count];
        ctx.quadraticCurveTo(
          pts[i].x,
          pts[i].y,
          (pts[i].x + nxt.x) * 0.5,
          (pts[i].y + nxt.y) * 0.5
        );
      }
      ctx.closePath();

      ctx.strokeStyle = `rgba(${anim.spotRgb[0]}, ${anim.spotRgb[1]}, ${anim.spotRgb[2]}, ${
        0.26 * (1 - wEase * 0.55)
      })`;
      ctx.lineWidth = 38;
      ctx.stroke();

      ctx.fillStyle = rgbCss(anim.toRgb);
      ctx.fill();
      ctx.restore();

      const topTheta = -Math.PI * 0.5;
      const topRipple =
        Math.sin(topTheta * 3 + t * 1.8 - wEase * 3.0) * waveAmp +
        Math.cos(topTheta * 2 - t * 1.2) * (waveAmp * 0.52);
      if (
        !anim.headerFired &&
        baseRad + topRipple >= Math.max(0, wy - headerBottomY)
      ) {
        anim.headerFired = true;
        setWavePalette(anim.toPal);
      }

      if (anim.progress < 1) {
        anim.rafId = window.requestAnimationFrame(step);
      } else {
        anim.rafId = 0;
        if (!anim.headerFired) {
          anim.headerFired = true;
          setWavePalette(anim.toPal);
        }
        setSettledBg(anim.toPal.bg);
        ctx.clearRect(0, 0, curW, curH);
      }
    };

    anim.rafId = window.requestAnimationFrame(step);

    return () => {
      if (anim.rafId) {
        window.cancelAnimationFrame(anim.rafId);
        anim.rafId = 0;
      }
    };
  }, [capIdx, activeCap.palette]);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setCapIdx((prev) => (prev + 1) % AUTH_CAPABILITIES.length);
      setMorphSignal((s) => s + 1);
    }, 5000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detectedTz) setTimezone(detectedTz);
    } catch {
      // Fallback to UTC
    }

    fetch("/api/auth/providers")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.googleEnabled === "boolean") {
          setGoogleEnabled(d.googleEnabled);
        }
        if (d && typeof d.linkedinEnabled === "boolean") {
          setLinkedinEnabled(d.linkedinEnabled);
        }
      })
      .catch(() => {});

    const errCode = searchParams.get("error");
    if (errCode === "google_not_configured") {
      setError(
        "Google OAuth is not configured on this server yet (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET missing). Use email and password sign-in."
      );
    } else if (errCode === "linkedin_not_configured") {
      setError(
        "LinkedIn OAuth is not configured on this server yet (LINKEDIN_CLIENT_ID / LINKEDIN_CLIENT_SECRET missing). Use email and password sign-in."
      );
    } else if (errCode) {
      setError("OAuth sign-in could not be completed. Please try again.");
    }

    const requestedRole = searchParams.get("role");
    const requestedPlan = searchParams.get("plan");
    if (requestedRole) {
      setNotice(
        `Create your isolated workspace to launch Cielora as your ${requestedRole}.`
      );
    } else if (requestedPlan) {
      setNotice(
        `Create your isolated workspace to start with the ${requestedPlan.replace(/-/g, " ")} setup.`
      );
    }
  }, [searchParams]);

  const handleCountryChange = (code: string) => {
    setCountry(code);
    const match = GLOBAL_COUNTRIES.find((c) => c.code === code);
    if (match) {
      setCurrency(match.currency);
      setLocale(match.locale);
    }
  };

  const passwordRules = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);

    try {
      if (mode === "login") {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password, rememberMe }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Sign in failed.");
          return;
        }
        const nextParam = searchParams.get("next") ?? "/dashboard";
        const safeNext = isSafeRedirectPath(nextParam)
          ? nextParam
          : "/dashboard";
        router.push(safeNext);
        router.refresh();
      } else if (mode === "register") {
        const res = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName,
            workspaceName,
            email,
            password,
            country,
            currency,
            locale,
            timezone,
            rememberMe,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Unable to create workspace.");
          return;
        }
        router.push("/dashboard");
        router.refresh();
      } else if (mode === "forgot") {
        const res = await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Request failed.");
          return;
        }
        setNotice(
          data.message ??
            "If an account exists, password reset instructions have been issued."
        );
      } else if (mode === "reset") {
        const res = await fetch("/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: resetToken, password }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Reset failed.");
          return;
        }
        setNotice(data.message ?? "Password updated. You may now sign in.");
        setMode("login");
        setPassword("");
      }
    } catch {
      setError("Network error. Please verify your connection and retry.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = () => {
    if (!googleEnabled) {
      setError(
        "Google OAuth is ready to enable via GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env. Please sign in or create an account with email below."
      );
      return;
    }
    window.location.href = "/api/auth/google";
  };

  const handleLinkedInLogin = () => {
    if (!linkedinEnabled) {
      setError(
        "LinkedIn OAuth is ready to enable via LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET in .env. Please sign in or create an account with email below."
      );
      return;
    }
    window.location.href = "/api/auth/linkedin";
  };

  return (
    <div
      className="relative flex min-h-screen w-full flex-col justify-center overflow-x-clip px-4 pb-8 pt-24 sm:px-8"
      style={
        {
          backgroundColor: settledBg,
          color: palette.ink,
          paddingTop: "104px",
          paddingBottom: "32px",
          "--goo-jelly": palette.spot,
          "--goo-dark-top": palette.darkPillEdge,
          "--goo-dark-mid": palette.darkPill,
          "--goo-dark-bot": palette.darkPill,
        } as React.CSSProperties
      }
    >
      {/* Full-Viewport Expanding Wavelength Color Wave Backdrop */}
      <canvas
        ref={waveCanvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 h-screen w-screen"
      />

      {/* Centered Floating Goo Capsule Navbar Matching Main Landing UI */}
      <header
        className="fixed inset-x-0 z-50 px-4 sm:px-6"
        style={{ top: "14px" }}
      >
        <div
          ref={headerShellRef}
          onPointerEnter={handleHeaderEnter}
          onPointerMove={handleHeaderMove}
          onPointerLeave={handleHeaderLeave}
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget && headerShellRef.current) {
              headerShellRef.current.dataset.squish = "false";
            }
          }}
          className="goo-navbar-shell mx-auto"
          style={
            {
              maxWidth: "950px",
              "--nav-bead-bg": palette.spot,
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
            contentClassName="relative flex items-center justify-between gap-4"
          >
            <div
              className="relative flex w-full items-center justify-between"
              style={{
                height: "62px",
                paddingLeft: "26px",
                paddingRight: "9px",
                gap: "16px",
              }}
            >
              {/* Cursor-following wet-glass specular sheen clipped inside the capsule */}
              <span
                aria-hidden="true"
                className="goo-navbar-sheen pointer-events-none absolute inset-0 rounded-full"
              />

              {/* Left: Cielora AI Logo with colored gradient AI */}
              <Link
                href="/"
                className="jelly-nav-item relative z-10 flex shrink-0 items-center rounded-full focus:outline-none"
              >
                <CieloraJellyLogo
                  size="sm"
                  showWordmark
                  showTagline={false}
                  inkColor={palette.ink}
                  mutedColor={palette.muted}
                />
              </Link>

              {/* Center: Balanced Navigation Links with Liquid Hover Bead */}
              <nav
                aria-label="Primary links"
                onPointerLeave={() => setHoveredNavId(null)}
                className="relative z-10 hidden items-center sm:flex"
                style={{ gap: "10px" }}
              >
                <span
                  aria-hidden="true"
                  className="goo-navbar-bead pointer-events-none absolute left-0 rounded-full"
                  style={{
                    top: "1px",
                    bottom: "1px",
                    width: `${navBead.width}px`,
                    opacity: navBead.opacity,
                    transform: `translate3d(${navBead.left}px, 0, 0)`,
                    transition: navBead.animate
                      ? "transform 240ms cubic-bezier(0.22, 1.38, 0.36, 1), width 220ms cubic-bezier(0.22, 1.38, 0.36, 1), opacity 140ms ease"
                      : "transform 160ms cubic-bezier(0.22, 1.4, 0.36, 1), opacity 140ms ease",
                  }}
                />

                {AUTH_NAV_LINKS.map((item) => (
                  <Link
                    key={item.id}
                    ref={(el) => {
                      navLinkRefs.current[item.id] = el;
                    }}
                    href={item.href}
                    onPointerEnter={() => setHoveredNavId(item.id)}
                    onFocus={() => setHoveredNavId(item.id)}
                    onBlur={() => setHoveredNavId(null)}
                    className="jelly-nav-item relative z-10 inline-flex items-center rounded-full font-bold whitespace-nowrap focus:outline-none"
                    style={{
                      color: palette.ink,
                      height: "42px",
                      lineHeight: "42px",
                      paddingLeft: "18px",
                      paddingRight: "18px",
                      fontSize: "16px",
                      letterSpacing: "-0.01em",
                    }}
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>

              {/* Right: Concentric Dark Goo Pill ("Back to Cielora") */}
              <div className="relative z-10 flex shrink-0 items-center">
                <Link
                  href="/"
                  className="jelly-cta-pill block shrink-0 rounded-full focus:outline-none"
                >
                  <GooSurface
                    variant="dark"
                    shape="pill"
                    jellyColor={palette.spot}
                    tintColor={palette.darkPillEdge}
                    accentColor={palette.darkPill}
                    contentClassName="flex items-center justify-center whitespace-nowrap"
                  >
                    <span
                      className="inline-flex shrink-0 items-center justify-center whitespace-nowrap"
                      style={{
                        height: "44px",
                        paddingLeft: "20px",
                        paddingRight: "22px",
                        gap: "8px",
                      }}
                    >
                      <ArrowLeft className="h-4 w-4 shrink-0 text-white" />
                      <span
                        className="font-display font-normal text-white whitespace-nowrap"
                        style={{
                          fontSize: "16px",
                          lineHeight: "44px",
                          letterSpacing: "-0.01em",
                        }}
                      >
                        Back to Cielora
                      </span>
                    </span>
                  </GooSurface>
                </Link>
              </div>
            </div>
          </GooSurface>
        </div>
      </header>

      {/* Main Split Showcase & Single-Screen Glossy Goo Auth Card */}
      <div className="relative z-10 mx-auto grid w-full max-w-[1140px] grid-cols-1 items-center gap-5 lg:grid-cols-12 lg:gap-8">
        {/* Left Interactive Jelly Showcase Column */}
        <div className="flex flex-col items-center text-center lg:col-span-6 lg:items-start lg:text-left">
          <SplitHeadline
            as="h1"
            text="Run Smarter Campaigns, Grow Faster"
            className="font-display text-[clamp(1.75rem,3.3vw,2.8rem)] font-black leading-[1.03] tracking-[-0.03em]"
          />

          <p
            className="mt-2 max-w-[460px] text-sm font-medium leading-snug sm:text-[15px]"
            style={{ color: palette.muted }}
          >
            Morph Cielora across workflows before entering your isolated suite.
          </p>

          {/* Live Interactive 3D Sculpted Jelly Showcase */}
          <div
            ref={jellyBoxRef}
            className="relative mt-2 h-[330px] w-full max-w-[540px] sm:h-[400px] xl:h-[445px]"
          >
            <JellyCanvas
              mode="companion"
              colorA={activeCap.palette.jellyA}
              colorB={activeCap.palette.jellyB}
              bgWord=""
              icon={activeCap.icon}
              roleLabel={activeCap.label}
              morphSignal={morphSignal}
              showFluidBackdrop={false}
              enableColorWave={false}
              fluidColor={activeCap.palette.wall}
              scale={1.34}
              maxRadius={192}
              showEyes
              interactive
              prewarmIcons={AUTH_PREWARM_ICONS}
            />
          </div>
        </div>

        {/* Right Glossy Goo Auth Card — Engineered to Fit Cleanly on One Screen */}
        <div className="w-full lg:col-span-6 lg:mt-10" style={{ paddingTop: "20px" }}>
          <div
            className={`mx-auto w-full ${
              mode === "register" ? "max-w-[490px]" : "max-w-[450px]"
            }`}
          >
            <GooSurface
              variant="light"
              shape="card"
              jellyColor={palette.spot}
              bulge={2.2}
              className="backdrop-blur-xl"
              contentClassName="px-5 py-4 sm:px-7 sm:py-5"
            >
              {/* Official Jelly-Style Cielora AI Logo */}
              <div className="flex justify-center">
                <CieloraJellyLogo
                  size="sm"
                  showWordmark
                  showTagline={false}
                  inkColor={palette.ink}
                  mutedColor={palette.muted}
                />
              </div>

              {/* Segmented Goo Mode Switcher for Login / Sign Up */}
              {(mode === "login" || mode === "register") && (
                <div className="mt-3 flex justify-center">
                  <div className="inline-flex w-full rounded-full border border-white/85 bg-white/65 p-1 shadow-inner">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setNotice(null);
                        setMode("login");
                      }}
                      className={`font-display flex-1 cursor-pointer rounded-full py-1.5 text-xs font-black transition-all duration-300 sm:text-[13px] ${
                        mode === "login"
                          ? "text-white shadow-sm"
                          : "opacity-70 hover:opacity-100"
                      }`}
                      style={{
                        backgroundColor:
                          mode === "login" ? palette.darkPill : "transparent",
                      }}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setNotice(null);
                        setMode("register");
                      }}
                      className={`font-display flex-1 cursor-pointer rounded-full py-1.5 text-xs font-black transition-all duration-300 sm:text-[13px] ${
                        mode === "register"
                          ? "text-white shadow-sm"
                          : "opacity-70 hover:opacity-100"
                      }`}
                      style={{
                        backgroundColor:
                          mode === "register" ? palette.darkPill : "transparent",
                      }}
                    >
                      Create Workspace
                    </button>
                  </div>
                </div>
              )}

              <div className="mt-3 text-center sm:text-left">
                <h2 className="font-display text-xl font-black tracking-tight">
                  {mode === "login" && "Welcome Back"}
                  {mode === "register" && "Launch Your Workspace"}
                  {mode === "forgot" && "Reset Your Password"}
                  {mode === "reset" && "Choose a New Password"}
                </h2>
                <p
                  className="mt-0.5 text-xs font-medium"
                  style={{ color: palette.muted }}
                >
                  {mode === "login" &&
                    "Sign in to your isolated Cielora AI suite"}
                  {mode === "register" &&
                    "Zero dummy data — configured in your currency & timezone"}
                  {mode === "forgot" &&
                    "Enter your account email to receive recovery instructions"}
                  {mode === "reset" &&
                    "Enter a strong new password for your workspace"}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mt-2.5 rounded-2xl border border-rose-200 bg-rose-50/95 px-3.5 py-2 text-[11px] font-semibold text-rose-700"
                >
                  {error}
                </div>
              )}

              {notice && (
                <div
                  role="status"
                  className="mt-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/95 px-3.5 py-2 text-[11px] font-semibold text-emerald-700"
                >
                  {notice}
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-3 space-y-2.5">
                {mode === "register" && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-55" />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Full name"
                        aria-label="Full name"
                        className="w-full rounded-full border border-white/90 bg-white/80 py-2 pl-9 pr-3.5 text-xs font-medium text-slate-900 shadow-2xs placeholder:text-slate-400 focus:border-violet-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20 sm:text-[13px]"
                      />
                    </div>
                    <div className="relative">
                      <Building2 className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-55" />
                      <input
                        type="text"
                        required
                        value={workspaceName}
                        onChange={(e) => setWorkspaceName(e.target.value)}
                        placeholder="Workspace name"
                        aria-label="Workspace or business name"
                        className="w-full rounded-full border border-white/90 bg-white/80 py-2 pl-9 pr-3.5 text-xs font-medium text-slate-900 shadow-2xs placeholder:text-slate-400 focus:border-violet-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20 sm:text-[13px]"
                      />
                    </div>
                  </div>
                )}

                {mode !== "reset" && (
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-55" />
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter your email"
                      aria-label="Email address"
                      className="w-full rounded-full border border-white/90 bg-white/80 py-2 pl-10 pr-4 text-xs font-medium text-slate-900 shadow-2xs placeholder:text-slate-400 focus:border-violet-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20 sm:text-[13px]"
                    />
                  </div>
                )}

                {mode !== "forgot" && (
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-55" />
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete={
                        mode === "login" ? "current-password" : "new-password"
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        mode === "reset"
                          ? "Enter new strong password"
                          : "Enter your password"
                      }
                      aria-label="Password"
                      className="w-full rounded-full border border-white/90 bg-white/80 py-2 pl-10 pr-10 text-xs font-medium text-slate-900 shadow-2xs placeholder:text-slate-400 focus:border-violet-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20 sm:text-[13px]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100"
                    >
                      {showPassword ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                )}

                {(mode === "register" || mode === "reset") &&
                  password.length > 0 && (
                    <div className="grid grid-cols-3 gap-1 rounded-2xl border border-white/85 bg-white/70 px-2.5 py-2 text-[10px]">
                      {[
                        { ok: passwordRules.length, label: "8+ chars" },
                        { ok: passwordRules.upper, label: "Uppercase" },
                        { ok: passwordRules.lower, label: "Lowercase" },
                        { ok: passwordRules.number, label: "Number" },
                        { ok: passwordRules.special, label: "Symbol" },
                      ].map((rule) => (
                        <div
                          key={rule.label}
                          className={`flex items-center gap-1 ${
                            rule.ok
                              ? "font-bold text-emerald-700"
                              : "text-slate-500"
                          }`}
                        >
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                          <span>{rule.label}</span>
                        </div>
                      ))}
                    </div>
                  )}

                {mode === "register" && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-0.5 block pl-2 text-[10px] font-extrabold uppercase tracking-wider opacity-70">
                        Region
                      </label>
                      <select
                        value={country}
                        onChange={(e) => handleCountryChange(e.target.value)}
                        aria-label="Country or region"
                        className="w-full rounded-full border border-white/90 bg-white/80 px-3 py-1.5 text-xs font-bold text-slate-800 focus:border-violet-500 focus:bg-white focus:outline-none"
                      >
                        {GLOBAL_COUNTRIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-0.5 block pl-2 text-[10px] font-extrabold uppercase tracking-wider opacity-70">
                        Currency
                      </label>
                      <select
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                        aria-label="Workspace currency"
                        className="w-full rounded-full border border-white/90 bg-white/80 px-3 py-1.5 text-xs font-bold text-slate-800 focus:border-violet-500 focus:bg-white focus:outline-none"
                      >
                        {GLOBAL_CURRENCIES.map((cur) => (
                          <option key={cur.code} value={cur.code}>
                            {cur.code} ({cur.symbol})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {mode === "login" && (
                  <div className="flex items-center justify-between px-1 pt-0.5 text-xs">
                    <label className="inline-flex cursor-pointer items-center gap-2 font-semibold">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="h-3.5 w-3.5 rounded accent-[#6D28D9]"
                      />
                      <span>Remember me</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setNotice(null);
                        setMode("forgot");
                      }}
                      className="cursor-pointer font-bold underline decoration-2 underline-offset-4 hover:opacity-75"
                      style={{ color: palette.accent }}
                    >
                      Forgot password?
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full cursor-pointer pt-0.5 focus:outline-none disabled:opacity-60"
                >
                  <GooSurface
                    variant="dark"
                    shape="pill"
                    interactive
                    jellyColor={palette.spot}
                    tintColor={palette.darkPillEdge}
                    accentColor={palette.darkPill}
                    contentClassName="flex items-center justify-center gap-2 py-2.5 text-xs font-black text-white sm:text-sm"
                  >
                    <span className="font-display">
                      {loading
                        ? "Please wait..."
                        : mode === "login"
                          ? "Log In"
                          : mode === "register"
                            ? "Create Workspace"
                            : mode === "forgot"
                              ? "Send Recovery Instructions"
                              : "Update Password"}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </GooSurface>
                </button>
              </form>

              {(mode === "login" || mode === "register") && (
                <>
                  <div className="my-2.5 flex items-center gap-3">
                    <div className="h-px flex-1 bg-black/10" />
                    <span className="text-[11px] font-bold opacity-60">or</span>
                    <div className="h-px flex-1 bg-black/10" />
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-white/90 bg-white/85 py-2 text-xs font-bold text-slate-800 shadow-xs transition-all hover:scale-[1.01] hover:bg-white sm:text-[13px]"
                  >
                    <svg
                      className="h-4 w-4"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleLinkedInLogin}
                    className="mt-2 flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-[#0A66C2]/25 bg-[#0A66C2] py-2 text-xs font-bold text-white shadow-xs transition-all hover:scale-[1.01] hover:bg-[#0958A8] sm:text-[13px]"
                  >
                    <svg
                      className="h-4 w-4"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path d="M19 3A2 2 0 0 1 21 5v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77Z" />
                    </svg>
                    <span>Continue with LinkedIn</span>
                  </button>
                </>
              )}

              <div className="mt-3 text-center text-xs font-medium">
                {mode === "login" && (
                  <>
                    Don&apos;t have an account?{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setNotice(null);
                        setMode("register");
                      }}
                      className="cursor-pointer font-extrabold underline decoration-2 underline-offset-4 hover:opacity-75"
                      style={{ color: palette.accent }}
                    >
                      Sign Up
                    </button>
                  </>
                )}
                {mode === "register" && (
                  <>
                    Already have a workspace?{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setNotice(null);
                        setMode("login");
                      }}
                      className="cursor-pointer font-extrabold underline decoration-2 underline-offset-4 hover:opacity-75"
                      style={{ color: palette.accent }}
                    >
                      Log In
                    </button>
                  </>
                )}
                {(mode === "forgot" || mode === "reset") && (
                  <Link
                    href="/login"
                    onClick={() => setMode("login")}
                    className="font-extrabold underline decoration-2 underline-offset-4 hover:opacity-75"
                    style={{ color: palette.accent }}
                  >
                    Back to Sign In
                  </Link>
                )}
              </div>
            </GooSurface>
          </div>
        </div>
      </div>
    </div>
  );
}
