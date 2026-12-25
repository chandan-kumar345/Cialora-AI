"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  Bell,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Coins,
  FileText,
  Gift,
  Globe,
  Home,
  Layers,
  LayoutGrid,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Search,
  Send,
  Settings,
  Sparkles,
  Target,
  Users,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { BotEmblem } from "@/components/BrandArtwork";
import { CieloraJellyLogo } from "@/components/landing/CieloraJellyLogo";
import { useWorkspace } from "@/components/WorkspaceProvider";
import {
  formatDate,
  getFirstName,
  getInitials,
  getTimeOfDayGreeting,
} from "@/lib/format";

interface SearchResults {
  campaigns: Array<{ id: string; name: string; channel: string; status: string }>;
  leads: Array<{ id: string; fullName: string; email: string | null; stage: string }>;
  socialPosts: Array<{ id: string; title: string; platform: string; status: string }>;
  adCampaigns: Array<{ id: string; name: string; platform: string; status: string }>;
}

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  category: string;
  isRead: boolean;
  actionUrl: string | null;
  createdAt: string;
}

const OVERVIEW_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: Home },
  { href: "/campaigns", label: "Campaigns", icon: Megaphone },
  {
    href: "/social",
    label: "Social Marketing",
    icon: Layers,
    children: [
      { href: "/social", label: "Content Studio" },
      { href: "/social?view=calendar", label: "Publish Calendar" },
    ],
  },
  { href: "/ads", label: "Ads Manager", icon: Target },
  { href: "/messaging", label: "Bulk Messaging", icon: MessageSquare },
  {
    href: "/gamification",
    label: "Gamification",
    icon: Gift,
    children: [
      { href: "/gamification", label: "Spin & Win Studio" },
      { href: "/gamification/rewards", label: "Rewards Dashboard" },
    ],
  },
  { href: "/loyalty", label: "Loyalty", icon: Coins },
  { href: "/wallet", label: "Wallet", icon: Wallet },
  { href: "/leads", label: "Leads CRM", icon: Users },
  { href: "/quotes", label: "Quotes & Invoices", icon: FileText },
  { href: "/automation", label: "Automation", icon: Zap },
  { href: "/reports", label: "Reports", icon: BarChart3 },
];

