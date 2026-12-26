"use client";

import React from "react";
import Link from "next/link";
import {
  Bot,
  CheckCircle2,
  Copy,
  ExternalLink,
  MessageSquare,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { formatDateTime, type IntegrationItem, type SettingsOverviewPayload } from "@/components/settings/types";

export function ChannelsOverviewTab({
  overview,
  integrations,
  timezone,
  locale,
  onCopy,
}: {
  overview: SettingsOverviewPayload | null;
  integrations: IntegrationItem[];
  timezone: string;
  locale: string;
  onCopy: (label: string, value: string) => void;
}) {
  const otp = overview?.channels.otpSender;
  const ai = overview?.channels.aiReply;

  return (
    <div className="space-y-5">
      {/* OTP Sender + WhatsApp + AI Reply Status */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="jelly-card-mint space-y-3 rounded-[28px] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl border border-white bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-xs">
              <ShieldCheck className="h-4.5 w-4.5" />
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                otp?.tokenConfigured
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {otp?.tokenConfigured ? "Token Ready" : "Token Missing"}
            </span>
          </div>
          <div>
            <h3 className="jelly-text-display text-[18px] text-[#240B52]">
              WhatsApp OTP Sender
            </h3>
            <p className="text-[11px] font-medium text-emerald-950/70">
              Dedicated sender used for Quick Loyalty &amp; coupon OTP redemption.
            </p>
          </div>
          <div className="space-y-2 rounded-2xl bg-white/80 p-3 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-500">Phone ID</span>
              <button
                type="button"
                onClick={() => otp && onCopy("OTP Phone Number ID", otp.phoneNumberId)}
                className="inline-flex cursor-pointer items-center gap-1 font-mono font-bold text-[#240B52] hover:text-emerald-700"
              >
                {otp?.phoneNumberId || "—"} <Copy className="h-3 w-3" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-500">WABA ID</span>
              <button
                type="button"
                onClick={() => otp && onCopy("OTP WABA ID", otp.wabaId)}
                className="inline-flex cursor-pointer items-center gap-1 font-mono font-bold text-[#240B52] hover:text-emerald-700"
              >
                {otp?.wabaId || "—"} <Copy className="h-3 w-3" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-500">Template</span>
              <span className="font-bold text-slate-700">
                {otp?.templateName ? `${otp.templateName} (${otp.templateLanguage})` : "Text / default"}
              </span>
            </div>
          </div>
          {!otp?.tokenConfigured && (
            <p className="text-[10.5px] font-semibold text-amber-900">
              Set <code className="rounded bg-white/80 px-1">META_OTP_ACCESS_TOKEN</code> in your server environment to send live OTPs.
            </p>
          )}
        </div>

        <div className="jelly-card-sky space-y-3 rounded-[28px] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl border border-white bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-xs">
              <Smartphone className="h-4.5 w-4.5" />
            </span>
            <Link
              href="/integrations"
              className="inline-flex items-center gap-1 text-[11px] font-extrabold text-sky-800 hover:underline"
            >
              Manage <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
          <div>
            <h3 className="jelly-text-display text-[18px] text-[#240B52]">
              WhatsApp Connections
            </h3>
            <p className="text-[11px] font-medium text-sky-950/70">
              Cloud API &amp; linked QR device connectivity for broadcasts and replies.
            </p>
          </div>
          <div className="space-y-2 rounded-2xl bg-white/80 p-3 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-500">Cloud API</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                  overview?.channels.whatsappCloudConnected
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-200 text-slate-600"
                }`}
              >
                {overview?.channels.whatsappCloudConnected ? "Connected" : "Not Connected"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-500">Linked QR Devices</span>
              <span className="font-black text-[#240B52] tabular-nums">
                {overview?.channels.linkedWhatsAppDevices ?? 0} active
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-500">QR Bridge</span>
              <span className="font-bold text-slate-700">
                {ai?.bridgeConfigured ? "Configured" : ai?.qrSupported ? "Local" : "Unavailable"}
              </span>
            </div>
          </div>
        </div>

        <div className="jelly-card-violet space-y-3 rounded-[28px] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl border border-white bg-gradient-to-br from-violet-500 to-purple-600 text-white shadow-xs">
              <Bot className="h-4.5 w-4.5" />
            </span>
            <Link
              href="/automation"
              className="inline-flex items-center gap-1 text-[11px] font-extrabold text-violet-700 hover:underline"
            >
              Configure <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
          <div>
            <h3 className="jelly-text-display text-[18px] text-[#240B52]">
              AI Auto-Reply Engine
            </h3>
            <p className="text-[11px] font-medium text-violet-950/70">
              Live status of rules, tone, and Gemini / webhook readiness.
            </p>
          </div>
          <div className="space-y-2 rounded-2xl bg-white/80 p-3 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-500">Automation</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                  ai?.enabled
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-200 text-slate-600"
                }`}
              >
                {ai?.enabled ? `${ai.mode} ON` : "Paused"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-500">Tone / Confidence</span>
              <span className="font-bold text-[#240B52]">
                {ai?.tone || "FRIENDLY"} · {Math.round((ai?.confidenceThreshold ?? 0.78) * 100)}%
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-500">Rules / Examples</span>
              <span className="font-black text-[#240B52] tabular-nums">
                {ai?.activeRules ?? 0} / {ai?.activeExamples ?? 0}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              <span
                className={`rounded-full px-2 py-0.5 text-[9.5px] font-black ${
                  ai?.geminiConfigured ? "bg-violet-100 text-violet-800" : "bg-slate-100 text-slate-500"
                }`}
              >
                <Sparkles className="mr-0.5 inline h-2.5 w-2.5" />
                Gemini {ai?.geminiConfigured ? "Ready" : "Missing"}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[9.5px] font-black ${
                  ai?.webhookConfigured ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500"
                }`}
              >
                <MessageSquare className="mr-0.5 inline h-2.5 w-2.5" />
                Webhook {ai?.webhookConfigured ? "Ready" : "Missing"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* All 9 Integrations Directory */}
      <div className="jelly-surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="jelly-text-display text-[20px] text-[#240B52]">
              Connected Channels &amp; Integrations ({integrations.filter((i) => i.status === "CONNECTED").length}/{integrations.length})
            </h2>
            <p className="text-[11.5px] text-slate-500">
              API tokens are encrypted at rest. Manage OAuth or reconnect providers from Integrations.
            </p>
          </div>
          <Link
            href="/integrations"
            className="jelly-btn-violet jelly-pill-sans inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white"
          >
            Open Integrations <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {integrations.map((item) => {
            const connected = item.status === "CONNECTED";
            return (
              <div
                key={item.provider}
                className="jelly-hover-lift rounded-2xl border-2 border-white bg-white/80 p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[9.5px] font-extrabold text-violet-700">
                      {item.category}
                    </span>
                    <p className="mt-1 truncate text-sm font-black text-[#240B52]">
                      {item.name}
                    </p>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                      connected
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {connected && <CheckCircle2 className="h-3 w-3" />}
                    {connected ? "Connected" : "Off"}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                  {item.description}
                </p>
                <div className="mt-2.5 flex items-center justify-between text-[10px] font-semibold text-slate-400">
                  <span className="truncate pr-2">
                    {item.configPreview || (connected ? item.displayName : "Not configured")}
                  </span>
                  {item.lastSyncedAt && (
                    <span className="shrink-0">
                      {formatDateTime(item.lastSyncedAt, timezone, locale)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
