"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDownLeft,
  Bot,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Clock3,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
  WandSparkles,
  X,
} from "lucide-react";
import ConnectWhatsAppPanel from "@/components/ConnectWhatsAppPanel";
import type { SerializedWhatsAppLinkSession } from "@/lib/whatsapp-link";

type ReplyMode = "REVIEW" | "AUTO";
type ReplyTone = "FRIENDLY" | "PROFESSIONAL" | "CASUAL" | "CONCISE";
type Section = "connect" | "faqs" | "training" | "review" | "settings";

interface ReplySettings {
  enabled: boolean;
  mode: ReplyMode;
  confidenceThreshold: number;
  businessDescription: string;
  tone: ReplyTone;
  instructions: string;
  handoffKeywords: string[];
  handoffMessage: string;
}

interface ReplyRule {
  id?: string;
  title: string;
  terms: string[];
  replyText: string;
  priority: number;
  isActive: boolean;
}

interface ReplyExample {
  id?: string;
  customerMessage: string;
  approvedReply: string;
  isActive: boolean;
}

interface ReplyEvent {
  id: string;
  contactWaId: string;
  customerMessage: string;
  suggestedReply: string | null;
  sentReply: string | null;
  source: string;
  status: string;
  confidence: number | null;
  errorCode: string | null;
  createdAt: string;
}

interface AutomationState {
  settings: ReplySettings;
  rules: ReplyRule[];
  examples: ReplyExample[];
  events: ReplyEvent[];
  connection: { displayName: string; providerAccountId: string | null } | null;
  linkSession: SerializedWhatsAppLinkSession | null;
  capabilities: {
    webhookConfigured: boolean;
    aiServiceConfigured: boolean;
    bridgeConfigured?: boolean;
    qrSupported?: boolean;
  };
}

interface PreviewResult {
  reply: string;
  confidence: number;
  source: "FAQ" | "AI" | "HANDOFF";
  needsReview: boolean;
  reason?: string;
}

const DEFAULT_SETTINGS: ReplySettings = {
  enabled: false,
  mode: "REVIEW",
  confidenceThreshold: 0.78,
  businessDescription: "",
  tone: "FRIENDLY",
  instructions: "",
  handoffKeywords: ["human", "agent", "complaint", "refund"],
  handoffMessage: "I’m bringing a team member into this conversation.",
};

const SECTIONS: Array<{ key: Section; label: string; icon: React.ElementType }> = [
  { key: "connect", label: "Connect WhatsApp", icon: QrCode },
  { key: "faqs", label: "Predefined Replies", icon: CircleHelp },
  { key: "training", label: "Train Your AI", icon: WandSparkles },
  { key: "review", label: "Conversation Logs", icon: MessageCircle },
  { key: "settings", label: "Settings", icon: Settings2 },
];

const TONE_LABELS: Record<ReplyTone, string> = {
  FRIENDLY: "Warm and friendly",
  PROFESSIONAL: "Professional",
  CASUAL: "Casual",
  CONCISE: "Short and concise",
};