const SETUP_ITEMS = [
  { href: "/integrations", label: "Integrations", icon: LayoutGrid },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    setUser,
    aiOpen,
    openAiAssistant,
    closeAiAssistant,
    aiInitialPrompt,
    upgradeOpen,
    setUpgradeOpen,
  } = useWorkspace();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [expandedMenus, setExpandedMenus] = useState<Record<string, boolean>>(() => ({
    "/social": pathname.startsWith("/social"),
    "/gamification": pathname.startsWith("/gamification"),
  }));
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem("cielora_sidebar_collapsed") === "true") {
        setSidebarCollapsed(true);
      }
    } catch {
      // Ignore storage access restrictions
    }
  }, []);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("cielora_sidebar_collapsed", String(next));
      } catch {
        // Ignore storage access restrictions
      }
      return next;
    });
  };

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [searching, setSearching] = useState(false);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const [aiPrompt, setAiPrompt] = useState("");
  const [aiMessages, setAiMessages] = useState<
    Array<{ role: "user" | "assistant"; text: string }>
  >([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [planSaving, setPlanSaving] = useState(false);

  const loadNotifications = async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setNotifications(data.notifications ?? []);
      setUnreadCount(data.unreadCount ?? 0);
    } catch {
      // Ignore transient offline error
    }
  };

  useEffect(() => {
    loadNotifications();
  }, [pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileNavOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNavOpen]);

  useEffect(() => {
    if (aiInitialPrompt) {
      setAiPrompt(aiInitialPrompt);
    }
  }, [aiInitialPrompt]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          setSearchResults(await res.json());
        }
      } finally {
        setSearching(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleMarkAllRead = async () => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAll: true }),
    });
    loadNotifications();
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const handleAskAi = async (e: React.FormEvent) => {
    e.preventDefault();
    const promptText = aiPrompt.trim();
    if (!promptText || aiLoading) return;
    setAiMessages((prev) => [...prev, { role: "user", text: promptText }]);
    setAiPrompt("");
    setAiLoading(true);
    try {
      const res = await fetch("/api/ai/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: promptText }),
      });
      const data = await res.json();
      setAiMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text:
            data.reply ??
            data.error ??
            "Unable to analyze workspace telemetry right now.",
        },
      ]);
    } catch {
      setAiMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "Network error reaching Cielora AI Assistant.",
        },
      ]);
    } finally {
      setAiLoading(false);
    }
  };

  const handleSelectPlan = async (planTier: "STARTER" | "PRO" | "ENTERPRISE") => {
    setPlanSaving(true);
    try {
      const res = await fetch("/api/settings/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planTier }),
      });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user);
        setUpgradeOpen(false);
        loadNotifications();
      }
    } finally {
      setPlanSaving(false);
    }
  };

  const greeting = getTimeOfDayGreeting(user.timezone);
  const firstName = getFirstName(user.fullName);
  const initials = getInitials(user.fullName);

  const renderSidebarCard = (isMobile = false) => {
    const collapsed = !isMobile && sidebarCollapsed;

    return (
      <div
        data-collapsed={collapsed ? "true" : "false"}
        className={`cielora-sidebar-bg no-scrollbar flex h-full w-full flex-col justify-between gap-2 overflow-hidden px-3 py-2.5 text-[#2B1B54] ${
          isMobile
            ? ""
            : "rounded-[26px]"
        }`}
      >
        <div className="no-scrollbar -mx-1 flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-1">
          <div className="flex w-full shrink-0 items-center justify-between gap-2 rounded-[22px] border-2 border-white bg-[radial-gradient(ellipse_80%_48%_at_24%_8%,rgba(255,255,255,1)_0%,rgba(255,255,255,0)_70%),linear-gradient(160deg,#fff9fd_0%,#f4ebff_100%)] p-1.5 shadow-[inset_0_2px_0_rgba(255,255,255,1),0_10px_22px_-12px_rgba(124,58,237,0.28)] backdrop-blur-md">
            <Link
              href="/dashboard"
              onClick={() => setMobileNavOpen(false)}
              className={`flex min-w-0 items-center focus:outline-none ${
                collapsed ? "mx-auto justify-center" : "pl-1"
              }`}
            >
              <CieloraJellyLogo size="sm" showWordmark={!collapsed} />
            </Link>
            {!collapsed && (
              <button
                type="button"
                data-sidebar-toggle="true"
                onClick={() => (isMobile ? setMobileNavOpen(false) : toggleSidebar())}
                aria-expanded={!collapsed}
                aria-label={isMobile ? "Close navigation menu" : "Collapse sidebar"}
                title={isMobile ? "Close menu" : "Collapse sidebar"}
                className="jelly-btn-icon flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-violet-700"
              >
                <ChevronLeft className="h-4 w-4" strokeWidth={2.5} />
              </button>
            )}
          </div>
          {collapsed && (
            <button
              type="button"
              data-sidebar-toggle="true"
              onClick={() => toggleSidebar()}
              aria-expanded={false}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="jelly-btn-icon mx-auto flex h-7 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-violet-700"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={2.5} />
            </button>
          )}

          <div className="shrink-0">
            <div className="relative h-5 overflow-hidden px-2.5">
              <p
                aria-hidden={collapsed}
                className={`text-[10px] font-bold uppercase tracking-[0.14em] text-[#7C69A6] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  collapsed
                    ? "-translate-x-2 opacity-0"
                    : "translate-x-0 opacity-100"
                }`}
              >
                Overview
              </p>
              <div
                aria-hidden="true"
                className={`absolute inset-x-0 top-1/2 mx-auto h-px w-8 -translate-y-1/2 bg-violet-200/80 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  collapsed ? "scale-x-100 opacity-100" : "scale-x-50 opacity-0"
                }`}
              />
            </div>
            <nav className="space-y-0.5" aria-label="Main navigation">
              {OVERVIEW_ITEMS.map((item) => {
                const active =
                  pathname === item.href ||
                  (item.href !== "/dashboard" && pathname.startsWith(item.href));
                const Icon = item.icon;
                if (item.children) {
                  return (
                    <div key={item.href}>
                      <div
                        className={`flex items-center justify-between whitespace-nowrap rounded-xl text-[12px] font-medium ${
                          active
                            ? "cielora-nav-active font-semibold"
                            : ""
                        }`}
                      >
                        <Link
                          href={item.href}
                          title={collapsed ? item.label : undefined}
                          aria-label={item.label}
                          onClick={() => setMobileNavOpen(false)}
                          className={`flex min-w-0 flex-1 items-center whitespace-nowrap transition-[gap] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            collapsed ? "justify-center gap-0" : "gap-2.5"
                          }`}
                        >
                          <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
                          <span
                            className={`overflow-hidden whitespace-nowrap transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                              collapsed
                                ? "max-w-0 -translate-x-1 opacity-0"
                                : "max-w-[165px] translate-x-0 opacity-100"
                            }`}
                          >
                            {item.label}
                          </span>
                        </Link>
                        {!collapsed && (
                          <button
                            type="button"
                            aria-label={`Toggle ${item.label} menu`}
                            onClick={() =>
                              setExpandedMenus((prev) => ({
                                ...prev,
                                [item.href]: !prev[item.href],
                              }))
                            }
                            className="max-w-7 shrink-0 overflow-hidden p-0.5 opacity-85 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:opacity-100"
                          >
                            <ChevronRight
                              className={`h-4 w-4 transition-transform duration-200 ${
                                expandedMenus[item.href] ? "rotate-90" : ""
                              }`}
                              strokeWidth={2.2}
                            />
                          </button>
                        )}
                      </div>
                      <div
                        aria-hidden={collapsed || !expandedMenus[item.href]}
                        className={`grid transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          expandedMenus[item.href] && !collapsed
                            ? "mt-1 grid-rows-[1fr] opacity-100"
                            : "pointer-events-none mt-0 grid-rows-[0fr] opacity-0"
                        }`}
                      >
                        <div className="overflow-hidden">
                          <div className="ml-6 space-y-0.5 border-l border-violet-200/90 pl-2.5">
                            {item.children.map((sub) => {
                              const subActive =
                                sub.href === "/gamification/rewards"
                                  ? pathname === sub.href
                                  : sub.href === "/gamification"
                                    ? pathname === "/gamification"
                                    : false;
                              return (
                                <Link
                                  key={sub.label}
                                  href={sub.href}
                                  tabIndex={expandedMenus[item.href] && !collapsed ? 0 : -1}
                                  onClick={() => setMobileNavOpen(false)}
                                  className={`block whitespace-nowrap rounded-lg px-2 py-1 text-[11px] transition-colors ${
                                    subActive
                                      ? "bg-violet-100 font-bold text-[#2B1B54]"
                                      : "font-medium text-[#5B438E] hover:bg-violet-100/70 hover:text-[#2B1B54]"
                                  }`}
                                >
                                  {sub.label}
                                </Link>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={collapsed ? item.label : undefined}
                    aria-label={item.label}
                    onClick={() => setMobileNavOpen(false)}
                    className={`flex items-center whitespace-nowrap rounded-xl text-[12px] font-medium ${
                      active
                        ? "cielora-nav-active font-semibold"
                        : ""
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
                    <span
                      className={`overflow-hidden whitespace-nowrap transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        collapsed
                          ? "max-w-0 -translate-x-1 opacity-0"
                          : "max-w-[165px] translate-x-0 opacity-100"
                      }`}
                    >
                      {item.label}
                    </span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="shrink-0">
            <div className="relative h-5 overflow-hidden px-2.5">
              <p
                aria-hidden={collapsed}
                className={`text-[10px] font-bold uppercase tracking-[0.14em] text-[#7C69A6] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  collapsed
                    ? "-translate-x-2 opacity-0"
                    : "translate-x-0 opacity-100"
                }`}
              >
                Setup
              </p>
              <div
                aria-hidden="true"
                className={`absolute inset-x-0 top-1/2 mx-auto h-px w-8 -translate-y-1/2 bg-violet-200/80 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  collapsed ? "scale-x-100 opacity-100" : "scale-x-50 opacity-0"
                }`}
              />
            </div>
            <nav className="space-y-0.5" aria-label="Setup navigation">
              {SETUP_ITEMS.map((item) => {
                const active = pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={collapsed ? item.label : undefined}
                    aria-label={item.label}
                    onClick={() => setMobileNavOpen(false)}
                    className={`flex items-center whitespace-nowrap rounded-xl text-[12px] font-medium ${
                      active
                        ? "cielora-nav-active font-semibold"
                        : ""
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
                    <span
                      className={`overflow-hidden whitespace-nowrap transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        collapsed
                          ? "max-w-0 -translate-x-1 opacity-0"
                          : "max-w-[165px] translate-x-0 opacity-100"
                      }`}
                    >
                      {item.label}
                    </span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Bottom Upgrade Card (smoothly morphs between full card and crown icon button) */}
        <div
          className={`relative shrink-0 overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            collapsed ? "max-h-[46px]" : "max-h-[180px]"
          }`}
        >
          <button
            type="button"
            onClick={() => setUpgradeOpen(true)}
            tabIndex={collapsed ? 0 : -1}
            aria-hidden={!collapsed}
            title={
              user.planTier === "PRO"
                ? "Pro Workspace"
                : user.planTier === "ENTERPRISE"
                  ? "Enterprise Plan"
                  : "Upgrade to Pro"
            }
            aria-label="Upgrade to Pro"
            className={`mx-auto flex h-[44px] w-[46px] shrink-0 cursor-pointer items-center justify-center rounded-[17px] border-2 border-white bg-[radial-gradient(ellipse_80%_46%_at_25%_10%,#fff_0%,rgba(255,255,255,0)_68%),linear-gradient(155deg,#fff9ec_0%,#ffeef7_100%)] shadow-[inset_0_2px_0_#fff,0_10px_20px_-8px_rgba(236,72,153,0.28)] backdrop-blur-md transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-105 ${
              collapsed
                ? "relative z-10 scale-100 opacity-100"
                : "pointer-events-none absolute inset-x-0 top-0 scale-75 opacity-0"
            }`}
          >
            <img
              src="/images/crown-3d.png"
              alt=""
              aria-hidden="true"
              className="h-6 w-6 object-contain drop-shadow-[0_4px_10px_rgba(245,158,11,0.45)]"
            />
          </button>

          <div
            aria-hidden={collapsed}
            className={`sidebar-plan backdrop-blur-md transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              collapsed
                ? "pointer-events-none translate-y-2 scale-95 opacity-0"
                : "translate-y-0 scale-100 opacity-100"
            }`}
          >
            <div className="flex items-center gap-2 text-[12px] font-bold text-[#240B52] whitespace-nowrap">
              <img
                src="/images/crown-3d.png"
                alt=""
                aria-hidden="true"
                className="h-7 w-7 object-contain shrink-0 drop-shadow-[0_4px_10px_rgba(245,158,11,0.38)]"
              />
              <span className="jelly-text-display text-[13.5px]">
                {user.planTier === "PRO"
                  ? "Pro Workspace"
                  : user.planTier === "ENTERPRISE"
                    ? "Enterprise Plan"
                    : "Upgrade to Pro"}
              </span>
            </div>
            <p className="mt-1 text-[10px] font-medium leading-tight text-[#5B438E]">
              Unlock automation, AI tools and higher limits.
            </p>
            <button
              type="button"
              tabIndex={collapsed ? -1 : 0}
              onClick={() => setUpgradeOpen(true)}
              className="cielora-upgrade-btn jelly-text-btn mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full py-2 text-[12px] text-white"
            >
              <span>
                {user.planTier === "STARTER" ? "Upgrade Now" : "Manage Plan"}
              </span>
              <ArrowRight className="h-4 w-4" strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </div>
    );
  };

  const hasSearchHits =
    searchResults &&
    (searchResults.campaigns.length > 0 ||
      searchResults.leads.length > 0 ||
      searchResults.socialPosts.length > 0 ||
      searchResults.adCampaigns.length > 0);

  return (
    <div
      className="workspace-shell relative flex min-h-screen overflow-x-clip bg-[#FAF8FF] text-slate-900"
      style={
        {
          background:
            "radial-gradient(circle at 86% 12%, rgba(196, 181, 253, 0.24) 0%, transparent 45%), radial-gradient(circle at 12% 92%, rgba(233, 213, 255, 0.28) 0%, transparent 48%), #FAF8FF",
          "--goo-dark-top": "#2D1563",
          "--goo-dark-mid": "#190C36",
          "--goo-dark-bot": "#13082E",
        } as React.CSSProperties
      }
    >
      {/* Floating Jelly Dock Desktop Sidebar */}
      <aside
        data-collapsed={sidebarCollapsed ? "true" : "false"}
        className="relative z-10 hidden lg:block lg:shrink-0 lg:sticky lg:top-0 lg:h-screen lg:p-2.5"
      >
        {renderSidebarCard(false)}
      </aside>

      {/* Smooth Slide-Over Mobile Navigation Drawer */}
      <div
        aria-hidden={!mobileNavOpen}
        className={`fixed inset-0 z-50 flex lg:hidden transition-[opacity,visibility] duration-300 ease-out ${
          mobileNavOpen
            ? "visible pointer-events-auto opacity-100"
            : "invisible pointer-events-none opacity-0"
        }`}
      >
        <div
          className={`fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity duration-300 ease-out ${
            mobileNavOpen ? "opacity-100" : "opacity-0"
          }`}
          onClick={() => setMobileNavOpen(false)}
        />
        <div
          className={`relative z-10 h-full w-[262px] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            mobileNavOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          {renderSidebarCard(true)}
        </div>
      </div>

      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Wet-Glass 3D Jelly Capsule Top Header */}
        <div className="sticky top-0 z-30 bg-transparent px-3 pt-2 pb-1.5 sm:px-6 sm:pt-2.5 sm:pb-2 lg:pl-[12px] lg:pr-[18px]">
          <header className="cielora-header-card relative rounded-[22px] px-3 py-2 backdrop-blur-xl sm:rounded-[26px] sm:px-5 lg:rounded-full">
            <div className="flex items-center justify-between gap-2 sm:flex-wrap sm:gap-2.5 lg:flex-nowrap">
              <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:flex-none sm:gap-3">
                <button
                  type="button"
                  aria-label="Open navigation menu"
                  onClick={() => setMobileNavOpen(true)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-white bg-gradient-to-b from-white to-violet-50 text-violet-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_6px_14px_-6px_rgba(91,33,182,0.22)] transition hover:scale-105 lg:hidden"
                >
                  <Menu className="h-5 w-5" strokeWidth={2.1} />
                </button>
                <div className="min-w-0">
                  <h1 className="font-display whitespace-normal break-words text-[15px] font-black leading-tight tracking-tight text-slate-900 sm:truncate sm:text-[19px]">
                    {greeting},{" "}
                    <span className="bg-gradient-to-r from-[#6D28D9] via-[#9333EA] to-[#EC4899] bg-clip-text text-transparent">
                      {firstName}
                    </span>{" "}
                    <span aria-hidden="true" className="inline-block text-[1.06em]">
                      👋
                    </span>
                  </h1>
                  <p className="hidden truncate text-[11px] font-medium text-slate-500 sm:block">
                    Here&apos;s what&apos;s happening with your marketing today.
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {/* Recessed Wet-Glass Search Pill */}
                <div className="group relative hidden md:block md:w-44 lg:w-48 xl:w-56 2xl:w-64">
                  <span className="pointer-events-none absolute left-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-gradient-to-br from-[#7C3AED] to-[#C026D3] text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.5),0_4px_10px_-2px_rgba(124,58,237,0.45)] transition-transform group-focus-within:scale-105">
                    <Search className="h-3.5 w-3.5" strokeWidth={2.4} />
                  </span>
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search campaigns, leads..."
                    aria-label="Global workspace search"
                    className="h-10 w-full rounded-full border border-white/95 bg-gradient-to-b from-violet-50/70 to-white/95 pl-10 pr-8 text-[12.5px] font-medium text-slate-800 shadow-[inset_0_2px_6px_rgba(91,33,182,0.08),0_2px_8px_rgba(109,40,217,0.05)] placeholder:text-slate-400 transition focus:border-violet-300 focus:bg-white focus:outline-none focus:ring-4 focus:ring-violet-500/12"
                  />
                  {searchQuery.trim().length > 0 && (
                    <button
                      type="button"
                      aria-label="Clear workspace search"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-violet-100 hover:text-violet-700"
                    >
                      <X className="h-4 w-4" strokeWidth={2.2} />
                    </button>
                  )}
                  {searchQuery.trim().length > 0 && (
                    <div className="absolute left-0 right-0 top-13 z-40 rounded-2xl border border-white bg-white/95 p-3 shadow-[0_20px_40px_-14px_rgba(91,33,182,0.28)] backdrop-blur-xl">
                      {searching ? (
                        <p className="text-xs text-slate-500">Searching...</p>
                      ) : !hasSearchHits ? (
                        <p className="text-xs text-slate-500">
                          No matching records in your workspace.
                        </p>
                      ) : (
                        <div className="space-y-2.5 text-xs">
                          {searchResults!.campaigns.length > 0 && (
                            <div>
                              <p className="font-semibold text-slate-400 uppercase text-[10px]">
                                Campaigns
                              </p>
                              {searchResults!.campaigns.map((c) => (
                                <Link
                                  key={c.id}
                                  href="/campaigns"
                                  onClick={() => setSearchQuery("")}
                                  className="mt-1 flex items-center justify-between rounded-lg px-2 py-1 hover:bg-slate-50"
                                >
                                  <span className="font-medium text-slate-800">
                                    {c.name}
                                  </span>
                                  <span className="text-[11px] text-slate-500">
                                    {c.channel}
                                  </span>
                                </Link>
                              ))}
                            </div>
                          )}
                          {searchResults!.leads.length > 0 && (
                            <div>
                              <p className="font-semibold text-slate-400 uppercase text-[10px]">
                                Leads CRM
                              </p>
                              {searchResults!.leads.map((l) => (
                                <Link
                                  key={l.id}
                                  href="/leads"
                                  onClick={() => setSearchQuery("")}
                                  className="mt-1 flex items-center justify-between rounded-lg px-2 py-1 hover:bg-slate-50"
                                >
                                  <span className="font-medium text-slate-800">
                                    {l.fullName}
                                  </span>
                                  <span className="text-[11px] text-slate-500">
                                    {l.stage}
                                  </span>
                                </Link>
                              ))}
                            </div>
                          )}
                          {searchResults!.socialPosts.length > 0 && (
                            <div>
                              <p className="font-semibold text-slate-400 uppercase text-[10px]">
                                Social Posts
                              </p>
                              {searchResults!.socialPosts.map((s) => (
                                <Link
                                  key={s.id}
                                  href="/social"
                                  onClick={() => setSearchQuery("")}
                                  className="mt-1 flex items-center justify-between rounded-lg px-2 py-1 hover:bg-slate-50"
                                >
                                  <span className="font-medium text-slate-800">
                                    {s.title}
                                  </span>
                                  <span className="text-[11px] text-slate-500">
                                    {s.platform}
                                  </span>
                                </Link>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Compact Mobile AI Assistant Orb (desktop keeps full pill below) */}
                <button
                  type="button"
                  aria-label="Ask Cielora AI"
                  onClick={() => {
                    setNotifOpen(false);
                    setProfileMenuOpen(false);
                    openAiAssistant();
                  }}
                  className="cielora-header-gloss-btn inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-white sm:hidden"
                >
                  <Sparkles className="h-4 w-4 text-fuchsia-200" strokeWidth={2.2} />
                </button>

                {/* Glossy AI Copilot Quick Pill */}
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen(false);
                    setProfileMenuOpen(false);
                    openAiAssistant();
                  }}
                  className="cielora-header-gloss-btn font-display hidden h-10 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[12.5px] font-extrabold text-white sm:inline-flex"
                >
                  <Sparkles className="h-3.5 w-3.5 text-fuchsia-200" strokeWidth={2.2} />
                  <span>Ask Cielora</span>
                </button>

                {/* 3D Wet-Glass Bell Sphere */}
                <div className="relative">
                  <button
                    type="button"
                    aria-label="Workspace notifications"
                    onClick={() => {
                      setNotifOpen((v) => !v);
                      setProfileMenuOpen(false);
                    }}
                    className="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white bg-gradient-to-b from-white to-violet-50/90 text-violet-700 shadow-[inset_0_2px_0_rgba(255,255,255,0.98),0_8px_18px_-8px_rgba(91,33,182,0.28)] transition duration-200 hover:-translate-y-0.5 hover:scale-105 hover:text-violet-900"
                  >
                    <Bell className="h-[19px] w-[19px]" strokeWidth={2.1} />
                    {unreadCount > 0 && (
                      <span className="absolute top-2 right-2.5 h-2 w-2 rounded-full bg-gradient-to-r from-[#FF4CA6] to-[#E11D48] ring-2 ring-white shadow-[0_0_8px_rgba(244,63,94,0.65)]" />
                    )}
                  </button>
                  {notifOpen && (
                    <div className="fixed inset-x-3 top-18 z-40 w-auto rounded-2xl border border-white bg-white/95 p-4 shadow-[0_20px_40px_-14px_rgba(91,33,182,0.28)] backdrop-blur-xl sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2.5 sm:w-80">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900">
                          Notifications {unreadCount > 0 ? `(${unreadCount})` : ""}
                        </span>
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={handleMarkAllRead}
                            className="text-[11px] font-semibold text-violet-600 hover:underline"
                          >
                            Mark all read
                          </button>
                        )}
                      </div>
                      <div className="mt-3 max-h-72 space-y-2 overflow-y-auto">
                        {notifications.length === 0 ? (
                          <p className="py-6 text-center text-xs text-slate-400">
                            No notifications yet.
                          </p>
                        ) : (
                          notifications.map((n) => (
                            <div
                              key={n.id}
                              className={`rounded-xl border p-2.5 text-xs ${
                                n.isRead
                                  ? "border-slate-100 bg-slate-50/50 text-slate-600"
                                  : "border-violet-100 bg-violet-50/60 text-slate-800"
                              }`}
                            >
                              <div className="font-semibold">{n.title}</div>
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                {n.message}
                              </div>
                              <div className="mt-1 text-[10px] text-slate-400">
                                {formatDate(n.createdAt, user.timezone, user.locale)}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Wet-Glass Profile Jelly Pill */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen((v) => !v);
                      setNotifOpen(false);
                    }}
                    className="flex h-10 cursor-pointer items-center gap-2 rounded-full border border-white bg-gradient-to-b from-white to-violet-50/90 py-1 pl-1 pr-3 shadow-[inset_0_2px_0_rgba(255,255,255,0.98),0_8px_18px_-8px_rgba(91,33,182,0.26)] transition duration-200 hover:-translate-y-0.5 hover:border-violet-200"
                  >
                    <span className="relative flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-[#FF4CA6] via-[#9333EA] to-[#6D28D9] text-[11px] font-extrabold text-white shadow-[inset_0_2px_2px_rgba(255,255,255,0.55),0_4px_10px_-2px_rgba(147,51,234,0.55)] ring-2 ring-white">
                      {initials}
                    </span>
                    <div className="hidden text-left leading-tight sm:block">
                      <div className="max-w-[120px] truncate text-[12px] font-bold text-slate-900">
                        {user.fullName}
                      </div>
                      <div className="max-w-[120px] truncate text-[10px] font-semibold text-violet-600/85">
                        {user.email}
                      </div>
                    </div>
                    <ChevronDown
                      className={`h-4 w-4 text-violet-500 transition-transform duration-200 ${
                        profileMenuOpen ? "rotate-180" : ""
                      }`}
                      strokeWidth={2.3}
                    />
                  </button>

                  {profileMenuOpen && (
                    <div className="fixed right-3 top-18 z-40 w-64 max-w-[calc(100vw-24px)] rounded-2xl border border-slate-200 bg-white p-2 shadow-xl sm:absolute sm:right-0 sm:top-auto sm:mt-2.5">
                      <div className="border-b border-slate-100 px-3 py-2">
                        <p className="text-xs font-bold text-slate-900">
                          {user.fullName}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {user.email}
                        </p>
                        <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                          <Globe className="h-3.5 w-3.5" />
                          <span>
                            {user.currency} · {user.locale} · {user.timezone}
                          </span>
                        </div>
                      </div>
                      <Link
                        href="/settings"
                        onClick={() => setProfileMenuOpen(false)}
                        className="mt-1 flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Settings className="h-4 w-4 text-slate-500" />
                        <span>Global Settings &amp; Security</span>
                      </Link>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50"
                      >
                        <LogOut className="h-4 w-4" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </header>
        </div>

        <main className="flex-1 px-3 pb-24 pt-1.5 sm:px-6 lg:pb-6">{children}</main>

        {/* Mobile-only Floating Bottom Quick-Nav Dock (hidden on lg+ Windows web) */}
        <nav
          aria-label="Mobile quick navigation"
          className="fixed inset-x-3 bottom-2.5 z-30 flex items-center justify-around rounded-full border-2 border-white bg-white/90 px-2 py-1.5 shadow-[0_14px_34px_-10px_rgba(109,40,217,0.34)] backdrop-blur-xl lg:hidden"
          style={{ paddingBottom: "calc(0.375rem + env(safe-area-inset-bottom, 0px))" }}
        >
          {[
            { href: "/dashboard", label: "Home", icon: Home },
            { href: "/campaigns", label: "Campaigns", icon: Megaphone },
            { href: "/automation", label: "Automate", icon: Zap },
            { href: "/leads", label: "Leads", icon: Users },
            { href: "/integrations", label: "Connect", icon: LayoutGrid },
          ].map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-2xl px-0.5 py-1 text-[8.5px] font-bold leading-tight text-center transition ${
                  active
                    ? "bg-gradient-to-r from-[#7C3AED] to-[#A855F7] text-white shadow-sm"
                    : "text-slate-600"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={2.2} />
                <span className="whitespace-normal break-words">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Cielora AI Assistant Drawer — Jelly Pearl-Pink Style */}
      {aiOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-[#1a0d3d]/35 backdrop-blur-[3px]"
            onClick={closeAiAssistant}
          />
          <div className="relative z-10 flex h-[100dvh] w-full max-w-md flex-col overflow-hidden border-l-2 border-pink-200/80 bg-gradient-to-b from-[#FAF6FF] via-[#FFF7FB] to-[#F4EDFF] shadow-[-18px_0_48px_-16px_rgba(109,40,217,0.28)] sm:h-full">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 -right-16 h-48 w-48 rounded-full bg-pink-200/50 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-20 -left-16 h-44 w-44 rounded-full bg-violet-200/50 blur-3xl"
            />

            {/* Header */}
            <div className="relative flex items-center justify-between border-b border-pink-200/60 bg-white/70 px-5 py-4 backdrop-blur-md">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl border-2 border-white bg-gradient-to-br from-pink-100 to-violet-100 shadow-sm">
                  <BotEmblem size="sm" />
                </span>
                <div>
                  <h2 className="jelly-text-display text-lg text-[#160A36]">
                    Cielora AI Assistant
                  </h2>
                  <p className="text-[11px] font-medium text-[#4A337D]">
                    Grounded strictly in {user.workspaceName}&apos;s live API data
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close AI Assistant"
                onClick={closeAiAssistant}
                className="jelly-btn-icon cursor-pointer rounded-full p-2 text-[#4A337D]"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            {/* Body */}
            <div className="relative flex-1 space-y-3.5 overflow-y-auto p-5">
              {aiMessages.length === 0 && (
                <div className="jelly-card-violet rounded-[26px] p-5 text-xs leading-relaxed text-[#3B2168]">
                  <div className="font-display flex items-center gap-1.5 text-sm text-[#4C1D95]">
                    <Sparkles className="h-4 w-4 text-fuchsia-600" />
                    <span>Ask anything about your workspace</span>
                  </div>
                  <p className="mt-1.5 font-medium text-[#4A337D]">
                    I analyze your isolated campaigns, delivery rates, CRM leads,
                    and automations without guessing or inventing metrics.
                  </p>
                  <div className="mt-3.5 flex flex-wrap gap-2">
                    {[
                      "Summarize my last 30 days performance",
                      "Draft a WhatsApp launch campaign",
                      "How can I convert more CRM leads?",
                    ].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setAiPrompt(q)}
                        className="jelly-pill cursor-pointer rounded-full px-3.5 py-1.5 text-left text-[11px] text-[#160A36]"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {aiMessages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`rounded-[24px] px-4 py-3 text-xs leading-relaxed whitespace-pre-line ${
                    msg.role === "user"
                      ? "jelly-bubble-out ml-8 rounded-br-md"
                      : "jelly-bubble-in mr-4 rounded-bl-md"
                  }`}
                >
                  {msg.text}
                </div>
              ))}
              {aiLoading && (
                <div className="jelly-bubble-in mr-4 rounded-[24px] rounded-bl-md px-4 py-3 text-xs text-[#4A337D]">
                  Analyzing live workspace metrics…
                </div>
              )}
            </div>

            {/* Composer */}
            <form
              onSubmit={handleAskAi}
              className="relative flex items-center gap-2.5 border-t border-pink-200/60 bg-white/75 p-4 backdrop-blur-md"
            >
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Ask Cielora AI for insights or copy…"
                className="jelly-input flex-1 rounded-full px-4 py-3 text-xs"
              />
              <button
                type="submit"
                disabled={aiLoading || !aiPrompt.trim()}
                aria-label="Send message"
                className="jelly-pill-active inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Upgrade Plan Modal */}
      {upgradeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setUpgradeOpen(false)}
          />
          <div className="relative z-10 w-full max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-8">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Workspace Plan &amp; Global Limits
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Current tier:{" "}
                  <span className="font-bold text-violet-600">
                    {user.planTier}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUpgradeOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
              {(
                [
                  {
                    tier: "STARTER" as const,
                    title: "Starter",
                    price: "$0 / mo",
                    features: [
                      "Isolated workspace",
                      "Campaigns & Leads CRM",
                      "Global currency support",
                    ],
                  },
                  {
                    tier: "PRO" as const,
                    title: "Pro",
                    price: "$49 / mo",
                    features: [
                      "Unlimited Automation journeys",
                      "AI Campaign Assistant",
                      "Bulk Messaging & Ads sync",
                    ],
                  },
                  {
                    tier: "ENTERPRISE" as const,
                    title: "Enterprise",
                    price: "$199 / mo",
                    features: [
                      "Dedicated audit retention",
                      "Custom Webhook vault",
                      "Multi-region compliance",
                    ],
                  },
                ] as const
              ).map((plan) => {
                const isCurrent = user.planTier === plan.tier;
                return (
                  <div
                    key={plan.tier}
                    className={`flex flex-col justify-between rounded-2xl border p-4 ${
                      plan.tier === "PRO"
                        ? "border-violet-400 bg-violet-50/40"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {plan.title}
                      </div>
                      <div className="mt-1 text-lg font-extrabold text-violet-600">
                        {plan.price}
                      </div>
                      <ul className="mt-3 space-y-1.5 text-xs text-slate-600">
                        {plan.features.map((f) => (
                          <li key={f} className="flex items-center gap-1.5">
                            <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <button
                      type="button"
                      disabled={isCurrent || planSaving}
                      onClick={() => handleSelectPlan(plan.tier)}
                      className={`mt-4 w-full rounded-xl py-2 text-xs font-semibold transition ${
                        isCurrent
                          ? "bg-slate-100 text-slate-500"
                          : "cielora-gradient-btn text-white"
                      }`}
                    >
                      {isCurrent ? "Current Plan" : `Switch to ${plan.title}`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
