"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Ban,
  Calendar,
  Check,
  CheckCircle2,
  Clock3,
  Laptop,
  Link2,
  MessageCircle,
  QrCode,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import WhatsAppSignup from "@/components/WhatsAppSignup";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatDate } from "@/lib/format";
import { encodeQrMatrix } from "@/lib/qr-encoder";
import type { SerializedWhatsAppLinkSession } from "@/lib/whatsapp-link";

function formatLastActive(
  iso: string | null,
  locale: string,
  timezone: string
): string {
  if (!iso) return "—";
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  return formatDate(iso, timezone, locale);
}

function QrMatrixSvg({
  payload,
  dimmed = false,
}: {
  payload: string;
  dimmed?: boolean;
}) {
  const matrix = useMemo(() => {
    try {
      return encodeQrMatrix(payload);
    } catch {
      return null;
    }
  }, [payload]);

  if (!matrix) return null;

  const n = matrix.length;
  const quiet = 3;
  const viewSize = n + quiet * 2;

  return (
    <svg
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      shapeRendering="crispEdges"
      className={`h-full w-full ${dimmed ? "opacity-20 blur-[1.5px]" : ""}`}
      role="img"
      aria-label="WhatsApp Linked Devices QR Code"
    >
      <rect width={viewSize} height={viewSize} fill="#FFFFFF" rx="1.5" />
      {matrix.map((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect
              key={`${r}-${c}`}
              x={c + quiet}
              y={r + quiet}
              width={1}
              height={1}
              fill="#0F172A"
            />
          ) : null
        )
      )}
    </svg>
  );
}

