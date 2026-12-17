"use client";

import React, { useEffect, useState } from "react";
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
import { BestIcon } from "@/components/landing/BestIcons";
import {
  PALETTES,
  RoleIconKey,
  RolePalette,
} from "@/components/landing/cialoraData";
import { CieloraJellyLogo } from "@/components/landing/CieloraJellyLogo";
import { GooSurface } from "@/components/landing/GooSurface";
import { JellyCanvas } from "@/components/landing/JellyCanvas";
import { jellyAudio } from "@/components/landing/soundEngine";
import { SplitHeadline } from "@/components/landing/SplitTextReveal";
import { GLOBAL_COUNTRIES, GLOBAL_CURRENCIES } from "@/lib/format";
import { isSafeRedirectPath } from "@/lib/security";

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

  // Interactive Jelly Auth Showcase state
  const [capIdx, setCapIdx] = useState(0);
  const [morphSignal, setMorphSignal] = useState(0);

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
  const palette = activeCap.palette;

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
      })
      .catch(() => {});

    const errCode = searchParams.get("error");
    if (errCode === "google_not_configured") {
      setError(
        "Google OAuth is not configured on this server yet (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET missing). Use email and password sign-in."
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

  return (
    <div
      className="relative flex min-h-[100svh] w-full flex-col justify-center overflow-x-clip px-4 pb-5 pt-[76px] transition-colors duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] sm:px-8 lg:h-[100svh] lg:overflow-hidden lg:pb-4 lg:pt-[72px]"
      style={
        {
          backgroundColor: palette.bg,
          color: palette.ink,
          "--goo-dark-top": palette.darkPillEdge,
          "--goo-dark-mid": palette.darkPill,
          "--goo-dark-bot": palette.darkPill,
        } as React.CSSProperties
      }
    >
      {/* Organic Ambient Goo Wall Shapes */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -left-24 top-12 h-[400px] w-[400px] rounded-full opacity-75 blur-3xl transition-colors duration-700"
        style={{ backgroundColor: palette.spot }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -right-24 bottom-0 h-[440px] w-[440px] rounded-full opacity-80 blur-3xl transition-colors duration-700"
        style={{ backgroundColor: palette.wall }}
      />

      {/* Floating Jelly Navbar Matching Main Landing UI */}
      <header className="fixed inset-x-0 top-3 z-50 px-3 sm:px-6">
        <div className="mx-auto max-w-[950px]">
          <GooSurface
            variant="light"
            shape="pill"
            bulge={1.8}
            className="backdrop-blur-md"
            contentClassName="flex h-[52px] items-center justify-between gap-3 px-4 sm:h-[56px] sm:px-6"
          >
            <Link
              href="/"
              className="flex items-center gap-2 focus:outline-none"
            >
              <CieloraJellyLogo
                size="sm"
                showWordmark
                inkColor={palette.ink}
                mutedColor={palette.muted}
              />
            </Link>

            <div className="flex items-center gap-2">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1.5 text-xs font-bold transition-transform hover:-translate-x-0.5 sm:text-[13px]"
                style={{ color: palette.ink }}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Cielora</span>
              </Link>

              <Link
                href="/features"
                className="hidden rounded-full px-3 py-1.5 text-[13px] font-semibold transition-opacity hover:opacity-75 sm:inline-flex"
                style={{ color: palette.ink }}
              >
                Modules
              </Link>
              <Link
                href="/pricing"
                className="hidden rounded-full px-3 py-1.5 text-[13px] font-semibold transition-opacity hover:opacity-75 md:inline-flex"
                style={{ color: palette.ink }}
              >
                Pricing
              </Link>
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

          {/* 4 Interactive Glossy Goo Capability Pills */}
          <div className="mt-3.5 flex flex-wrap justify-center gap-2 lg:justify-start">
            {AUTH_CAPABILITIES.map((cap, idx) => {
              const selected = idx === capIdx;
              return (
                <button
                  key={cap.id}
                  type="button"
                  onClick={() => {
                    setCapIdx(idx);
                    setMorphSignal((s) => s + 1);
                    jellyAudio.playSquish(1 + idx * 0.05);
                  }}
                  className="cursor-pointer focus:outline-none"
                >
                  <GooSurface
                    variant={selected ? "dark" : "light"}
                    shape="pill"
                    interactive
                    tintColor={selected ? cap.palette.darkPillEdge : undefined}
                    accentColor={selected ? cap.palette.darkPill : undefined}
                    contentClassName="flex items-center gap-1.5 px-3 py-1.5 text-xs font-extrabold"
                  >
                    <BestIcon
                      icon={cap.icon}
                      className="h-3.5 w-3.5"
                      accentA={selected ? "#FFFFFF" : cap.palette.jellyA}
                      accentB={selected ? cap.palette.jellyRim : cap.palette.jellyB}
                    />
                    <span className={selected ? "text-white" : ""}>
                      {cap.label}
                    </span>
                  </GooSurface>
                </button>
              );
            })}
          </div>

          {/* Live Interactive 3D Sculpted Jelly Showcase */}
          <div className="relative mt-2 h-[205px] w-full max-w-[430px] sm:h-[235px] xl:h-[255px]">
            <JellyCanvas
              mode="companion"
              colorA={palette.jellyA}
              colorB={palette.jellyB}
              bgWord={activeCap.word}
              icon={activeCap.icon}
              roleLabel={activeCap.label}
              morphSignal={morphSignal}
              showFluidBackdrop
              fluidColor={palette.wall}
              showEyes
              interactive
            />
          </div>
        </div>

        {/* Right Glossy Goo Auth Card — Engineered to Fit Cleanly on One Screen */}
        <div className="w-full lg:col-span-6">
          <div
            className={`mx-auto w-full ${
              mode === "register" ? "max-w-[490px]" : "max-w-[450px]"
            }`}
          >
            <GooSurface
              variant="light"
              shape="card"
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
