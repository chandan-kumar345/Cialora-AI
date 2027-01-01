"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Bot,
  Calendar,
  CheckCircle2,
  GitBranch,
  LayoutDashboard,
  MessageCircle,
  MessagesSquare,
  QrCode,
  RefreshCw,
  WandSparkles,
  X,
} from "lucide-react";
import { GooSurface } from "@/components/landing/GooSurface";
import { JellyCanvas } from "@/components/landing/JellyCanvas";
import { SplitHeadline } from "@/components/landing/SplitTextReveal";
import type { RoleIconKey } from "@/components/landing/cialoraData";
import {
  FacebookBrandBadge,
  InstagramBrandBadge,
} from "@/components/SocialBrandIcons";
import { useToast } from "@/components/ToastProvider";
import PostSchedulerPanel from "@/components/automation/PostSchedulerPanel";
import WhatsAppAiStudio from "@/components/automation/WhatsAppAiStudio";
import WorkflowsPanel from "@/components/automation/WorkflowsPanel";
import {
  DEFAULT_AI_SETTINGS,
  type AiStudioState,
  type AutomationTab,
  type IntegrationBrief,
  type SocialPostItem,
  type WhatsAppSubStep,
  type WorkflowItem,
} from "@/components/automation/types";

const PRIMARY_TABS: Array<{
  id: AutomationTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "scheduler", label: "Post Scheduler", icon: Calendar },
  { id: "whatsapp", label: "WhatsApp & AI", icon: Bot },
  { id: "workflows", label: "Workflows", icon: GitBranch },
];

const HERO_SCENES: Array<{
  word: string;
  label: string;
  icon: RoleIconKey;
  colorA: string;
  colorB: string;
  wordColor: string;
}> = [
  {
    word: "AUTOMATE",
    label: "Automation",
    icon: "automation",
    colorA: "#FF6CB0",
    colorB: "#E11D74",
    wordColor: "rgba(219, 39, 119, 0.28)",
  },
  {
    word: "WHATSAPP",
    label: "WhatsApp AI",
    icon: "message",
    colorA: "#34D399",
    colorB: "#059669",
    wordColor: "rgba(5, 150, 105, 0.26)",
  },
  {
    word: "CAMPAIGN",
    label: "Social Posts",
    icon: "megaphone",
    colorA: "#A78BFA",
    colorB: "#6D28D9",
    wordColor: "rgba(109, 40, 217, 0.26)",
  },
];