export default function ConnectWhatsAppPanel({
  linkSession,
  cloudConnection,
  qrSupported = true,
  onChanged,
}: {
  linkSession: SerializedWhatsAppLinkSession | null;
  cloudConnection: { displayName: string; providerAccountId: string | null } | null;
  qrSupported?: boolean;
  onChanged: () => Promise<void> | void;
}) {
  const { user } = useWorkspace();
  const [mode, setMode] = useState<"qr" | "cloud">("qr");
  const [localSession, setLocalSession] =
    useState<SerializedWhatsAppLinkSession | null>(linkSession);
  const [busyAction, setBusyAction] = useState<
    "refresh" | "disconnect" | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState<number>(0);

  useEffect(() => {
    setLocalSession(linkSession);
  }, [linkSession]);

  // Countdown ticker for QR TTL
  useEffect(() => {
    if (
      !localSession?.expiresAt ||
      (localSession.status !== "QR_READY" && localSession.status !== "PAIRING")
    ) {
      setRemainingSec(0);
      return;
    }

    const updateCountdown = () => {
      const diff = Math.max(
        0,
        Math.ceil((new Date(localSession.expiresAt!).getTime() - Date.now()) / 1000)
      );
      setRemainingSec(diff);
      if (diff === 0) {
        setLocalSession((prev) =>
          prev && prev.status === "QR_READY"
            ? { ...prev, status: "EXPIRED", qrPayload: null }
            : prev
        );
      }
    };

    updateCountdown();
    const timer = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(timer);
  }, [localSession?.expiresAt, localSession?.status]);

  // Live background polling while awaiting WhatsApp phone scan or handshake
  useEffect(() => {
    if (
      localSession?.status !== "QR_READY" &&
      localSession?.status !== "PAIRING"
    ) {
      return;
    }

    let active = true;
    const pollSession = async () => {
      try {
        const res = await fetch("/api/whatsapp-link/session", {
          cache: "no-store",
        });
        if (!res.ok || !active) return;
        const data = (await res.json()) as {
          session?: SerializedWhatsAppLinkSession | null;
        };
        if (!active || !data.session) return;

        const next = data.session;
        setLocalSession((prev) => {
          if (
            prev &&
            prev.id === next.id &&
            prev.status === next.status &&
            prev.qrPayload === next.qrPayload &&
            prev.expiresAt === next.expiresAt
          ) {
            return prev;
          }
          return next;
        });

        if (next.status === "CONNECTED") {
          await onChanged();
        }
      } catch {
        // Ignore transient network errors and retry on next poll interval.
      }
    };

    const interval = window.setInterval(() => {
      void pollSession();
    }, 2500);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [localSession?.status, onChanged]);

  // Heartbeat when connected so Last Active stays current
  useEffect(() => {
    if (localSession?.status !== "CONNECTED") return;
    const interval = window.setInterval(() => {
      void fetch("/api/whatsapp-link/heartbeat", { method: "POST" })
        .then(async (res) => {
          if (!res.ok) return;
          const data = await res.json();
          if (data.lastActiveAt) {
            setLocalSession((prev) =>
              prev ? { ...prev, lastActiveAt: data.lastActiveAt } : prev
            );
          }
        })
        .catch(() => undefined);
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [localSession?.status]);

  const handleRefreshQr = useCallback(async () => {
    setBusyAction("refresh");
    setError(null);
    try {
      const res = await fetch("/api/whatsapp-link/session", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not generate QR code.");
      // Only update QR session state locally so surrounding sections never reload
      setLocalSession(data.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate QR code.");
    } finally {
      setBusyAction(null);
    }
  }, []);

  const handleDisconnect = async () => {
    setBusyAction("disconnect");
    setError(null);
    try {
      const res = await fetch("/api/whatsapp-link/session", {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not disconnect device.");
      setLocalSession((prev) =>
        prev
          ? {
              ...prev,
              status: "DISCONNECTED",
              qrPayload: null,
            }
          : null
      );
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not disconnect device.");
    } finally {
      setBusyAction(null);
    }
  };

  const isLinkConnected = localSession?.status === "CONNECTED";
  const isPairing = localSession?.status === "PAIRING";
  const isCloudConnected = Boolean(cloudConnection?.providerAccountId);
  const isConnected = isLinkConnected || isCloudConnected;
  const isQrReady =
    localSession?.status === "QR_READY" &&
    Boolean(localSession?.qrPayload) &&
    remainingSec > 0;
  const isExpired =
    localSession?.status === "EXPIRED" ||
    (localSession?.status === "QR_READY" && remainingSec === 0);

  const mm = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const ss = String(remainingSec % 60).padStart(2, "0");

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
      {/* Left Main Card: Connect WhatsApp Business */}
      <section className="xl:col-span-7 rounded-[24px] border border-violet-100/90 bg-white p-5 shadow-[0_8px_28px_rgba(91,33,182,0.06)] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#22C55E] text-white shadow-[0_6px_16px_-4px_rgba(34,197,94,0.5)]">
              <MessageCircle className="h-5 w-5" strokeWidth={2.2} />
            </span>
            <div>
              <h3 className="text-[19px] font-extrabold tracking-tight text-[#140D33]">
                Connect WhatsApp Business
              </h3>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                Scan the QR code with your WhatsApp (or WhatsApp Business) to
                connect and enable AI reply automation.
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-full border border-violet-100 bg-[#FAF7FF] p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setMode("qr")}
              className={`rounded-full px-3 py-1 transition ${
                mode === "qr"
                  ? "bg-[#7C3AED] text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Linked Devices QR
            </button>
            <button
              type="button"
              onClick={() => setMode("cloud")}
              className={`rounded-full px-3 py-1 transition ${
                mode === "cloud"
                  ? "bg-[#7C3AED] text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Official Cloud API
            </button>
          </div>
        </div>

        {mode === "qr" && !qrSupported && !isLinkConnected && (
          <div
            role="status"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-950"
          >
            <div className="min-w-0 flex-1 leading-relaxed">
              <p className="font-bold text-amber-900">
                Live QR linking requires a persistent bridge worker in production
              </p>
              <p className="mt-0.5 text-amber-900/85">
                Serverless deployments have a read-only filesystem and stop WebSocket sessions after each response. Use{" "}
                <strong>Official Cloud API</strong> now, or configure{" "}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">
                  WHATSAPP_LINK_BRIDGE_URL
                </code>{" "}
                and{" "}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">
                  WHATSAPP_LINK_BRIDGE_TOKEN
                </code>
                .
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode("cloud");
              }}
              className="shrink-0 cursor-pointer rounded-xl bg-amber-900 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-amber-800"
            >
              Switch to Official Cloud API
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700"
          >
            {error}
          </div>
        )}

        {mode === "cloud" ? (
          <div className="mt-5 rounded-2xl border border-violet-100 bg-[#FAF8FF] p-5">
            <div className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-600">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
              <p>
                Connect your official WhatsApp Business Platform number via Meta
                Embedded Signup (requires HTTPS).{" "}
                {isCloudConnected && (
                  <span className="font-semibold text-emerald-700">
                    Connected ({cloudConnection?.displayName}).
                  </span>
                )}
              </p>
            </div>
            <WhatsAppSignup onConnected={() => void onChanged()} />
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 items-center gap-6 md:grid-cols-12">
            {/* Left QR Panel with Corner Scanner Brackets */}
            <div className="flex flex-col items-center md:col-span-5">
              <div className="relative flex aspect-square w-full max-w-[238px] items-center justify-center rounded-[26px] border border-violet-100 bg-gradient-to-b from-white to-[#FAF7FF] p-4 shadow-[0_14px_34px_-12px_rgba(109,40,217,0.16)]">
                {/* 4 Purple Corner Brackets matching reference UI */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-2.5 left-2.5 h-7 w-7 rounded-tl-xl border-t-[3.5px] border-l-[3.5px] border-[#7C3AED]"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-2.5 right-2.5 h-7 w-7 rounded-tr-xl border-t-[3.5px] border-r-[3.5px] border-[#7C3AED]"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-2.5 left-2.5 h-7 w-7 rounded-bl-xl border-b-[3.5px] border-l-[3.5px] border-[#7C3AED]"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-2.5 right-2.5 h-7 w-7 rounded-br-xl border-b-[3.5px] border-r-[3.5px] border-[#7C3AED]"
                />

                {isPairing ? (
                  <div className="flex flex-col items-center justify-center gap-2 px-3 text-center">
                    <RefreshCw className="h-9 w-9 animate-spin text-[#7C3AED]" />
                    <p className="text-xs font-extrabold text-[#140D33]">
                      Linking WhatsApp...
                    </p>
                    <p className="text-[11px] leading-snug text-slate-500">
                      Confirming encrypted keys with your phone.
                    </p>
                  </div>
                ) : isQrReady && localSession?.qrPayload ? (
                  <div className="relative h-full w-full p-0.5">
                    <QrMatrixSvg
                      payload={localSession.qrPayload}
                      dimmed={busyAction === "refresh"}
                    />
                    {busyAction === "refresh" ? (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-white/75 backdrop-blur-[1px]">
                        <RefreshCw className="h-6 w-6 animate-spin text-[#7C3AED]" />
                        <span className="text-[11px] font-bold text-[#6D28D9]">
                          Refreshing QR...
                        </span>
                      </div>
                    ) : (
                      <span className="pointer-events-none absolute top-1/2 left-1/2 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white p-0.5 shadow-sm ring-1 ring-emerald-100">
                        <span className="flex h-full w-full items-center justify-center rounded-full bg-[#22C55E] text-white">
                          <MessageCircle className="h-3 w-3" strokeWidth={2.5} />
                        </span>
                      </span>
                    )}
                  </div>
                ) : isLinkConnected ? (
                  <div className="flex flex-col items-center justify-center gap-2 px-3 text-center">
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#22C55E] text-white shadow-md">
                      <Check className="h-7 w-7" strokeWidth={2.8} />
                    </span>
                    <p className="text-xs font-extrabold text-slate-900">
                      Device Linked
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {localSession?.deviceName ?? "Active session"}
                    </p>
                  </div>
                ) : (
                  <div className="relative flex h-full w-full flex-col items-center justify-center">
                    <QrMatrixSvg
                      payload="https://wa.me/settings/linked_devices"
                      dimmed
                    />
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-3 text-center">
                      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/95 text-[#7C3AED] shadow-sm ring-1 ring-violet-200">
                        {busyAction === "refresh" ? (
                          <RefreshCw className="h-5 w-5 animate-spin" />
                        ) : (
                          <QrCode className="h-6 w-6" />
                        )}
                      </span>
                      <p className="text-[11px] font-bold text-slate-800">
                        {busyAction === "refresh"
                          ? "Connecting to WhatsApp..."
                          : isExpired
                            ? "QR Code Expired"
                            : "No Active QR Session"}
                      </p>
                      <button
                        type="button"
                        disabled={busyAction !== null || !qrSupported}
                        onClick={() => void handleRefreshQr()}
                        className="cielora-ai-btn rounded-full px-3.5 py-1.5 text-[11px] font-bold text-white shadow-sm disabled:opacity-50"
                      >
                        {busyAction === "refresh"
                          ? "Generating QR..."
                          : !qrSupported
                            ? "Bridge Required"
                            : "Generate QR"}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {isQrReady && (
                <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#F4EEFF] px-3 py-1 text-[11px] font-semibold text-[#6D28D9]">
                  <Clock3 className="h-3 w-3" />
                  <span className="tabular-nums">
                    Expires in {mm}:{ss}
                  </span>
                </div>
              )}

              {/* Bottom QR Action Buttons */}
              <div className="mt-3.5 flex w-full max-w-[238px] items-center gap-2.5">
                <button
                  type="button"
                  disabled={
                    busyAction !== null ||
                    isLinkConnected ||
                    isPairing ||
                    !qrSupported
                  }
                  onClick={() => void handleRefreshQr()}
                  className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-violet-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 shadow-2xs transition hover:border-violet-300 hover:bg-violet-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 text-[#7C3AED] ${
                      busyAction === "refresh" ? "animate-spin" : ""
                    }`}
                  />
                  <span>Refresh QR</span>
                </button>
                <button
                  type="button"
                  disabled={
                    busyAction !== null ||
                    (!isLinkConnected && !isQrReady && !isPairing)
                  }
                  onClick={() => void handleDisconnect()}
                  className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/75 px-3 py-2 text-xs font-bold text-rose-600 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Ban className="h-3.5 w-3.5" />
                  <span>Disconnect</span>
                </button>
              </div>
            </div>

            {/* Right 4-Step Linked Devices Instructions */}
            <div className="md:col-span-7">
              <div className="flex items-center gap-2 text-[14.5px] font-extrabold text-[#140D33]">
                <Smartphone className="h-4.5 w-4.5 text-[#7C3AED]" />
                <span>Scan &amp; Connect (Linked Devices)</span>
              </div>

              <div className="relative mt-4 space-y-4">
                <div
                  aria-hidden="true"
                  className="absolute top-4 bottom-4 left-[13px] border-l-2 border-dashed border-violet-200"
                />

                {[
                  {
                    step: 1,
                    title: "Open WhatsApp",
                    desc: "On your phone, open WhatsApp or WhatsApp Business.",
                    icon: MessageCircle,
                    iconCls: "bg-[#22C55E] text-white",
                  },
                  {
                    step: 2,
                    title: "Go to Linked Devices",
                    desc: "Tap ⋮ (Menu) > Linked Devices.",
                    icon: Laptop,
                    iconCls:
                      "border border-violet-200 bg-[#FAF7FF] text-[#6D28D9]",
                  },
                  {
                    step: 3,
                    title: "Link a Device",
                    desc: 'Tap "Link a Device".',
                    icon: Link2,
                    iconCls:
                      "border border-violet-200 bg-[#FAF7FF] text-[#6D28D9]",
                  },
                  {
                    step: 4,
                    title: "Scan the QR Code",
                    desc: "Point your phone at this QR code to connect.",
                    icon: ScanLine,
                    iconCls:
                      "border border-violet-200 bg-[#FAF7FF] text-[#6D28D9]",
                  },
                ].map((item) => {
                  const StepIcon = item.icon;
                  return (
                    <div
                      key={item.step}
                      className="relative flex items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        <span className="relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#8B5CF6] to-[#6D28D9] text-xs font-extrabold text-white shadow-xs">
                          {item.step}
                        </span>
                        <div>
                          <p className="text-[13.5px] font-bold text-[#140D33]">
                            {item.title}
                          </p>
                          <p className="mt-0.5 text-[11.5px] leading-snug text-slate-500">
                            {item.desc}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${item.iconCls}`}
                      >
                        <StepIcon className="h-4 w-4" strokeWidth={2.1} />
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Right Column: Live Status, Linked Device Details & Security Card */}
      <div className="xl:col-span-5 space-y-4">
        {/* Card 1: Status Banner */}
        <div
          className={`rounded-[22px] border p-4 shadow-2xs ${
            isConnected
              ? "border-emerald-200/90 bg-[#ECFAF1]"
              : isQrReady
                ? "border-violet-200 bg-[#FAF7FF]"
                : "border-slate-200 bg-white"
          }`}
        >
          <div className="flex items-center gap-3.5">
            {isConnected ? (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#22C55E] text-white shadow-xs">
                <Check className="h-5 w-5" strokeWidth={2.8} />
              </span>
            ) : (
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                  isQrReady
                    ? "bg-violet-100 text-[#6D28D9]"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                <QrCode className="h-5 w-5" />
              </span>
            )}
            <div>
              <h4 className="text-[15.5px] font-extrabold text-[#140D33]">
                {isConnected
                  ? "WhatsApp Connected"
                  : isPairing
                    ? "Finalizing WhatsApp Link"
                    : isQrReady
                      ? "Ready for QR Scan"
                      : "WhatsApp Not Connected"}
              </h4>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                {isConnected
                  ? "Your WhatsApp is now linked and ready for automation."
                  : isPairing
                    ? "Your phone scanned the code — completing encrypted handshake..."
                    : isQrReady
                      ? "Scan the live WhatsApp QR code on the left with Linked Devices."
                      : "Generate a live QR code or connect via Official Meta Cloud API."}
              </p>
            </div>
          </div>
        </div>

        {/* Card 2: Linked Device Details */}
        <div className="rounded-[24px] border border-violet-100/90 bg-white p-5 shadow-[0_8px_28px_rgba(91,33,182,0.05)]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-100 text-[#6D28D9]">
              <Laptop className="h-4 w-4" />
            </span>
            <h4 className="text-[15px] font-extrabold text-[#140D33]">
              Linked Device Details
            </h4>
          </div>

          <div className="mt-4 flex items-center justify-between gap-4">
            <dl className="min-w-0 flex-1 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2 font-medium text-slate-500">
                  <Laptop className="h-3.5 w-3.5 text-slate-400" />
                  <span>Device Name</span>
                </dt>
                <dd className="truncate font-bold text-[#140D33]">
                  {isLinkConnected
                    ? localSession?.deviceName ?? localSession?.phoneLabel ?? "WhatsApp Linked Device"
                    : isCloudConnected
                      ? cloudConnection?.displayName ?? "Cloud API"
                      : "—"}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2 font-medium text-slate-500">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  <span>Connected On</span>
                </dt>
                <dd className="font-bold text-[#140D33] tabular-nums">
                  {isLinkConnected && localSession?.connectedAt
                    ? formatDate(
                        localSession.connectedAt,
                        user.timezone,
                        user.locale
                      )
                    : "—"}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2 font-medium text-slate-500">
                  <Clock3 className="h-3.5 w-3.5 text-slate-400" />
                  <span>Last Active</span>
                </dt>
                <dd className="font-bold text-[#140D33]">
                  {isLinkConnected
                    ? formatLastActive(
                        localSession?.lastActiveAt ?? null,
                        user.locale,
                        user.timezone
                      )
                    : "—"}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2 font-medium text-slate-500">
                  <Activity className="h-3.5 w-3.5 text-slate-400" />
                  <span>Status</span>
                </dt>
                <dd>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      isConnected
                        ? "bg-[#DCFCE7] text-[#15803D]"
                        : isQrReady
                          ? "bg-violet-100 text-[#6D28D9]"
                          : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isConnected
                          ? "bg-[#16A34A]"
                          : isQrReady
                            ? "bg-[#7C3AED]"
                            : "bg-slate-400"
                      }`}
                    />
                    {isConnected
                      ? "Connected"
                      : isPairing
                        ? "Pairing..."
                        : isQrReady
                          ? "Awaiting Scan"
                          : "Disconnected"}
                  </span>
                </dd>
              </div>
            </dl>

            <div className="hidden sm:flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full border border-violet-100 bg-[#F8F5FF] p-1 shadow-[0_10px_22px_-8px_rgba(124,58,237,0.18)]">
              <img
                src="/images/whatsapp-linked-laptop.jpg"
                alt="WhatsApp linked device preview"
                className="h-full w-full rounded-full object-cover mix-blend-multiply"
              />
            </div>
          </div>
        </div>

        {/* Card 3: Security & Privacy */}
        <div className="rounded-[24px] border border-violet-100/90 bg-white p-5 shadow-[0_8px_28px_rgba(91,33,182,0.05)]">
          <div className="flex items-start gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-[#6D28D9]">
              <ShieldCheck className="h-4.5 w-4.5" />
            </span>
            <div>
              <h4 className="text-[14.5px] font-extrabold text-[#140D33]">
                Security &amp; Privacy
              </h4>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Your messages are processed securely using workspace-isolated
                encryption. Ephemeral QR challenges expire automatically and we
                do not pre-load or store personal chats.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
