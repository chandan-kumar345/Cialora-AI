"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Bot,
  Check,
  CheckCircle2,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  WandSparkles,
  X,
} from "lucide-react";
import ConnectWhatsAppPanel from "@/components/ConnectWhatsAppPanel";
import type {
  AiReplyEvent,
  AiReplyExample,
  AiReplyRule,
  AiReplySettings,
  AiStudioState,
  WhatsAppSubStep,
} from "./types";

interface PreviewResult {
  reply: string;
  confidence: number;
  source: "FAQ" | "AI" | "HANDOFF";
  needsReview: boolean;
  reason?: string;
}

const STEPS: Array<{
  key: WhatsAppSubStep;
  stepNum: number;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: "connect", stepNum: 1, label: "Connect WhatsApp", icon: QrCode },
  { key: "configure", stepNum: 2, label: "Enable AI Reply", icon: Settings2 },
  { key: "train", stepNum: 3, label: "Train Your AI", icon: WandSparkles },
  { key: "logs", stepNum: 4, label: "Logs & Review", icon: MessageCircle },
];

const TONES: Array<{ id: AiReplySettings["tone"]; label: string; desc: string }> = [
  { id: "FRIENDLY", label: "Friendly", desc: "Warm & approachable" },
  { id: "PROFESSIONAL", label: "Professional", desc: "Crisp & executive" },
  { id: "CASUAL", label: "Casual", desc: "Relaxed chat tone" },
  { id: "CONCISE", label: "Concise", desc: "Short direct answers" },
];