export default function AutomationPage() {
  const [activeTab, setActiveTab] = useState<AutomationTab>("overview");
  const [waStep, setWaStep] = useState<WhatsAppSubStep>("chats");
  const [selectedChannelKey, setSelectedChannelKey] = useState<string>("__DEFAULT__");
  const [channelLoading, setChannelLoading] = useState(false);
  const [sceneIdx, setSceneIdx] = useState(0);
  const [morphSignal, setMorphSignal] = useState(0);

  const [loading, setLoading] = useState(true);
  const [workflows, setWorkflows] = useState<WorkflowItem[]>([]);
  const [posts, setPosts] = useState<SocialPostItem[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationBrief[]>([]);
  const [aiState, setAiState] = useState<AiStudioState>({
    selectedChannelKey: "__DEFAULT__",
    useWorkspaceDefault: true,
    channels: [],
    settings: DEFAULT_AI_SETTINGS,
    workspaceDefaultSettings: DEFAULT_AI_SETTINGS,
    rules: [],
    sharedRules: [],
    examples: [],
    sharedExamples: [],
    events: [],
    connection: null,
    linkSession: null,
    linkSessions: [],
    capabilities: {
      webhookConfigured: false,
      aiServiceConfigured: false,
      bridgeConfigured: false,
      qrSupported: true,
    },
  });

  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(
    null
  );

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setSceneIdx((prev) => (prev + 1) % HERO_SCENES.length);
      setMorphSignal((s) => s + 1);
    }, 9000);
    return () => window.clearInterval(timer);
  }, []);

  const { toast } = useToast();
  const showNotice = useCallback(
    (tone: "ok" | "err", text: string) => {
      if (tone === "ok") toast.success(text);
      else toast.error(text);
    },
    [toast]
  );

  const applyAiPayload = useCallback((a: Record<string, unknown>) => {
    setAiState({
      selectedChannelKey:
        typeof a.selectedChannelKey === "string" ? a.selectedChannelKey : "__DEFAULT__",
      useWorkspaceDefault:
        typeof a.useWorkspaceDefault === "boolean" ? a.useWorkspaceDefault : true,
      channels: Array.isArray(a.channels) ? (a.channels as AiStudioState["channels"]) : [],
      settings: (a.settings as AiStudioState["settings"]) ?? DEFAULT_AI_SETTINGS,
      workspaceDefaultSettings:
        (a.workspaceDefaultSettings as AiStudioState["settings"]) ?? DEFAULT_AI_SETTINGS,
      rules: Array.isArray(a.rules) ? (a.rules as AiStudioState["rules"]) : [],
      sharedRules: Array.isArray(a.sharedRules)
        ? (a.sharedRules as AiStudioState["rules"])
        : [],
      examples: Array.isArray(a.examples) ? (a.examples as AiStudioState["examples"]) : [],
      sharedExamples: Array.isArray(a.sharedExamples)
        ? (a.sharedExamples as AiStudioState["examples"])
        : [],
      events: Array.isArray(a.events) ? (a.events as AiStudioState["events"]) : [],
      connection: (a.connection as AiStudioState["connection"]) ?? null,
      linkSession: (a.linkSession as AiStudioState["linkSession"]) ?? null,
      linkSessions: Array.isArray(a.linkSessions)
        ? (a.linkSessions as AiStudioState["linkSessions"])
        : [],
      maxLinkedDevices:
        typeof a.maxLinkedDevices === "number" ? a.maxLinkedDevices : undefined,
      capabilities: (a.capabilities as AiStudioState["capabilities"]) ?? {
        webhookConfigured: false,
        aiServiceConfigured: false,
        bridgeConfigured: false,
        qrSupported: true,
      },
    });
  }, []);

  const loadAll = useCallback(
    async (opts?: { silent?: boolean; channelKey?: string }) => {
      if (!opts?.silent) setLoading(true);
      const ck = opts?.channelKey ?? selectedChannelKey;
      const aiUrl =
        ck && ck !== "__DEFAULT__"
          ? `/api/ai-replies/settings?channelKey=${encodeURIComponent(ck)}`
          : "/api/ai-replies/settings";
      try {
        const [wfRes, socialRes, intRes, aiRes] = await Promise.all([
          fetch("/api/automation", { cache: "no-store" }),
          fetch("/api/social", { cache: "no-store" }),
          fetch("/api/integrations", { cache: "no-store" }),
          fetch(aiUrl, { cache: "no-store" }),
        ]);
        if (wfRes.ok) {
          const d = await wfRes.json();
          setWorkflows(d.workflows ?? []);
        }
        if (socialRes.ok) {
          const s = await socialRes.json();
          setPosts(s.posts ?? []);
        }
        if (intRes.ok) {
          const i = await intRes.json();
          setIntegrations(i.integrations ?? []);
        }
        if (aiRes.ok) {
          const a = (await aiRes.json()) as Record<string, unknown>;
          applyAiPayload(a);
        }
      } finally {
        if (!opts?.silent) setLoading(false);
      }
    },
    [selectedChannelKey, applyAiPayload]
  );

  const handleSelectChannel = useCallback(
    async (nextChannelKey: string) => {
      setSelectedChannelKey(nextChannelKey);
      setChannelLoading(true);
      const aiUrl =
        nextChannelKey && nextChannelKey !== "__DEFAULT__"
          ? `/api/ai-replies/settings?channelKey=${encodeURIComponent(nextChannelKey)}`
          : "/api/ai-replies/settings";
      try {
        const res = await fetch(aiUrl, { cache: "no-store" });
        if (res.ok) {
          const a = (await res.json()) as Record<string, unknown>;
          applyAiPayload(a);
        } else {
          showNotice("err", "Unable to load AI settings for that WhatsApp number.");
        }
      } finally {
        setChannelLoading(false);
      }
    },
    [applyAiPayload, showNotice]
  );

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const jumpToWaStep = (step: WhatsAppSubStep) => {
    setWaStep(step);
    setActiveTab("whatsapp");
  };

  const stats = useMemo(() => {
    const scheduledPosts = posts.filter((p) => p.status === "SCHEDULED");
    const publishedPosts = posts.filter((p) => p.status === "PUBLISHED");
    const waConnected =
      (aiState.channels?.length ?? 0) > 0 ||
      Boolean(aiState.linkSessions?.some((s) => s.status === "CONNECTED")) ||
      aiState.linkSession?.status === "CONNECTED" ||
      Boolean(aiState.connection?.providerAccountId);
    const pendingReviews = aiState.events.filter(
      (e) => e.status === "PENDING_REVIEW"
    ).length;

    return {
      scheduledPosts,
      publishedPosts,
      waConnected,
      pendingReviews,
    };
  }, [posts, aiState]);

  const activeScene = HERO_SCENES[sceneIdx];

  if (loading) {
    return (
      <div className="jelly-surface flex min-h-[380px] items-center justify-center text-sm font-semibold text-violet-700">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
        Loading Automation Studio…
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-8">
      {/* Pearl-Pink GooSurface Hero with 4 Status Cards along the top */}
      <GooSurface
        variant="tinted"
        shape="card"
        tintColor="#FAF8FFF5"
        accentColor="#FCECF6E6"
        jellyColor="#FF8FC2"
        bulge={2.2}
        className="backdrop-blur-xl transition-colors duration-700"
        contentClassName="space-y-4 px-3.5 py-4 sm:space-y-5 sm:px-7 sm:py-6"
      >
        {/* 4 Airy Wet-Glass Readiness Cards inside Hero top */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
          <button
            type="button"
            onClick={() => setActiveTab("scheduler")}
            className="group relative flex cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-[18px] border border-white/95 bg-white/88 px-3 py-2.5 text-left shadow-[0_10px_24px_-14px_rgba(219,39,119,0.22)] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:bg-white sm:gap-3 sm:rounded-[22px] sm:px-4 sm:py-3"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-6 -right-6 h-20 w-20 rounded-full bg-pink-200/55 blur-xl"
            />
            <div className="relative min-w-0">
              <p className="font-display whitespace-normal break-words text-[10px] tracking-wide text-[#9D174D] sm:truncate sm:text-[11px]">
                IG &amp; FB Queue
              </p>
              <p className="font-display mt-0.5 text-lg leading-tight text-[#160A36] tabular-nums sm:text-2xl">
                {stats.scheduledPosts.length}
                <span className="ml-1 font-sans text-[10px] font-semibold text-slate-500 sm:ml-1.5 sm:text-xs">
                  scheduled
                </span>
              </p>
            </div>
            <div className="relative hidden -space-x-1.5 sm:flex">
              <InstagramBrandBadge size="sm" />
              <FacebookBrandBadge size="sm" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => jumpToWaStep(stats.waConnected ? "chats" : "connect")}
            className="group relative flex cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-[18px] border border-white/95 bg-white/88 px-3 py-2.5 text-left shadow-[0_10px_24px_-14px_rgba(16,185,129,0.22)] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:bg-white sm:gap-3 sm:rounded-[22px] sm:px-4 sm:py-3"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-6 -right-6 h-20 w-20 rounded-full bg-emerald-200/55 blur-xl"
            />
            <div className="relative min-w-0">
              <p className="font-display whitespace-normal break-words text-[10px] tracking-wide text-[#047857] sm:truncate sm:text-[11px]">
                WhatsApp Link
              </p>
              <p className="font-display mt-0.5 whitespace-normal break-words text-[14px] leading-tight text-[#160A36] sm:truncate sm:text-lg">
                {stats.waConnected ? "Connected" : "Not Linked"}
              </p>
            </div>
            <span
              className={`relative hidden h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-white sm:flex ${
                stats.waConnected
                  ? "bg-gradient-to-br from-emerald-100 to-teal-100 text-emerald-700"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              {stats.waConnected ? (
                <CheckCircle2 className="h-4.5 w-4.5" />
              ) : (
                <QrCode className="h-4.5 w-4.5" />
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={() => jumpToWaStep("configure")}
            className="group relative flex cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-[18px] border border-white/95 bg-white/88 px-3 py-2.5 text-left shadow-[0_10px_24px_-14px_rgba(124,58,237,0.22)] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:bg-white sm:gap-3 sm:rounded-[22px] sm:px-4 sm:py-3"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-6 -right-6 h-20 w-20 rounded-full bg-violet-200/55 blur-xl"
            />
            <div className="relative min-w-0">
              <p className="font-display whitespace-normal break-words text-[10px] tracking-wide text-[#6D28D9] sm:truncate sm:text-[11px]">
                AI Reply Engine
              </p>
              <p className="font-display mt-0.5 whitespace-normal break-words text-[14px] leading-tight text-[#160A36] sm:truncate sm:text-lg">
                {aiState.settings.enabled
                  ? `On · ${aiState.settings.mode}`
                  : "Paused (Off)"}
              </p>
            </div>
            <span className="relative hidden h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-white bg-gradient-to-br from-violet-100 to-fuchsia-100 text-violet-700 sm:flex">
              <Bot className="h-4.5 w-4.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => jumpToWaStep("train")}
            className="group relative flex cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-[18px] border border-white/95 bg-white/88 px-3 py-2.5 text-left shadow-[0_10px_24px_-14px_rgba(245,158,11,0.22)] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:bg-white sm:gap-3 sm:rounded-[22px] sm:px-4 sm:py-3"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-6 -right-6 h-20 w-20 rounded-full bg-amber-200/55 blur-xl"
            />
            <div className="relative min-w-0">
              <p className="font-display whitespace-normal break-words text-[10px] tracking-wide text-[#B45309] sm:truncate sm:text-[11px]">
                AI Training
              </p>
              <p className="font-display mt-0.5 text-lg leading-tight text-[#160A36] tabular-nums sm:text-2xl">
                {aiState.rules.length + aiState.examples.length}
                <span className="ml-1 font-sans text-[10px] font-semibold text-slate-500 sm:ml-1.5 sm:text-xs">
                  items
                </span>
              </p>
            </div>
            <span className="relative hidden h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-white bg-gradient-to-br from-amber-100 to-orange-100 text-amber-600 sm:flex">
              <WandSparkles className="h-4.5 w-4.5" />
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 items-center gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <SplitHeadline
              as="h1"
              text="Schedule Posts & Live WhatsApp AI"
              className="font-display text-[clamp(1.65rem,3vw,2.45rem)] font-black leading-[1.06] tracking-[-0.02em] text-[#160A36]"
            />
            <p className="mt-2.5 max-w-[540px] text-xs font-medium leading-relaxed text-[#4A337D] sm:text-[13.5px]">
              Publish to Instagram &amp; Facebook, chat live from your linked WhatsApp number, and automate replies with AI.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  jumpToWaStep(stats.waConnected ? "train" : "connect")
                }
                className="cursor-pointer focus:outline-none"
              >
                <GooSurface
                  variant="dark"
                  shape="pill"
                  interactive
                  tintColor="#351A73"
                  accentColor="#1A0D3D"
                  jellyColor="#FF5C9E"
                  contentClassName="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-black text-white"
                >
                  <span className="font-display">
                    {stats.waConnected ? "Train AI Replies" : "Scan WhatsApp QR"}
                  </span>
                  <ArrowRight className="h-4 w-4" strokeWidth={2.2} />
                </GooSurface>
              </button>

              <button
                type="button"
                onClick={() => jumpToWaStep("chats")}
                className="cursor-pointer focus:outline-none"
              >
                <GooSurface
                  variant="light"
                  shape="pill"
                  interactive
                  jellyColor="#FF8FC2"
                  contentClassName="inline-flex items-center gap-1.5 px-4.5 py-2.5 text-xs font-bold text-[#160A36]"
                >
                  <MessagesSquare className="h-3.5 w-3.5 text-[#D9468F]" />
                  <span>Live Chats</span>
                </GooSurface>
              </button>
            </div>
          </div>

          <div className="relative h-[165px] w-full sm:h-[230px] lg:col-span-5">
            <JellyCanvas
              mode="companion"
              colorA={activeScene.colorA}
              colorB={activeScene.colorB}
              bgWord={activeScene.word}
              bgWordColor={activeScene.wordColor}
              bgWordStrokeColor="rgba(255, 255, 255, 0.88)"
              icon={activeScene.icon}
              roleLabel={activeScene.label}
              morphSignal={morphSignal}
              showFluidBackdrop={false}
              enableColorWave={false}
              fluidColor="#FCECF6"
              showEyes
              interactive
            />
          </div>
        </div>
      </GooSurface>

      {/* Clean Airy Pearl-Blush Tab Capsule Bar (wraps neatly inside box on mobile) */}
      <nav
        aria-label="Automation Studio navigation"
        className="jelly-surface no-scrollbar flex flex-wrap justify-center gap-2 rounded-[22px] p-2 sm:flex-nowrap sm:justify-start sm:overflow-x-auto sm:rounded-full sm:p-1.5"
      >
        {PRIMARY_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-xs sm:gap-2 sm:px-5 sm:py-2.5 ${
                active ? "jelly-pill-active" : "jelly-pill text-[#160A36]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              {tab.id === "whatsapp" && stats.pendingReviews > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 font-sans text-[10px] font-bold ${
                    active
                      ? "bg-white/25 text-white"
                      : "bg-pink-100 text-pink-700"
                  }`}
                >
                  {stats.pendingReviews}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-4">
            {[
              {
                step: "STEP 1",
                title: "Schedule IG & FB Posts",
                desc: "Compose once, preview for Instagram & Facebook, and schedule or dispatch via Meta API.",
                cta: "Open Post Scheduler",
                done:
                  stats.scheduledPosts.length > 0 ||
                  stats.publishedPosts.length > 0,
                glow: "bg-pink-200/45",
                onClick: () => setActiveTab("scheduler"),
              },
              {
                step: "STEP 2",
                title: "Link & View Chats",
                desc: "Scan from WhatsApp Linked Devices and read or reply to live 1:1 conversations.",
                cta: stats.waConnected ? "Open Live Chats" : "Scan QR Code",
                done: stats.waConnected,
                glow: "bg-emerald-200/45",
                onClick: () =>
                  jumpToWaStep(stats.waConnected ? "chats" : "connect"),
              },
              {
                step: "STEP 3",
                title: "Enable AUTO Replies",
                desc: "Switch between REVIEW approval queue and instant 24/7 AUTO-reply mode.",
                cta: aiState.settings.enabled
                  ? "Configure Mode"
                  : "Turn On AI Reply",
                done:
                  aiState.settings.enabled && aiState.settings.mode === "AUTO",
                glow: "bg-violet-200/45",
                onClick: () => jumpToWaStep("configure"),
              },
              {
                step: "STEP 4",
                title: "Train & Test Your AI",
                desc: "Add business info, image/location/voice FAQ rules, and test live.",
                cta: "Train Your AI",
                done: aiState.rules.length + aiState.examples.length > 0,
                glow: "bg-amber-200/45",
                onClick: () => jumpToWaStep("train"),
              },
            ].map((card) => (
              <div
                key={card.step}
                className="relative flex flex-col justify-between overflow-hidden rounded-[26px] border border-white/95 bg-white/82 p-5 shadow-[0_12px_28px_-14px_rgba(31,15,66,0.14)] backdrop-blur-md transition hover:-translate-y-0.5"
              >
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute -top-6 -right-6 h-24 w-24 rounded-full blur-2xl ${card.glow}`}
                />
                <div className="relative">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-[10px] tracking-widest text-[#6D28D9]">
                      {card.step}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        card.done
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-pink-50 text-pink-700"
                      }`}
                    >
                      {card.done ? "Ready" : "Pending"}
                    </span>
                  </div>
                  <h3 className="font-display mt-2.5 text-[18px] leading-tight text-[#160A36]">
                    {card.title}
                  </h3>
                  <p className="mt-1.5 text-xs font-medium leading-relaxed text-[#4A337D]">
                    {card.desc}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={card.onClick}
                  className="jelly-pill relative mt-4 inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs text-[#160A36]"
                >
                  {card.cta}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <section className="jelly-surface p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-lg text-[#160A36]">
                  Upcoming Social Posts
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab("scheduler")}
                  className="cursor-pointer text-xs font-bold text-[#6D28D9] hover:underline"
                >
                  View all →
                </button>
              </div>
              {stats.scheduledPosts.length === 0 ? (
                <p className="rounded-2xl border border-pink-100/80 bg-[#FDF7FB] p-4 text-xs text-[#4A337D]">
                  No scheduled Instagram or Facebook posts yet. Open{" "}
                  <strong>Post Scheduler</strong> to create your first queue item.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {stats.scheduledPosts.slice(0, 4).map((post) => (
                    <div
                      key={post.id}
                      className="flex items-center gap-3 rounded-2xl border border-white/95 bg-white/85 px-3.5 py-2.5 shadow-[0_6px_18px_-10px_rgba(31,15,66,0.14)]"
                    >
                      {post.platform === "INSTAGRAM" ? (
                        <InstagramBrandBadge size="xs" />
                      ) : (
                        <FacebookBrandBadge size="xs" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-[#160A36]">
                          {post.title}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {post.scheduledAt
                            ? new Date(post.scheduledAt).toLocaleString()
                            : "Unscheduled"}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="jelly-surface p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-lg text-[#160A36]">
                  Recent WhatsApp AI Activity
                </h3>
                <button
                  type="button"
                  onClick={() => jumpToWaStep("chats")}
                  className="cursor-pointer text-xs font-bold text-[#6D28D9] hover:underline"
                >
                  Open Live Chats →
                </button>
              </div>
              {aiState.events.length === 0 ? (
                <p className="rounded-2xl border border-pink-100/80 bg-[#FDF7FB] p-4 text-xs text-[#4A337D]">
                  No WhatsApp AI events logged yet. Chat with your linked number to watch live conversations and AI replies stream in.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {aiState.events.slice(0, 4).map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-white/95 bg-white/85 px-3.5 py-2.5 text-xs shadow-[0_6px_18px_-10px_rgba(31,15,66,0.14)]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <MessageCircle className="h-4 w-4 shrink-0 text-emerald-600" />
                        <p className="truncate font-semibold text-[#160A36]">
                          {ev.customerMessage}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          ev.status === "SENT"
                            ? "bg-emerald-100 text-emerald-700"
                            : ev.status === "PENDING_REVIEW"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-violet-100 text-violet-700"
                        }`}
                      >
                        {ev.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: POST SCHEDULER */}
      {activeTab === "scheduler" && (
        <PostSchedulerPanel
          posts={posts}
          integrations={integrations}
          onChanged={() => loadAll({ silent: true })}
          onNotify={showNotice}
        />
      )}

      {/* TAB 3: WHATSAPP & AI STUDIO */}
      {activeTab === "whatsapp" && (
        <WhatsAppAiStudio
          data={aiState}
          activeStep={waStep}
          channelLoading={channelLoading}
          onStepChange={setWaStep}
          onSelectChannel={handleSelectChannel}
          onReload={loadAll}
          onNotify={showNotice}
        />
      )}

      {/* TAB 4: WORKFLOWS */}
      {activeTab === "workflows" && (
        <WorkflowsPanel
          workflows={workflows}
          onChanged={() => loadAll({ silent: true })}
          onNotify={showNotice}
        />
      )}
    </div>
  );
}