function timeLabel(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default function AiReplyAutomation() {
  const [data, setData] = useState<AutomationState>({
    settings: DEFAULT_SETTINGS,
    rules: [],
    examples: [],
    events: [],
    connection: null,
    linkSession: null,
    capabilities: { webhookConfigured: false, aiServiceConfigured: false, bridgeConfigured: false },
  });
  const [section, setSection] = useState<Section>("connect");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingAuto, setTogglingAuto] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [previewMessage, setPreviewMessage] = useState("");
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [eventDrafts, setEventDrafts] = useState<Record<string, string>>({});
  const [handlingEvent, setHandlingEvent] = useState<string | null>(null);

  const loadState = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setLoading(true);
    }
    try {
      const response = await fetch("/api/ai-replies/settings", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to load AI reply settings.");
      setData({
        settings: result.settings ?? DEFAULT_SETTINGS,
        rules: result.rules ?? [],
        examples: result.examples ?? [],
        events: result.events ?? [],
        connection: result.connection ?? null,
        linkSession: result.linkSession ?? null,
        capabilities: result.capabilities ?? {
          webhookConfigured: false,
          aiServiceConfigured: false,
          bridgeConfigured: false,
        },
      });
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Unable to load AI reply settings.");
    } finally {
      if (!options?.silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const pendingEvents = useMemo(
    () => data.events.filter((event) => event.status === "PENDING_REVIEW"),
    [data.events]
  );

  const updateSettings = <K extends keyof ReplySettings>(key: K, value: ReplySettings[K]) => {
    setData((current) => ({ ...current, settings: { ...current.settings, [key]: value } }));
  };

  const save = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch("/api/ai-replies/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...data.settings,
          rules: data.rules,
          examples: data.examples,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to save AI reply settings.");
      setNotice({ tone: "ok", text: "AI reply settings saved to this workspace." });
      await loadState({ silent: true });
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "Unable to save AI reply settings." });
    } finally {
      setSaving(false);
    }
  };

  const toggleAutomation = async () => {
    const currentlyConnected =
      Boolean(data.connection?.providerAccountId) ||
      data.linkSession?.status === "CONNECTED";
    if (!currentlyConnected && !data.settings.enabled) {
      setNotice({
        tone: "error",
        text: "Connect your WhatsApp number first via QR Linked Devices or Meta Cloud API.",
      });
      return;
    }

    const nextEnabled = !data.settings.enabled;
    setTogglingAuto(true);
    setNotice(null);
    updateSettings("enabled", nextEnabled);
    try {
      const response = await fetch("/api/ai-replies/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...data.settings,
          enabled: nextEnabled,
          rules: data.rules,
          examples: data.examples,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to update AI Automation.");
      setNotice({
        tone: "ok",
        text: nextEnabled ? "AI Automation turned on." : "AI Automation paused.",
      });
      await loadState({ silent: true });
    } catch (error) {
      updateSettings("enabled", !nextEnabled);
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "Unable to update AI Automation.",
      });
    } finally {
      setTogglingAuto(false);
    }
  };

  const addRule = () => {
    setData((current) => ({
      ...current,
      rules: [...current.rules, {
        title: "",
        terms: [],
        replyText: "",
        priority: current.rules.length + 1,
        isActive: true,
      }],
    }));
  };

  const updateRule = (index: number, patch: Partial<ReplyRule>) => {
    setData((current) => ({
      ...current,
      rules: current.rules.map((rule, itemIndex) => itemIndex === index ? { ...rule, ...patch } : rule),
    }));
  };

  const addExample = () => {
    setData((current) => ({
      ...current,
      examples: [...current.examples, { customerMessage: "", approvedReply: "", isActive: true }],
    }));
  };

  const updateExample = (index: number, patch: Partial<ReplyExample>) => {
    setData((current) => ({
      ...current,
      examples: current.examples.map((example, itemIndex) => itemIndex === index ? { ...example, ...patch } : example),
    }));
  };

  const testReply = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!previewMessage.trim()) return;
    setPreviewing(true);
    setPreview(null);
    try {
      const response = await fetch("/api/ai-replies/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerMessage: previewMessage,
          settings: data.settings,
          rules: data.rules,
          examples: data.examples,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to preview a reply.");
      setPreview(result);
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "Unable to preview a reply." });
    } finally {
      setPreviewing(false);
    }
  };

  const handleEvent = async (eventId: string, action: "send" | "dismiss") => {
    setHandlingEvent(eventId);
    try {
      const response = await fetch(`/api/ai-replies/events/${eventId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "send"
          ? { action, reply: eventDrafts[eventId] ?? "" }
          : { action }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to update this reply.");
      setNotice({ tone: "ok", text: action === "send" ? "Your reply was sent." : "Reply dismissed." });
      await loadState({ silent: true });
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "Unable to update this reply." });
    } finally {
      setHandlingEvent(null);
    }
  };

  const numberConnected =
    Boolean(data.connection?.providerAccountId) ||
    data.linkSession?.status === "CONNECTED";

  if (loading) {
    return (
      <div className="flex min-h-64 items-center justify-center rounded-3xl border border-violet-100 bg-white text-sm text-slate-500">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin text-violet-600" />
        Loading AI reply workspace…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-violet-100 bg-gradient-to-r from-white via-violet-50/70 to-fuchsia-50/60 px-5 py-4 shadow-[0_8px_24px_rgba(91,33,182,0.05)]">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-100 text-violet-700">
            <Bot className="h-6 w-6" />
          </span>
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-slate-900">
              AI Reply Automation
            </h2>
            <p className="text-xs text-slate-600">
              Automate customer conversations on WhatsApp with predefined replies or AI-powered responses.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-2xl border border-violet-100 bg-white/95 px-3.5 py-2 shadow-sm">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Sparkles className="h-3.5 w-3.5 text-violet-600" />
            AI Automation
          </span>
          <button
            type="button"
            role="switch"
            aria-label="Toggle AI Automation"
            aria-checked={data.settings.enabled}
            disabled={togglingAuto}
            onClick={() => void toggleAutomation()}
            className={`inline-flex h-7 items-center gap-1.5 rounded-full px-1.5 text-[11px] font-bold transition disabled:opacity-60 ${
              data.settings.enabled
                ? "bg-emerald-500 text-white shadow-inner"
                : "bg-slate-200 text-slate-600"
            }`}
          >
            {data.settings.enabled ? (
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
      </section>

      {(loadError || notice) && (
        <div
          role={loadError || notice?.tone === "error" ? "alert" : "status"}
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-sm ${
            !loadError && notice?.tone === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {loadError ?? notice?.text}
          </span>
          <span className="ml-4 flex shrink-0 items-center gap-3">
            {loadError && (
              <button
                type="button"
                onClick={() => void loadState()}
                className="font-semibold underline underline-offset-2"
              >
                Retry loading
              </button>
            )}
            {!loadError && (
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setNotice(null)}
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </span>
        </div>
      )}

      <nav
        aria-label="AI reply setup sections"
        className="no-scrollbar flex gap-1.5 overflow-x-auto rounded-full border border-violet-100 bg-white p-1.5 shadow-sm"
      >
        {SECTIONS.map((item) => {
          const Icon = item.icon;
          const selected = section === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setSection(item.key)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${
                selected
                  ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-md"
                  : "text-slate-600 hover:bg-violet-50"
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
              {item.key === "review" && pendingEvents.length > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    selected
                      ? "bg-white/20"
                      : "bg-violet-100 text-violet-700"
                  }`}
                >
                  {pendingEvents.length}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {section === "connect" && (
        <ConnectWhatsAppPanel
          linkSession={data.linkSession}
          cloudConnection={data.connection}
          qrSupported={data.capabilities.qrSupported ?? true}
          onChanged={() => loadState({ silent: true })}
        />
      )}

      {section === "settings" && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.05fr_0.95fr]">
          <div className="space-y-4">
            <div className="rounded-3xl border border-violet-100 bg-white p-5 shadow-[0_6px_24px_rgba(91,33,182,0.04)]">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-violet-100 text-violet-700">
                    <Sparkles className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Choose how replies are handled
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Start with review mode, then switch to automatic replies when your rules are ready.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-label="Enable AI reply automation"
                  aria-checked={data.settings.enabled}
                  disabled={!numberConnected}
                  onClick={() => updateSettings("enabled", !data.settings.enabled)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    data.settings.enabled ? "bg-violet-600" : "bg-slate-300"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                      data.settings.enabled ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => updateSettings("mode", "REVIEW")}
                  className={`rounded-2xl border p-4 text-left transition ${
                    data.settings.mode === "REVIEW"
                      ? "border-violet-300 bg-violet-50/70 ring-2 ring-violet-100"
                      : "border-slate-200 hover:border-violet-200"
                  }`}
                >
                  <span className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900">
                      Review before sending
                    </span>
                    {data.settings.mode === "REVIEW" && (
                      <Check className="h-4 w-4 text-violet-600" />
                    )}
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-slate-500">
                    AI drafts replies for your team to approve.
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => updateSettings("mode", "AUTO")}
                  className={`rounded-2xl border p-4 text-left transition ${
                    data.settings.mode === "AUTO"
                      ? "border-violet-300 bg-violet-50/70 ring-2 ring-violet-100"
                      : "border-slate-200 hover:border-violet-200"
                  }`}
                >
                  <span className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900">
                      Auto reply when confident
                    </span>
                    {data.settings.mode === "AUTO" && (
                      <Check className="h-4 w-4 text-violet-600" />
                    )}
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-slate-500">
                    FAQ rules send directly. AI replies send only when the model estimate meets your threshold; all others go to review.
                  </span>
                </button>
              </div>

              {data.settings.mode === "AUTO" && (
                <label className="mt-4 block rounded-2xl bg-slate-50 p-4 text-xs font-semibold text-slate-700">
                  Minimum AI confidence
                  <span className="float-right text-violet-700">
                    {Math.round(data.settings.confidenceThreshold * 100)}%
                  </span>
                  <input
                    aria-label="Minimum AI confidence"
                    type="range"
                    min="0.5"
                    max="0.95"
                    step="0.05"
                    value={data.settings.confidenceThreshold}
                    onChange={(event) =>
                      updateSettings("confidenceThreshold", Number(event.target.value))
                    }
                    className="mt-3 w-full accent-violet-600"
                  />
                  <span className="mt-1 flex justify-between text-[11px] font-normal text-slate-500">
                    <span>More replies go to review</span>
                    <span>More replies send automatically</span>
                  </span>
                  <span className="mt-2 block text-[11px] font-normal leading-relaxed text-amber-800">
                    AI confidence is an estimate. Start in review mode and approve drafts while you tune your guidance.
                  </span>
                </label>
              )}

              <div className="mt-4 flex flex-wrap gap-2 text-[11px]">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${
                    data.capabilities.webhookConfigured
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-800"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      data.capabilities.webhookConfigured ? "bg-emerald-500" : "bg-amber-500"
                    }`}
                  />
                  Webhook signing {data.capabilities.webhookConfigured ? "configured" : "needs setup"}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${
                    data.capabilities.aiServiceConfigured
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-800"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      data.capabilities.aiServiceConfigured ? "bg-emerald-500" : "bg-amber-500"
                    }`}
                  />
                  Python AI service {data.capabilities.aiServiceConfigured ? "credentials set" : "needs setup"}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-3xl border border-violet-100 bg-white p-5 shadow-[0_6px_24px_rgba(91,33,182,0.04)]">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-fuchsia-50 text-fuchsia-700">
                  <ArrowDownLeft className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    How a reply flows
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Every inbound WhatsApp message is checked in a clear order.
                  </p>
                </div>
              </div>
              <ol className="mt-4 space-y-3">
                {[
                  ["Customer messages", "Linked Devices bridge or Meta Cloud API sends the verified event to your workspace."],
                  ["FAQ rules run first", "Matching predefined replies take priority over generated text."],
                  ["AI drafts with your guidance", "The Python service uses your business details, tone, and approved examples."],
                  ["Confidence and handoff checks", "Low-confidence or sensitive questions go to the review queue."],
                ].map(([title, description], index) => (
                  <li key={title} className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-100 text-[11px] font-bold text-violet-700">
                      {index + 1}
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-slate-800">{title}</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                        {description}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="mt-4 flex gap-2 rounded-2xl border border-amber-100 bg-amber-50/70 p-3 text-[11px] leading-relaxed text-amber-900">
                <Clock3 className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  WhatsApp Cloud API replies follow the customer service window. If it expires, the team must use an approved message template.
                </p>
              </div>
            </div>

            <form
              onSubmit={testReply}
              className="rounded-3xl border border-violet-100 bg-white p-5 shadow-[0_6px_24px_rgba(91,33,182,0.04)]"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
                  <WandSparkles className="h-4 w-4" />
                </span>
                <h3 className="text-sm font-bold text-slate-900">
                  Try a customer question
                </h3>
              </div>
              <textarea
                rows={2}
                value={previewMessage}
                onChange={(event) => setPreviewMessage(event.target.value)}
                placeholder="e.g. What are your opening hours?"
                className="mt-3 w-full resize-y rounded-xl border border-violet-100 bg-[#FBFAFF] px-3 py-2.5 text-xs text-slate-800 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100"
              />
              <button
                type="submit"
                disabled={previewing || previewMessage.trim().length < 2}
                className="mt-2 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-semibold text-white shadow-sm disabled:opacity-50"
              >
                {previewing ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                Generate preview
              </button>
              {preview && (
                <div className="mt-3 rounded-2xl border border-violet-100 bg-violet-50/70 p-3">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-violet-800">
                    <span>
                      {preview.source === "FAQ"
                        ? "Predefined reply"
                        : preview.source === "HANDOFF"
                          ? "Human review recommended"
                          : "AI draft"}
                    </span>
                    <span>{Math.round(preview.confidence * 100)}% confidence</span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-800">
                    {preview.reply ||
                      "No safe reply was generated. Add FAQ rules or configure the AI service, then route this message to a teammate."}
                  </p>
                  {preview.reason && (
                    <p className="mt-2 text-[11px] text-amber-800">{preview.reason}</p>
                  )}
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {section === "faqs" && (
        <section className="rounded-3xl border border-violet-100 bg-white p-5 shadow-[0_6px_24px_rgba(91,33,182,0.04)]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Predefined replies
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Add known questions and exact answers. These rules run before the AI.
              </p>
            </div>
            <button
              type="button"
              onClick={addRule}
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2 text-xs font-semibold text-violet-700 hover:bg-violet-100"
            >
              <Plus className="h-4 w-4" />
              Add question
            </button>
          </div>
          {data.rules.length === 0 ? (
            <div className="mt-5 rounded-2xl border border-dashed border-violet-200 bg-[#FBFAFF] px-5 py-10 text-center">
              <CircleHelp className="mx-auto h-8 w-8 text-violet-400" />
              <p className="mt-2 text-sm font-semibold text-slate-800">
                No predefined replies yet
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Add answers for your most common customer questions.
              </p>
              <button
                type="button"
                onClick={addRule}
                className="mt-3 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Add your first reply
              </button>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {data.rules.map((rule, index) => (
                <div
                  key={rule.id ?? `rule-${index}`}
                  className="rounded-2xl border border-slate-200 p-4"
                >
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-xs font-bold text-violet-700">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1 space-y-3">
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <label className="text-xs font-semibold text-slate-700">
                          Question topic
                          <input
                            value={rule.title}
                            onChange={(event) =>
                              updateRule(index, { title: event.target.value })
                            }
                            maxLength={100}
                            placeholder="Order tracking"
                            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal outline-none focus:border-violet-400"
                          />
                        </label>
                        <label className="text-xs font-semibold text-slate-700">
                          Match phrases
                          <input
                            value={rule.terms.join(", ")}
                            onChange={(event) =>
                              updateRule(index, {
                                terms: event.target.value
                                  .split(",")
                                  .map((term) => term.trim())
                                  .filter(Boolean),
                              })
                            }
                            placeholder="track order, order status"
                            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal outline-none focus:border-violet-400"
                          />
                          <span className="mt-1 block text-[10px] font-normal text-slate-400">
                            Separate phrases with commas.
                          </span>
                        </label>
                      </div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Approved reply
                        <textarea
                          value={rule.replyText}
                          onChange={(event) =>
                            updateRule(index, { replyText: event.target.value })
                          }
                          rows={2}
                          maxLength={1024}
                          placeholder="Write the answer customers should receive…"
                          className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal leading-relaxed outline-none focus:border-violet-400"
                        />
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs text-slate-600">
                        <input
                          type="checkbox"
                          checked={rule.isActive}
                          onChange={(event) =>
                            updateRule(index, { isActive: event.target.checked })
                          }
                          className="accent-violet-600"
                        />
                        Rule active
                      </label>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${rule.title || "reply rule"}`}
                      onClick={() =>
                        setData((current) => ({
                          ...current,
                          rules: current.rules.filter(
                            (_, itemIndex) => itemIndex !== index
                          ),
                        }))
                      }
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save predefined replies"}
            </button>
          </div>
        </section>
      )}

      {section === "training" && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_0.85fr]">
          <section className="rounded-3xl border border-violet-100 bg-white p-5 shadow-[0_6px_24px_rgba(91,33,182,0.04)]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Teach your AI how to help
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Describe your business and give examples of replies your team approves.
                </p>
              </div>
              <button
                type="button"
                onClick={addExample}
                disabled={data.examples.length >= 30}
                className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2 text-xs font-semibold text-violet-700 hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                Add example
              </button>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">
                Reply tone
                <select
                  value={data.settings.tone}
                  onChange={(event) =>
                    updateSettings("tone", event.target.value as ReplyTone)
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal outline-none focus:border-violet-400"
                >
                  {Object.entries(TONE_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Business details
                <textarea
                  rows={3}
                  maxLength={3000}
                  value={data.settings.businessDescription}
                  onChange={(event) =>
                    updateSettings("businessDescription", event.target.value)
                  }
                  placeholder="What you sell, service area, hours, and policies…"
                  className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal outline-none focus:border-violet-400"
                />
              </label>
            </div>
            <label className="mt-3 block text-xs font-semibold text-slate-700">
              Instructions and boundaries
              <textarea
                rows={3}
                maxLength={2000}
                value={data.settings.instructions}
                onChange={(event) =>
                  updateSettings("instructions", event.target.value)
                }
                placeholder="Explain what the assistant should do, what it must avoid, and when it should ask a teammate."
                className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal leading-relaxed outline-none focus:border-violet-400"
              />
            </label>

            <div className="mt-4 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                Approved examples
              </h4>
              <span className="text-[11px] text-slate-500">
                {data.examples.length} of 30
              </span>
            </div>
            {data.examples.length === 0 ? (
              <div className="mt-3 rounded-2xl border border-dashed border-violet-200 bg-[#FBFAFF] p-5 text-center text-xs text-slate-500">
                Add a customer question and your preferred answer to guide the AI’s style.
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                {data.examples.map((example, index) => (
                  <div
                    key={example.id ?? `example-${index}`}
                    className="relative grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 p-4 sm:grid-cols-2"
                  >
                    <button
                      type="button"
                      aria-label="Remove example"
                      onClick={() =>
                        setData((current) => ({
                          ...current,
                          examples: current.examples.filter(
                            (_, itemIndex) => itemIndex !== index
                          ),
                        }))
                      }
                      className="absolute right-2 top-2 rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    <label className="text-xs font-semibold text-slate-700">
                      Customer asks
                      <textarea
                        rows={3}
                        maxLength={1000}
                        value={example.customerMessage}
                        onChange={(event) =>
                          updateExample(index, {
                            customerMessage: event.target.value,
                          })
                        }
                        placeholder="Do you deliver to Pune?"
                        className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 px-3 py-2 text-xs font-normal outline-none focus:border-violet-400"
                      />
                    </label>
                    <label className="text-xs font-semibold text-slate-700">
                      Approved reply
                      <textarea
                        rows={3}
                        maxLength={1024}
                        value={example.approvedReply}
                        onChange={(event) =>
                          updateExample(index, {
                            approvedReply: event.target.value,
                          })
                        }
                        placeholder="Yes, we deliver across Pune…"
                        className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 px-3 py-2 text-xs font-normal outline-none focus:border-violet-400"
                      />
                    </label>
                  </div>
                ))}
              </div>
            )}

            <label className="mt-4 block text-xs font-semibold text-slate-700">
              Human handoff keywords
              <input
                value={data.settings.handoffKeywords.join(", ")}
                onChange={(event) =>
                  updateSettings(
                    "handoffKeywords",
                    event.target.value
                      .split(",")
                      .map((word) => word.trim())
                      .filter(Boolean)
                  )
                }
                placeholder="human, agent, refund"
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-normal outline-none focus:border-violet-400"
              />
              <span className="mt-1 block text-[10px] font-normal text-slate-400">
                Messages matching these phrases go to a teammate for review.
              </span>
            </label>
            <label className="mt-3 block text-xs font-semibold text-slate-700">
              Handoff reply
              <textarea
                rows={2}
                maxLength={500}
                value={data.settings.handoffMessage}
                onChange={(event) =>
                  updateSettings("handoffMessage", event.target.value)
                }
                className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 px-3 py-2 text-xs font-normal outline-none focus:border-violet-400"
              />
            </label>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => void save()}
                disabled={saving}
                className="rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save AI training"}
              </button>
            </div>
          </section>

          <aside className="space-y-4">
            <div className="rounded-3xl border border-violet-100 bg-gradient-to-br from-white to-violet-50 p-5">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-violet-100 text-violet-700">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <h3 className="text-sm font-bold text-slate-900">
                  Safe reply rules
                </h3>
              </div>
              <ul className="mt-4 space-y-3 text-xs leading-relaxed text-slate-600">
                {[
                  "FAQs always take priority over generated replies.",
                  "AI uses your business facts and approved examples.",
                  "The assistant is told not to invent prices, stock, or order details.",
                  "Handoff phrases and low confidence route to your review queue.",
                ].map((item) => (
                  <li key={item} className="flex gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-3xl border border-violet-100 bg-white p-5">
              <div className="flex items-center gap-2">
                <Bot className="h-5 w-5 text-violet-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  AI service status
                </h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">
                {data.capabilities.aiServiceConfigured
                  ? "The service URL and token are set. Run a preview to confirm the Python service and model are reachable."
                  : "Configure the Python AI service URL and token, plus GEMINI_API_KEY in that service, to generate answers beyond your saved FAQ rules."}
              </p>
              <div
                className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${data.capabilities.aiServiceConfigured ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${data.capabilities.aiServiceConfigured ? "bg-emerald-500" : "bg-amber-500"}`}
                />
                {data.capabilities.aiServiceConfigured ? "Credentials set" : "Not configured"}
              </div>
            </div>
          </aside>
        </div>
      )}

      {section === "review" && (
        <section className="rounded-3xl border border-violet-100 bg-white p-5 shadow-[0_6px_24px_rgba(91,33,182,0.04)]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Reply review queue
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Approve or dismiss messages that need a person to decide.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadState()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 px-3 py-2 text-xs font-semibold text-violet-700 hover:bg-violet-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
          {pendingEvents.length === 0 ? (
            <div className="mt-5 rounded-2xl border border-dashed border-violet-200 bg-[#FBFAFF] px-5 py-12 text-center">
              <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500" />
              <p className="mt-2 text-sm font-semibold text-slate-800">
                You’re all caught up
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Messages that need approval will appear here.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {pendingEvents.map((event) => {
                const draft =
                  eventDrafts[event.id] ?? event.suggestedReply ?? "";
                return (
                  <article
                    key={event.id}
                    className="rounded-2xl border border-violet-100 bg-gradient-to-r from-white to-[#FBFAFF] p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                          <UserRound className="h-4 w-4" />
                        </span>
                        {event.contactWaId}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-slate-500">
                        <span className="rounded-full bg-amber-50 px-2 py-1 font-semibold text-amber-800">
                          {event.source === "HANDOFF"
                            ? "Human handoff"
                            : "Needs review"}
                        </span>
                        {event.confidence !== null && (
                          <span>
                            {Math.round(event.confidence * 100)}% confidence
                          </span>
                        )}
                        <time>{timeLabel(event.createdAt)}</time>
                      </div>
                    </div>
                    <div className="mt-3 rounded-2xl bg-white p-3">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                        Customer message
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                        {event.customerMessage}
                      </p>
                    </div>
                    {event.errorCode && (
                      <p className="mt-2 text-[11px] text-amber-800">
                        {event.errorCode}
                      </p>
                    )}
                    <label className="mt-3 block text-[10px] font-bold uppercase tracking-wide text-slate-400">
                      Suggested reply
                      <textarea
                        rows={3}
                        value={draft}
                        onChange={(inputEvent) =>
                          setEventDrafts((current) => ({
                            ...current,
                            [event.id]: inputEvent.target.value,
                          }))
                        }
                        placeholder="No draft is available. Write a reply for your customer…"
                        className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal leading-relaxed text-slate-800 outline-none focus:border-violet-400"
                      />
                    </label>
                    <div className="mt-3 flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        disabled={handlingEvent === event.id}
                        onClick={() => void handleEvent(event.id, "dismiss")}
                        className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        disabled={handlingEvent === event.id || !draft.trim()}
                        onClick={() => void handleEvent(event.id, "send")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        {handlingEvent === event.id ? (
                          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        Approve and send
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {(section === "faqs" || section === "training" || section === "settings") && (
        <footer className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-100 bg-white/80 px-4 py-3">
          <p className="flex items-center gap-2 text-[11px] leading-relaxed text-slate-500">
            <ShieldCheck className="h-4 w-4 shrink-0 text-violet-600" />
            Reply mode and safety checks apply to messages in the next inbound events.
          </p>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-5 py-2.5 text-xs font-bold text-white shadow-[0_8px_18px_-8px_rgba(124,58,237,0.65)] disabled:opacity-50"
          >
            {saving ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            {saving ? "Saving…" : "Save automation"}
            <ChevronRight className="h-4 w-4" />
          </button>
        </footer>
      )}
    </div>
  );
}
