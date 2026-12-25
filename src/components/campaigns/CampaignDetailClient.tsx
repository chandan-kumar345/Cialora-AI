"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  MousePointerClick,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { CampaignPreviewPhone } from "@/components/campaigns/CampaignPreviewPhone";
import {
  AUDIENCE_FILTER_LABEL,
  CHANNEL_LABEL_MAP,
  CampaignDetailRecord,
  parseCampaignActions,
} from "@/components/campaigns/types";
import {
  CampaignThumbnail,
  RecordTelemetryModal,
} from "@/components/CampaignModals";
import {
  CampaignChannelCell,
  CampaignStatusPill,
  StatusBadge,
  TypeBadge,
} from "@/components/ChannelBadge";
import { PerformanceSplineChart } from "@/components/PerformanceCharts";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatCurrency, formatDate, formatNumber } from "@/lib/format";

interface BroadcastRecipientRow {
  key: string;
  name: string;
  target: string;
  status: string;
  provider?: string | null;
  error?: string | null;
  sentAt?: string | null;
}

export function CampaignDetailClient({ campaignId }: { campaignId: string }) {
  const router = useRouter();
  const { user } = useWorkspace();

  const [campaign, setCampaign] = useState<CampaignDetailRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [telemetryOpen, setTelemetryOpen] = useState(false);

  const [recipients, setRecipients] = useState<BroadcastRecipientRow[]>([]);
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok || !data.campaign) {
        setError(data.error ?? "Campaign not found.");
        return;
      }
      const detail = data.campaign as CampaignDetailRecord;
      setCampaign(detail);

      const latestBm = detail.bulkMessages?.[0];
      if (latestBm?.id) {
        setLoadingRecipients(true);
        try {
          const bmRes = await fetch(`/api/messaging/${latestBm.id}`, {
            cache: "no-store",
          });
          if (bmRes.ok) {
            const bmJson = await bmRes.json();
            setRecipients((bmJson.message?.recipients ?? []) as BroadcastRecipientRow[]);
          }
        } finally {
          setLoadingRecipients(false);
        }
      } else {
        setRecipients([]);
      }
    } catch {
      setError("Failed to load campaign details.");
    } finally {
      setLoading(false);
    }
  }, [campaignId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleLifecycle = async (
    action: "pause" | "resume" | "complete" | "duplicate" | "retry_failed"
  ) => {
    setBusyAction(action);
    setActionNotice(null);
    setError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Action failed.");
        return;
      }
      if (action === "duplicate" && data.campaign?.id) {
        router.push(`/campaigns/${data.campaign.id}/edit`);
        return;
      }
      if (action === "retry_failed" && data.dispatch) {
        setActionNotice(
          `Retry finished: ${data.dispatch.sent ?? 0} sent, ${data.dispatch.failed ?? 0} failed.`
        );
      } else if (action === "resume" && data.dispatch) {
        setActionNotice(
          `Resumed delivery: ${data.dispatch.sent ?? 0} sent, ${data.dispatch.failed ?? 0} failed.`
        );
      } else {
        setActionNotice(`Campaign updated (${action.replace("_", " ")}).`);
      }
      await loadDetail();
    } catch {
      setError("Network error while updating campaign.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleDelete = async () => {
    setBusyAction("delete");
    try {
      const res = await fetch(`/api/campaigns/${campaignId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        router.push("/campaigns");
        router.refresh();
      } else {
        const d = await res.json().catch(() => ({}));
        setError(d.error ?? "Could not delete campaign.");
      }
    } finally {
      setBusyAction(null);
    }
  };

  const chartSeries = useMemo(() => {
    return (campaign?.metricsDaily ?? []).map((m) => ({
      date: m.date,
      sent: m.sentCount,
      delivered: m.deliveredCount,
      clicks: m.clickCount,
      leads: m.leadCount,
      revenueCents: m.revenueCents,
    }));
  }, [campaign?.metricsDaily]);

  const parsedActions = useMemo(
    () => parseCampaignActions(campaign?.actionsJson),
    [campaign?.actionsJson]
  );

  if (loading) {
    return (
      <div className="jelly-surface flex min-h-[420px] flex-col items-center justify-center gap-3 p-10">
        <Loader2 className="h-7 w-7 animate-spin text-violet-600" />
        <p className="text-sm font-bold text-slate-700">
          Loading campaign command center...
        </p>
      </div>
    );
  }

  if (!campaign) {
    return (
      <div className="jelly-surface mx-auto max-w-xl p-10 text-center">
        <AlertTriangle className="mx-auto h-9 w-9 text-rose-500" />
        <h1 className="jelly-text-display mt-3 text-2xl text-slate-900">
          Campaign not found
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {error ?? "This campaign may have been deleted or belongs to another workspace."}
        </p>
        <Link
          href="/campaigns"
          className="jelly-pill-active mt-5 inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Campaigns</span>
        </Link>
      </div>
    );
  }

  const latestBm = campaign.bulkMessages?.[0] ?? null;
  const deliveryRate =
    campaign.sentCount > 0
      ? Math.round((campaign.deliveredCount / campaign.sentCount) * 1000) / 10
      : 0;
  const ctr =
    campaign.deliveredCount > 0
      ? Math.round((campaign.clickCount / campaign.deliveredCount) * 1000) / 10
      : 0;
  const roi =
    campaign.budgetCents > 0
      ? Math.round(((campaign.revenueCents - campaign.budgetCents) / campaign.budgetCents) * 100)
      : null;

  return (
    <div className="space-y-5 pb-12">
      {/* Header Banner */}
      <div className="jelly-studio-canvas space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <Link
              href="/campaigns"
              className="jelly-btn-icon mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-violet-700"
              aria-label="Back to campaigns"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <CampaignThumbnail
              campaign={campaign}
              className="h-16 w-24 rounded-2xl border-2 border-white shadow-md"
            />
            <div className="min-w-0">
              <h1 className="jelly-text-display text-2xl leading-tight text-[#1E103D] sm:text-3xl">
                {campaign.name}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <CampaignChannelCell channel={campaign.channel} />
                <TypeBadge type={campaign.type} />
                <CampaignStatusPill status={campaign.status} />
                {(campaign.scheduledAt || campaign.startedAt) && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-1 text-[11px] font-bold text-slate-600 shadow-2xs">
                    <Calendar className="h-3 w-3 text-violet-600" />
                    <span>
                      {campaign.status === "SCHEDULED" ? "Scheduled" : "Started"}{" "}
                      {formatDate(
                        (campaign.status === "SCHEDULED"
                          ? campaign.scheduledAt
                          : campaign.startedAt ?? campaign.scheduledAt)!,
                        user.timezone,
                        user.locale
                      )}
                    </span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/campaigns/${campaign.id}/edit`}
              className="jelly-btn-violet inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs text-white"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit in Studio</span>
            </Link>

            {(campaign.status === "ACTIVE" || campaign.status === "SCHEDULED") && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleLifecycle("pause")}
                className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs"
              >
                <Pause className="h-3.5 w-3.5 text-amber-600" />
                <span>Pause</span>
              </button>
            )}

            {(campaign.status === "PAUSED" || campaign.status === "DRAFT") && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleLifecycle("resume")}
                className="jelly-pill-mint inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{campaign.status === "PAUSED" ? "Resume" : "Activate"}</span>
              </button>
            )}

            {campaign.status !== "COMPLETED" && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleLifecycle("complete")}
                className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-sky-600" />
                <span>Complete</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setTelemetryOpen(true)}
              className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs"
            >
              <Activity className="h-3.5 w-3.5 text-violet-600" />
              <span>Log Telemetry</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleLifecycle("duplicate")}
              className="jelly-btn-icon cursor-pointer rounded-full p-2.5 text-violet-700"
              title="Duplicate campaign"
            >
              <Copy className="h-4 w-4" />
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleDelete}
              className="jelly-btn-icon cursor-pointer rounded-full p-2.5 text-rose-600"
              title="Delete campaign"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="jelly-card-violet rounded-[24px] p-4">
            <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-slate-600">
              <span>Sent</span>
              <Send className="h-4 w-4 text-violet-600" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
              {formatNumber(campaign.sentCount, user.locale)}
            </div>
            <div className="mt-0.5 text-[10.5px] font-semibold text-slate-500">
              Total attempts
            </div>
          </div>

          <div className="jelly-card-mint rounded-[24px] p-4">
            <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-slate-600">
              <span>Delivered</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
              {formatNumber(campaign.deliveredCount, user.locale)}
            </div>
            <div className="mt-0.5 text-[10.5px] font-semibold text-emerald-700">
              {deliveryRate}% delivery rate
            </div>
          </div>

          <div className="jelly-card-sky rounded-[24px] p-4">
            <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-slate-600">
              <span>Clicks</span>
              <MousePointerClick className="h-4 w-4 text-sky-600" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
              {formatNumber(campaign.clickCount, user.locale)}
            </div>
            <div className="mt-0.5 text-[10.5px] font-semibold text-sky-700">
              {ctr}% CTR
            </div>
          </div>

          <div className="jelly-card-amber rounded-[24px] p-4">
            <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-slate-600">
              <span>Leads</span>
              <Users className="h-4 w-4 text-amber-600" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
              {formatNumber(campaign.leadCount, user.locale)}
            </div>
            <div className="mt-0.5 text-[10.5px] font-semibold text-amber-800">
              {campaign.leads.length} linked CRM rows
            </div>
          </div>

          <div className="jelly-card-rose rounded-[24px] p-4">
            <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-slate-600">
              <span>Revenue</span>
              <Wallet className="h-4 w-4 text-rose-600" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
              {formatCurrency(campaign.revenueCents, user.currency, user.locale)}
            </div>
            <div className="mt-0.5 text-[10.5px] font-semibold text-rose-700">
              {roi !== null
                ? `${roi >= 0 ? "+" : ""}${roi}% ROI vs ${formatCurrency(campaign.budgetCents, user.currency, user.locale)}`
                : `Budget: ${formatCurrency(campaign.budgetCents, user.currency, user.locale)}`}
            </div>
          </div>
        </div>
      </div>

      {/* Action feedback alerts */}
      {actionNotice && (
        <div className="flex items-center justify-between rounded-2xl border-2 border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            {actionNotice}
          </span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-emerald-600 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}
      {error && (
        <div className="rounded-2xl border-2 border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
          {error}
        </div>
      )}

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-8">
          {/* Performance Timeline Chart */}
          <div className="jelly-surface p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="jelly-text-display text-xl text-slate-900">
                  Performance Timeline
                </h2>
                <p className="text-xs text-slate-500">
                  Daily sent, delivered &amp; click metrics isolated to this campaign.
                </p>
              </div>
              <button
                type="button"
                onClick={loadDetail}
                className="jelly-btn-icon cursor-pointer rounded-full p-2 text-violet-700"
                aria-label="Refresh metrics"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
            <PerformanceSplineChart
              series={chartSeries}
              hasData={chartSeries.length > 0}
              locale={user.locale}
              timezone={user.timezone}
            />
          </div>

          {/* Linked Broadcast Delivery Log */}
          {latestBm && (
            <div className="jelly-surface space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="jelly-text-display text-xl text-slate-900">
                      Broadcast Delivery Log
                    </h2>
                    <StatusBadge status={latestBm.status} />
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-slate-600">
                    Audience:{" "}
                    <strong>
                      {AUDIENCE_FILTER_LABEL[latestBm.audienceFilter] ??
                        latestBm.audienceFilter}
                    </strong>{" "}
                    · Route: <strong>{latestBm.providerMode}</strong>
                    {latestBm.templateName
                      ? ` · Template: ${latestBm.templateName}`
                      : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {latestBm.failedCount > 0 && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleLifecycle("retry_failed")}
                      className="jelly-btn-rose inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Retry {latestBm.failedCount} Failed</span>
                    </button>
                  )}
                  <Link
                    href="/messaging"
                    className="jelly-pill inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs"
                  >
                    <span>Open Bulk Messaging</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              {latestBm.lastError && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800">
                  Latest provider note: {latestBm.lastError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  { label: "Recipients", val: latestBm.recipientCount, cls: "jelly-card-violet" },
                  { label: "Delivered", val: latestBm.deliveredCount, cls: "jelly-card-mint" },
                  { label: "Pending", val: latestBm.pendingCount, cls: "jelly-card-amber" },
                  { label: "Failed", val: latestBm.failedCount, cls: "jelly-card-rose" },
                ].map((box) => (
                  <div
                    key={box.label}
                    className={`${box.cls} rounded-2xl p-3 text-center`}
                  >
                    <div className="text-[10.5px] font-bold uppercase text-slate-600">
                      {box.label}
                    </div>
                    <div className="mt-0.5 text-lg font-black text-slate-900 tabular-nums">
                      {formatNumber(box.val, user.locale)}
                    </div>
                  </div>
                ))}
              </div>

              {loadingRecipients ? (
                <p className="py-6 text-center text-xs font-semibold text-slate-400">
                  Loading recipient log...
                </p>
              ) : recipients.length > 0 ? (
                <div className="max-h-72 overflow-auto rounded-2xl border border-violet-100 bg-white">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-violet-50/95">
                      <tr>
                        <th className="px-3.5 py-2.5 font-extrabold text-slate-700">
                          Recipient
                        </th>
                        <th className="px-3.5 py-2.5 font-extrabold text-slate-700">
                          Contact
                        </th>
                        <th className="px-3.5 py-2.5 font-extrabold text-slate-700">
                          Status
                        </th>
                        <th className="px-3.5 py-2.5 font-extrabold text-slate-700">
                          Detail
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-violet-50">
                      {recipients.slice(0, 100).map((r) => (
                        <tr key={r.key}>
                          <td className="px-3.5 py-2.5 font-bold text-slate-900">
                            {r.name}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-600">
                            {r.target}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <StatusBadge status={r.status} />
                          </td>
                          <td className="px-3.5 py-2.5 text-[11px] text-slate-500">
                            {r.error
                              ? r.error
                              : r.sentAt
                                ? formatDate(r.sentAt, user.timezone, user.locale)
                                : r.provider ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  No recipient rows queued yet for this broadcast.
                </p>
              )}
            </div>
          )}

          {/* Attributed CRM Leads */}
          <div className="jelly-surface space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="jelly-text-display text-xl text-slate-900">
                  Attributed CRM Leads
                </h2>
                <p className="text-xs text-slate-500">
                  Leads linked directly to this campaign inside Leads CRM.
                </p>
              </div>
              <Link
                href="/leads"
                className="jelly-pill inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs"
              >
                <span>Open Leads CRM</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>

            {campaign.leads.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-violet-200 bg-violet-50/40 px-5 py-8 text-center text-xs font-semibold text-slate-500">
                No CRM leads attributed to this campaign yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {campaign.leads.map((lead) => (
                  <div
                    key={lead.id}
                    className="jelly-card-violet flex items-center justify-between gap-3 rounded-2xl p-3.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-extrabold text-slate-900">
                        {lead.fullName}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">
                        {lead.phone || lead.email || lead.company || lead.sourceChannel}
                      </div>
                    </div>
                    <StatusBadge status={lead.stage} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Live Creative Preview */}
        <div className="xl:sticky xl:top-6 xl:col-span-4">
          <div className="jelly-card-violet rounded-[32px] p-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="jelly-text-display text-lg text-[#1E103D]">
                  Creative Snapshot
                </h2>
                <p className="text-[11px] font-semibold text-slate-600">
                  {CHANNEL_LABEL_MAP[campaign.channel] ?? campaign.channel}
                </p>
              </div>
              <Link
                href={`/campaigns/${campaign.id}/edit`}
                className="text-xs font-extrabold text-violet-700 hover:underline"
              >
                Edit
              </Link>
            </div>

            <CampaignPreviewPhone
              workspaceName={user.workspaceName}
              channel={campaign.channel}
              type={campaign.type}
              name={campaign.name}
              subject={latestBm?.subject ?? undefined}
              description={campaign.description ?? latestBm?.body ?? ""}
              footerText={campaign.footerText ?? undefined}
              mediaType={campaign.mediaType}
              mediaUrl={campaign.mediaUrl}
              actions={parsedActions}
              locale={user.locale}
              timezone={user.timezone}
              templateName={latestBm?.templateName ?? null}
            />
          </div>
        </div>
      </div>

      <RecordTelemetryModal
        campaign={telemetryOpen ? campaign : null}
        currency={user.currency}
        onClose={() => setTelemetryOpen(false)}
        onRecorded={loadDetail}
      />
    </div>
  );
}
