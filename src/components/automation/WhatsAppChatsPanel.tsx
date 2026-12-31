"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Bot,
  CheckCheck,
  MapPin,
  MessageCircle,
  QrCode,
  RefreshCw,
  Search,
  Send,
  Smartphone,
  Sparkles,
  UserRound,
} from "lucide-react";

interface ConnectedDeviceBrief {
  id: string;
  label: string;
  type: "QR" | "CLOUD_API";
}

interface ChatSummary {
  id: string;
  remoteJid: string;
  contactPhone: string | null;
  contactName: string | null;
  displayPhone?: string | null;
  channel?: "CLOUD_API" | "QR";
  deviceId?: string | null;
  deviceLabel?: string;
  lastMessageText: string;
  lastMessageAt: string;
  lastDirection: string;
  unreadCount: number;
}

interface ChatMessage {
  id: string;
  remoteJid: string;
  direction: string;
  sender: string;
  text: string;
  mediaType?: string;
  mediaMetaJson?: string | null;
  timestamp: string;
  status: string;
}

function parseMediaMeta(raw?: string | null): {
  locationLat?: number;
  locationLng?: number;
  locationName?: string | null;
} | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

const AVATAR_GRADIENTS = [
  "from-violet-500 via-purple-500 to-fuchsia-500",
  "from-pink-500 via-rose-400 to-orange-400",
  "from-emerald-400 via-teal-500 to-cyan-500",
  "from-indigo-500 via-violet-500 to-purple-500",
  "from-amber-400 via-orange-400 to-rose-400",
];

function stripScopePrefix(jid: string): string {
  if (jid.startsWith("wa_cloud:")) {
    const rest = jid.slice("wa_cloud:".length);
    const sep = rest.indexOf(":");
    return sep > 0 ? rest.slice(sep + 1) : jid;
  }
  if (jid.startsWith("wa_dev:")) {
    const rest = jid.slice("wa_dev:".length);
    const sep = rest.indexOf(":");
    return sep > 0 ? rest.slice(sep + 1) : jid;
  }
  return jid;
}

function displayTitle(chat: ChatSummary): string {
  if (chat.contactName?.trim()) return chat.contactName.trim();
  if (chat.displayPhone?.trim()) return chat.displayPhone.trim();
  if (chat.contactPhone?.trim()) return chat.contactPhone.trim();
  const raw = stripScopePrefix(chat.remoteJid);
  const base = raw.replace(/@.*/, "");
  return raw.endsWith("@lid") ? `WhatsApp ID ${base.slice(-6)}` : `+${base}`;
}

