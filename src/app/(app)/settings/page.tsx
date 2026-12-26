"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Laptop,
  Lock,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Shield,
  Smartphone,
  Sparkles,
  Trash2,
  UserCheck,
  Wallet,
} from "lucide-react";
import { BusinessProfileTab } from "@/components/settings/BusinessProfileTab";
import { ChannelsOverviewTab } from "@/components/settings/ChannelsOverviewTab";
import {
  LANGUAGE_OPTIONS,
  PLAN_OPTIONS,
  auditBadgeClass,
  checkPasswordRules,
  formatDateTime,
  parseUserAgent,
  type AuditLogItem,
  type BusinessProfileFormState,
  type IntegrationItem,
  type NotificationItem,
  type SessionItem,
  type SettingsOverviewPayload,
  type SettingsTabId,
} from "@/components/settings/types";
import { useWorkspace } from "@/components/WorkspaceProvider";
import {
  COMMON_TIMEZONES,
  GLOBAL_COUNTRIES,
  GLOBAL_CURRENCIES,
  GLOBAL_LOCALES,
  formatCurrency,
  formatDate,
  formatNumber,
  getInitials,
  getTimeOfDayGreeting,
} from "@/lib/format";

const TABS: Array<{
  id: SettingsTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "workspace", label: "Workspace & Profile", icon: Globe },
  { id: "business", label: "Business & Tax", icon: Building2 },
  { id: "plan", label: "Plan & Usage", icon: CreditCard },
  { id: "channels", label: "Channels & AI", icon: Sparkles },
  { id: "security", label: "Security & Password", icon: Lock },
  { id: "sessions", label: "Active Sessions", icon: Shield },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "activity", label: "Audit Log & Data", icon: Activity },
];

const EMPTY_BUSINESS_PROFILE: BusinessProfileFormState = {
  businessName: "",
  email: "",
  phone: "",
  address: "",
  taxId: "",
  website: "",
  bankDetails: "",
  defaultTerms: "",
  defaultTaxMode: "GST_SPLIT",
  defaultTaxPercent: 18,
  logoUrl: "",
  signatureDataUrl: "",
  signatoryName: "",
  signatoryTitle: "Authorized Signatory",
  signatureInkColor: "#1d4ed8",
  signatureUpdatedAt: null,
  sealEnabled: false,
  sealText: "",
};

function normalizeBusinessProfile(
  raw: Partial<BusinessProfileFormState> | null | undefined,
  fallbackName: string,
  fallbackEmail: string
): BusinessProfileFormState {
  return {
    businessName: raw?.businessName ?? fallbackName,
    email: raw?.email ?? fallbackEmail,
    phone: raw?.phone ?? "",
    address: raw?.address ?? "",
    taxId: raw?.taxId ?? "",
    website: raw?.website ?? "",
    bankDetails: raw?.bankDetails ?? "",
    defaultTerms: raw?.defaultTerms ?? "",
    defaultTaxMode:
      raw?.defaultTaxMode === "IGST" ||
      raw?.defaultTaxMode === "SINGLE" ||
      raw?.defaultTaxMode === "NONE" ||
      raw?.defaultTaxMode === "GST_SPLIT"
        ? raw.defaultTaxMode
        : "GST_SPLIT",
    defaultTaxPercent: Number(raw?.defaultTaxPercent ?? 18),
    logoUrl: raw?.logoUrl ?? "",
    signatureDataUrl: raw?.signatureDataUrl ?? "",
    signatoryName: raw?.signatoryName ?? "",
    signatoryTitle: raw?.signatoryTitle ?? "Authorized Signatory",
    signatureInkColor: raw?.signatureInkColor || "#1d4ed8",
    signatureUpdatedAt: raw?.signatureUpdatedAt ?? null,
    sealEnabled: Boolean(raw?.sealEnabled),
    sealText: raw?.sealText ?? "",
  };
}

