"use client";

import React, { useState } from "react";
import {
  Bot,
  Calendar,
  Database,
  GitBranch,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Zap,
} from "lucide-react";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatDate } from "@/lib/format";
import type { WorkflowItem } from "./types";

const TRIGGERS = [
  { id: "SCHEDULE_POST", label: "Schedule Post" },
  { id: "RECURRING_SCHEDULE", label: "Recurring Schedule" },
  { id: "NEW_CONTENT_ADDED", label: "New Content Added" },
  { id: "LEAD_CREATED", label: "New Lead Created" },
  { id: "CAMPAIGN_LAUNCHED", label: "Campaign Launched" },
] as const;

const CHANNELS = [
  { id: "INSTAGRAM_AND_FACEBOOK", label: "Instagram & Facebook" },
  { id: "INSTAGRAM", label: "Instagram" },
  { id: "FACEBOOK", label: "Facebook" },
  { id: "WHATSAPP", label: "WhatsApp" },
  { id: "EMAIL", label: "Email" },
  { id: "SMS", label: "SMS" },
  { id: "INTERNAL_ALERT", label: "Team Alert" },
] as const;

export default function WorkflowsPanel({
  workflows,
  onChanged,
  onNotify,
}: {
  workflows: WorkflowItem[];
  onChanged: () => Promise<void> | void;
  onNotify: (tone: "ok" | "err", text: string) => void;
}) {
  const { user } = useWorkspace();
  const [name, setName] = useState("");
  const [triggerType, setTriggerType] = useState<string>("LEAD_CREATED");
  const [actionChannel, setActionChannel] = useState<string>("WHATSAPP");
  const [actionTemplate, setActionTemplate] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !actionTemplate.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/automation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          triggerType,
          actionChannel,
          actionTemplate: actionTemplate.trim(),
          isActive: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Unable to create workflow.");
      setName("");
      setActionTemplate("");
      onNotify("ok", `Workflow "${data.workflow.name}" activated.`);
      await onChanged();
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Create failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (wf: WorkflowItem) => {
    setBusyId(wf.id);
    try {
      const res = await fetch(`/api/automation/${wf.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !wf.isActive }),
      });
      if (!res.ok) throw new Error("Failed to toggle workflow.");
      await onChanged();
    } catch {
      onNotify("err", "Unable to update workflow status.");
    } finally {
      setBusyId(null);
    }
  };

  const handleRun = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/automation/${id}/trigger`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Run failed.");
      onNotify("ok", "Workflow executed and logged in notifications.");
      await onChanged();
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Run failed.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/automation/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed.");
      await onChanged();
    } catch {
      onNotify("err", "Could not delete workflow.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Live System Architecture Card */}
      <section className="rounded-[26px] border border-violet-100 bg-gradient-to-r from-[#140D33] via-[#261459] to-[#4C1D95] p-5 text-white shadow-[0_14px_34px_rgba(38,20,89,0.2)] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-violet-200">
              Automation System Architecture
            </p>
            <h3 className="mt-0.5 text-lg font-extrabold tracking-tight">
              Unified Social + WhatsApp + AI Pipeline
            </h3>
          </div>
          <span className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold text-violet-100">
            Strictly user-isolated
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4">
          {[
            {
              icon: Calendar,
              title: "1. Post Scheduler",
              sub: "IG & FB composer → Meta Graph API v27.0",
            },
            {
              icon: Database,
              title: "2. Command Queue",
              sub: "MongoDB Atlas · AES-256-GCM creds",
            },
            {
              icon: Zap,
              title: "3. Baileys Daemon",
              sub: "Vercel Daemon (1Gi) · live QR & socket",
            },
            {
              icon: Bot,
              title: "4. AI Reply Engine",
              sub: "Handoff → FAQ → FastAPI Gemini",
            },
          ].map((node) => {
            const Icon = node.icon;
            return (
              <div
                key={node.title}
                className="rounded-2xl border border-white/15 bg-white/10 p-3.5 backdrop-blur-sm"
              >
                <Icon className="h-4.5 w-4.5 text-fuchsia-300" />
                <p className="mt-2 text-xs font-extrabold">{node.title}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-violet-100/80">
                  {node.sub}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Rule Builder */}
        <form
          onSubmit={handleCreate}
          className="xl:col-span-5 space-y-3.5 rounded-[26px] border border-violet-100 bg-white p-5 shadow-[0_8px_28px_rgba(91,33,182,0.05)]"
        >
          <div className="flex items-center gap-2">
            <GitBranch className="h-4.5 w-4.5 text-violet-600" />
            <h3 className="text-base font-extrabold text-[#140D33]">
              Create If → Then Rule
            </h3>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-bold text-slate-700">
              Rule Name
            </span>
            <input
              type="text"
              required
              maxLength={140}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="New Lead Instant WhatsApp Follow-Up"
              className="w-full rounded-xl border border-violet-100 bg-[#FAF9FF] px-3 py-2 text-sm focus:border-violet-400 focus:bg-white focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-bold text-slate-700">
              IF Trigger Occurs
            </span>
            <select
              value={triggerType}
              onChange={(e) => setTriggerType(e.target.value)}
              className="w-full rounded-xl border border-violet-100 bg-[#FAF9FF] px-3 py-2 text-sm focus:border-violet-400 focus:bg-white focus:outline-none"
            >
              {TRIGGERS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-bold text-slate-700">
              THEN Dispatch Via
            </span>
            <select
              value={actionChannel}
              onChange={(e) => setActionChannel(e.target.value)}
              className="w-full rounded-xl border border-violet-100 bg-[#FAF9FF] px-3 py-2 text-sm focus:border-violet-400 focus:bg-white focus:outline-none"
            >
              {CHANNELS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-bold text-slate-700">
              Action Template
            </span>
            <textarea
              rows={3}
              required
              maxLength={2000}
              value={actionTemplate}
              onChange={(e) => setActionTemplate(e.target.value)}
              placeholder="Hi {{name}}, thanks for reaching out! Our team will assist you shortly."
              className="w-full resize-none rounded-xl border border-violet-100 bg-[#FAF9FF] px-3 py-2 text-sm focus:border-violet-400 focus:bg-white focus:outline-none"
            />
          </label>

          <button
            type="submit"
            disabled={saving}
            className="cielora-gradient-btn inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white disabled:opacity-60"
          >
            {saving ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            Save &amp; Activate Rule
          </button>
        </form>

        {/* Active Rules List */}
        <section className="xl:col-span-7 rounded-[26px] border border-violet-100 bg-white p-5 shadow-[0_8px_28px_rgba(91,33,182,0.05)]">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-base font-extrabold text-[#140D33]">
              Saved Workflows ({workflows.length})
            </h3>
          </div>

          {workflows.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-violet-200 bg-[#FAF9FF] py-12 text-center">
              <Zap className="h-8 w-8 text-violet-300" />
              <p className="text-sm font-bold text-slate-800">No workflow rules yet</p>
              <p className="max-w-xs text-xs text-slate-500">
                Create your first trigger-to-action rule on the left to automate follow-ups and publishing logs.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {workflows.map((wf) => (
                <div
                  key={wf.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-100/80 bg-[#FCFBFF] p-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-extrabold text-slate-900">
                        {wf.name}
                      </p>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          wf.isActive
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {wf.isActive ? "Active" : "Paused"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      <strong className="text-slate-700">{wf.triggerType}</strong> →{" "}
                      <strong className="text-violet-700">{wf.actionChannel}</strong> ·{" "}
                      {wf.executionCount} run{wf.executionCount === 1 ? "" : "s"}
                      {wf.lastExecutedAt
                        ? ` · Last ${formatDate(
                            wf.lastExecutedAt,
                            user?.timezone || "UTC",
                            user?.locale || "en-US"
                          )}`
                        : ""}
                    </p>
                    <p className="mt-1 line-clamp-1 text-[11px] text-slate-500">
                      {wf.actionTemplate}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyId === wf.id || !wf.isActive}
                      onClick={() => void handleRun(wf.id)}
                      title="Run once now"
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-violet-700 disabled:opacity-45"
                    >
                      <Play className="h-3 w-3" />
                      Run
                    </button>
                    <button
                      type="button"
                      disabled={busyId === wf.id}
                      onClick={() => void handleToggle(wf)}
                      title={wf.isActive ? "Pause" : "Resume"}
                      className="cursor-pointer rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                    >
                      {wf.isActive ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === wf.id}
                      onClick={() => void handleDelete(wf.id)}
                      title="Delete"
                      className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50/70 p-1.5 text-rose-600 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
