"use client";

import React, { useEffect, useRef, useState } from "react";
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
  CreditCard,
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
import { QuickLoyaltyModal } from "@/components/loyalty/QuickLoyaltyModal";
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
  { href: "/subscription", label: "Subscription", icon: CreditCard },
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
  const [quickLoyaltyOpen, setQuickLoyaltyOpen] = useState(false);
  const [railTooltip, setRailTooltip] = useState<{
    label: string;
    top: number;
    left: number;
  } | null>(null);
  const headerMenusRef = useRef<HTMLDivElement | null>(null);

  const showRailTooltip = (e: React.MouseEvent<HTMLElement> | React.FocusEvent<HTMLElement>, label: string, collapsed: boolean) => {
    if (!collapsed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setRailTooltip({ label, top: rect.top + rect.height / 2, left: rect.right + 12 });
  };
  const hideRailTooltip = () => setRailTooltip(null);

  useEffect(() => {
    if (!profileMenuOpen && !notifOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        headerMenusRef.current &&
        !headerMenusRef.current.contains(e.target as Node)
      ) {
        setProfileMenuOpen(false);
        setNotifOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setProfileMenuOpen(false);
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [profileMenuOpen, notifOpen]);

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
    setRailTooltip(null);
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

  const handleNotificationClick = async (item: NotificationItem) => {
    if (!item.isRead) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      void fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      });
    }
    if (item.actionUrl) {
      setNotifOpen(false);
      router.push(item.actionUrl);
    }
  };

  const getNotificationTheme = (n: NotificationItem) => {
    const key = `${n.category} ${n.title}`.toUpperCase();
    if (key.includes("APPROV") || key.includes("SUCCESS") || key.includes("PAID")) {
      return {
        card: n.isRead
          ? "border-emerald-100/90 bg-white/70"
          : "border-emerald-200/90 bg-gradient-to-br from-white via-[#f1fff8] to-[#dffbee]",
        orb: "from-emerald-400 to-teal-600 shadow-emerald-400/35",
        dot: "bg-emerald-500",
        Icon: Check,
      };
    }
    if (key.includes("BROADCAST") || key.includes("WHATSAPP") || key.includes("MESSAG")) {
      return {
        card: n.isRead
          ? "border-sky-100/90 bg-white/70"
          : "border-sky-200/90 bg-gradient-to-br from-white via-[#f2f9ff] to-[#deeffe]",
        orb: "from-sky-400 to-blue-600 shadow-sky-400/35",
        dot: "bg-sky-500",
        Icon: Send,
      };
    }
    if (key.includes("LOYALTY") || key.includes("SPIN") || key.includes("REWARD")) {
      return {
        card: n.isRead
          ? "border-amber-100/90 bg-white/70"
          : "border-amber-200/90 bg-gradient-to-br from-white via-[#fffbeb] to-[#fef0c7]",
        orb: "from-amber-400 to-orange-500 shadow-amber-400/35",
        dot: "bg-amber-500",
        Icon: Gift,
      };
    }
    if (key.includes("BILL") || key.includes("PLAN") || key.includes("SUBSCR") || key.includes("WALLET")) {
      return {
        card: n.isRead
          ? "border-rose-100/90 bg-white/70"
          : "border-pink-200/90 bg-gradient-to-br from-white via-[#fff4fa] to-[#ffe4f2]",
        orb: "from-pink-400 to-rose-600 shadow-pink-400/35",
        dot: "bg-rose-500",
        Icon: CreditCard,
      };
    }
    return {
      card: n.isRead
        ? "border-violet-100/80 bg-white/70"
        : "border-violet-200/90 bg-gradient-to-br from-white via-[#f9f5ff] to-[#efe7ff]",
      orb: "from-fuchsia-500 to-violet-700 shadow-violet-400/35",
      dot: "bg-fuchsia-500",
      Icon: Bell,
    };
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
        <div
          onScroll={hideRailTooltip}
          className={`no-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto ${
            collapsed ? "gap-2 px-0.5 py-0.5" : "-mx-1 gap-2.5 px-1"
          }`}
        >
          <div
            className={`flex shrink-0 items-center border-2 border-white bg-[radial-gradient(ellipse_80%_48%_at_24%_8%,rgba(255,255,255,1)_0%,rgba(255,255,255,0)_70%),linear-gradient(160deg,#fff9fd_0%,#f4ebff_100%)] shadow-[inset_0_2px_0_rgba(255,255,255,1),0_10px_22px_-12px_rgba(124,58,237,0.28)] backdrop-blur-md ${
              collapsed
                ? "mx-auto h-[44px] w-[44px] justify-center rounded-[15px] p-0"
                : "w-full justify-between gap-2 rounded-[22px] p-1.5"
            }`}
          >
            {collapsed ? (
              <button
                type="button"
                data-sidebar-toggle="true"
                onClick={() => toggleSidebar()}
                onMouseEnter={(e) => showRailTooltip(e, "Expand sidebar", true)}
                onMouseLeave={hideRailTooltip}
                onFocus={(e) => showRailTooltip(e, "Expand sidebar", true)}
                onBlur={hideRailTooltip}
                aria-expanded={false}
                aria-label="Expand sidebar"
                className="flex h-full w-full cursor-pointer items-center justify-center rounded-[13px] transition-transform duration-150 hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
              >
                <CieloraJellyLogo size="sm" showWordmark={false} />
              </button>
            ) : (
              <>
                <Link
                  href="/dashboard"
                  onClick={() => setMobileNavOpen(false)}
                  className="flex min-w-0 items-center pl-1 focus:outline-none"
                >
                  <CieloraJellyLogo size="sm" showWordmark={true} />
                </Link>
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
              </>
            )}
          </div>

          <div className="shrink-0">
            <div className="relative h-5 overflow-hidden px-2.5">
              <p
                aria-hidden={collapsed}
                className={`text-[10px] font-bold uppercase tracking-[0.14em] text-[#7C69A6] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  collapsed
                    ? "-translate-x-2 opacity-0"
                    : "translate-x-0 opacity-100 delay-75"
                }`}
              >
                Overview
              </p>
              <div
                aria-hidden="true"
                className={`absolute inset-x-0 top-1/2 mx-auto h-1 w-6 -translate-y-1/2 rounded-full bg-gradient-to-r from-violet-200 via-pink-300/80 to-violet-200 transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  collapsed ? "scale-x-100 opacity-100 delay-75" : "scale-x-50 opacity-0"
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
                          aria-label={item.label}
                          onMouseEnter={(e) => showRailTooltip(e, item.label, collapsed)}
                          onMouseLeave={hideRailTooltip}
                          onFocus={(e) => showRailTooltip(e, item.label, collapsed)}
                          onBlur={hideRailTooltip}
                          onClick={() => {
                            hideRailTooltip();
                            setMobileNavOpen(false);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2.5 whitespace-nowrap"
                        >
                          <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
                          <span className="cielora-sidebar-label">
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
                            className="max-w-7 shrink-0 overflow-hidden p-0.5 opacity-85 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:opacity-100"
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
                    aria-label={item.label}
                    onMouseEnter={(e) => showRailTooltip(e, item.label, collapsed)}
                    onMouseLeave={hideRailTooltip}
                    onFocus={(e) => showRailTooltip(e, item.label, collapsed)}
                    onBlur={hideRailTooltip}
                    onClick={() => {
                      hideRailTooltip();
                      setMobileNavOpen(false);
                    }}
                    className={`flex items-center whitespace-nowrap rounded-xl text-[12px] font-medium ${
                      active
                        ? "cielora-nav-active font-semibold"
                        : ""
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
                    <span className="cielora-sidebar-label">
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
                className={`text-[10px] font-bold uppercase tracking-[0.14em] text-[#7C69A6] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  collapsed
                    ? "-translate-x-2 opacity-0"
                    : "translate-x-0 opacity-100 delay-75"
                }`}
              >
                Setup
              </p>
              <div
                aria-hidden="true"
                className={`absolute inset-x-0 top-1/2 mx-auto h-1 w-6 -translate-y-1/2 rounded-full bg-gradient-to-r from-violet-200 via-pink-300/80 to-violet-200 transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  collapsed ? "scale-x-100 opacity-100 delay-75" : "scale-x-50 opacity-0"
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
                    aria-label={item.label}
                    onMouseEnter={(e) => showRailTooltip(e, item.label, collapsed)}
                    onMouseLeave={hideRailTooltip}
                    onFocus={(e) => showRailTooltip(e, item.label, collapsed)}
                    onBlur={hideRailTooltip}
                    onClick={() => {
                      hideRailTooltip();
                      setMobileNavOpen(false);
                    }}
                    className={`flex items-center whitespace-nowrap rounded-xl text-[12px] font-medium ${
                      active
                        ? "cielora-nav-active font-semibold"
                        : ""
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
                    <span className="cielora-sidebar-label">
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
          className={`cielora-sidebar-plan-wrap grid shrink-0 overflow-hidden transition-[grid-template-rows] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            collapsed ? "grid-rows-[42px]" : "grid-rows-[1fr]"
          }`}
        >
          <div className="relative min-h-0">
          <button
            type="button"
            onClick={() => {
              hideRailTooltip();
              setUpgradeOpen(true);
            }}
            onMouseEnter={(e) =>
              showRailTooltip(
                e,
                user.planTier === "PRO"
                  ? "Pro Workspace"
                  : user.planTier === "ENTERPRISE"
                    ? "Enterprise Plan"
                    : "Upgrade to Pro",
                collapsed
              )
            }
            onMouseLeave={hideRailTooltip}
            onFocus={(e) =>
              showRailTooltip(
                e,
                user.planTier === "PRO"
                  ? "Pro Workspace"
                  : user.planTier === "ENTERPRISE"
                    ? "Enterprise Plan"
                    : "Upgrade to Pro",
                collapsed
              )
            }
            onBlur={hideRailTooltip}
            tabIndex={collapsed ? 0 : -1}
            aria-hidden={!collapsed}
            aria-label="Upgrade to Pro"
            className={`mx-auto flex h-[42px] w-[42px] shrink-0 cursor-pointer items-center justify-center rounded-[14px] border-2 border-white bg-[radial-gradient(ellipse_80%_46%_at_25%_10%,#fff_0%,rgba(255,255,255,0)_68%),linear-gradient(155deg,#fff9ec_0%,#ffeef7_100%)] shadow-[inset_0_2px_0_#fff,0_10px_20px_-8px_rgba(236,72,153,0.3)] backdrop-blur-md transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-105 ${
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
        className="relative z-20 hidden lg:block lg:shrink-0 lg:sticky lg:top-0 lg:h-screen lg:p-2.5"
      >
        {renderSidebarCard(false)}
        {sidebarCollapsed && (
          <button
            type="button"
            onClick={() => toggleSidebar()}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="jelly-btn-icon absolute top-[32px] -right-1 z-30 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-violet-700"
          >
            <ChevronRight className="h-3.5 w-3.5" strokeWidth={2.8} />
          </button>
        )}
      </aside>

      {sidebarCollapsed && railTooltip && (
        <div
          role="tooltip"
          style={{ top: railTooltip.top, left: railTooltip.left }}
          className="jelly-rail-tooltip pointer-events-none fixed z-50 hidden whitespace-nowrap rounded-full px-3 py-1.5 text-[11.5px] font-extrabold text-white lg:block"
        >
          {railTooltip.label}
        </div>
      )}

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

              <div ref={headerMenusRef} className="flex shrink-0 items-center gap-2">
                {/* 3D Candy Jelly Quick Loyalty Gift Icon Button */}
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen(false);
                    setProfileMenuOpen(false);
                    setQuickLoyaltyOpen(true);
                  }}
                  aria-label="Open Quick Loyalty"
                  title="Quick Loyalty"
                  className="jelly-gift-btn inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full sm:h-10 sm:w-10"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                    className="h-[19px] w-[19px] sm:h-[20px] sm:w-[20px]"
                  >
                    <rect x="4" y="10.5" width="16" height="9.5" rx="2.6" fill="#FFFFFF" />
                    <rect x="2.75" y="7" width="18.5" height="4.2" rx="1.9" fill="#FEF3C7" />
                    <rect x="10.6" y="7" width="2.8" height="13" rx="0.9" fill="#F43F5E" />
                    <path
                      d="M12 7.2C10.5 3.6 6.2 3.1 6.2 5.4C6.2 6.8 8.7 7.2 12 7.2ZM12 7.2C13.5 3.6 17.8 3.1 17.8 5.4C17.8 6.8 15.3 7.2 12 7.2Z"
                      fill="#FB7185"
                      stroke="#FFE4E6"
                      strokeWidth="0.6"
                      strokeLinejoin="round"
                    />
                    <rect x="5.6" y="12.2" width="3.4" height="1.5" rx="0.75" fill="#D1FAE5" opacity="0.85" />
                  </svg>
                </button>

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
                    aria-expanded={notifOpen}
                    onClick={() => {
                      setNotifOpen((v) => !v);
                      setProfileMenuOpen(false);
                    }}
                    className="jelly-bell-btn relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full"
                  >
                    <Bell className="h-[19px] w-[19px]" strokeWidth={2.2} />
                    {unreadCount > 0 && (
                      <span className="jelly-wallet-badge-pop absolute -top-0.5 -right-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-gradient-to-r from-[#FF4CA6] to-[#E11D48] px-1 text-[9.5px] font-black leading-[18px] text-white ring-2 ring-white shadow-[0_3px_10px_rgba(244,63,94,0.62)] tabular-nums">
                        {unreadCount > 9 ? "9+" : unreadCount}
                      </span>
                    )}
                  </button>
                  {notifOpen && (
                    <div
                      role="dialog"
                      aria-label="Notifications"
                      className="jelly-dropdown-panel jelly-dropdown-pop fixed inset-x-3 top-18 z-40 w-auto p-3.5 sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-3 sm:w-[356px]"
                    >
                      <div className="flex items-center justify-between gap-2 pb-3">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl border-2 border-white bg-gradient-to-br from-fuchsia-500 via-violet-600 to-indigo-600 text-white shadow-[inset_0_2px_2px_rgba(255,255,255,0.5),0_6px_14px_-4px_rgba(124,58,237,0.5)]">
                            <Bell className="h-4 w-4" strokeWidth={2.4} />
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="jelly-text-display text-[15px] leading-none text-[#1E103D]">
                              Notifications
                            </span>
                            {unreadCount > 0 && (
                              <span className="inline-flex min-w-[22px] items-center justify-center rounded-full bg-gradient-to-r from-fuchsia-500 to-pink-500 px-1.5 py-0.5 text-[10px] font-black text-white shadow-sm tabular-nums">
                                {unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {unreadCount > 0 && (
                            <button
                              type="button"
                              onClick={handleMarkAllRead}
                              className="cursor-pointer rounded-full border-2 border-white bg-gradient-to-b from-[#ffeef6] to-[#ffd8e9] px-2.5 py-1 text-[10.5px] font-extrabold text-[#2B1056] shadow-[inset_0_1.5px_0_rgba(255,255,255,0.95),0_4px_10px_-4px_rgba(219,39,119,0.28)] transition hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0 active:scale-95"
                            >
                              Mark all read
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label="Close notifications"
                            onClick={() => setNotifOpen(false)}
                            className="jelly-btn-icon flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-violet-700 sm:hidden"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="jelly-scrollbar max-h-[340px] space-y-2.5 overflow-y-auto pr-1.5 pb-0.5">
                        {notifications.length === 0 ? (
                          <div className="rounded-[22px] border-2 border-dashed border-violet-200/80 bg-white/65 px-4 py-8 text-center">
                            <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-100 to-pink-100 text-violet-600 shadow-inner">
                              <Bell className="h-5 w-5" />
                            </span>
                            <p className="mt-2.5 text-xs font-extrabold text-[#240B52]">
                              You&apos;re all caught up
                            </p>
                            <p className="mt-0.5 text-[11px] font-medium text-[#6B5799]">
                              New campaign, Meta &amp; loyalty alerts will pop in here.
                            </p>
                          </div>
                        ) : (
                          notifications.map((n) => {
                            const theme = getNotificationTheme(n);
                            const NotifIcon = theme.Icon;
                            return (
                              <button
                                key={n.id}
                                type="button"
                                onClick={() => void handleNotificationClick(n)}
                                className={`group flex w-full cursor-pointer items-start gap-3 rounded-[20px] border-2 p-3 text-left shadow-[inset_0_2px_0_rgba(255,255,255,0.96),0_8px_18px_-12px_rgba(91,33,182,0.22)] transition-transform duration-150 ease-[cubic-bezier(0.22,1.3,0.36,1)] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.985] ${theme.card}`}
                              >
                                <span
                                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl border-2 border-white bg-gradient-to-br text-white shadow-md ${theme.orb}`}
                                >
                                  <NotifIcon className="h-3.5 w-3.5" strokeWidth={2.4} />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-start justify-between gap-2">
                                    <span className="text-xs font-extrabold leading-snug text-[#1E103D]">
                                      {n.title}
                                    </span>
                                    {!n.isRead && (
                                      <span
                                        aria-label="Unread"
                                        className={`mt-1 h-2 w-2 shrink-0 rounded-full ring-2 ring-white shadow-xs ${theme.dot}`}
                                      />
                                    )}
                                  </div>
                                  <p className="mt-0.5 text-[11px] font-medium leading-relaxed text-[#524179]">
                                    {n.message}
                                  </p>
                                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] font-bold text-[#7C69A6]">
                                    <span>
                                      {formatDate(n.createdAt, user.timezone, user.locale)}
                                    </span>
                                    {n.actionUrl && (
                                      <span className="inline-flex items-center gap-0.5 text-violet-700 opacity-80 transition group-hover:opacity-100">
                                        <span>Open</span>
                                        <ArrowRight className="h-2.5 w-2.5" />
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-white/90 pt-2.5">
                        <span className="text-[10.5px] font-bold text-[#7C69A6]">
                          {unreadCount > 0
                            ? `${unreadCount} unread alert${unreadCount === 1 ? "" : "s"}`
                            : "All alerts read"}
                        </span>
                        <Link
                          href="/settings"
                          onClick={() => setNotifOpen(false)}
                          className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-1 text-[10.5px] font-extrabold text-violet-700 ring-1 ring-violet-200/80 transition hover:bg-violet-600 hover:text-white"
                        >
                          <Settings className="h-3 w-3" />
                          <span>Alert Settings</span>
                        </Link>
                      </div>
                    </div>
                  )}
                </div>

                {/* Wet-Glass Profile Jelly Pill */}
                <div className="relative">
                  <button
                    type="button"
                    aria-expanded={profileMenuOpen}
                    aria-label="Account menu"
                    onClick={() => {
                      setProfileMenuOpen((v) => !v);
                      setNotifOpen(false);
                    }}
                    className="jelly-profile-pill flex h-10 cursor-pointer items-center gap-2 rounded-full py-1 pl-1 pr-3"
                  >
                    <span className="relative flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-[#FF4CA6] via-[#9333EA] to-[#6D28D9] text-[11px] font-extrabold text-white shadow-[inset_0_2px_2px_rgba(255,255,255,0.6),0_5px_12px_-3px_rgba(147,51,234,0.58)] ring-2 ring-white">
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1 left-2 h-1.5 w-3 rounded-full bg-white/45"
                      />
                      <span className="relative">{initials}</span>
                    </span>
                    <div className="hidden text-left leading-tight sm:block">
                      <div className="max-w-[120px] truncate text-[12px] font-extrabold text-[#1E103D]">
                        {user.fullName}
                      </div>
                      <div className="max-w-[120px] truncate text-[10px] font-semibold text-violet-600/90">
                        {user.email}
                      </div>
                    </div>
                    <ChevronDown
                      className={`h-4 w-4 text-violet-600 transition-transform duration-200 ease-[cubic-bezier(0.22,1.3,0.36,1)] ${
                        profileMenuOpen ? "rotate-180" : ""
                      }`}
                      strokeWidth={2.5}
                    />
                  </button>

                  {profileMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Account options"
                      className="jelly-dropdown-panel jelly-dropdown-pop fixed right-3 top-18 z-40 w-[280px] max-w-[calc(100vw-24px)] p-3 sm:absolute sm:right-0 sm:top-auto sm:mt-3"
                    >
                      <div className="rounded-[20px] border-2 border-white bg-[radial-gradient(ellipse_82%_46%_at_18%_0%,rgba(255,255,255,0.98)_0%,rgba(255,255,255,0)_70%),linear-gradient(148deg,#f7f1ff_0%,#ffedf7_100%)] p-3 shadow-[inset_0_2px_0_rgba(255,255,255,0.96),0_8px_18px_-12px_rgba(124,58,237,0.28)]">
                        <div className="flex items-center gap-3">
                          <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#FF4CA6] via-[#9333EA] to-[#6D28D9] text-sm font-black text-white shadow-[inset_0_2.5px_3px_rgba(255,255,255,0.6),0_8px_18px_-5px_rgba(147,51,234,0.55)] ring-2 ring-white">
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute top-1.5 left-2.5 h-2 w-4 rounded-full bg-white/45"
                            />
                            <span className="relative">{initials}</span>
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="jelly-text-display truncate text-[15px] leading-tight text-[#1E103D]">
                              {user.fullName}
                            </p>
                            <p
                              title={user.email}
                              className="truncate text-[11px] font-semibold text-[#5B438E]"
                            >
                              {user.email}
                            </p>
                          </div>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full border border-white bg-gradient-to-r from-[#2D1563] to-[#6D28D9] px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow-sm">
                            <Sparkles className="h-2.5 w-2.5 text-amber-300" />
                            <span>
                              {user.planTier === "ENTERPRISE"
                                ? "Enterprise Plan"
                                : user.planTier === "PRO"
                                  ? "Pro Plan"
                                  : "Starter Plan"}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full border border-white bg-white/90 px-2.5 py-0.5 text-[10px] font-bold text-violet-700 shadow-xs">
                            <Globe className="h-3 w-3 text-violet-500" />
                            <span>
                              {user.currency} · {user.locale} · {user.timezone}
                            </span>
                          </span>
                        </div>
                      </div>

                      <div className="mt-2.5 space-y-1.5">
                        <Link
                          href="/subscription"
                          role="menuitem"
                          onClick={() => setProfileMenuOpen(false)}
                          className="group flex items-center gap-2.5 rounded-[18px] border-2 border-white bg-white/80 px-3 py-2 text-xs font-extrabold text-[#240B52] shadow-[inset_0_1.5px_0_#fff,0_6px_14px_-10px_rgba(124,58,237,0.22)] transition-transform duration-150 ease-[cubic-bezier(0.22,1.3,0.36,1)] hover:-translate-y-0.5 hover:bg-gradient-to-r hover:from-[#fffbeb] hover:to-[#ffeef7] active:translate-y-0 active:scale-[0.98]"
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-white bg-gradient-to-br from-amber-400 to-pink-500 text-white shadow-sm">
                            <CreditCard className="h-3.5 w-3.5" strokeWidth={2.3} />
                          </span>
                          <span className="flex-1">Subscription &amp; Plans</span>
                          <ChevronRight className="h-3.5 w-3.5 text-violet-400 transition-transform group-hover:translate-x-0.5" />
                        </Link>

                        <Link
                          href="/settings"
                          role="menuitem"
                          onClick={() => setProfileMenuOpen(false)}
                          className="group flex items-center gap-2.5 rounded-[18px] border-2 border-white bg-white/80 px-3 py-2 text-xs font-extrabold text-[#240B52] shadow-[inset_0_1.5px_0_#fff,0_6px_14px_-10px_rgba(124,58,237,0.22)] transition-transform duration-150 ease-[cubic-bezier(0.22,1.3,0.36,1)] hover:-translate-y-0.5 hover:bg-gradient-to-r hover:from-[#f6f1ff] hover:to-[#ffeef7] active:translate-y-0 active:scale-[0.98]"
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-white bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-sm">
                            <Settings className="h-3.5 w-3.5" strokeWidth={2.3} />
                          </span>
                          <span className="flex-1">Global Settings &amp; Security</span>
                          <ChevronRight className="h-3.5 w-3.5 text-violet-400 transition-transform group-hover:translate-x-0.5" />
                        </Link>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={handleLogout}
                          className="group flex w-full cursor-pointer items-center gap-2.5 rounded-[18px] border-2 border-white bg-gradient-to-r from-[#fff1f4] to-[#ffe4eb] px-3 py-2 text-xs font-extrabold text-rose-700 shadow-[inset_0_1.5px_0_#fff,0_6px_14px_-10px_rgba(225,29,72,0.26)] transition-transform duration-150 ease-[cubic-bezier(0.22,1.3,0.36,1)] hover:-translate-y-0.5 hover:brightness-[1.02] active:translate-y-0 active:scale-[0.98]"
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-white bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-sm">
                            <LogOut className="h-3.5 w-3.5" strokeWidth={2.3} />
                          </span>
                          <span className="flex-1 text-left">Sign Out</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </header>
        </div>

        <main className="min-w-0 flex-1 overflow-x-clip px-3 pb-24 pt-1.5 sm:px-6 lg:pb-6">{children}</main>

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
                      onClick={() => {
                        if (plan.tier === "STARTER") {
                          void handleSelectPlan(plan.tier);
                        } else {
                          setUpgradeOpen(false);
                          router.push("/subscription");
                        }
                      }}
                      className={`mt-4 w-full cursor-pointer rounded-xl py-2 text-xs font-semibold transition ${
                        isCurrent
                          ? "bg-slate-100 text-slate-500"
                          : "cielora-gradient-btn text-white"
                      }`}
                    >
                      {isCurrent
                        ? "Current Plan"
                        : plan.tier === "STARTER"
                          ? "Downgrade to Starter"
                          : `View ${plan.title} & Upgrade`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      <QuickLoyaltyModal
        open={quickLoyaltyOpen}
        onClose={() => setQuickLoyaltyOpen(false)}
        businessName={user.workspaceName || "Cielora Store"}
        currency={user.currency || "INR"}
        locale={user.locale || "en-IN"}
      />
    </div>
  );
}