export default function SettingsPage() {
  const { user, setUser } = useWorkspace();
  const [tab, setTab] = useState<SettingsTabId>("workspace");
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const heroRef = useRef<HTMLDivElement | null>(null);
  const sheenRafRef = useRef(0);

  // Remote data
  const [overview, setOverview] = useState<SettingsOverviewPayload | null>(null);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [businessProfile, setBusinessProfile] = useState<BusinessProfileFormState>(
    EMPTY_BUSINESS_PROFILE
  );
  const [savedBusinessProfile, setSavedBusinessProfile] =
    useState<BusinessProfileFormState | null>(null);

  // Workspace profile edit state
  const [fullName, setFullName] = useState(user.fullName);
  const [workspaceName, setWorkspaceName] = useState(user.workspaceName);
  const [country, setCountry] = useState(user.country);
  const [currency, setCurrency] = useState(user.currency);
  const [locale, setLocale] = useState(user.locale);
  const [timezone, setTimezone] = useState(user.timezone);
  const [language, setLanguage] = useState(user.language || "en");
  const [profileSaving, setProfileSaving] = useState(false);

  // Password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);

  // Plan & Sessions & Filters
  const [planSaving, setPlanSaving] = useState<string | null>(null);
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false);
  const [revokingAll, setRevokingAll] = useState(false);
  const [notifFilter, setNotifFilter] = useState<"all" | "unread">("all");
  const [auditQuery, setAuditQuery] = useState("");
  const [signingOut, setSigningOut] = useState(false);

  const showToast = useCallback((type: "ok" | "err", text: string) => {
    setToast({ type, text });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (sheenRafRef.current) window.cancelAnimationFrame(sheenRafRef.current);
    };
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, sesRes, logRes, bizRes, intRes, notifRes] = await Promise.all([
        fetch("/api/settings", { cache: "no-store" }),
        fetch("/api/settings/sessions", { cache: "no-store" }),
        fetch("/api/settings/audit-logs", { cache: "no-store" }),
        fetch("/api/billing/profile", { cache: "no-store" }),
        fetch("/api/integrations", { cache: "no-store" }),
        fetch("/api/notifications", { cache: "no-store" }),
      ]);

      if (ovRes.ok) {
        const d = (await ovRes.json()) as SettingsOverviewPayload;
        setOverview(d);
      }
      if (sesRes.ok) {
        const d = await sesRes.json();
        setSessions(d.sessions ?? []);
      }
      if (logRes.ok) {
        const d = await logRes.json();
        setAuditLogs(d.logs ?? []);
      }
      if (bizRes.ok) {
        const d = await bizRes.json();
        const normalized = normalizeBusinessProfile(
          d.profile,
          user.workspaceName || user.fullName,
          user.email
        );
        setBusinessProfile(normalized);
        setSavedBusinessProfile(normalized);
      }
      if (intRes.ok) {
        const d = await intRes.json();
        setIntegrations(d.integrations ?? []);
      }
      if (notifRes.ok) {
        const d = await notifRes.json();
        setNotifications(d.notifications ?? []);
      }
    } catch {
      showToast("err", "Some settings data could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [showToast, user.email, user.fullName, user.workspaceName]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleHeroPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = heroRef.current;
    if (!el || e.pointerType === "touch") return;
    const cx = e.clientX;
    const cy = e.clientY;
    if (sheenRafRef.current) return;
    sheenRafRef.current = window.requestAnimationFrame(() => {
      sheenRafRef.current = 0;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--jm-mx", `${(cx - r.left).toFixed(1)}px`);
      el.style.setProperty("--jm-my", `${(cy - r.top).toFixed(1)}px`);
      el.style.setProperty("--jm-sheen-o", "1");
    });
  };

  const handleHeroPointerLeave = () => {
    heroRef.current?.style.setProperty("--jm-sheen-o", "0");
  };

  const handleCopy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      showToast("ok", `${label} copied to clipboard.`);
    } catch {
      showToast("err", `Could not copy ${label}.`);
    }
  };

  const profileDirty =
    fullName !== user.fullName ||
    workspaceName !== user.workspaceName ||
    country !== user.country ||
    currency !== user.currency ||
    locale !== user.locale ||
    timezone !== user.timezone ||
    language !== (user.language || "en");

  const resetProfileForm = () => {
    setFullName(user.fullName);
    setWorkspaceName(user.workspaceName);
    setCountry(user.country);
    setCurrency(user.currency);
    setLocale(user.locale);
    setTimezone(user.timezone);
    setLanguage(user.language || "en");
  };

  const applyCountryDefaults = () => {
    const matched = GLOBAL_COUNTRIES.find((c) => c.code === country);
    if (!matched) return;
    setCurrency(matched.currency);
    setLocale(matched.locale);
    showToast("ok", `Matched ${matched.name} defaults (${matched.currency} · ${matched.locale}).`);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileSaving(true);
    try {
      const res = await fetch("/api/settings/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          workspaceName,
          country,
          currency,
          locale,
          timezone,
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.user) {
        showToast("err", data.error || "Could not save workspace settings.");
        return;
      }
      setUser(data.user);
      showToast(
        "ok",
        `Saved! Now rendering in ${data.user.currency} (${data.user.locale}, ${data.user.timezone}).`
      );
      void loadAll();
    } finally {
      setProfileSaving(false);
    }
  };

  const handleSaveBusinessProfile = async (next: BusinessProfileFormState) => {
    const res = await fetch("/api/billing/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        businessName: next.businessName,
        email: next.email,
        phone: next.phone,
        address: next.address,
        taxId: next.taxId,
        website: next.website,
        bankDetails: next.bankDetails,
        defaultTerms: next.defaultTerms,
        defaultTaxMode: next.defaultTaxMode,
        defaultTaxPercent: Number(next.defaultTaxPercent),
        logoUrl: next.logoUrl,
        signatureDataUrl: next.signatureDataUrl,
        signatoryName: next.signatoryName,
        signatoryTitle: next.signatoryTitle,
        signatureInkColor: next.signatureInkColor || "#1d4ed8",
        sealEnabled: next.sealEnabled,
        sealText: next.sealText,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast("err", data.error || "Could not update business profile.");
      return;
    }
    const normalized = normalizeBusinessProfile(
      data.profile,
      next.businessName,
      next.email
    );
    setBusinessProfile(normalized);
    setSavedBusinessProfile(normalized);
    showToast("ok", "Business & tax profile saved for all invoices & quotes.");
  };

  const handleSwitchPlan = async (tier: "STARTER" | "PRO" | "ENTERPRISE") => {
    if (tier !== "STARTER" && tier !== user.planTier) {
      window.location.href = "/subscription";
      return;
    }
    setPlanSaving(tier);
    try {
      const res = await fetch("/api/settings/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planTier: tier }),
      });
      const data = await res.json();
      if (!res.ok || !data.user) {
        if (res.status === 402 && data.upgradeUrl) {
          window.location.href = String(data.upgradeUrl);
          return;
        }
        showToast("err", data.error || "Plan update failed.");
        return;
      }
      setUser(data.user);
      showToast("ok", `Workspace plan switched to ${data.user.planTier}.`);
      void loadAll();
    } finally {
      setPlanSaving(null);
    }
  };

  const passwordRules = useMemo(() => checkPasswordRules(newPassword), [newPassword]);
  const allPasswordRulesPass = passwordRules.every((r) => r.ok);
  const passedCount = passwordRules.filter((r) => r.ok).length;

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      showToast("err", "New password and confirmation do not match.");
      return;
    }
    if (!allPasswordRulesPass) {
      showToast("err", "Please satisfy all 5 strong password requirements.");
      return;
    }
    setPwSaving(true);
    try {
      const res = await fetch("/api/settings/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Password update failed.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      showToast("ok", data.message || "Password updated.");
      void loadAll();
    } finally {
      setPwSaving(false);
    }
  };

  const revokeSession = async (id: string) => {
    const res = await fetch(`/api/settings/sessions/${id}`, { method: "DELETE" });
    if (res.ok) {
      showToast("ok", "Session revoked.");
      void loadAll();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast("err", d.error || "Could not revoke session.");
    }
  };

  const revokeAllOtherSessions = async () => {
    setRevokingAll(true);
    try {
      const res = await fetch("/api/settings/sessions", { method: "DELETE" });
      const d = await res.json();
      if (res.ok) {
        setConfirmRevokeAll(false);
        showToast("ok", `Signed out ${d.revokedCount ?? 0} other session(s).`);
        void loadAll();
      } else {
        showToast("err", d.error || "Could not revoke sessions.");
      }
    } finally {
      setRevokingAll(false);
    }
  };

  const markNotificationRead = async (id?: string, markAll = false) => {
    const res = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(markAll ? { markAll: true } : { id }),
    });
    if (res.ok) {
      setNotifications((prev) =>
        prev.map((n) => (markAll || n.id === id ? { ...n, isRead: true } : n))
      );
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              usage: {
                ...prev.usage,
                unreadNotifications: markAll
                  ? 0
                  : Math.max(0, prev.usage.unreadNotifications - 1),
              },
            }
          : prev
      );
      showToast("ok", markAll ? "All notifications marked read." : "Notification marked read.");
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      window.location.href = "/login";
    } catch {
      setSigningOut(false);
      showToast("err", "Sign out failed. Please try again.");
    }
  };

  const timezoneChoices = COMMON_TIMEZONES.includes(timezone)
    ? COMMON_TIMEZONES
    : [timezone, ...COMMON_TIMEZONES];

  const filteredNotifications = notifications.filter((n) =>
    notifFilter === "unread" ? !n.isRead : true
  );
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const filteredAuditLogs = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (log) =>
        log.action.toLowerCase().includes(q) ||
        log.entityType.toLowerCase().includes(q) ||
        (log.entityId ?? "").toLowerCase().includes(q) ||
        (log.ipAddress ?? "").toLowerCase().includes(q)
    );
  }, [auditLogs, auditQuery]);

  const otherSessionsCount = sessions.filter((s) => !s.isCurrent).length;

  return (
    <div className="jelly-studio-canvas space-y-5 pb-12">
      {/* Floating Jelly Toast */}
      {toast && (
        <div
          role="status"
          className={`jelly-toast-pop fixed bottom-6 left-1/2 z-50 flex max-w-[92vw] items-center gap-2 rounded-full border-2 border-white px-5 py-2.5 text-xs font-extrabold text-white shadow-xl ${
            toast.type === "ok"
              ? "bg-gradient-to-r from-emerald-500 to-teal-500"
              : "bg-gradient-to-r from-rose-500 to-pink-600"
          }`}
        >
          {toast.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <Shield className="h-4 w-4 shrink-0" />
          )}
          <span className="truncate">{toast.text}</span>
        </div>
      )}

      {/* Glossy Hero Header */}
      <div
        ref={heroRef}
        onPointerMove={handleHeroPointerMove}
        onPointerLeave={handleHeroPointerLeave}
        className="jelly-surface relative overflow-hidden p-5 sm:p-6"
      >
        <div aria-hidden="true" className="jelly-hero-stage-sheen" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span className="animate-jelly-float flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border-2 border-white bg-gradient-to-br from-[#6366F1] via-[#9333EA] to-[#EC4899] text-white shadow-[0_14px_26px_-8px_rgba(124,58,237,0.48)]">
              <Settings className="h-6 w-6" strokeWidth={2.2} />
            </span>
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-white bg-white/85 px-3 py-0.5 text-[10.5px] font-extrabold text-violet-700 shadow-xs">
                <Sparkles className="h-3 w-3 text-pink-500" /> Workspace Control Center
              </div>
              <h1 className="jelly-text-display mt-1 text-[26px] leading-tight text-[#240B52]">
                Settings &amp; Security
              </h1>
              <p className="text-xs font-medium text-violet-950/70">
                Edit workspace profile, global currency &amp; locale, tax branding, plans, channels, passwords, sessions &amp; alerts.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTab("plan")}
              className="jelly-pill-active jelly-pill-sans cursor-pointer rounded-full px-4 py-2 text-xs font-extrabold text-white"
            >
              Plan: {user.planTier}
            </button>
            <button
              type="button"
              onClick={() => void loadAll()}
              aria-label="Refresh settings"
              className="jelly-btn-icon flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-violet-700"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
              className="jelly-btn-rose jelly-pill-sans inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold disabled:opacity-60"
            >
              <LogOut className="h-3.5 w-3.5" />
              {signingOut ? "Signing out..." : "Sign Out"}
            </button>
          </div>
        </div>
      </div>

      {/* 6 Staggered Executive Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {[
          {
            label: "Account",
            value: user.fullName,
            sub: overview?.accountMeta.googleConnected ? "Google SSO + Password" : user.email,
            cls: "jelly-card-violet",
            target: "workspace" as SettingsTabId,
          },
          {
            label: "Region & Locale",
            value: `${user.currency} · ${user.country}`,
            sub: `${user.locale} · ${user.timezone}`,
            cls: "jelly-card-sky",
            target: "workspace" as SettingsTabId,
          },
          {
            label: "Plan & Wallet",
            value: user.planTier,
            sub: overview
              ? formatCurrency(overview.wallet.balanceCents, overview.wallet.currency, user.locale)
              : "Loading...",
            cls: "jelly-card-mint",
            target: "plan" as SettingsTabId,
          },
          {
            label: "Channels",
            value: `${overview?.usage.connectedIntegrations ?? 0} linked`,
            sub: `${overview?.channels.linkedWhatsAppDevices ?? 0} WA QR · OTP ${
              overview?.channels.otpSender.tokenConfigured ? "Ready" : "Off"
            }`,
            cls: "jelly-card-rose",
            target: "channels" as SettingsTabId,
          },
          {
            label: "Active Sessions",
            value: String(sessions.length || overview?.usage.activeSessions || 1),
            sub: otherSessionsCount > 0 ? `${otherSessionsCount} other device(s)` : "Only this device",
            cls: "jelly-card-amber",
            target: "sessions" as SettingsTabId,
          },
          {
            label: "Unread Alerts",
            value: String(unreadCount),
            sub: `${notifications.length} recent total`,
            cls: "jelly-card-violet",
            target: "notifications" as SettingsTabId,
          },
        ].map((card, idx) => (
          <button
            key={card.label}
            type="button"
            onClick={() => setTab(card.target)}
            style={{ "--je-delay": `${Math.min(idx * 45, 250)}ms` } as React.CSSProperties}
            className={`${card.cls} jelly-card-enter jelly-hover-lift cursor-pointer rounded-[24px] p-4 text-left`}
          >
            <span className="block text-[10.5px] font-extrabold text-[#240B52]/65">
              {card.label}
            </span>
            <p className="jelly-text-display mt-1.5 truncate text-[18px] text-[#240B52]">
              {card.value}
            </p>
            <p className="mt-0.5 truncate text-[10px] font-semibold text-slate-600">
              {card.sub}
            </p>
          </button>
        ))}
      </div>

      {/* Horizontal Jelly Tab Bar */}
      <div className="no-scrollbar flex max-w-full items-center gap-1.5 overflow-x-auto pb-1">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-[11.5px] font-extrabold transition ${
                active
                  ? "jelly-pill-active jelly-pill-sans text-white"
                  : "jelly-pill jelly-pill-sans text-[#240B52]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
              {t.id === "notifications" && unreadCount > 0 && (
                <span className="ml-0.5 rounded-full bg-pink-500 px-1.5 py-0.5 text-[9.5px] font-black text-white">
                  {unreadCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB BODY */}
      <div key={tab} className="jelly-card-enter space-y-5">
        {/* ================= WORKSPACE & PROFILE ================= */}
        {tab === "workspace" && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <form
              onSubmit={handleSaveProfile}
              className="jelly-surface space-y-4 p-5 lg:col-span-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-2xl border border-white bg-gradient-to-br from-violet-500 to-purple-600 text-white shadow-xs">
                    <Globe className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <h2 className="jelly-text-display text-[20px] text-[#240B52]">
                      Global Workspace &amp; Localization
                    </h2>
                    <p className="text-[11.5px] text-slate-500">
                      Changes propagate instantly across Reports, Billing, Loyalty, Campaigns &amp; Dates.
                    </p>
                  </div>
                </div>
                {profileDirty && (
                  <span className="rounded-full bg-amber-100 px-3 py-1 text-[10.5px] font-extrabold text-amber-800">
                    Unsaved changes
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
                    Workspace / Brand Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={workspaceName}
                    onChange={(e) => setWorkspaceName(e.target.value)}
                    className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                  />
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-[11px] font-extrabold text-[#240B52]">
                      Country / Region
                    </label>
                    <button
                      type="button"
                      onClick={applyCountryDefaults}
                      className="cursor-pointer text-[10px] font-extrabold text-violet-700 hover:underline"
                    >
                      Match currency &amp; locale
                    </button>
                  </div>
                  <select
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                  >
                    {GLOBAL_COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
                    Currency
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                  >
                    {GLOBAL_CURRENCIES.map((cur) => (
                      <option key={cur.code} value={cur.code}>
                        {cur.code} — {cur.name} ({cur.symbol})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
                    Number &amp; Date Locale
                  </label>
                  <select
                    value={locale}
                    onChange={(e) => setLocale(e.target.value)}
                    className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                  >
                    {GLOBAL_LOCALES.map((loc) => (
                      <option key={loc.code} value={loc.code}>
                        {loc.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
                    Timezone
                  </label>
                  <select
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                  >
                    {timezoneChoices.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
                    Preferred Language
                  </label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                  >
                    {LANGUAGE_OPTIONS.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={profileSaving}
                  className="jelly-pill-mint jelly-pill-sans jelly-cta-pill jelly-btn-shimmer relative inline-flex cursor-pointer items-center gap-1.5 overflow-hidden rounded-full px-5 py-2.5 text-xs font-black text-white disabled:opacity-60"
                >
                  <Check className="h-4 w-4" />
                  {profileSaving ? "Saving..." : "Save Global Preferences"}
                </button>
                {profileDirty && (
                  <button
                    type="button"
                    onClick={resetProfileForm}
                    className="jelly-pill jelly-pill-sans inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-[#240B52]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Revert
                  </button>
                )}
              </div>
            </form>

            {/* Account Identity & Live Format Preview */}
            <div className="space-y-5 lg:col-span-5">
              <div className="jelly-card-violet space-y-3 rounded-[30px] p-5">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-white bg-gradient-to-br from-fuchsia-500 to-violet-600 text-base font-black text-white shadow-sm">
                    {getInitials(fullName || user.fullName)}
                  </div>
                  <div className="min-w-0">
                    <h3 className="jelly-text-display truncate text-[19px] text-[#240B52]">
                      {workspaceName || user.workspaceName}
                    </h3>
                    <p className="truncate text-[11px] font-semibold text-violet-900/70">
                      {fullName || user.fullName}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 rounded-2xl bg-white/80 p-3.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-500">Account Email</span>
                    <button
                      type="button"
                      onClick={() => void handleCopy("Email", user.email)}
                      className="inline-flex max-w-[65%] cursor-pointer items-center gap-1 truncate font-bold text-[#240B52] hover:text-violet-700"
                    >
                      <span className="truncate">{user.email}</span>
                      <Copy className="h-3 w-3 shrink-0" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-500">Workspace ID</span>
                    <button
                      type="button"
                      onClick={() => void handleCopy("Workspace ID", user.id)}
                      className="inline-flex cursor-pointer items-center gap-1 font-mono font-bold text-[#240B52] hover:text-violet-700"
                    >
                      {user.id.slice(0, 12)}… <Copy className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-500">Sign-In Method</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black ${
                        overview?.accountMeta.googleConnected
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      <UserCheck className="h-3 w-3" />
                      {overview?.accountMeta.googleConnected ? "Google SSO + Email" : "Email & Password"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-500">Member Since</span>
                    <span className="font-bold text-slate-700">
                      {formatDate(user.createdAt, timezone, locale)}
                    </span>
                  </div>
                  {overview?.accountMeta.updatedAt && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-500">Last Updated</span>
                      <span className="font-semibold text-slate-600">
                        {formatDateTime(overview.accountMeta.updatedAt, timezone, locale)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="jelly-card-mint space-y-2.5 rounded-[30px] p-5">
                <h3 className="jelly-text-display text-[17px] text-[#240B52]">
                  Live Formatting Preview
                </h3>
                <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                  <div className="rounded-2xl bg-white/80 p-3">
                    <span className="font-bold text-slate-500">Currency</span>
                    <p className="mt-0.5 font-black text-emerald-800 tabular-nums">
                      {formatCurrency(125050, currency, locale)}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/80 p-3">
                    <span className="font-bold text-slate-500">Numbers</span>
                    <p className="mt-0.5 font-black text-[#240B52] tabular-nums">
                      {formatNumber(1234567, locale)}
                    </p>
                  </div>
                  <div className="col-span-2 rounded-2xl bg-white/80 p-3">
                    <span className="font-bold text-slate-500">Date &amp; Greeting ({timezone})</span>
                    <p className="mt-0.5 font-bold text-[#240B52]">
                      {getTimeOfDayGreeting(timezone)} · {formatDateTime(new Date(), timezone, locale)}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= BUSINESS & TAX ================= */}
        {tab === "business" && (
          <BusinessProfileTab
            profile={businessProfile}
            setProfile={setBusinessProfile}
            savedProfile={savedBusinessProfile}
            loading={loading}
            onSave={handleSaveBusinessProfile}
          />
        )}

        {/* ================= PLAN & USAGE ================= */}
        {tab === "plan" && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {PLAN_OPTIONS.map((plan) => {
                const isCurrent = user.planTier === plan.tier;
                return (
                  <div
                    key={plan.tier}
                    className={`${plan.tone} jelly-hover-lift flex flex-col justify-between rounded-[28px] p-5`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-white/85 px-2.5 py-0.5 text-[10px] font-extrabold text-[#240B52]">
                          {plan.badge}
                        </span>
                        {isCurrent && (
                          <span className="rounded-full bg-[#240B52] px-2.5 py-0.5 text-[10px] font-black text-white">
                            Active
                          </span>
                        )}
                      </div>
                      <h3 className="jelly-text-display mt-3 text-[24px] text-[#240B52]">
                        {plan.title}
                      </h3>
                      <p className="text-lg font-black text-violet-700">{plan.price}</p>
                      <ul className="mt-3.5 space-y-2 text-xs font-medium text-slate-700">
                        {plan.features.map((f) => (
                          <li key={f} className="flex items-start gap-2">
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <button
                      type="button"
                      disabled={isCurrent || planSaving !== null}
                      onClick={() => void handleSwitchPlan(plan.tier)}
                      className={`mt-5 w-full cursor-pointer rounded-full py-2.5 text-xs font-black transition disabled:cursor-default ${
                        isCurrent
                          ? "bg-white/75 text-slate-500"
                          : "jelly-pill-active jelly-pill-sans text-white"
                      }`}
                    >
                      {isCurrent
                        ? "Current Plan"
                        : planSaving === plan.tier
                        ? "Switching..."
                        : `Switch to ${plan.title}`}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="jelly-surface p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="jelly-text-display text-[20px] text-[#240B52]">
                  Workspace Usage &amp; Ads Wallet
                </h2>
                <Link
                  href="/wallet"
                  className="jelly-pill jelly-pill-sans inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-extrabold text-[#240B52]"
                >
                  <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                  Open Wallet <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {[
                  { label: "Campaigns", val: overview?.usage.campaigns ?? 0 },
                  { label: "Games", val: overview?.usage.gamificationGames ?? 0 },
                  { label: "CRM Leads", val: overview?.usage.leads ?? 0 },
                  { label: "Social Posts", val: overview?.usage.socialPosts ?? 0 },
                  { label: "Broadcasts", val: overview?.usage.broadcasts ?? 0 },
                  { label: "Loyalty Programs", val: overview?.usage.loyaltyPrograms ?? 0 },
                  { label: "Loyalty Members", val: overview?.usage.loyaltyMembers ?? 0 },
                  { label: "Automations", val: `${overview?.usage.activeWorkflows ?? 0}/${overview?.usage.workflows ?? 0}` },
                  { label: "Quotes & Invoices", val: overview?.usage.billingDocuments ?? 0 },
                  {
                    label: "Wallet Balance",
                    val: overview
                      ? formatCurrency(overview.wallet.balanceCents, overview.wallet.currency, user.locale)
                      : "—",
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-2xl border-2 border-white bg-white/80 p-3.5 shadow-xs"
                  >
                    <p className="text-[10.5px] font-bold text-slate-500">{item.label}</p>
                    <p className="mt-1 text-lg font-black text-[#240B52] tabular-nums">
                      {item.val}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================= CHANNELS & AI ================= */}
        {tab === "channels" && (
          <ChannelsOverviewTab
            overview={overview}
            integrations={integrations}
            timezone={user.timezone}
            locale={user.locale}
            onCopy={(label, value) => void handleCopy(label, value)}
          />
        )}

        {/* ================= SECURITY & PASSWORD ================= */}
        {tab === "security" && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <form
              onSubmit={handlePasswordChange}
              className="jelly-surface space-y-4 p-5 lg:col-span-7"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-2xl border border-white bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-xs">
                  <Lock className="h-4.5 w-4.5" />
                </span>
                <div>
                  <h2 className="jelly-text-display text-[20px] text-[#240B52]">
                    Password &amp; Session Rotation
                  </h2>
                  <p className="text-[11.5px] text-slate-500">
                    Updating your password automatically signs out every other browser session.
                  </p>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
                  Current Password
                </label>
                <div className="relative">
                  <input
                    type={showCurrentPw ? "text" : "password"}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="jelly-input w-full rounded-2xl px-3.5 py-2.5 pr-10 text-xs"
                  />
                  <button
                    type="button"
                    aria-label={showCurrentPw ? "Hide password" : "Show password"}
                    onClick={() => setShowCurrentPw((v) => !v)}
                    className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-violet-500 hover:text-violet-800"
                  >
                    {showCurrentPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
                    New Strong Password
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPw ? "text" : "password"}
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Min 8 chars, mixed + symbol"
                      className="jelly-input w-full rounded-2xl px-3.5 py-2.5 pr-10 text-xs"
                    />
                    <button
                      type="button"
                      aria-label={showNewPw ? "Hide password" : "Show password"}
                      onClick={() => setShowNewPw((v) => !v)}
                      className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-violet-500 hover:text-violet-800"
                    >
                      {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
                    Confirm New Password
                  </label>
                  <input
                    type={showNewPw ? "text" : "password"}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
                  />
                </div>
              </div>

              {/* Strength Meter & Checklist */}
              <div className="space-y-2.5 rounded-2xl bg-violet-50/70 p-3.5">
                <div className="flex items-center justify-between text-[11px] font-extrabold text-[#240B52]">
                  <span>Password Strength</span>
                  <span
                    className={
                      passedCount === 5
                        ? "text-emerald-700"
                        : passedCount >= 3
                        ? "text-amber-700"
                        : "text-rose-600"
                    }
                  >
                    {passedCount}/5 rules met
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white">
                  <div
                    className={`h-full rounded-full transition-transform duration-300 origin-left ${
                      passedCount === 5
                        ? "bg-emerald-500"
                        : passedCount >= 3
                        ? "bg-amber-400"
                        : "bg-rose-400"
                    }`}
                    style={{ transform: `scaleX(${passedCount / 5})` }}
                  />
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {passwordRules.map((rule) => (
                    <div
                      key={rule.key}
                      className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                        rule.ok ? "text-emerald-700" : "text-slate-500"
                      }`}
                    >
                      <CheckCircle2 className={`h-3.5 w-3.5 ${rule.ok ? "text-emerald-600" : "text-slate-300"}`} />
                      <span>{rule.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={pwSaving}
                className="jelly-pill-active jelly-pill-sans jelly-cta-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-black text-white disabled:opacity-60"
              >
                <Lock className="h-3.5 w-3.5" />
                {pwSaving ? "Updating Password..." : "Update Password & Rotate Sessions"}
              </button>
            </form>

            <div className="space-y-5 lg:col-span-5">
              <div className="jelly-card-mint space-y-3 rounded-[30px] p-5">
                <h3 className="jelly-text-display text-[19px] text-[#240B52]">
                  Active Security Protections
                </h3>
                <ul className="space-y-2 text-xs font-medium text-emerald-950/85">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    HttpOnly SameSite=Lax session cookies
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    CSRF Origin validation on mutations
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    Strict per-tenant workspace isolation
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    Encrypted integration API credential vault
                  </li>
                </ul>
              </div>

              <div className="jelly-card-rose space-y-3 rounded-[30px] p-5">
                <h3 className="jelly-text-display text-[18px] text-[#240B52]">
                  Session Controls
                </h3>
                <p className="text-xs text-rose-950/75">
                  Need to step away? Sign out this browser or manage other active devices.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setTab("sessions")}
                    className="jelly-pill jelly-pill-sans cursor-pointer rounded-full px-4 py-2 text-xs font-bold text-[#240B52]"
                  >
                    Manage Sessions ({sessions.length})
                  </button>
                  <button
                    type="button"
                    disabled={signingOut}
                    onClick={() => void handleSignOut()}
                    className="jelly-btn-rose jelly-pill-sans inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= ACTIVE SESSIONS ================= */}
        {tab === "sessions" && (
          <div className="jelly-surface space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="jelly-text-display text-[20px] text-[#240B52]">
                  Active Browser Sessions ({sessions.length})
                </h2>
                <p className="text-[11.5px] text-slate-500">
                  Revoke any device you no longer recognize. Timestamps reflect {user.timezone}.
                </p>
              </div>
              {otherSessionsCount > 0 && (
                <div className="flex items-center gap-2">
                  {confirmRevokeAll ? (
                    <>
                      <button
                        type="button"
                        disabled={revokingAll}
                        onClick={() => void revokeAllOtherSessions()}
                        className="jelly-btn-rose jelly-pill-sans cursor-pointer rounded-full px-4 py-2 text-xs font-black"
                      >
                        {revokingAll ? "Revoking..." : `Confirm Revoke (${otherSessionsCount})`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRevokeAll(false)}
                        className="jelly-pill jelly-pill-sans cursor-pointer rounded-full px-3.5 py-2 text-xs font-bold text-[#240B52]"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmRevokeAll(true)}
                      className="jelly-btn-rose jelly-pill-sans inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Sign Out All Other Devices
                    </button>
                  )}
                </div>
              )}
            </div>

            {sessions.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No active sessions returned.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {sessions.map((s) => {
                  const device = parseUserAgent(s.userAgent);
                  const DeviceIcon = device.isMobile ? Smartphone : Laptop;
                  return (
                    <div
                      key={s.id}
                      className={`rounded-2xl border-2 border-white p-4 shadow-xs ${
                        s.isCurrent ? "bg-emerald-50/75" : "bg-white/85"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <span
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white text-white shadow-xs ${
                              s.isCurrent
                                ? "bg-gradient-to-br from-emerald-500 to-teal-500"
                                : "bg-gradient-to-br from-violet-500 to-purple-600"
                            }`}
                          >
                            <DeviceIcon className="h-5 w-5" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-black text-[#240B52]">
                                {device.browser} on {device.os}
                              </span>
                              {s.isCurrent && (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[9.5px] font-black text-emerald-800">
                                  Current Device
                                </span>
                              )}
                              <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[9.5px] font-bold text-violet-800">
                                {s.rememberMe ? "30d Remember" : "24h Session"}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] font-semibold text-slate-600">
                              IP: {s.ipAddress || "Unknown"}
                            </p>
                            <p className="mt-0.5 text-[10.5px] text-slate-500">
                              Last active: {formatDateTime(s.lastActiveAt, user.timezone, user.locale)} ·
                              Expires: {formatDateTime(s.expiresAt, user.timezone, user.locale)}
                            </p>
                          </div>
                        </div>
                        {!s.isCurrent && (
                          <button
                            type="button"
                            onClick={() => void revokeSession(s.id)}
                            aria-label="Revoke session"
                            className="cursor-pointer rounded-xl p-2 text-rose-500 hover:bg-rose-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ================= NOTIFICATIONS ================= */}
        {tab === "notifications" && (
          <div className="jelly-surface space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="jelly-text-display text-[20px] text-[#240B52]">
                  Workspace Notifications ({unreadCount} unread)
                </h2>
                <p className="text-[11.5px] text-slate-500">
                  Recent system, billing, campaign, and security alerts stored for your account.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="jelly-segmented inline-flex p-1">
                  {(["all", "unread"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setNotifFilter(mode)}
                      className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-extrabold capitalize ${
                        notifFilter === mode
                          ? "bg-[#240B52] text-white"
                          : "text-violet-900"
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void markNotificationRead(undefined, true)}
                    className="jelly-btn-violet jelly-pill-sans inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Mark All Read
                  </button>
                )}
              </div>
            </div>

            {filteredNotifications.length === 0 ? (
              <p className="py-10 text-center text-xs font-medium text-slate-500">
                {notifFilter === "unread" ? "All caught up — no unread alerts!" : "No notifications yet."}
              </p>
            ) : (
              <div className="space-y-2.5">
                {filteredNotifications.map((n) => (
                  <div
                    key={n.id}
                    className={`flex flex-wrap items-start justify-between gap-3 rounded-2xl border-2 border-white p-4 shadow-xs ${
                      n.isRead ? "bg-white/65" : "bg-violet-50/90"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-black text-[#240B52]">
                          {n.title}
                        </span>
                        <span className="rounded-full bg-white px-2 py-0.5 text-[9.5px] font-extrabold text-violet-700">
                          {n.category}
                        </span>
                        {!n.isRead && (
                          <span className="h-2 w-2 rounded-full bg-pink-500" aria-label="Unread" />
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{n.message}</p>
                      <p className="mt-1 text-[10px] font-semibold text-slate-400">
                        {formatDateTime(n.createdAt, user.timezone, user.locale)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {n.actionUrl && (
                        <Link
                          href={n.actionUrl}
                          className="jelly-pill jelly-pill-sans inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold text-[#240B52]"
                        >
                          Open <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => void markNotificationRead(n.id, false)}
                          className="cursor-pointer rounded-full bg-emerald-100 px-3 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-200"
                        >
                          Mark Read
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ================= AUDIT LOG & DATA ================= */}
        {tab === "activity" && (
          <div className="space-y-5">
            <div className="jelly-card-sky flex flex-wrap items-center justify-between gap-4 rounded-[28px] p-5">
              <div>
                <h2 className="jelly-text-display text-[20px] text-[#240B52]">
                  Workspace Data Export
                </h2>
                <p className="text-xs font-medium text-sky-950/75">
                  Download your isolated workspace analytics and records anytime in JSON or CSV.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href="/api/reports/export?format=json&range=1y&section=all"
                  className="jelly-pill jelly-pill-sans inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold text-[#240B52]"
                >
                  <Download className="h-3.5 w-3.5 text-pink-500" />
                  Export Full JSON (1Y)
                </a>
                <a
                  href="/api/reports/export?format=csv&range=1y&section=all"
                  className="jelly-pill-mint jelly-pill-sans inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-black text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Full CSV (1Y)
                </a>
              </div>
            </div>

            <div className="jelly-surface space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="jelly-text-display text-[20px] text-[#240B52]">
                    Security &amp; Workspace Audit Log ({filteredAuditLogs.length})
                  </h2>
                  <p className="text-[11.5px] text-slate-500">
                    Showing up to 100 latest events across profile, plan, auth, sessions &amp; modules.
                  </p>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-violet-400" />
                  <input
                    type="text"
                    value={auditQuery}
                    onChange={(e) => setAuditQuery(e.target.value)}
                    placeholder="Filter action, entity, IP..."
                    className="jelly-input w-full rounded-full py-2 pr-3.5 pl-9 text-xs"
                  />
                </div>
              </div>

              {filteredAuditLogs.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No matching audit log events found.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[660px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-violet-100 text-[10.5px] font-extrabold uppercase text-violet-800/70">
                        <th className="py-2.5">Action</th>
                        <th className="py-2.5">Entity</th>
                        <th className="py-2.5">IP Address</th>
                        <th className="py-2.5 text-right">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-violet-50">
                      {filteredAuditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-violet-50/40">
                          <td className="py-2.5">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${auditBadgeClass(
                                log.action
                              )}`}
                            >
                              {log.action}
                            </span>
                          </td>
                          <td className="py-2.5 text-slate-700">
                            <span className="font-bold">{log.entityType}</span>
                            {log.entityId && (
                              <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                                #{log.entityId.slice(0, 8)}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 font-mono text-[11px] text-slate-500">
                            {log.ipAddress || "—"}
                          </td>
                          <td className="py-2.5 text-right text-[11px] text-slate-500 tabular-nums">
                            {formatDateTime(log.createdAt, user.timezone, user.locale)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
