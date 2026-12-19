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
  Sparkles,
  WandSparkles,
  X,
} from "lucide-react";
import {
  FacebookBrandBadge,
  InstagramBrandBadge,
} from "@/components/SocialBrandIcons";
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

export default function AutomationPage() {
  const [activeTab, setActiveTab] = useState<AutomationTab>("overview");
  const [waStep, setWaStep] = useState<WhatsAppSubStep>("chats");

  const [loading, setLoading] = useState(true);
  const [workflows, setWorkflows] = useState<WorkflowItem[]>([]);
  const [posts, setPosts] = useState<SocialPostItem[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationBrief[]>([]);
  const [aiState, setAiState] = useState<AiStudioState>({
    settings: DEFAULT_AI_SETTINGS,
    rules: [],
    examples: [],
    events: [],
    connection: null,
    linkSession: null,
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

  const showNotice = useCallback((tone: "ok" | "err", text: string) => {
    setNotice({ tone, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const loadAll = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    try {
      const [wfRes, socialRes, intRes, aiRes] = await Promise.all([
        fetch("/api/automation", { cache: "no-store" }),
        fetch("/api/social", { cache: "no-store" }),
        fetch("/api/integrations", { cache: "no-store" }),
        fetch("/api/ai-replies/settings", { cache: "no-store" }),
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
        const a = await aiRes.json();
        setAiState({
          settings: a.settings ?? DEFAULT_AI_SETTINGS,
          rules: a.rules ?? [],
          examples: a.examples ?? [],
          events: a.events ?? [],
          connection: a.connection ?? null,
          linkSession: a.linkSession ?? null,
          capabilities: a.capabilities ?? {
            webhookConfigured: false,
            aiServiceConfigured: false,
            bridgeConfigured: false,
            qrSupported: true,
          },
        });
      }
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, []);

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

  if (loading) {
    return (
      <div className="jelly-surface flex min-h-[380px] items-center justify-center text-sm font-semibold text-violet-700">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
        Loading Jelly Automation Studio…
      </div>
    );
  }

  return (
    <div className="jelly-studio-canvas space-y-5 pb-8">
      {/* Jelly Hero Header */}
      <section className="jelly-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="jelly-card-rose inline-flex items-center gap-1.5 rounded-full px-4 py-1 text-[11px] font-display tracking-wide text-[#831843]">
              <Sparkles className="h-3.5 w-3.5 text-fuchsia-600" />
              Automation Studio
            </span>
            <h1 className="jelly-text-display mt-3 text-[26px] leading-[1.08] text-[#240B52] sm:text-[36px]">
              Schedule Posts &amp; Live WhatsApp AI
            </h1>
            <p className="mt-1.5 max-w-2xl text-xs font-semibold leading-relaxed text-[#4C2C82] sm:text-sm">
              Manage Instagram &amp; Facebook queues, view live chats from your linked WhatsApp number, switch on instant AUTO replies, and train your AI brain.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => jumpToWaStep("chats")}
              className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-extrabold text-violet-900"
            >
              <MessagesSquare className="h-3.5 w-3.5 text-fuchsia-600" />
              Live Chats
            </button>
            <button
              type="button"
              onClick={() => jumpToWaStep(stats.waConnected ? "train" : "connect")}
              className="jelly-pill-active inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-extrabold"
            >
              <QrCode className="h-3.5 w-3.5" />
              {stats.waConnected ? "Train AI Replies" : "Scan WhatsApp QR"}
            </button>
          </div>
        </div>

        {/* 4 Candy-Tinted Jelly Readiness Cards */}
        <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <button
            type="button"
            onClick={() => setActiveTab("scheduler")}
            className="jelly-card-rose flex cursor-pointer items-center justify-between gap-3 rounded-[26px] p-4 text-left transition hover:-translate-y-0.5"
          >
            <div>
              <p className="text-[11px] font-display tracking-wide text-[#831843]">IG &amp; FB Queue</p>
              <p className="font-display mt-0.5 text-2xl text-[#3E0631] tabular-nums">
                {stats.scheduledPosts.length}
                <span className="ml-1.5 font-sans text-xs font-bold text-[#831843]/80">
                  scheduled
                </span>
              </p>
            </div>
            <div className="flex -space-x-1.5">
              <InstagramBrandBadge size="sm" />
              <FacebookBrandBadge size="sm" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => jumpToWaStep(stats.waConnected ? "chats" : "connect")}
            className="jelly-card-mint flex cursor-pointer items-center justify-between gap-3 rounded-[26px] p-4 text-left transition hover:-translate-y-0.5"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-display tracking-wide text-[#065F46]">WhatsApp Link</p>
              <p className="font-display mt-0.5 truncate text-lg text-[#064E3B]">
                {stats.waConnected ? "Connected" : "Not Linked"}
              </p>
            </div>
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[15px] ${
                stats.waConnected
                  ? "jelly-pill-mint"
                  : "bg-white/80 text-emerald-700 shadow-sm"
              }`}
            >
              {stats.waConnected ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : (
                <QrCode className="h-5 w-5" />
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={() => jumpToWaStep("configure")}
            className="jelly-card-violet flex cursor-pointer items-center justify-between gap-3 rounded-[26px] p-4 text-left transition hover:-translate-y-0.5"
          >
            <div>
              <p className="text-[11px] font-display tracking-wide text-[#4C1D95]">AI Reply Engine</p>
              <p className="font-display mt-0.5 text-lg text-[#240B52]">
                {aiState.settings.enabled
                  ? `On · ${aiState.settings.mode}`
                  : "Paused (Off)"}
              </p>
            </div>
            <span className="jelly-pill-active flex h-10 w-10 shrink-0 items-center justify-center rounded-[15px]">
              <Bot className="h-5 w-5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => jumpToWaStep("train")}
            className="jelly-card-amber flex cursor-pointer items-center justify-between gap-3 rounded-[26px] p-4 text-left transition hover:-translate-y-0.5"
          >
            <div>
              <p className="text-[11px] font-display tracking-wide text-[#92400E]">AI Training</p>
              <p className="font-display mt-0.5 text-2xl text-[#451A03] tabular-nums">
                {aiState.rules.length + aiState.examples.length}
                <span className="ml-1.5 font-sans text-xs font-bold text-[#92400E]/80">
                  items
                </span>
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[15px] bg-white/85 text-amber-600 shadow-sm">
              <WandSparkles className="h-5 w-5" />
            </span>
          </button>
        </div>
      </section>

      {/* Plump Jelly Tab Bar */}
      <nav
        aria-label="Automation Studio navigation"
        className="jelly-surface no-scrollbar flex gap-2 overflow-x-auto rounded-full p-2"
      >
        {PRIMARY_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full px-5 py-2.5 text-xs font-extrabold ${
                active ? "jelly-pill-active" : "jelly-pill text-[#26164D]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              {tab.id === "whatsapp" && stats.pendingReviews > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                    active ? "bg-white text-violet-700" : "bg-fuchsia-500 text-white"
                  }`}
                >
                  {stats.pendingReviews}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {notice && (
        <div
          role={notice.tone === "err" ? "alert" : "status"}
          className={`flex items-center justify-between rounded-[22px] px-4 py-3 text-xs font-bold ${
            notice.tone === "ok"
              ? "jelly-card-mint text-emerald-950"
              : "jelly-card-rose text-rose-900"
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setNotice(null)}
            className="ml-3 cursor-pointer opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {[
              {
                step: "STEP 1",
                title: "Schedule IG & FB Posts",
                desc: "Compose once, preview for Instagram & Facebook, and schedule or dispatch via Meta API.",
                cta: "Open Post Scheduler",
                done: stats.scheduledPosts.length > 0 || stats.publishedPosts.length > 0,
                cls: "jelly-card-rose",
                onClick: () => setActiveTab("scheduler"),
              },
              {
                step: "STEP 2",
                title: "Link & View Chats",
                desc: "Scan from WhatsApp Linked Devices and read or reply to live 1:1 conversations.",
                cta: stats.waConnected ? "Open Live Chats" : "Scan QR Code",
                done: stats.waConnected,
                cls: "jelly-card-mint",
                onClick: () => jumpToWaStep(stats.waConnected ? "chats" : "connect"),
              },
              {
                step: "STEP 3",
                title: "Enable AUTO Replies",
                desc: "Switch between REVIEW approval queue and instant 24/7 AUTO-reply mode.",
                cta: aiState.settings.enabled ? "Configure Mode" : "Turn On AI Reply",
                done: aiState.settings.enabled && aiState.settings.mode === "AUTO",
                cls: "jelly-card-violet",
                onClick: () => jumpToWaStep("configure"),
              },
              {
                step: "STEP 4",
                title: "Train & Test Your AI",
                desc: "Add business info, priority FAQ rules, approved examples, and test live.",
                cta: "Train Your AI",
                done: aiState.rules.length + aiState.examples.length > 0,
                cls: "jelly-card-amber",
                onClick: () => jumpToWaStep("train"),
              },
            ].map((card) => (
              <div
                key={card.step}
                className={`${card.cls} flex flex-col justify-between rounded-[28px] p-5 transition hover:-translate-y-0.5`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black tracking-widest text-slate-700">
                      {card.step}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                        card.done
                          ? "bg-emerald-600 text-white"
                          : "bg-white/80 text-slate-600"
                      }`}
                    >
                      {card.done ? "Ready" : "Pending"}
                    </span>
                  </div>
                  <h3 className="font-display mt-3 text-[19px] leading-tight text-[#240B52]">
                    {card.title}
                  </h3>
                  <p className="mt-1.5 text-xs font-semibold leading-relaxed text-[#3B2168]/85">
                    {card.desc}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={card.onClick}
                  className="jelly-pill mt-4 inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold text-[#180C3D]"
                >
                  {card.cta}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <section className="jelly-surface p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-lg text-[#240B52]">
                  Upcoming Social Posts
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab("scheduler")}
                  className="cursor-pointer text-xs font-extrabold text-violet-700 hover:underline"
                >
                  View all →
                </button>
              </div>
              {stats.scheduledPosts.length === 0 ? (
                <p className="jelly-card-violet rounded-[20px] p-4 text-xs text-slate-600">
                  No scheduled Instagram or Facebook posts yet. Open{" "}
                  <strong>Post Scheduler</strong> to create your first queue item.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {stats.scheduledPosts.slice(0, 4).map((post) => (
                    <div
                      key={post.id}
                      className="jelly-pill flex items-center gap-3 rounded-[20px] px-3.5 py-2.5"
                    >
                      {post.platform === "INSTAGRAM" ? (
                        <InstagramBrandBadge size="xs" />
                      ) : (
                        <FacebookBrandBadge size="xs" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-extrabold text-[#180C3D]">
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
                <h3 className="font-display text-lg text-[#240B52]">
                  Recent WhatsApp AI Activity
                </h3>
                <button
                  type="button"
                  onClick={() => jumpToWaStep("chats")}
                  className="cursor-pointer text-xs font-extrabold text-violet-700 hover:underline"
                >
                  Open Live Chats →
                </button>
              </div>
              {aiState.events.length === 0 ? (
                <p className="jelly-card-mint rounded-[20px] p-4 text-xs text-slate-600">
                  No WhatsApp AI events logged yet. Chat with your linked number to watch live conversations and AI replies stream in.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {aiState.events.slice(0, 4).map((ev) => (
                    <div
                      key={ev.id}
                      className="jelly-pill flex items-center justify-between gap-3 rounded-[20px] px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <MessageCircle className="h-4 w-4 shrink-0 text-emerald-600" />
                        <p className="truncate font-semibold text-[#180C3D]">
                          {ev.customerMessage}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                          ev.status === "SENT"
                            ? "bg-emerald-600 text-white"
                            : ev.status === "PENDING_REVIEW"
                              ? "bg-amber-500 text-white"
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
          onStepChange={setWaStep}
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