export default function WhatsAppAiStudio({
  data,
  activeStep,
  onStepChange,
  onReload,
  onNotify,
}: {
  data: AiStudioState;
  activeStep: WhatsAppSubStep;
  onStepChange: (step: WhatsAppSubStep) => void;
  onReload: (opts?: { silent?: boolean }) => Promise<void> | void;
  onNotify: (tone: "ok" | "err", text: string) => void;
}) {
  const [settings, setSettings] = useState<AiReplySettings>(data.settings);
  const [rules, setRules] = useState<AiReplyRule[]>(data.rules);
  const [examples, setExamples] = useState<AiReplyExample[]>(data.examples);
  const [keywordsText, setKeywordsText] = useState(
    data.settings.handoffKeywords.join(", ")
  );

  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);

  // Rule draft
  const [newRuleTitle, setNewRuleTitle] = useState("");
  const [newRuleTerms, setNewRuleTerms] = useState("");
  const [newRuleReply, setNewRuleReply] = useState("");

  // Example draft
  const [newExQ, setNewExQ] = useState("");
  const [newExA, setNewExA] = useState("");

  // Live Simulator
  const [simMsg, setSimMsg] = useState("");
  const [simLoading, setSimLoading] = useState(false);
  const [simResult, setSimResult] = useState<PreviewResult | null>(null);

  // Review queue drafts
  const [eventDrafts, setEventDrafts] = useState<Record<string, string>>({});
  const [busyEventId, setBusyEventId] = useState<string | null>(null);

  useEffect(() => {
    setSettings(data.settings);
    setRules(data.rules);
    setExamples(data.examples);
    setKeywordsText(data.settings.handoffKeywords.join(", "));
  }, [data]);

  const isConnected =
    data.linkSession?.status === "CONNECTED" ||
    Boolean(data.connection?.providerAccountId);

  const pendingEvents = useMemo(
    () => data.events.filter((e) => e.status === "PENDING_REVIEW"),
    [data.events]
  );

  const parsedKeywords = () =>
    keywordsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);

  const saveAll = async (overrideSettings?: Partial<AiReplySettings>) => {
    const merged: AiReplySettings = {
      ...settings,
      handoffKeywords: parsedKeywords(),
      ...overrideSettings,
    };
    setSaving(true);
    try {
      const res = await fetch("/api/ai-replies/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...merged,
          rules: rules.map((r, idx) => ({
            ...(r.id ? { id: r.id } : {}),
            title: r.title.trim(),
            terms: r.terms.map((t) => t.trim()).filter(Boolean),
            replyText: r.replyText.trim(),
            priority: Number.isFinite(r.priority) ? r.priority : (idx + 1) * 10,
            isActive: r.isActive,
          })),
          examples: examples.map((ex) => ({
            ...(ex.id ? { id: ex.id } : {}),
            customerMessage: ex.customerMessage.trim(),
            approvedReply: ex.approvedReply.trim(),
            isActive: ex.isActive,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Unable to save AI settings.");
      setSettings(merged);
      onNotify("ok", "AI Reply settings and training data saved.");
      await onReload({ silent: true });
      return true;
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Save failed.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async () => {
    const next = !settings.enabled;
    setToggling(true);
    try {
      await saveAll({ enabled: next });
    } finally {
      setToggling(false);
    }
  };

  const addRule = () => {
    const title = newRuleTitle.trim();
    const terms = newRuleTerms
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const replyText = newRuleReply.trim();
    if (!title || terms.length === 0 || !replyText) {
      onNotify("err", "Fill in title, trigger keywords, and reply text.");
      return;
    }
    setRules((prev) => [
      ...prev,
      {
        title,
        terms,
        replyText,
        priority: (prev.length + 1) * 10,
        isActive: true,
      },
    ]);
    setNewRuleTitle("");
    setNewRuleTerms("");
    setNewRuleReply("");
    onNotify("ok", "FAQ rule added — click Save Training to persist.");
  };

  const addExample = () => {
    const customerMessage = newExQ.trim();
    const approvedReply = newExA.trim();
    if (customerMessage.length < 2 || approvedReply.length < 2) {
      onNotify("err", "Enter both a sample customer message and approved reply.");
      return;
    }
    setExamples((prev) => [
      ...prev,
      { customerMessage, approvedReply, isActive: true },
    ]);
    setNewExQ("");
    setNewExA("");
    onNotify("ok", "Training example added — click Save Training to persist.");
  };

  const runSimulator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (simMsg.trim().length < 2) return;
    setSimLoading(true);
    setSimResult(null);
    try {
      const res = await fetch("/api/ai-replies/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerMessage: simMsg.trim(),
          settings: {
            confidenceThreshold: settings.confidenceThreshold,
            businessDescription: settings.businessDescription,
            tone: settings.tone,
            instructions: settings.instructions,
            handoffKeywords: parsedKeywords(),
            handoffMessage: settings.handoffMessage,
          },
          rules: rules.map((r) => ({
            terms: r.terms,
            replyText: r.replyText,
            priority: r.priority,
            isActive: r.isActive,
          })),
          examples: examples.map((ex) => ({
            customerMessage: ex.customerMessage,
            approvedReply: ex.approvedReply,
            isActive: ex.isActive,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Simulation failed.");
      setSimResult(json);
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Simulation failed.");
    } finally {
      setSimLoading(false);
    }
  };

  const handleEventAction = async (
    event: AiReplyEvent,
    action: "send" | "dismiss"
  ) => {
    setBusyEventId(event.id);
    try {
      const reply = (
        eventDrafts[event.id] ??
        event.suggestedReply ??
        ""
      ).trim();
      const res = await fetch(`/api/ai-replies/events/${event.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "dismiss" ? { action: "dismiss" } : { action: "send", reply }
        ),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Action failed.");
      onNotify(
        "ok",
        action === "dismiss"
          ? "Draft dismissed."
          : "Reply sent over WhatsApp successfully."
      );
      await onReload({ silent: true });
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyEventId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Unified Step Progress + Global AI Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-violet-100 bg-white p-3.5 shadow-[0_6px_24px_rgba(91,33,182,0.04)]">
        <div className="no-scrollbar flex flex-1 items-center gap-1.5 overflow-x-auto">
          {STEPS.map((step) => {
            const Icon = step.icon;
            const active = activeStep === step.key;
            const stepDone =
              (step.key === "connect" && isConnected) ||
              (step.key === "configure" && settings.enabled) ||
              (step.key === "train" && (rules.length > 0 || examples.length > 0));
            return (
              <button
                key={step.key}
                type="button"
                onClick={() => onStepChange(step.key)}
                className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-bold transition ${
                  active
                    ? "bg-[#140D33] text-white shadow-sm"
                    : "bg-[#FAF7FF] text-slate-600 hover:bg-violet-100/70 hover:text-slate-900"
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black ${
                    stepDone
                      ? "bg-emerald-500 text-white"
                      : active
                        ? "bg-violet-500 text-white"
                        : "bg-white text-slate-500"
                  }`}
                >
                  {stepDone ? <Check className="h-3 w-3" strokeWidth={3} /> : step.stepNum}
                </span>
                <Icon className="h-3.5 w-3.5" />
                <span>{step.label}</span>
                {step.key === "logs" && pendingEvents.length > 0 && (
                  <span className="rounded-full bg-fuchsia-600 px-1.5 py-0.5 text-[10px] text-white">
                    {pendingEvents.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5 rounded-2xl border border-violet-100 bg-[#FAF7FF] px-3 py-1.5">
          <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <Sparkles className="h-3.5 w-3.5 text-violet-600" />
            AI Reply
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={settings.enabled}
            disabled={toggling || saving}
            onClick={() => void handleToggleEnabled()}
            className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-1.5 text-[11px] font-bold transition disabled:opacity-60 ${
              settings.enabled
                ? "bg-emerald-500 text-white"
                : "bg-slate-200 text-slate-600"
            }`}
          >
            {settings.enabled ? (
              <>
                <span className="pl-1.5">On</span>
                <span className="h-4 w-4 rounded-full bg-white shadow" />
              </>
            ) : (
              <>
                <span className="h-4 w-4 rounded-full bg-white shadow" />
                <span className="pr-1.5">Off</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Step 1: Connect WhatsApp (Linked Devices QR + Cloud API) */}
      {activeStep === "connect" && (
        <div className="space-y-4">
          <ConnectWhatsAppPanel
            linkSession={data.linkSession}
            cloudConnection={data.connection}
            qrSupported={data.capabilities.qrSupported ?? true}
            onChanged={() => onReload({ silent: true })}
          />
          {isConnected && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-xs text-emerald-900">
              <span className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                WhatsApp is connected! Continue to enable AI replies and train your agent.
              </span>
              <button
                type="button"
                onClick={() => onStepChange("configure")}
                className="cursor-pointer rounded-xl bg-emerald-700 px-3.5 py-1.5 font-bold text-white hover:bg-emerald-800"
              >
                Next: Enable AI Reply →
              </button>
            </div>
          )}
        </div>
      )}

      {/* Step 2: Enable & Configure AI Reply */}
      {activeStep === "configure" && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="xl:col-span-7 space-y-5 rounded-[26px] border border-violet-100 bg-white p-5 shadow-[0_10px_30px_rgba(91,33,182,0.05)] sm:p-6">
            <div>
              <h3 className="text-lg font-extrabold text-[#140D33]">
                Enable &amp; Configure AI Reply Engine
              </h3>
              <p className="text-xs text-slate-500">
                Choose whether Cielora sends replies instantly or drafts them for your approval first.
              </p>
            </div>

            {!isConnected && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-950">
                <span className="flex items-center gap-2 font-semibold">
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
                  Connect WhatsApp in Step 1 before switching AI Reply On.
                </span>
                <button
                  type="button"
                  onClick={() => onStepChange("connect")}
                  className="cursor-pointer rounded-lg bg-amber-900 px-3 py-1.5 font-bold text-white"
                >
                  Scan QR Now
                </button>
              </div>
            )}

            {/* Mode Cards */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(
                [
                  {
                    id: "REVIEW" as const,
                    title: "Human Review (Recommended)",
                    desc: "AI drafts every reply into Conversation Logs for 1-click approval.",
                  },
                  {
                    id: "AUTO" as const,
                    title: "Auto-Reply Live",
                    desc: "FAQ matches & high-confidence AI answers send automatically 24/7.",
                  },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSettings((s) => ({ ...s, mode: m.id }))}
                  className={`cursor-pointer rounded-2xl border p-4 text-left transition ${
                    settings.mode === m.id
                      ? "border-violet-400 bg-violet-50/80 ring-2 ring-violet-200/60"
                      : "border-slate-200 bg-slate-50/50 hover:bg-white"
                  }`}
                >
                  <p className="text-xs font-extrabold text-slate-900">{m.title}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                    {m.desc}
                  </p>
                </button>
              ))}
            </div>

            {/* Tone Grid */}
            <div>
              <p className="mb-2 text-xs font-bold text-slate-700">Response Tone</p>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {TONES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, tone: t.id }))}
                    className={`cursor-pointer rounded-xl border px-3 py-2.5 text-left transition ${
                      settings.tone === t.id
                        ? "border-violet-500 bg-[#140D33] text-white"
                        : "border-violet-100 bg-[#FAF9FF] text-slate-700 hover:bg-violet-50"
                    }`}
                  >
                    <p className="text-xs font-extrabold">{t.label}</p>
                    <p
                      className={`text-[10px] ${
                        settings.tone === t.id ? "text-violet-200" : "text-slate-500"
                      }`}
                    >
                      {t.desc}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* Confidence Slider */}
            <label className="block">
              <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-700">
                <span>Auto-Send Confidence Threshold</span>
                <span className="rounded-full bg-violet-100 px-2 py-0.5 text-violet-700 tabular-nums">
                  {Math.round(settings.confidenceThreshold * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={0.99}
                step={0.01}
                value={settings.confidenceThreshold}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    confidenceThreshold: Number(e.target.value),
                  }))
                }
                className="w-full accent-violet-600"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Replies below this score always route to Logs &amp; Review for human check.
              </p>
            </label>

            {/* Handoff */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-slate-700">
                  Human Handoff Keywords
                </span>
                <input
                  type="text"
                  value={keywordsText}
                  onChange={(e) => setKeywordsText(e.target.value)}
                  placeholder="human, agent, complaint, refund"
                  className="w-full rounded-xl border border-violet-100 bg-[#FAF9FF] px-3 py-2 text-sm focus:border-violet-400 focus:bg-white focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-slate-700">
                  Handoff Message
                </span>
                <input
                  type="text"
                  value={settings.handoffMessage}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, handoffMessage: e.target.value }))
                  }
                  className="w-full rounded-xl border border-violet-100 bg-[#FAF9FF] px-3 py-2 text-sm focus:border-violet-400 focus:bg-white focus:outline-none"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onStepChange("train")}
                className="cursor-pointer rounded-xl border border-violet-200 bg-white px-4 py-2 text-xs font-bold text-violet-700 hover:bg-violet-50"
              >
                Next: Train AI →
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveAll()}
                className="cielora-gradient-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold text-white disabled:opacity-60"
              >
                {saving ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Save Configuration
              </button>
            </div>
          </div>

          {/* Right Status & Decision Order Card */}
          <aside className="xl:col-span-5 space-y-4 rounded-[26px] border border-violet-100 bg-gradient-to-b from-[#FAF7FF] to-white p-5 sm:p-6">
            <h4 className="text-sm font-extrabold text-[#140D33]">
              How Each Incoming Message Flows
            </h4>
            <ol className="space-y-3">
              {[
                {
                  n: "1",
                  title: "Handoff Safety Check",
                  desc: "Sensitive keywords escalate directly to your review queue.",
                },
                {
                  n: "2",
                  title: "FAQ Rules Match First",
                  desc: "Active exact-phrase rules reply deterministically at 98% confidence.",
                },
                {
                  n: "3",
                  title: "Gemini AI Drafting",
                  desc: data.capabilities.aiServiceConfigured
                    ? "FastAPI Gemini service is connected and uses your business profile + examples."
                    : "Configure AI_REPLY_SERVICE_URL & TOKEN for generative AI drafts (FAQ rules still run!).",
                },
                {
                  n: "4",
                  title: "Confidence Gate",
                  desc: `Auto-sends only in AUTO mode at ≥ ${Math.round(
                    settings.confidenceThreshold * 100
                  )}% confidence.`,
                },
              ].map((step) => (
                <li
                  key={step.n}
                  className="flex items-start gap-3 rounded-2xl border border-violet-100 bg-white p-3.5"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-600 text-[11px] font-black text-white">
                    {step.n}
                  </span>
                  <div>
                    <p className="text-xs font-extrabold text-slate-900">
                      {step.title}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                      {step.desc}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </aside>
        </div>
      )}

      {/* Step 3: Train Your AI + Live Simulator */}
      {activeStep === "train" && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="xl:col-span-7 space-y-5">
            {/* Business Brain */}
            <section className="space-y-3.5 rounded-[26px] border border-violet-100 bg-white p-5 shadow-[0_8px_28px_rgba(91,33,182,0.05)] sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-extrabold text-[#140D33]">
                    Business Knowledge &amp; Instructions
                  </h3>
                  <p className="text-xs text-slate-500">
                    Teach Cielora your pricing, hours, policies, and reply boundaries.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveAll()}
                  className="cielora-gradient-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
                >
                  {saving ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save Training
                </button>
              </div>

              <label className="block">
                <span className="mb-1 block text-xs font-bold text-slate-700">
                  Business Description
                </span>
                <textarea
                  rows={3}
                  value={settings.businessDescription}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      businessDescription: e.target.value,
                    }))
                  }
                  placeholder="Describe your products/services, operating hours, location, and delivery info..."
                  className="w-full resize-none rounded-xl border border-violet-100 bg-[#FAF9FF] px-3 py-2 text-sm focus:border-violet-400 focus:bg-white focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-bold text-slate-700">
                  Reply Rules &amp; Guardrails
                </span>
                <textarea
                  rows={2}
                  value={settings.instructions}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, instructions: e.target.value }))
                  }
                  placeholder="Keep answers under 3 lines. Never promise discounts not listed. Ask for order ID when checking status."
                  className="w-full resize-none rounded-xl border border-violet-100 bg-[#FAF9FF] px-3 py-2 text-sm focus:border-violet-400 focus:bg-white focus:outline-none"
                />
              </label>
            </section>

            {/* Predefined FAQ Rules */}
            <section className="space-y-3.5 rounded-[26px] border border-violet-100 bg-white p-5 shadow-[0_8px_28px_rgba(91,33,182,0.05)] sm:p-6">
              <h3 className="text-base font-extrabold text-[#140D33]">
                Priority FAQ Rules ({rules.length})
              </h3>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  value={newRuleTitle}
                  onChange={(e) => setNewRuleTitle(e.target.value)}
                  placeholder="Rule title (e.g. Store Hours)"
                  className="rounded-xl border border-violet-100 bg-[#FAF9FF] px-3 py-2 text-xs focus:border-violet-400 focus:bg-white focus:outline-none"
                />
                <input
                  type="text"
                  value={newRuleTerms}
                  onChange={(e) => setNewRuleTerms(e.target.value)}
                  placeholder="Keywords: timing, open, hours"
                  className="rounded-xl border border-violet-100 bg-[#FAF9FF] px-3 py-2 text-xs focus:border-violet-400 focus:bg-white focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={newRuleReply}
                  onChange={(e) => setNewRuleReply(e.target.value)}
                  placeholder="Exact reply to send when matched..."
                  className="sm:col-span-2 resize-none rounded-xl border border-violet-100 bg-[#FAF9FF] px-3 py-2 text-xs focus:border-violet-400 focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={addRule}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-1.5 text-xs font-bold text-violet-700 hover:bg-violet-100"
              >
                <Plus className="h-3.5 w-3.5" />
                Add FAQ Rule
              </button>

              {rules.length > 0 && (
                <div className="space-y-2 pt-1">
                  {rules.map((rule, idx) => (
                    <div
                      key={`${rule.title}-${idx}`}
                      className="flex items-start justify-between gap-3 rounded-2xl border border-violet-100 bg-[#FCFBFF] p-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-slate-900">
                          {rule.title}{" "}
                          <span className="font-normal text-slate-400">
                            · {rule.terms.join(", ")}
                          </span>
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">{rule.replyText}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setRules((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="cursor-pointer rounded-lg p-1 text-rose-500 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Approved Examples */}
            <section className="space-y-3.5 rounded-[26px] border border-violet-100 bg-white p-5 shadow-[0_8px_28px_rgba(91,33,182,0.05)] sm:p-6">
              <h3 className="text-base font-extrabold text-[#140D33]">
                Approved Reply Examples ({examples.length})
              </h3>
              <div className="grid grid-cols-1 gap-2.5">
                <input
                  type="text"
                  value={newExQ}
                  onChange={(e) => setNewExQ(e.target.value)}
                  placeholder='Sample customer message (e.g. "Do you offer COD?")'
                  className="rounded-xl border border-violet-100 bg-[#FAF9FF] px-3 py-2 text-xs focus:border-violet-400 focus:bg-white focus:outline-none"
                />
                <input
                  type="text"
                  value={newExA}
                  onChange={(e) => setNewExA(e.target.value)}
                  placeholder='Ideal reply (e.g. "Yes! COD is available across all orders above ₹499.")'
                  className="rounded-xl border border-violet-100 bg-[#FAF9FF] px-3 py-2 text-xs focus:border-violet-400 focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={addExample}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-1.5 text-xs font-bold text-violet-700 hover:bg-violet-100"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Example Pair
              </button>

              {examples.length > 0 && (
                <div className="space-y-2 pt-1">
                  {examples.map((ex, idx) => (
                    <div
                      key={`${ex.customerMessage}-${idx}`}
                      className="flex items-start justify-between gap-3 rounded-2xl border border-violet-100 bg-[#FCFBFF] p-3"
                    >
                      <div className="min-w-0 space-y-0.5 text-xs">
                        <p className="font-semibold text-slate-500">
                          Q: <span className="text-slate-800">{ex.customerMessage}</span>
                        </p>
                        <p className="font-semibold text-violet-700">
                          A: <span className="text-slate-700">{ex.approvedReply}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setExamples((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="cursor-pointer rounded-lg p-1 text-rose-500 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Live AI Reply Simulator */}
          <aside className="xl:col-span-5">
            <form
              onSubmit={runSimulator}
              className="sticky top-24 space-y-4 rounded-[26px] border border-violet-100 bg-gradient-to-b from-[#140D33] to-[#2B1463] p-5 text-white shadow-[0_14px_34px_rgba(38,20,89,0.22)] sm:p-6"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15">
                  <Bot className="h-5 w-5 text-fuchsia-300" />
                </span>
                <div>
                  <h4 className="text-sm font-extrabold">Live Reply Simulator</h4>
                  <p className="text-[11px] text-violet-200/80">
                    Test your unsaved FAQ rules, tone &amp; examples instantly
                  </p>
                </div>
              </div>

              <textarea
                rows={3}
                value={simMsg}
                onChange={(e) => setSimMsg(e.target.value)}
                placeholder="Type a sample customer WhatsApp message..."
                className="w-full resize-none rounded-2xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-violet-200/60 focus:border-fuchsia-300 focus:outline-none"
              />

              <button
                type="submit"
                disabled={simLoading || simMsg.trim().length < 2}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-extrabold text-[#140D33] transition hover:bg-violet-50 disabled:opacity-50"
              >
                {simLoading ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-violet-600" />
                )}
                Test AI Response
              </button>

              {simResult && (
                <div className="space-y-2 rounded-2xl border border-white/15 bg-white/10 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-fuchsia-500/30 px-2.5 py-0.5 text-[10px] font-bold uppercase text-fuchsia-100">
                      Source: {simResult.source}
                    </span>
                    <span className="font-bold text-emerald-300 tabular-nums">
                      {Math.round(simResult.confidence * 100)}% confidence
                    </span>
                  </div>
                  <p className="leading-relaxed text-white">
                    {simResult.reply || "(No reply drafted — review required)"}
                  </p>
                  {simResult.reason && (
                    <p className="text-[11px] text-violet-200/85">{simResult.reason}</p>
                  )}
                  <p className="pt-1 text-[10.5px] font-semibold text-violet-200">
                    {simResult.needsReview || settings.mode === "REVIEW"
                      ? "→ Would enter Logs & Review queue"
                      : "→ Would auto-send live via WhatsApp"}
                  </p>
                </div>
              )}
            </form>
          </aside>
        </div>
      )}

      {/* Step 4: Conversation Logs & Review Queue */}
      {activeStep === "logs" && (
        <section className="rounded-[26px] border border-violet-100 bg-white p-5 shadow-[0_10px_30px_rgba(91,33,182,0.05)] sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-extrabold text-[#140D33]">
                Conversation Logs &amp; Review Queue ({data.events.length})
              </h3>
              <p className="text-xs text-slate-500">
                Approve, edit, or dismiss AI-drafted WhatsApp replies before sending.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onReload({ silent: true })}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-violet-200 bg-white px-3 py-1.5 text-xs font-bold text-violet-700 hover:bg-violet-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>

          {data.events.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-violet-200 bg-[#FAF9FF] py-12 text-center">
              <MessageCircle className="h-8 w-8 text-violet-300" />
              <p className="text-sm font-bold text-slate-800">No WhatsApp messages yet</p>
              <p className="max-w-xs text-xs text-slate-500">
                Once WhatsApp is linked and AI Reply is turned On, inbound messages appear here in real time.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {data.events.map((ev) => {
                const isPending = ev.status === "PENDING_REVIEW";
                const draft = eventDrafts[ev.id] ?? ev.suggestedReply ?? "";
                return (
                  <article
                    key={ev.id}
                    className="space-y-2.5 rounded-2xl border border-violet-100 bg-[#FCFBFF] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-slate-900">
                          {ev.contactWaId.replace(/@.*/, "")}
                        </span>
                        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                          {ev.source}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            ev.status === "SENT"
                              ? "bg-emerald-100 text-emerald-700"
                              : ev.status === "PENDING_REVIEW"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {ev.status}
                        </span>
                      </div>
                      {typeof ev.confidence === "number" && (
                        <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                          {Math.round(ev.confidence * 100)}% confidence
                        </span>
                      )}
                    </div>

                    <p className="rounded-xl bg-white px-3 py-2 text-xs text-slate-700 ring-1 ring-slate-100">
                      {ev.customerMessage}
                    </p>

                    {isPending ? (
                      <div className="space-y-2">
                        <textarea
                          rows={2}
                          value={draft}
                          onChange={(e) =>
                            setEventDrafts((prev) => ({
                              ...prev,
                              [ev.id]: e.target.value,
                            }))
                          }
                          placeholder="Type or edit reply before sending..."
                          className="w-full resize-none rounded-xl border border-violet-200 bg-white px-3 py-2 text-xs focus:border-violet-400 focus:outline-none"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={busyEventId === ev.id}
                            onClick={() => void handleEventAction(ev, "dismiss")}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
                          >
                            <X className="h-3 w-3" />
                            Dismiss
                          </button>
                          <button
                            type="button"
                            disabled={busyEventId === ev.id || !draft.trim()}
                            onClick={() => void handleEventAction(ev, "send")}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <Send className="h-3 w-3" />
                            Approve &amp; Send
                          </button>
                        </div>
                      </div>
                    ) : (
                      ev.sentReply && (
                        <p className="rounded-xl bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900">
                          <strong>Sent:</strong> {ev.sentReply}
                        </p>
                      )
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
