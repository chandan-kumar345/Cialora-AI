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
  const [waStep, setWaStep] = useState<WhatsAppSubStep>("connect");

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
    const igConnected = integrations.some(
      (i) => i.provider === "INSTAGRAM" && i.status === "CONNECTED"
    );
    const fbConnected = integrations.some(
      (i) => i.provider === "FACEBOOK" && i.status === "CONNECTED"
    );
    const waConnected =
      aiState.linkSession?.status === "CONNECTED" ||
      Boolean(aiState.connection?.providerAccountId);
    const pendingReviews = aiState.events.filter(
      (e) => e.status === "PENDING_REVIEW"
    ).length;

    return {
      scheduledPosts,
      publishedPosts,
      igConnected,
      fbConnected,
      waConnected,
      pendingReviews,
    };
  }, [posts, integrations, aiState]);

  if (loading) {
    return (
      <div className="flex min-h-[380px] items-center justify-center rounded-[28px] border border-violet-100 bg-white text-sm text-slate-500">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin text-violet-600" />
        Loading Automation Studio…
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-8">
      {/* Studio Hero Header */}
      <section className="rounded-[28px] border border-violet-100 bg-gradient-to-r from-white via-[#FBF8FF] to-[#F3ECFF] p-5 shadow-[0_10px_32px_rgba(91,33,182,0.06)] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-100 px-3 py-1 text-[11px] font-bold text-violet-700">
              <Sparkles className="h-3 w-3" />
              Automation Studio
            </span>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-[#140D33] sm:text-[28px]">
              Schedule Posts &amp; Automate WhatsApp AI Replies
            </h1>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-600 sm:text-sm">
              Publish to Instagram &amp; Facebook, link WhatsApp via live Linked Devices QR, turn on AI Reply, and train responses with your business knowledge.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("scheduler")}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-violet-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 shadow-2xs transition hover:bg-violet-50"
            >
              <Calendar className="h-3.5 w-3.5 text-violet-600" />
              Schedule Post
            </button>
            <button
              type="button"
              onClick={() => jumpToWaStep(stats.waConnected ? "train" : "connect")}
              className="cielora-gradient-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm"
            >
              <QrCode className="h-3.5 w-3.5" />
              {stats.waConnected ? "Train AI Replies" : "Scan WhatsApp QR"}
            </button>
          </div>
        </div>

        {/* 4-Pillar Live Readiness Strip */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <button
            type="button"
            onClick={() => setActiveTab("scheduler")}
            className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-violet-100/90 bg-white p-3.5 text-left transition hover:border-violet-300"
          >
            <div>
              <p className="text-[11px] font-bold text-slate-500">IG &amp; FB Queue</p>
              <p className="mt-0.5 text-lg font-black text-[#140D33] tabular-nums">
                {stats.scheduledPosts.length}
                <span className="ml-1 text-xs font-semibold text-slate-400">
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
            onClick={() => jumpToWaStep("connect")}
            className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-violet-100/90 bg-white p-3.5 text-left transition hover:border-violet-300"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-slate-500">WhatsApp Link</p>
              <p
                className={`mt-0.5 truncate text-sm font-black ${
                  stats.waConnected ? "text-emerald-700" : "text-slate-700"
                }`}
              >
                {stats.waConnected ? "Connected" : "Not Linked"}
              </p>
            </div>
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                stats.waConnected
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-violet-100 text-violet-700"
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
            className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-violet-100/90 bg-white p-3.5 text-left transition hover:border-violet-300"
          >
            <div>
              <p className="text-[11px] font-bold text-slate-500">AI Reply Engine</p>
              <p className="mt-0.5 text-sm font-black text-[#140D33]">
                {aiState.settings.enabled
                  ? `On · ${aiState.settings.mode}`
                  : "Paused (Off)"}
              </p>
            </div>
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                aiState.settings.enabled
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              <Bot className="h-4.5 w-4.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => jumpToWaStep("train")}
            className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-violet-100/90 bg-white p-3.5 text-left transition hover:border-violet-300"
          >
            <div>
              <p className="text-[11px] font-bold text-slate-500">AI Training</p>
              <p className="mt-0.5 text-lg font-black text-[#140D33] tabular-nums">
                {aiState.rules.length + aiState.examples.length}
                <span className="ml-1 text-xs font-semibold text-slate-400">
                  items
                </span>
              </p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-fuchsia-100 text-fuchsia-700">
              <WandSparkles className="h-4.5 w-4.5" />
            </span>
          </button>
        </div>
      </section>

      {/* Primary 4-Tab Bar */}
      <nav
        aria-label="Automation Studio navigation"
        className="no-scrollbar flex gap-1.5 overflow-x-auto rounded-full border border-violet-100 bg-white p-1.5 shadow-sm"
      >
        {PRIMARY_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ${
                active
                  ? "bg-gradient-to-r from-[#7C3AED] to-[#C026D3] text-white shadow-md"
                  : "text-slate-600 hover:bg-violet-50 hover:text-slate-900"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              {tab.id === "whatsapp" && stats.pendingReviews > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    active ? "bg-white/25" : "bg-fuchsia-100 text-fuchsia-700"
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
          className={`flex items-center justify-between rounded-2xl border px-4 py-2.5 text-xs font-semibold ${
            notice.tone === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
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
          {/* Interactive 4-Step Pipeline */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {[
              {
                step: "STEP 1",
                title: "Schedule IG & FB Posts",
                desc: "Compose once, preview for Instagram & Facebook, and schedule or dispatch via Meta API.",
                cta: "Open Post Scheduler",
                done: stats.scheduledPosts.length > 0 || stats.publishedPosts.length > 0,
                onClick: () => setActiveTab("scheduler"),
              },
              {
                step: "STEP 2",
                title: "Link WhatsApp via QR",
                desc: "Scan from WhatsApp Linked Devices using our persistent Vercel Daemon + encrypted MongoDB auth.",
                cta: stats.waConnected ? "Manage Device" : "Scan QR Code",
                done: stats.waConnected,
                onClick: () => jumpToWaStep("connect"),
              },
              {
                step: "STEP 3",
                title: "Enable AI Replies",
                desc: "Switch on automated replies in REVIEW (approval queue) or AUTO (instant send) mode.",
                cta: aiState.settings.enabled ? "Configure Mode" : "Turn On AI Reply",
                done: aiState.settings.enabled,
                onClick: () => jumpToWaStep("configure"),
              },
              {
                step: "STEP 4",
                title: "Train & Test Your AI",
                desc: "Add business info, priority FAQ rules, approved examples, and test live in the simulator.",
                cta: "Train Your AI",
                done: aiState.rules.length + aiState.examples.length > 0,
                onClick: () => jumpToWaStep("train"),
              },
            ].map((card) => (
              <div
                key={card.step}
                className="flex flex-col justify-between rounded-[24px] border border-violet-100 bg-white p-5 shadow-[0_8px_24px_rgba(91,33,182,0.04)]"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black tracking-widest text-violet-600">
                      {card.step}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        card.done
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {card.done ? "Ready" : "Pending"}
                    </span>
                  </div>
                  <h3 className="mt-2 text-base font-extrabold text-[#140D33]">
                    {card.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {card.desc}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={card.onClick}
                  className="mt-4 inline-flex cursor-pointer items-center gap-1.5 text-xs font-extrabold text-violet-700 hover:text-violet-900"
                >
                  {card.cta}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Live Snapshots */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <section className="rounded-[24px] border border-violet-100 bg-white p-5 shadow-[0_8px_24px_rgba(91,33,182,0.04)]">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-[#140D33]">
                  Upcoming Social Posts
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab("scheduler")}
                  className="cursor-pointer text-xs font-bold text-violet-700 hover:underline"
                >
                  View all →
                </button>
              </div>
              {stats.scheduledPosts.length === 0 ? (
                <p className="rounded-xl bg-[#FAF9FF] p-4 text-xs text-slate-500">
                  No scheduled Instagram or Facebook posts yet. Click{" "}
                  <strong>Schedule Post</strong> to create your first queue item.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {stats.scheduledPosts.slice(0, 4).map((post) => (
                    <div
                      key={post.id}
                      className="flex items-center gap-3 rounded-xl border border-violet-100/80 bg-[#FCFBFF] px-3 py-2.5"
                    >
                      {post.platform === "INSTAGRAM" ? (
                        <InstagramBrandBadge size="xs" />
                      ) : (
                        <FacebookBrandBadge size="xs" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-slate-900">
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

            <section className="rounded-[24px] border border-violet-100 bg-white p-5 shadow-[0_8px_24px_rgba(91,33,182,0.04)]">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-[#140D33]">
                  Recent WhatsApp AI Activity
                </h3>
                <button
                  type="button"
                  onClick={() => jumpToWaStep("logs")}
                  className="cursor-pointer text-xs font-bold text-violet-700 hover:underline"
                >
                  Open queue →
                </button>
              </div>
              {aiState.events.length === 0 ? (
                <p className="rounded-xl bg-[#FAF9FF] p-4 text-xs text-slate-500">
                  No WhatsApp replies logged yet. Link your WhatsApp device via QR and turn on AI Reply to begin automating conversations.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {aiState.events.slice(0, 4).map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-violet-100/80 bg-[#FCFBFF] px-3 py-2.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <MessageCircle className="h-4 w-4 shrink-0 text-emerald-600" />
                        <p className="truncate text-slate-700">
                          {ev.customerMessage}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700">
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

      {/* TAB 4: WORKFLOWS & ARCHITECTURE */}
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