function getInitials(label: string): string {
  const clean = label.replace(/[^A-Za-z0-9\s]/g, "").trim();
  if (!clean) return "WA";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

function formatTimeShort(iso: string): string {
  try {
    const d = new Date(iso);
    const sameDay = d.toDateString() === new Date().toDateString();
    return sameDay
      ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : d.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

export default function WhatsAppChatsPanel({
  onGoConnect,
  onNotify,
}: {
  onGoConnect: () => void;
  onNotify: (tone: "ok" | "err", text: string) => void;
}) {
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeJid, setActiveJid] = useState<string | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [connected, setConnected] = useState(false);
  const [connectedDevices, setConnectedDevices] = useState<ConnectedDeviceBrief[]>([]);
  const [deviceFilter, setDeviceFilter] = useState<string>("all");
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [syncedFromEvents, setSyncedFromEvents] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);
  const activeJidRef = useRef<string | null>(null);
  activeJidRef.current = activeJid;
  const deviceFilterRef = useRef<string>("all");
  deviceFilterRef.current = deviceFilter;

  const fetchChats = useCallback(
    async (opts?: { jid?: string | null; device?: string; silent?: boolean }) => {
      if (!opts?.silent) setRefreshing(true);
      try {
        const targetJid = opts?.jid !== undefined ? opts.jid : activeJidRef.current;
        const targetDevice = opts?.device !== undefined ? opts.device : deviceFilterRef.current;
        const params = new URLSearchParams();
        if (targetJid) params.set("jid", targetJid);
        if (targetDevice && targetDevice !== "all") params.set("device", targetDevice);
        const qs = params.toString();
        const url = qs ? `/api/whatsapp-link/chats?${qs}` : "/api/whatsapp-link/chats";
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          connected: boolean;
          connectedDevices?: ConnectedDeviceBrief[];
          deviceName?: string | null;
          syncedFromEvents?: boolean;
          chats: ChatSummary[];
          messages: ChatMessage[];
          activeJid: string | null;
        };
        setConnected(Boolean(data.connected));
        setConnectedDevices(Array.isArray(data.connectedDevices) ? data.connectedDevices : []);
        setDeviceName(data.deviceName ?? null);
        setSyncedFromEvents(Boolean(data.syncedFromEvents));
        setChats(data.chats ?? []);
        setMessages(data.messages ?? []);
        setActiveJid(data.activeJid ?? null);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    void fetchChats();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchChats({ silent: true });
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [fetchChats]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, activeJid]);

  const filteredChats = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter(
      (c) =>
        displayTitle(c).toLowerCase().includes(q) ||
        c.lastMessageText.toLowerCase().includes(q) ||
        c.remoteJid.toLowerCase().includes(q)
    );
  }, [chats, query]);

  const activeChat = useMemo(
    () => chats.find((c) => c.remoteJid === activeJid) ?? null,
    [chats, activeJid]
  );

  const isActiveChannelConnected = useMemo(() => {
    if (!activeChat) return connected;
    if (connectedDevices.length === 0) return connected;
    if (activeChat.channel === "CLOUD_API") {
      return connectedDevices.some((d) => d.type === "CLOUD_API");
    }
    if (activeChat.deviceId && activeChat.deviceId !== "legacy") {
      return connectedDevices.some((d) => d.id === activeChat.deviceId);
    }
    return connectedDevices.some((d) => d.type === "QR");
  }, [activeChat, connected, connectedDevices]);

  const handleSelectFilter = (nextDevice: string) => {
    setDeviceFilter(nextDevice);
    setActiveJid(null);
    void fetchChats({ jid: null, device: nextDevice, silent: false });
  };

  const handleSelectChat = (jid: string) => {
    setActiveJid(jid);
    setMobileShowThread(true);
    void fetchChats({ jid, silent: false });
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!activeJid || !text || sending) return;
    setSending(true);
    try {
      const res = await fetch("/api/whatsapp-link/chats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ remoteJid: activeJid, text }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Unable to send WhatsApp message.");
      setDraft("");
      setMessages((prev) => [...prev, json.message]);
      onNotify("ok", "Message sent via your connected WhatsApp number.");
      void fetchChats({ jid: activeJid, silent: true });
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Send failed.");
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="jelly-surface flex min-h-[380px] items-center justify-center p-8 text-sm font-semibold text-violet-700">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
        Loading connected WhatsApp chats…
      </div>
    );
  }

  return (
    <div className="jelly-surface min-w-0 overflow-hidden p-4 sm:p-5">
      {/* Top Jelly Status Bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className={`flex h-11 w-11 items-center justify-center rounded-[18px] shadow-inner ${
              connected ? "jelly-pill-mint" : "jelly-card-rose text-rose-600"
            }`}
          >
            <Smartphone className="h-5 w-5" />
          </span>
          <div>
            <h3 className="jelly-text-display text-[20px] text-[#240B52]">
              Connected WhatsApp Chats
            </h3>
            <p className="text-xs text-slate-600">
              {connected
                ? `${
                    connectedDevices.length > 1
                      ? `${connectedDevices.length} WhatsApp channels connected`
                      : deviceName || "Connected WhatsApp"
                  } · Auto-syncs every 5s`
                : "No WhatsApp channel active right now"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!connected && (
            <button
              type="button"
              onClick={onGoConnect}
              className="jelly-pill-active inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
            >
              <QrCode className="h-3.5 w-3.5" />
              Link Device
            </button>
          )}
          <button
            type="button"
            onClick={() => void fetchChats({ silent: false })}
            className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold text-violet-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Sync Chats
          </button>
        </div>
      </div>

      {connectedDevices.length > 1 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleSelectFilter("all")}
            className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold transition ${
              deviceFilter === "all"
                ? "jelly-pill-active"
                : "jelly-pill text-slate-700"
            }`}
          >
            All Channels
          </button>
          {connectedDevices.map((dev) => (
            <button
              key={dev.id}
              type="button"
              onClick={() => handleSelectFilter(dev.id)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold transition ${
                deviceFilter === dev.id
                  ? "jelly-pill-active"
                  : "jelly-pill text-slate-700"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  dev.type === "CLOUD_API" ? "bg-emerald-500" : "bg-violet-500"
                }`}
              />
              {dev.type === "CLOUD_API" ? "Cloud API" : dev.label}
            </button>
          ))}
        </div>
      )}

      {syncedFromEvents && chats.length > 0 && (
        <div className="jelly-card-amber mb-4 rounded-[20px] px-4 py-2.5 text-[11.5px] font-semibold text-amber-950">
          Showing recent conversations from your AI reply log. New incoming, outgoing, and synced messages will appear in full automatically.
        </div>
      )}

      {chats.length === 0 ? (
        <div className="jelly-card-violet flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-[26px] px-6 py-12 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-[24px] bg-white/80 text-violet-600 shadow-lg">
            <MessageCircle className="h-8 w-8" />
          </span>
          <h4 className="jelly-text-display text-xl text-[#240B52]">
            No linked WhatsApp chats yet
          </h4>
          <p className="max-w-sm text-xs leading-relaxed text-slate-600">
            {connected
              ? "Send a message to your connected WhatsApp number from another phone—conversations and AI replies will stream right here."
              : "Scan the QR code in the Connect tab first, then every 1:1 chat and AI reply will appear live here."}
          </p>
          {!connected && (
            <button
              type="button"
              onClick={onGoConnect}
              className="jelly-pill-active mt-1 cursor-pointer rounded-full px-5 py-2 text-xs font-bold"
            >
              Open Connect QR →
            </button>
          )}
        </div>
      ) : (
        <div className="grid min-h-[460px] grid-cols-1 gap-4 lg:min-h-[500px] lg:grid-cols-12">
          {/* Left Pane: Contact Threads (hidden on mobile when viewing a thread) */}
          <aside
            className={`min-w-0 flex-col gap-3 rounded-[26px] border border-white/90 bg-white/60 p-3 shadow-inner lg:col-span-4 lg:flex ${
              mobileShowThread && activeChat ? "hidden" : "flex"
            }`}
          >
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-violet-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search chats or numbers…"
                className="jelly-input w-full rounded-full py-2 pr-3.5 pl-9 text-xs text-slate-800 placeholder:text-slate-400"
              />
            </div>

            <div className="jelly-scrollbar flex max-h-[460px] flex-col gap-2 overflow-y-auto pr-1">
              {filteredChats.map((chat, idx) => {
                const label = displayTitle(chat);
                const selected = chat.remoteJid === activeJid;
                const grad = AVATAR_GRADIENTS[idx % AVATAR_GRADIENTS.length];
                return (
                  <button
                    key={chat.remoteJid}
                    type="button"
                    onClick={() => handleSelectChat(chat.remoteJid)}
                    className={`flex w-full shrink-0 cursor-pointer items-center gap-3 rounded-[20px] border p-2.5 text-left transition duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      selected
                        ? "border-violet-400/70 bg-gradient-to-br from-[#230956] via-[#4C1D95] to-[#6D28D9] text-white shadow-[0_12px_24px_-10px_rgba(91,33,182,0.48)]"
                        : "border-violet-100/90 bg-white/85 text-slate-800 shadow-[0_6px_14px_-10px_rgba(91,33,182,0.16)] hover:-translate-y-0.5 hover:border-violet-200 hover:bg-white hover:shadow-[0_10px_20px_-10px_rgba(124,58,237,0.22)]"
                    }`}
                  >
                    <span
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[15px] bg-gradient-to-br text-xs font-black text-white shadow-sm ${
                        selected ? "from-white/25 to-white/10 ring-1 ring-white/40" : grad
                      }`}
                    >
                      {getInitials(label)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p
                          className={`min-w-0 truncate text-[12.5px] font-bold leading-snug ${
                            selected ? "text-white" : "text-[#180C3D]"
                          }`}
                        >
                          {label}
                        </p>
                        <span
                          className={`shrink-0 text-[10px] font-semibold tabular-nums ${
                            selected ? "text-violet-100" : "text-slate-400"
                          }`}
                        >
                          {formatTimeShort(chat.lastMessageAt)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p
                          className={`min-w-0 truncate text-[11px] font-medium leading-snug ${
                            selected ? "text-violet-100/90" : "text-slate-500"
                          }`}
                        >
                          {chat.lastDirection === "OUTBOUND" ? "You: " : ""}
                          {chat.lastMessageText}
                        </p>
                        {chat.unreadCount > 0 && (
                          <span
                            className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-black leading-none ${
                              selected
                                ? "bg-white text-violet-700"
                                : "bg-fuchsia-500 text-white"
                            }`}
                          >
                            {chat.unreadCount}
                          </span>
                        )}
                      </div>
                      {chat.deviceLabel && (
                        <div className="mt-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-bold leading-none ${
                              selected
                                ? "bg-white/20 text-white"
                                : chat.channel === "CLOUD_API"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-violet-100 text-violet-700"
                            }`}
                          >
                            {chat.channel === "CLOUD_API" ? "Cloud API" : chat.deviceLabel}
                          </span>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right Pane: Active Chat Thread (full-width on mobile when selected) */}
          <section
            className={`min-w-0 flex-col overflow-hidden rounded-[26px] border border-white/95 bg-gradient-to-b from-[#FBF8FF]/90 via-white/75 to-[#F3ECFF]/85 shadow-inner lg:col-span-8 lg:flex ${
              mobileShowThread && activeChat ? "flex min-h-[460px]" : "hidden"
            }`}
          >
            {activeChat ? (
              <>
                {/* Header */}
                <div className="flex items-center justify-between gap-2.5 border-b border-violet-100/80 bg-white/75 px-3 py-3 backdrop-blur-md sm:gap-3 sm:px-4">
                  <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                    <button
                      type="button"
                      aria-label="Back to chat list"
                      onClick={() => setMobileShowThread(false)}
                      className="jelly-btn-icon flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-violet-700 lg:hidden"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[15px] bg-gradient-to-br from-violet-500 to-pink-500 text-xs font-black text-white shadow-md">
                      {getInitials(displayTitle(activeChat))}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="whitespace-normal break-words text-sm font-extrabold text-[#180C3D] sm:truncate">
                          {displayTitle(activeChat)}
                        </p>
                        {activeChat.deviceLabel && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                              activeChat.channel === "CLOUD_API"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-violet-100 text-violet-700"
                            }`}
                          >
                            {activeChat.channel === "CLOUD_API"
                              ? "Cloud API"
                              : activeChat.deviceLabel}
                          </span>
                        )}
                      </div>
                      <p className="whitespace-normal break-all text-[11px] text-slate-500 sm:truncate sm:break-normal">
                        {activeChat.displayPhone ||
                          activeChat.contactPhone ||
                          stripScopePrefix(activeChat.remoteJid)}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-3 py-1 text-[10px] font-extrabold ${
                      isActiveChannelConnected
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {isActiveChannelConnected ? "● Live" : "Offline"}
                  </span>
                </div>

                {/* Messages */}
                <div className="no-scrollbar flex max-h-[380px] min-h-[320px] flex-1 flex-col gap-3 overflow-y-auto p-4">
                  {messages.map((m) => {
                    const outbound = m.direction === "OUTBOUND";
                    const isAi =
                      m.sender === "AI" || m.sender === "FAQ" || m.sender === "HANDOFF";
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${
                          outbound ? "items-end" : "items-start"
                        }`}
                      >
                        <div
                          className={`max-w-[82%] rounded-[22px] px-4 py-2.5 text-xs leading-relaxed sm:text-[13px] ${
                            outbound
                              ? "jelly-bubble-out rounded-br-md"
                              : "jelly-bubble-in rounded-bl-md text-[#180C3D]"
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words">{m.text}</p>
                          {m.mediaType === "LOCATION" && (() => {
                            const meta = parseMediaMeta(m.mediaMetaJson);
                            if (typeof meta?.locationLat !== "number" || typeof meta?.locationLng !== "number") return null;
                            return (
                              <a
                                href={`https://maps.google.com/?q=${encodeURIComponent(
                                  `${meta.locationLat},${meta.locationLng}`
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`mt-1.5 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-bold ${
                                  outbound
                                    ? "bg-white/20 text-white hover:bg-white/30"
                                    : "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                                }`}
                              >
                                <MapPin className="h-3 w-3" />
                                Open in Maps
                              </a>
                            );
                          })()}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 px-1 text-[10px] font-semibold text-slate-400">
                          {outbound && (
                            <span
                              className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9.5px] font-bold ${
                                isAi
                                  ? "bg-fuchsia-100 text-fuchsia-700"
                                  : "bg-violet-100 text-violet-700"
                              }`}
                            >
                              {isAi ? (
                                <Sparkles className="h-2.5 w-2.5" />
                              ) : (
                                <UserRound className="h-2.5 w-2.5" />
                              )}
                              {m.sender === "FAQ"
                                ? "FAQ Auto"
                                : m.sender === "AI"
                                  ? "AI Reply"
                                  : m.sender === "HANDOFF"
                                    ? "Handoff"
                                    : "You"}
                            </span>
                          )}
                          {!outbound && (
                            <Bot className="hidden h-2.5 w-2.5 text-slate-300" />
                          )}
                          <span className="tabular-nums">
                            {formatTimeShort(m.timestamp)}
                          </span>
                          {outbound && m.status === "SENT" && (
                            <CheckCheck className="h-3 w-3 text-emerald-500" />
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <div ref={endRef} />
                </div>

                {/* Composer */}
                <form
                  onSubmit={handleSend}
                  className="flex items-center gap-2 border-t border-violet-100/80 bg-white/80 p-3 backdrop-blur-md"
                >
                  <input
                    type="text"
                    value={draft}
                    disabled={!isActiveChannelConnected || sending}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={
                      isActiveChannelConnected
                        ? activeChat.channel === "CLOUD_API"
                          ? "Reply via WhatsApp Cloud API…"
                          : "Type a real WhatsApp reply…"
                        : "Reconnect this WhatsApp channel to send replies"
                    }
                    className="jelly-input flex-1 rounded-full px-4 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={!isActiveChannelConnected || sending || !draft.trim()}
                    className="jelly-pill-active inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-5 text-xs font-extrabold disabled:opacity-50"
                  >
                    {sending ? (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Send
                  </button>
                </form>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center p-8 text-xs text-slate-500">
                Select a conversation to view messages.
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
