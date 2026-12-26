"use client";

import React, { useState } from "react";
import {
  Check,
  Loader2,
  RotateCcw,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";

type AiChannel = "WHATSAPP" | "SMS" | "EMAIL";
type AiTone =
  | "FRIENDLY"
  | "PROMOTIONAL"
  | "URGENT"
  | "PROFESSIONAL"
  | "CASUAL"
  | "LUXURY";
type AiLanguage = "ENGLISH" | "HINGLISH" | "HINDI";
type RewriteStyle =
  | "FIX_GRAMMAR"
  | "SHORTER"
  | "PERSUASIVE"
  | "FRIENDLY"
  | "URGENT"
  | "ADD_EMOJIS"
  | "EXPAND"
  | "PROFESSIONAL";

interface AiVariant {
  angle: string;
  subject: string;
  description: string;
  footerText: string;
  ctaLabel: string;
}

const TONE_OPTIONS: Array<{ id: AiTone; label: string }> = [
  { id: "FRIENDLY", label: "Friendly" },
  { id: "PROMOTIONAL", label: "Promotional" },
  { id: "URGENT", label: "Urgent" },
  { id: "PROFESSIONAL", label: "Professional" },
  { id: "CASUAL", label: "Casual" },
  { id: "LUXURY", label: "Luxury" },
];

const LANGUAGE_OPTIONS: Array<{ id: AiLanguage; label: string }> = [
  { id: "ENGLISH", label: "English" },
  { id: "HINGLISH", label: "Hinglish" },
  { id: "HINDI", label: "Hindi" },
];

const REWRITE_PILLS: Array<{ id: RewriteStyle; label: string }> = [
  { id: "FIX_GRAMMAR", label: "Fix Grammar" },
  { id: "SHORTER", label: "Shorter" },
  { id: "PERSUASIVE", label: "Persuasive" },
  { id: "FRIENDLY", label: "Friendly" },
  { id: "URGENT", label: "Urgent" },
  { id: "ADD_EMOJIS", label: "Add Emojis" },
  { id: "EXPAND", label: "Expand" },
  { id: "PROFESSIONAL", label: "Professional" },
];

export function AiMessageWriter({
  channel,
  category,
  broadcastTitle,
  currentSubject,
  currentBody,
  currentFooter,
  onApply,
}: {
  channel: AiChannel;
  category: "MARKETING" | "UTILITY";
  broadcastTitle: string;
  currentSubject: string;
  currentBody: string;
  currentFooter: string;
  onApply: (draft: { subject?: string; body: string; footerText?: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"GENERATE" | "REWRITE">("GENERATE");
  const [prompt, setPrompt] = useState("");
  const [tone, setTone] = useState<AiTone>("FRIENDLY");
  const [language, setLanguage] = useState<AiLanguage>("ENGLISH");
  const [loading, setLoading] = useState(false);
  const [activeRewrite, setActiveRewrite] = useState<RewriteStyle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [variants, setVariants] = useState<AiVariant[]>([]);
  const [appliedIndex, setAppliedIndex] = useState<number | null>(null);
  const [previousDraft, setPreviousDraft] = useState<{
    subject: string;
    body: string;
    footerText: string;
  } | null>(null);

  const channelLabel =
    channel === "EMAIL" ? "Email" : channel === "SMS" ? "SMS" : "WhatsApp Message";

  const handleGenerate = async () => {
    setError(null);
    const effectivePrompt = prompt.trim() || broadcastTitle.trim();
    if (effectivePrompt.length < 2) {
      setError(
        channel === "EMAIL"
          ? "Tell AI what this email is about (e.g. 'Weekend sale for VIP buyers')."
          : "Tell AI what this message is about (e.g. 'New arrival launch offer')."
      );
      return;
    }

    setLoading(true);
    setAppliedIndex(null);
    try {
      const res = await fetch("/api/campaigns/ai-copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "GENERATE",
          name: broadcastTitle.trim() || effectivePrompt.slice(0, 80),
          channel,
          type: category,
          prompt: effectivePrompt,
          tone,
          language,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not generate AI copy. Please retry.");
        return;
      }
      const list = Array.isArray(data.variants) ? (data.variants as AiVariant[]) : [];
      setVariants(list);
      if (list.length === 0) {
        setError("AI returned no drafts. Try adding a little more detail.");
      }
    } catch {
      setError("Network error calling AI writer. Please retry.");
    } finally {
      setLoading(false);
    }
  };

  const handleRewrite = async (style: RewriteStyle) => {
    setError(null);
    if (currentBody.trim().length < 2) {
      setError("Write or generate a draft first before using AI polish.");
      return;
    }
    setPreviousDraft({
      subject: currentSubject,
      body: currentBody,
      footerText: currentFooter,
    });
    setActiveRewrite(style);
    setLoading(true);
    try {
      const res = await fetch("/api/campaigns/ai-copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "REWRITE",
          name: broadcastTitle.trim(),
          channel,
          type: category,
          tone,
          language,
          rewriteStyle: style,
          currentSubject,
          currentText: currentBody,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not polish copy. Please retry.");
        return;
      }
      onApply({
        subject: channel === "EMAIL" && data.subject ? String(data.subject) : undefined,
        body: String(data.description || currentBody),
        footerText: data.footerText ? String(data.footerText) : undefined,
      });
    } catch {
      setError("Network error calling AI editor. Please retry.");
    } finally {
      setLoading(false);
      setActiveRewrite(null);
    }
  };

  const applyVariant = (v: AiVariant, idx: number) => {
    setPreviousDraft({
      subject: currentSubject,
      body: currentBody,
      footerText: currentFooter,
    });
    onApply({
      subject: channel === "EMAIL" ? v.subject : undefined,
      body: v.description,
      footerText: !currentFooter.trim() && v.footerText ? v.footerText : undefined,
    });
    setAppliedIndex(idx);
  };

  const handleUndo = () => {
    if (!previousDraft) return;
    onApply({
      subject: channel === "EMAIL" ? previousDraft.subject : undefined,
      body: previousDraft.body,
      footerText: previousDraft.footerText,
    });
    setPreviousDraft(null);
    setAppliedIndex(null);
  };

  if (!open) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-violet-200/80 bg-gradient-to-r from-violet-50 via-pink-50 to-sky-50 px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-[11.5px] font-bold text-[#240B52]">
          <Sparkles className="h-4 w-4 shrink-0 text-fuchsia-600" />
          <span>
            Need help writing this {channelLabel}? Let AI draft or polish it in seconds.
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {previousDraft && (
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white px-3 py-1 text-[11px] font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
            >
              <RotateCcw className="h-3 w-3" />
              Undo
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="jelly-btn-violet jelly-pill-sans inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-extrabold text-white"
          >
            <Wand2 className="h-3.5 w-3.5" />
            Write with AI
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="jelly-card-violet space-y-3 rounded-2xl p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 to-violet-600 text-white shadow-xs">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <div>
            <p className="text-xs font-black text-[#240B52]">
              AI {channelLabel} Writer
            </p>
            <p className="text-[10px] font-medium text-violet-900/65">
              Powered by Gemini · uses your brand profile &amp; avoids fake numbers
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="jelly-segmented inline-flex p-0.5 text-[10.5px]">
            <button
              type="button"
              onClick={() => {
                setMode("GENERATE");
                setError(null);
              }}
              className={`cursor-pointer rounded-full px-2.5 py-1 font-extrabold transition ${
                mode === "GENERATE" ? "bg-[#240B52] text-white" : "text-violet-900"
              }`}
            >
              Draft New
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("REWRITE");
                setError(null);
              }}
              className={`cursor-pointer rounded-full px-2.5 py-1 font-extrabold transition ${
                mode === "REWRITE" ? "bg-[#240B52] text-white" : "text-violet-900"
              }`}
            >
              Polish Draft
            </button>
          </div>
          {previousDraft && (
            <button
              type="button"
              onClick={handleUndo}
              title="Restore previous text"
              className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10.5px] font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
            >
              <RotateCcw className="h-3 w-3" />
              Undo
            </button>
          )}
          <button
            type="button"
            aria-label="Close AI writer"
            onClick={() => setOpen(false)}
            className="cursor-pointer rounded-full p-1 text-violet-600 hover:bg-white/80"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Tone & Language */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <select
          value={tone}
          onChange={(e) => setTone(e.target.value as AiTone)}
          aria-label="AI tone"
          className="rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#240B52]"
        >
          {TONE_OPTIONS.map((t) => (
            <option key={t.id} value={t.id}>
              Tone: {t.label}
            </option>
          ))}
        </select>
        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value as AiLanguage)}
          aria-label="AI language"
          className="rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#240B52]"
        >
          {LANGUAGE_OPTIONS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
        <span className="col-span-2 hidden items-center justify-end text-[10.5px] font-semibold text-violet-900/65 sm:flex">
          {channel === "EMAIL"
            ? "Writes both Subject Line & Email Body"
            : channel === "SMS"
              ? "Auto-sized for crisp SMS delivery (≤150 chars)"
              : "Formats WhatsApp *bold* lines & merge tags"}
        </span>
      </div>

      {mode === "GENERATE" ? (
        <div className="space-y-2.5">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleGenerate();
                }
              }}
              placeholder={
                channel === "EMAIL"
                  ? "Describe your email (e.g. Festive launch announcement for loyal customers)..."
                  : "Describe your message (e.g. Weekend cashback offer & invite back)..."
              }
              className="flex-1 rounded-xl border border-violet-200 bg-white px-3 py-2 text-xs text-[#240B52] placeholder:text-violet-400 focus:border-violet-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleGenerate()}
              className="cielora-gradient-btn jelly-pill-sans inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {loading ? "Writing..." : "Generate 3 Drafts"}
            </button>
          </div>

          {variants.length > 0 && (
            <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
              {variants.map((v, idx) => {
                const isApplied = appliedIndex === idx;
                return (
                  <div
                    key={`${v.angle}-${idx}`}
                    className={`flex flex-col justify-between gap-2 rounded-2xl border-2 p-3 transition ${
                      isApplied
                        ? "border-emerald-400 bg-emerald-50/90"
                        : "border-white bg-white/90 hover:border-violet-300"
                    }`}
                  >
                    <div className="space-y-1.5">
                      <span className="inline-block rounded-full bg-violet-100 px-2 py-0.5 text-[9.5px] font-black text-violet-800">
                        {v.angle}
                      </span>
                      {channel === "EMAIL" && v.subject && (
                        <p className="text-[11px] font-extrabold text-[#240B52]">
                          Subj: {v.subject}
                        </p>
                      )}
                      <p className="whitespace-pre-wrap text-[11px] leading-snug text-slate-700">
                        {v.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => applyVariant(v, idx)}
                      className={`inline-flex w-full cursor-pointer items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-extrabold transition ${
                        isApplied
                          ? "bg-emerald-600 text-white"
                          : "bg-violet-100 text-violet-800 hover:bg-violet-200"
                      }`}
                    >
                      {isApplied ? (
                        <>
                          <Check className="h-3 w-3" />
                          Applied
                        </>
                      ) : channel === "EMAIL" ? (
                        "Use Subject & Body"
                      ) : (
                        "Use This Draft"
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-[10.5px] font-semibold text-violet-900/75">
            One-click polish on your current {channelLabel} draft (keeps merge tags like {"{{first_name}}"}):
          </p>
          <div className="flex flex-wrap gap-1.5">
            {REWRITE_PILLS.map((pill) => {
              const busy = loading && activeRewrite === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  disabled={loading}
                  onClick={() => void handleRewrite(pill.id)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-violet-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#240B52] hover:bg-violet-100 disabled:opacity-55"
                >
                  {busy && <Loader2 className="h-3 w-3 animate-spin text-violet-600" />}
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {error && (
        <p className="rounded-xl bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}
