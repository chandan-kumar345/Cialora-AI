"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Hash,
  Layers,
  Loader2,
  MessageCircle,
  Search,
  Send,
  Smartphone,
  UploadCloud,
  Users,
  Wallet,
  X,
} from "lucide-react";
import {
  AudiencePreviewResponse,
  CampaignHubItem,
  CrmLeadOption,
  MessagingCapabilitiesPayload,
  convertLocalDateTimeToIso,
  getDefaultScheduleLocalInputs,
} from "@/components/campaigns/types";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatCurrency, formatNumber } from "@/lib/format";

type RecipientTab = "NUMBERS" | "CRM" | "GROUPS";
type GroupFilter =
  | "ALL_LEADS"
  | "NEW_LEADS"
  | "CONTACTED_LEADS"
  | "QUALIFIED_LEADS"
  | "PROPOSAL_LEADS"
  | "WON_LEADS"
  | "TAG_FILTER";

interface WalletState {
  currency: string;
  balanceCents: number;
  marketingRateCents: number;
  utilityRateCents: number;
}

const STAGE_GROUPS: Array<{ value: Exclude<GroupFilter, "TAG_FILTER">; label: string; stageKey?: string }> = [
  { value: "ALL_LEADS", label: "All CRM Leads" },
  { value: "NEW_LEADS", label: "New Leads", stageKey: "NEW" },
  { value: "CONTACTED_LEADS", label: "Contacted", stageKey: "CONTACTED" },
  { value: "QUALIFIED_LEADS", label: "Qualified", stageKey: "QUALIFIED" },
  { value: "PROPOSAL_LEADS", label: "Proposal Sent", stageKey: "PROPOSAL" },
  { value: "WON_LEADS", label: "Won Customers", stageKey: "WON" },
];

export function SendCampaignModal({
  campaign,
  onClose,
  onSent,
}: {
  campaign: CampaignHubItem | null;
  onClose: () => void;
  onSent: (summaryText: string) => void;
}) {
  const { user } = useWorkspace();
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const [capabilities, setCapabilities] = useState<MessagingCapabilitiesPayload | null>(null);
  const [crmLeads, setCrmLeads] = useState<CrmLeadOption[]>([]);
  const [walletState, setWalletState] = useState<WalletState | null>(null);

  const [channelMode, setChannelMode] = useState<"CLOUD_API" | "QR_DEVICE">("CLOUD_API");
  const [deviceSessionId, setDeviceSessionId] = useState<string>("");
  const [tab, setTab] = useState<RecipientTab>("NUMBERS");

  // Numbers tab
  const [numbersText, setNumbersText] = useState("");
  // CRM tab
  const [crmMode, setCrmMode] = useState<"ALL" | "SELECTED">("ALL");
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const [leadSearch, setLeadSearch] = useState("");
  // Groups tab
  const [groupFilter, setGroupFilter] = useState<GroupFilter>("ALL_LEADS");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);

  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [headerImageUrl, setHeaderImageUrl] = useState("");
  const [sendMode, setSendMode] = useState<"SEND_NOW" | "SCHEDULE">("SEND_NOW");
  const defaultSched = useMemo(
    () => getDefaultScheduleLocalInputs(user.timezone),
    [user.timezone]
  );
  const [scheduleDate, setScheduleDate] = useState(defaultSched.date);
  const [scheduleTime, setScheduleTime] = useState(defaultSched.time);

  const [preview, setPreview] = useState<AudiencePreviewResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shortageInfo, setShortageInfo] = useState<{
    availableCents: number;
    requiredCents: number;
    shortageCents: number;
    currency: string;
  } | null>(null);

  const isApproved = campaign?.metaTemplate?.status?.toUpperCase() === "APPROVED";
  const category =
    campaign?.metaTemplate?.category === "UTILITY" ||
    campaign?.type === "UTILITY" ||
    campaign?.type === "TRANSACTIONAL"
      ? "UTILITY"
      : "MARKETING";

  // Hydrate channels, CRM leads, and live wallet balance when modal opens
  useEffect(() => {
    if (!campaign) return;
    setError(null);
    setShortageInfo(null);
    setHeaderImageUrl(
      campaign.mediaUrl && campaign.mediaUrl.startsWith("https://")
        ? campaign.mediaUrl
        : ""
    );

    let active = true;
    (async () => {
      try {
        const [capRes, leadsRes, walRes] = await Promise.all([
          fetch("/api/messaging/capabilities", { cache: "no-store" }),
          fetch("/api/leads", { cache: "no-store" }),
          fetch("/api/wallet", { cache: "no-store" }),
        ]);
        if (!active) return;
        if (capRes.ok) {
          const cap = (await capRes.json()) as MessagingCapabilitiesPayload;
          setCapabilities(cap);
          if (cap.channels.whatsappQrDevices.length > 0) {
            const preferredDev = campaign.metaTemplate?.deviceSessionId;
            const matchedDev = cap.channels.whatsappQrDevices.find((d) => d.id === preferredDev);
            setDeviceSessionId(matchedDev?.id || cap.channels.whatsappQrDevices[0].id);
          }
          const savedMode = campaign.metaTemplate?.providerMode;
          if (savedMode === "QR_DEVICE" && cap.channels.whatsappQrDevices.length > 0) {
            setChannelMode("QR_DEVICE");
          } else if (
            (!isApproved || !cap.channels.whatsappCloud.connected) &&
            cap.channels.whatsappQrDevices.length > 0
          ) {
            setChannelMode("QR_DEVICE");
          } else {
            setChannelMode("CLOUD_API");
          }
        }
        if (leadsRes.ok) {
          const lData = await leadsRes.json();
          setCrmLeads((lData.leads ?? []) as CrmLeadOption[]);
        }
        if (walRes.ok) {
          const wData = await walRes.json();
          const cur = wData.wallet?.currency || user.currency;
          const pricing = wData.capabilities?.messagingPricing;
          setWalletState({
            currency: cur,
            balanceCents: wData.wallet?.balanceCents ?? 0,
            marketingRateCents: pricing?.marketingRateCents ?? (cur === "INR" ? 90 : 2),
            utilityRateCents: pricing?.utilityRateCents ?? (cur === "INR" ? 25 : 1),
          });
        }
      } catch {
        // Non-blocking
      }
    })();
    return () => {
      active = false;
    };
  }, [campaign, isApproved, user.currency]);

  // Debounced recipient validation preview
  useEffect(() => {
    if (!campaign) return;
    const audienceFilter =
      tab === "NUMBERS"
        ? "CUSTOM_LIST"
        : tab === "CRM"
          ? crmMode === "SELECTED"
            ? "SELECTED_LEADS"
            : "ALL_LEADS"
          : groupFilter;

    const timer = window.setTimeout(async () => {
      setLoadingPreview(true);
      try {
        const res = await fetch("/api/messaging/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            channel: "WHATSAPP",
            audienceFilter,
            tags: selectedTags,
            leadIds: selectedLeadIds,
            customContactsText: tab === "NUMBERS" ? numbersText : null,
            skipDuplicates,
            body: campaign.description || "",
          }),
        });
        if (res.ok) {
          setPreview((await res.json()) as AudiencePreviewResponse);
        }
      } finally {
        setLoadingPreview(false);
      }
    }, 240);
    return () => window.clearTimeout(timer);
  }, [
    campaign,
    tab,
    numbersText,
    crmMode,
    selectedLeadIds,
    groupFilter,
    selectedTags,
    skipDuplicates,
  ]);

  const filteredLeads = useMemo(() => {
    const q = leadSearch.trim().toLowerCase();
    return crmLeads.filter((l) => {
      if (!l.phone) return false;
      if (!q) return true;
      return (
        l.fullName.toLowerCase().includes(q) ||
        (l.phone ?? "").toLowerCase().includes(q) ||
        (l.company ?? "").toLowerCase().includes(q) ||
        (l.tags ?? "").toLowerCase().includes(q)
      );
    });
  }, [crmLeads, leadSearch]);

  if (!campaign) return null;

  const currency = walletState?.currency || user.currency;
  const unitRateCents =
    channelMode === "CLOUD_API"
      ? category === "UTILITY"
        ? walletState?.utilityRateCents ?? (currency === "INR" ? 25 : 1)
        : walletState?.marketingRateCents ?? (currency === "INR" ? 90 : 2)
      : 0;
  const recipientCount = preview?.recipientCount ?? 0;
  const estimatedCostCents = recipientCount * unitRateCents;
  const availableBalance = walletState?.balanceCents ?? 0;
  const insufficientBalance =
    channelMode === "CLOUD_API" && estimatedCostCents > 0 && availableBalance < estimatedCostCents;

  const cloudConnected = Boolean(capabilities?.channels.whatsappCloud.connected);
  const qrDevices = capabilities?.channels.whatsappQrDevices ?? [];

  const handleCsvPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setNumbersText((prev) => (prev.trim() ? `${prev.trim()}\n${text}` : text).slice(0, 120_000));
    e.target.value = "";
  };

  const handleSend = async () => {
    setError(null);
    setShortageInfo(null);

    if (recipientCount === 0) {
      setError("Add at least one valid WhatsApp number (with country code, e.g. +919876543210).");
      return;
    }

    let scheduledIso: string | null = null;
    if (sendMode === "SCHEDULE") {
      scheduledIso = convertLocalDateTimeToIso(scheduleDate, scheduleTime, user.timezone);
      if (!scheduledIso) {
        setError("Pick a valid future schedule date and time.");
        return;
      }
    }

    setSending(true);
    try {
      const res = await fetch(`/api/campaigns/${campaign.id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelMode,
          deviceSessionId: channelMode === "QR_DEVICE" ? deviceSessionId || null : null,
          recipientSource: tab,
          numbersText: tab === "NUMBERS" ? numbersText : null,
          crmMode,
          leadIds: tab === "CRM" && crmMode === "SELECTED" ? selectedLeadIds : [],
          groupFilter,
          tags: tab === "GROUPS" && groupFilter === "TAG_FILTER" ? selectedTags : [],
          skipDuplicates,
          headerImageUrl: headerImageUrl.trim() || null,
          sendMode,
          scheduledAt: scheduledIso,
        }),
      });
      const data = await res.json();
      if (res.status === 402 || data.code === "INSUFFICIENT_WALLET") {
        setShortageInfo({
          availableCents: data.availableCents ?? availableBalance,
          requiredCents: data.requiredCents ?? estimatedCostCents,
          shortageCents: data.shortageCents ?? Math.max(0, estimatedCostCents - availableBalance),
          currency: data.currency || currency,
        });
        setError(data.error ?? "Insufficient wallet balance.");
        return;
      }
      if (!res.ok) {
        setError(data.error ?? "Failed to send campaign.");
        return;
      }
      if (sendMode === "SCHEDULE") {
        onSent(`Scheduled "${campaign.name}" for ${recipientCount} recipient(s).`);
      } else {
        const d = data.dispatch;
        const billed = d?.billedCents ?? 0;
        const billedStr =
          billed > 0 ? ` · Charged ${formatCurrency(billed, currency, user.locale)} from Wallet` : "";
        onSent(
          `Sent "${campaign.name}": ${d?.deliveredCount ?? 0} delivered, ${d?.failedCount ?? 0} failed${billedStr}.`
        );
      }
      onClose();
    } catch {
      setError("Network error while dispatching campaign.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs" onClick={onClose} />
      <div className="jelly-surface relative z-10 max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-[32px] p-5 sm:p-6 shadow-2xl space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="jelly-text-display text-2xl text-[#1E103D]">
              Send Campaign
            </h2>
            <p className="text-xs font-semibold text-slate-600">
              {campaign.name} ·{" "}
              <span className="text-emerald-700 font-bold">
                {isApproved ? "Meta Approved ✓" : campaign.metaTemplate?.status || "Draft"}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="jelly-btn-icon cursor-pointer rounded-full p-2 text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 1. Select WhatsApp Channel */}
        <div className="space-y-2">
          <span className="text-xs font-extrabold uppercase tracking-wider text-violet-700">
            1. Select WhatsApp Channel
          </span>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              disabled={!cloudConnected}
              onClick={() => setChannelMode("CLOUD_API")}
              className={`flex cursor-pointer flex-col gap-1.5 rounded-[22px] p-3.5 text-left transition ${
                channelMode === "CLOUD_API"
                  ? "jelly-card-mint ring-3 ring-emerald-500"
                  : "jelly-card-mint opacity-75 hover:opacity-100"
              } disabled:cursor-not-allowed disabled:opacity-45`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-950">
                  <MessageCircle className="h-4 w-4 text-emerald-600" />
                  <span>WhatsApp Cloud API</span>
                </span>
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                  {formatCurrency(
                    category === "UTILITY"
                      ? walletState?.utilityRateCents ?? (currency === "INR" ? 25 : 1)
                      : walletState?.marketingRateCents ?? (currency === "INR" ? 90 : 2),
                    currency,
                    user.locale
                  )}
                  /msg
                </span>
              </div>
              <span className="text-[11px] text-emerald-900/80">
                {cloudConnected
                  ? capabilities?.channels.whatsappCloud.displayName || "Official Business Number"
                  : "Not connected — open Integrations"}
              </span>
              {!isApproved && cloudConnected && (
                <span className="text-[10px] font-bold text-amber-800">
                  Requires Meta APPROVED status
                </span>
              )}
            </button>

            <button
              type="button"
              disabled={qrDevices.length === 0}
              onClick={() => setChannelMode("QR_DEVICE")}
              className={`flex cursor-pointer flex-col gap-1.5 rounded-[22px] p-3.5 text-left transition ${
                channelMode === "QR_DEVICE"
                  ? "jelly-card-sky ring-3 ring-sky-500"
                  : "jelly-card-sky opacity-75 hover:opacity-100"
              } disabled:cursor-not-allowed disabled:opacity-45`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-sky-950">
                  <Smartphone className="h-4 w-4 text-sky-600" />
                  <span>Linked QR Phone</span>
                </span>
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-sky-700">
                  Free
                </span>
              </div>
              <span className="text-[11px] text-sky-900/80">
                {qrDevices.length > 0
                  ? `${qrDevices.length} connected phone(s) ready`
                  : "No QR phone linked — pair in Automation"}
              </span>
            </button>
          </div>

          {channelMode === "QR_DEVICE" && qrDevices.length > 1 && (
            <select
              value={deviceSessionId}
              onChange={(e) => setDeviceSessionId(e.target.value)}
              className="jelly-input w-full rounded-xl px-3.5 py-2 text-xs"
            >
              {qrDevices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label} {d.phoneLabel ? `(${d.phoneLabel})` : ""}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* 2. Choose Recipients (Enter Numbers / CRM / Groups) */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-violet-700">
              2. Choose Recipients
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-extrabold text-emerald-800 tabular-nums">
              {loadingPreview ? "Checking..." : `${formatNumber(recipientCount, user.locale)} valid`}
            </span>
          </div>

          <div className="jelly-segmented grid grid-cols-3 p-1">
            {(
              [
                { id: "NUMBERS" as RecipientTab, label: "Enter Numbers", Icon: Hash },
                { id: "CRM" as RecipientTab, label: "CRM", Icon: Users },
                { id: "GROUPS" as RecipientTab, label: "Groups", Icon: Layers },
              ]
            ).map((item) => {
              const Icon = item.Icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-full py-2 text-xs font-bold transition ${
                    tab === item.id ? "jelly-pill-active text-white" : "text-slate-600"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {tab === "NUMBERS" && (
            <div className="jelly-card-violet space-y-2.5 rounded-[22px] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Enter phone numbers (with country code)
                </span>
                <div>
                  <input
                    ref={csvInputRef}
                    type="file"
                    accept=".csv,.txt"
                    onChange={handleCsvPick}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => csvInputRef.current?.click()}
                    className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[11px]"
                  >
                    <UploadCloud className="h-3.5 w-3.5 text-violet-600" />
                    <span>Upload CSV</span>
                  </button>
                </div>
              </div>
              <textarea
                rows={4}
                value={numbersText}
                onChange={(e) => setNumbersText(e.target.value)}
                placeholder={"Aarav,+919876543210\n+919811112222\n+14155550199"}
                className="jelly-input w-full rounded-2xl p-3 font-mono text-xs"
              />
            </div>
          )}

          {tab === "CRM" && (
            <div className="jelly-card-violet space-y-3 rounded-[22px] p-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCrmMode("ALL")}
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-bold ${
                    crmMode === "ALL" ? "jelly-pill-active text-white" : "bg-white text-slate-700"
                  }`}
                >
                  All CRM Leads ({capabilities?.audience.withPhone ?? 0})
                </button>
                <button
                  type="button"
                  onClick={() => setCrmMode("SELECTED")}
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-bold ${
                    crmMode === "SELECTED" ? "jelly-pill-active text-white" : "bg-white text-slate-700"
                  }`}
                >
                  Select Specific ({selectedLeadIds.length})
                </button>
              </div>

              {crmMode === "SELECTED" && (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      value={leadSearch}
                      onChange={(e) => setLeadSearch(e.target.value)}
                      placeholder="Search CRM leads by name or phone..."
                      className="jelly-input w-full rounded-full py-1.5 pl-9 pr-3 text-xs"
                    />
                  </div>
                  <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
                    {filteredLeads.map((lead) => {
                      const checked = selectedLeadIds.includes(lead.id);
                      return (
                        <label
                          key={lead.id}
                          className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-xs ${
                            checked ? "border-violet-400 bg-white" : "border-white/70 bg-white/60"
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedLeadIds((prev) =>
                                  prev.includes(lead.id)
                                    ? prev.filter((id) => id !== lead.id)
                                    : [...prev, lead.id]
                                )
                              }
                              className="h-3.5 w-3.5 accent-violet-600"
                            />
                            <span className="truncate font-bold text-slate-900">{lead.fullName}</span>
                            <span className="truncate text-[10.5px] text-slate-500">{lead.phone}</span>
                          </span>
                          <span className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                            {lead.stage}
                          </span>
                        </label>
                      );
                    })}
                    {filteredLeads.length === 0 && (
                      <p className="py-4 text-center text-xs text-slate-500">No CRM leads with phone numbers found.</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "GROUPS" && (
            <div className="jelly-card-violet space-y-3 rounded-[22px] p-4">
              <p className="text-[11px] font-semibold text-slate-600">
                Choose a CRM Stage Group or Tag Group. Messages are delivered 1-to-1 to every valid member number.
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {STAGE_GROUPS.map((grp) => {
                  const selected = groupFilter === grp.value;
                  const count = grp.stageKey
                    ? capabilities?.audience.byStage[grp.stageKey] ?? 0
                    : capabilities?.audience.withPhone ?? 0;
                  return (
                    <button
                      key={grp.value}
                      type="button"
                      onClick={() => setGroupFilter(grp.value)}
                      className={`flex cursor-pointer items-center justify-between rounded-2xl px-3 py-2 text-xs font-bold transition ${
                        selected ? "jelly-pill-active text-white" : "bg-white text-slate-800 hover:bg-violet-50"
                      }`}
                    >
                      <span className="truncate">{grp.label}</span>
                      <span className={`ml-1 rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${selected ? "bg-white/25" : "bg-violet-100 text-violet-700"}`}>
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1.5 border-t border-violet-200/60 pt-2.5">
                <button
                  type="button"
                  onClick={() => setGroupFilter("TAG_FILTER")}
                  className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-extrabold ${
                    groupFilter === "TAG_FILTER" ? "jelly-pill-active text-white" : "bg-white text-violet-700"
                  }`}
                >
                  Filter by Tag Group
                </button>
                {groupFilter === "TAG_FILTER" && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(capabilities?.audience.tags ?? []).length === 0 ? (
                      <span className="text-[11px] text-slate-500">No tags found in CRM yet.</span>
                    ) : (
                      (capabilities?.audience.tags ?? []).map((tag) => {
                        const active = selectedTags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() =>
                              setSelectedTags((prev) =>
                                prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
                              )
                            }
                            className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold ${
                              active ? "jelly-pill-active text-white" : "bg-white text-slate-700"
                            }`}
                          >
                            #{tag}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-600">
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={skipDuplicates}
                onChange={(e) => setSkipDuplicates(e.target.checked)}
                className="h-3.5 w-3.5 accent-violet-600"
              />
              <span>Skip duplicate numbers</span>
            </label>
            <div className="flex gap-2">
              {(preview?.invalidCount ?? 0) > 0 && (
                <span className="text-amber-700">{preview?.invalidCount} invalid skipped</span>
              )}
              {(preview?.duplicateCount ?? 0) > 0 && (
                <span className="text-violet-700">{preview?.duplicateCount} dupes removed</span>
              )}
            </div>
          </div>
        </div>

        {/* Optional HTTPS header image override for image templates */}
        {campaign.metaTemplate?.hasImageHeader && (
          <div>
            <label className="mb-1 block text-xs font-extrabold text-slate-800">
              Header Image URL (public HTTPS required)
            </label>
            <input
              type="url"
              value={headerImageUrl}
              onChange={(e) => setHeaderImageUrl(e.target.value)}
              placeholder="https://..."
              className="jelly-input w-full rounded-xl px-3.5 py-2 text-xs"
            />
          </div>
        )}

        {/* 3. Timing */}
        <div className="space-y-2">
          <div className="jelly-segmented inline-flex p-1">
            <button
              type="button"
              onClick={() => setSendMode("SEND_NOW")}
              className={`cursor-pointer rounded-full px-4 py-1.5 text-xs font-bold ${
                sendMode === "SEND_NOW" ? "jelly-pill-active text-white" : "text-slate-600"
              }`}
            >
              Send Now
            </button>
            <button
              type="button"
              onClick={() => setSendMode("SCHEDULE")}
              className={`cursor-pointer rounded-full px-4 py-1.5 text-xs font-bold ${
                sendMode === "SCHEDULE" ? "jelly-pill-active text-white" : "text-slate-600"
              }`}
            >
              Schedule Later
            </button>
          </div>
          {sendMode === "SCHEDULE" && (
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="date"
                value={scheduleDate}
                onChange={(e) => setScheduleDate(e.target.value)}
                className="jelly-input rounded-xl px-3 py-2 text-xs"
              />
              <input
                type="time"
                value={scheduleTime}
                onChange={(e) => setScheduleTime(e.target.value)}
                className="jelly-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
          )}
        </div>

        {/* 4. Live Wallet Cost Summary */}
        <div
          className={`rounded-[24px] p-4 space-y-2 ${
            insufficientBalance ? "jelly-card-rose" : "jelly-card-mint"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
            <span className="inline-flex items-center gap-1.5 text-slate-900">
              <Wallet className="h-4 w-4 text-emerald-700" />
              <span>Wallet Balance &amp; Delivery Estimate</span>
            </span>
            <Link
              href="/wallet"
              className="text-violet-700 underline"
            >
              Add Funds →
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-xl bg-white/80 p-2">
              <div className="text-[10px] font-bold uppercase text-slate-500">Available</div>
              <div className="font-black text-slate-900 tabular-nums">
                {formatCurrency(availableBalance, currency, user.locale)}
              </div>
            </div>
            <div className="rounded-xl bg-white/80 p-2">
              <div className="text-[10px] font-bold uppercase text-slate-500">Est. Cost</div>
              <div className="font-black text-slate-900 tabular-nums">
                {channelMode === "QR_DEVICE"
                  ? "Free"
                  : formatCurrency(estimatedCostCents, currency, user.locale)}
              </div>
            </div>
            <div className="rounded-xl bg-white/80 p-2">
              <div className="text-[10px] font-bold uppercase text-slate-500">Remaining</div>
              <div
                className={`font-black tabular-nums ${
                  insufficientBalance ? "text-rose-600" : "text-emerald-700"
                }`}
              >
                {formatCurrency(availableBalance - estimatedCostCents, currency, user.locale)}
              </div>
            </div>
          </div>

          <p className="text-[10.5px] font-semibold text-slate-600">
            {channelMode === "CLOUD_API"
              ? `${recipientCount} × ${formatCurrency(unitRateCents, currency, user.locale)} (${category}) — only delivered messages are charged; failed sends are never billed.`
              : "Sending via your paired QR WhatsApp phone incurs zero wallet deduction."}
          </p>
        </div>

        {(error || shortageInfo) && (
          <div className="flex items-start gap-2 rounded-2xl border-2 border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
            <div className="flex-1">
              <div>{error}</div>
              {shortageInfo && (
                <div className="mt-1">
                  Need{" "}
                  <strong>{formatCurrency(shortageInfo.shortageCents, shortageInfo.currency, user.locale)}</strong>{" "}
                  more.{" "}
                  <Link href="/wallet" className="underline">
                    Top up your Wallet
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Submit */}
        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="jelly-pill cursor-pointer rounded-full px-5 py-2.5 text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={
              sending ||
              recipientCount === 0 ||
              insufficientBalance ||
              (channelMode === "CLOUD_API" && !isApproved)
            }
            onClick={handleSend}
            className="jelly-pill-mint inline-flex cursor-pointer items-center gap-2 rounded-full px-7 py-2.5 text-xs sm:text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : sendMode === "SCHEDULE" ? (
              <CalendarClock className="h-4 w-4" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span>
              {sending
                ? "Sending..."
                : sendMode === "SCHEDULE"
                  ? `Schedule (${recipientCount})`
                  : `Send Campaign (${recipientCount})`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
