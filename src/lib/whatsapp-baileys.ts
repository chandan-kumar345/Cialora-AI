import { existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
  type ConnectionState,
  type WASocket,
} from "@whiskeysockets/baileys";
import pino from "pino";
import { writeAuditLog } from "@/lib/auth";
import { sendLinkedReplyDecision } from "@/lib/whatsapp-baileys-replies";
import { sha256Hex } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { isServerlessRuntime } from "@/lib/whatsapp-link";

export interface BaileysQrStartResult {
  qr: string;
  expiresAt: Date;
}

export interface BaileysTestProvider {
  startQr: (userId: string, sessionId: string) => Promise<BaileysQrStartResult>;
  disconnect?: (userId: string) => Promise<void>;
  sendText?: (
    userId: string,
    recipientJid: string,
    text: string
  ) => Promise<boolean>;
}

interface QrWaiter {
  resolve: (result: BaileysQrStartResult) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface ManagedWaSession {
  userId: string;
  sessionId: string;
  sock: WASocket | null;
  status:
    | "CONNECTING"
    | "QR_READY"
    | "PAIRING"
    | "CONNECTED"
    | "DISCONNECTED"
    | "EXPIRED"
    | "ERROR";
  currentQr: string | null;
  lastError: string | null;
  qrWaiters: QrWaiter[];
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  closingByUser: boolean;
  hasAnnouncedConnect: boolean;
}

const silentLogger = pino({ level: "silent" });
const QR_WAIT_TIMEOUT_MS = 16_000;
const WA_QR_LIFETIME_MS = 60_000;

export const SERVERLESS_QR_UNSUPPORTED_MESSAGE =
  "WhatsApp Linked Devices QR cannot run inside serverless Vercel functions because the filesystem is read-only and WebSocket sessions stop after each response. Use Official Cloud API, or deploy a persistent WhatsApp bridge worker and set WHATSAPP_LINK_BRIDGE_URL and WHATSAPP_LINK_BRIDGE_TOKEN.";

export function getWhatsAppAuthBaseDir(): string {
  const configured = process.env.WHATSAPP_AUTH_DIR?.trim();
  if (configured) return configured;
  if (isServerlessRuntime()) {
    return path.join(tmpdir(), "cielora-whatsapp-auth");
  }
  return path.join(process.cwd(), ".whatsapp-auth");
}

declare global {
  var __cieloraWaSockets: Map<string, ManagedWaSession> | undefined;
  var __cieloraWaTestProvider: BaileysTestProvider | undefined;
}

function getRegistry(): Map<string, ManagedWaSession> {
  if (!globalThis.__cieloraWaSockets) {
    globalThis.__cieloraWaSockets = new Map<string, ManagedWaSession>();
  }
  return globalThis.__cieloraWaSockets;
}

/**
 * Registers a deterministic QR/transport mock strictly within test runners.
 */
export function setBaileysTestProvider(
  provider: BaileysTestProvider | undefined
): void {
  globalThis.__cieloraWaTestProvider = provider;
}

function socketKey(userId: string, sessionId: string): string {
  return `${userId}:${sessionId}`;
}

function getUserAuthDir(userId: string, sessionId?: string): string {
  const dirName = sessionId ? sha256Hex(`${userId}:${sessionId}`) : sha256Hex(userId);
  return path.join(getWhatsAppAuthBaseDir(), dirName);
}

function clearUserAuthDir(userId: string, sessionId?: string): void {
  const dir = getUserAuthDir(userId, sessionId);
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Best-effort filesystem cleanup.
  }
}

function formatPhoneFromJid(jid: string | undefined): string | null {
  if (!jid) return null;
  const userPart = jid.split("@")[0]?.split(":")[0]?.replace(/\D/g, "") ?? "";
  if (userPart.length < 7 || userPart.length > 15) return null;
  return `+${userPart}`;
}

function formatPlatformLabel(raw: string | undefined): string {
  const value = (raw ?? "").toLowerCase();
  if (value === "smba") return "WhatsApp Business (Android)";
  if (value === "smbi") return "WhatsApp Business (iPhone)";
  if (value === "android") return "Android";
  if (value === "iphone" || value === "ios") return "iPhone";
  return "WhatsApp Mobile";
}

function extractIdentity(sock: WASocket): {
  deviceName: string;
  platform: string;
  phoneLabel: string | null;
} {
  const me = sock.user ?? sock.authState.creds.me;
  const phoneLabel =
    formatPhoneFromJid(me?.phoneNumber) ?? formatPhoneFromJid(me?.id);
  const platform = formatPlatformLabel(sock.authState.creds.platform);
  const displayName =
    me?.verifiedName?.trim() ||
    me?.name?.trim() ||
    me?.notify?.trim() ||
    "WhatsApp Account";

  const deviceName = phoneLabel
    ? `${displayName} (${phoneLabel})`.slice(0, 120)
    : `${displayName} (${platform})`.slice(0, 120);

  return { deviceName, platform, phoneLabel };
}

function flushWaitersWithError(entry: ManagedWaSession, err: Error): void {
  const pending = entry.qrWaiters.splice(0, entry.qrWaiters.length);
  for (const w of pending) {
    clearTimeout(w.timer);
    w.reject(err);
  }
}

function flushWaitersWithQr(
  entry: ManagedWaSession,
  result: BaileysQrStartResult
): void {
  const pending = entry.qrWaiters.splice(0, entry.qrWaiters.length);
  for (const w of pending) {
    clearTimeout(w.timer);
    w.resolve(result);
  }
}

async function resolveBaileysVersion(): Promise<[number, number, number]> {
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 3500);
    const res = await fetchLatestBaileysVersion({
      signal: controller.signal,
    }).finally(() => clearTimeout(t));
    return res.version;
  } catch {
    return [2, 3000, 1025190524];
  }
}

async function markSessionExpiredInDb(
  userId: string,
  sessionId: string
): Promise<void> {
  await prisma.whatsAppLinkSession
    .updateMany({
      where: {
        id: sessionId,
        userId,
        status: { in: ["QR_READY", "PAIRING"] },
        revokedAt: null,
      },
      data: {
        status: "EXPIRED",
        qrPayload: null,
      },
    })
    .catch(() => undefined);
}

async function markUserDisconnectedInDb(
  userId: string,
  sessionId?: string
): Promise<void> {
  const now = new Date();
  await prisma
    .$transaction(async (tx) => {
      await tx.whatsAppLinkSession.updateMany({
        where: {
          userId,
          ...(sessionId ? { id: sessionId } : {}),
          status: { in: ["CONNECTED", "QR_READY", "PAIRING"] },
          revokedAt: null,
        },
        data: {
          status: "DISCONNECTED",
          qrPayload: null,
          revokedAt: now,
        },
      });

      const [remainingQr, cloudConnected] = await Promise.all([
        tx.whatsAppLinkSession.findFirst({
          where: { userId, status: "CONNECTED", revokedAt: null },
          select: { id: true },
        }),
        tx.integrationConnection.findFirst({
          where: {
            userId,
            provider: "WHATSAPP_CLOUD",
            status: "CONNECTED",
            providerAccountId: { not: null },
          },
          select: { id: true },
        }),
      ]);

      if (!remainingQr && !cloudConnected) {
        await tx.aiReplySettings.updateMany({
          where: { userId, enabled: true },
          data: { enabled: false },
        });
      }
    })
    .catch(() => undefined);
}

async function teardownSocketEntry(entry: ManagedWaSession): Promise<void> {
  entry.closingByUser = true;
  if (entry.reconnectTimer) {
    clearTimeout(entry.reconnectTimer);
    entry.reconnectTimer = null;
  }
  flushWaitersWithError(entry, new Error("QR session replaced."));
  if (entry.sock) {
    try {
      await entry.sock.end(undefined);
    } catch {
      // Ignore closed socket teardown errors.
    }
    entry.sock = null;
  }
}

async function spawnWhatsAppSocket(
  entry: ManagedWaSession,
  freshRegistration: boolean
): Promise<void> {
  if (freshRegistration) {
    clearUserAuthDir(entry.userId, entry.sessionId);
  }

  const authDir = existsSync(path.join(getUserAuthDir(entry.userId, entry.sessionId), "creds.json"))
    ? getUserAuthDir(entry.userId, entry.sessionId)
    : !freshRegistration && existsSync(path.join(getUserAuthDir(entry.userId), "creds.json"))
      ? getUserAuthDir(entry.userId)
      : getUserAuthDir(entry.userId, entry.sessionId);
  const { state, saveCreds } = await useMultiFileAuthState(authDir);
  const version = await resolveBaileysVersion();

  entry.closingByUser = false;

  const sock = makeWASocket({
    version,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, silentLogger),
    },
    logger: silentLogger,
    browser: Browsers.windows("Chrome"),
    printQRInTerminal: false,
    syncFullHistory: false,
    markOnlineOnConnect: false,
    qrTimeout: WA_QR_LIFETIME_MS,
    connectTimeoutMs: 20_000,
  });

  entry.sock = sock;

  sock.ev.on("creds.update", () => {
    void saveCreds();
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    for (const msg of messages) {
      const remoteJid = msg.key.remoteJid;
      if (!remoteJid || msg.key.fromMe) continue;
      if (
        remoteJid === "status@broadcast" ||
        remoteJid.endsWith("@g.us") ||
        remoteJid.endsWith("@broadcast")
      ) {
        continue;
      }

      const body =
        msg.message?.conversation ||
        msg.message?.extendedTextMessage?.text ||
        msg.message?.imageMessage?.caption ||
        msg.message?.videoMessage?.caption ||
        "";

      const trimmed = body.trim();
      const messageId = msg.key.id;
      if (!trimmed || !messageId || trimmed.length > 4000) continue;

      const tsSeconds =
        typeof msg.messageTimestamp === "number"
          ? msg.messageTimestamp
          : Number(msg.messageTimestamp ?? 0);
      const customerMessageAt =
        Number.isFinite(tsSeconds) && tsSeconds > 0
          ? new Date(tsSeconds * 1000)
          : new Date();

      await sendLinkedReplyDecision({
        userId: entry.userId,
        sessionId: entry.sessionId,
        remoteJid,
        messageId,
        body: trimmed,
        customerMessageAt,
        sendText: async (targetJid, replyText) => {
          if (entry.sock && entry.status === "CONNECTED") {
            await entry.sock.sendMessage(targetJid, { text: replyText });
            return true;
          }
          return false;
        },
      });
    }
  });

  sock.ev.on(
    "connection.update",
    async (update: Partial<ConnectionState>) => {
      if (entry.sock !== sock) return;

      if (update.qr) {
        const expiresAt = new Date(Date.now() + WA_QR_LIFETIME_MS);
        entry.status = "QR_READY";
        entry.currentQr = update.qr;
        entry.lastError = null;

        await prisma.whatsAppLinkSession
          .updateMany({
            where: {
              id: entry.sessionId,
              userId: entry.userId,
              status: { in: ["QR_READY", "PAIRING"] },
              revokedAt: null,
            },
            data: {
              qrPayload: update.qr,
              expiresAt,
            },
          })
          .catch(() => undefined);

        flushWaitersWithQr(entry, { qr: update.qr, expiresAt });
      }

      if (update.isNewLogin) {
        entry.status = "PAIRING";
        entry.currentQr = null;
        await prisma.whatsAppLinkSession
          .updateMany({
            where: {
              id: entry.sessionId,
              userId: entry.userId,
              status: { in: ["QR_READY", "PAIRING"] },
              revokedAt: null,
            },
            data: {
              status: "PAIRING",
              qrPayload: null,
              expiresAt: new Date(Date.now() + 90_000),
            },
          })
          .catch(() => undefined);
      }

      if (update.connection === "open") {
        entry.status = "CONNECTED";
        entry.currentQr = null;
        entry.lastError = null;

        const now = new Date();
        const identity = extractIdentity(sock);

        const targetRow = await prisma.whatsAppLinkSession
          .findFirst({
            where: {
              userId: entry.userId,
              status: { in: ["QR_READY", "PAIRING", "CONNECTED"] },
              revokedAt: null,
            },
            orderBy: { createdAt: "desc" },
          })
          .catch(() => null);

        if (targetRow) {
          entry.sessionId = targetRow.id;
          const isFirstConnect = targetRow.status !== "CONNECTED";

          await prisma
            .$transaction(async (tx) => {
              await tx.whatsAppLinkSession.update({
                where: { id: targetRow.id },
                data: {
                  status: "CONNECTED",
                  qrPayload: null,
                  deviceName: identity.deviceName,
                  platform: identity.platform,
                  phoneLabel: identity.phoneLabel,
                  linkMethod: "LINKED_DEVICES",
                  expiresAt: null,
                  connectedAt: targetRow.connectedAt ?? now,
                  lastActiveAt: now,
                  revokedAt: null,
                },
              });

              if (isFirstConnect) {
                await tx.notification.create({
                  data: {
                    userId: entry.userId,
                    title: "WhatsApp device linked",
                    message: `${identity.deviceName} is now linked to your workspace for AI reply automation.`,
                    category: "INTEGRATION",
                    actionUrl: "/automation",
                  },
                });
              }
            })
            .catch(() => undefined);

          if (isFirstConnect && !entry.hasAnnouncedConnect) {
            entry.hasAnnouncedConnect = true;
            await writeAuditLog({
              userId: entry.userId,
              action: "WHATSAPP_LINK_CONNECTED",
              entityType: "WhatsAppLinkSession",
              entityId: targetRow.id,
              metadata: {
                deviceName: identity.deviceName,
                platform: identity.platform,
              },
            }).catch(() => undefined);
          }
        }
      }

      if (update.connection === "close") {
        if (entry.closingByUser) return;

        const errObj = update.lastDisconnect?.error as
          | { output?: { statusCode?: number }; message?: string }
          | undefined;
        const statusCode = errObj?.output?.statusCode;
        const isRegistered = Boolean(sock.authState.creds.registered);

        if (
          statusCode === DisconnectReason.restartRequired ||
          (statusCode !== DisconnectReason.loggedOut && isRegistered)
        ) {
          entry.status = isRegistered ? entry.status : "CONNECTING";
          entry.sock = null;
          if (!entry.reconnectTimer) {
            entry.reconnectTimer = setTimeout(() => {
              entry.reconnectTimer = null;
              void spawnWhatsAppSocket(entry, false);
            }, 600);
          }
          return;
        }

        entry.sock = null;

        if (statusCode === DisconnectReason.loggedOut) {
          entry.status = "DISCONNECTED";
          entry.currentQr = null;
          clearUserAuthDir(entry.userId, entry.sessionId);
          flushWaitersWithError(
            entry,
            new Error("WhatsApp session logged out. Please generate a new QR.")
          );
          await markUserDisconnectedInDb(entry.userId, entry.sessionId);
          getRegistry().delete(socketKey(entry.userId, entry.sessionId));
          return;
        }

        // Unpaired QR timeout or connectivity loss
        const timedOut = statusCode === DisconnectReason.timedOut;
        entry.status = timedOut ? "EXPIRED" : "ERROR";
        entry.currentQr = null;
        entry.lastError = timedOut
          ? "QR code expired before scanning. Click Refresh QR to try again."
          : errObj?.message ||
            "Could not reach WhatsApp servers to maintain the QR session.";

        flushWaitersWithError(entry, new Error(entry.lastError));
        clearUserAuthDir(entry.userId, entry.sessionId);
        await markSessionExpiredInDb(entry.userId, entry.sessionId);
      }
    }
  );
}

/**
 * Starts a fresh per-user WhatsApp Multi-Device QR session and resolves
 * with the live QR payload emitted by WhatsApp servers.
 */
export async function startWhatsAppQrSession(
  userId: string,
  sessionId: string
): Promise<BaileysQrStartResult> {
  if (globalThis.__cieloraWaTestProvider) {
    return globalThis.__cieloraWaTestProvider.startQr(userId, sessionId);
  }
  if (isServerlessRuntime()) {
    throw new Error(SERVERLESS_QR_UNSUPPORTED_MESSAGE);
  }

  const registry = getRegistry();
  const key = socketKey(userId, sessionId);
  const prev = registry.get(key);
  if (prev) {
    await teardownSocketEntry(prev);
    registry.delete(key);
  }

  const entry: ManagedWaSession = {
    userId,
    sessionId,
    sock: null,
    status: "CONNECTING",
    currentQr: null,
    lastError: null,
    qrWaiters: [],
    reconnectTimer: null,
    closingByUser: false,
    hasAnnouncedConnect: false,
  };
  registry.set(key, entry);

  const qrPromise = new Promise<BaileysQrStartResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      const idx = entry.qrWaiters.findIndex((w) => w.timer === timer);
      if (idx !== -1) entry.qrWaiters.splice(idx, 1);
      reject(
        new Error(
          entry.lastError ||
            "Timed out waiting for WhatsApp QR servers. Check internet access and try Refresh QR."
        )
      );
    }, QR_WAIT_TIMEOUT_MS);

    entry.qrWaiters.push({ resolve, reject, timer });
  });

  void spawnWhatsAppSocket(entry, true).catch((err: unknown) => {
    const msg =
      err instanceof Error
        ? err.message
        : "Failed to initialize WhatsApp Linked Devices client.";
    entry.status = "ERROR";
    entry.lastError = msg;
    flushWaitersWithError(entry, new Error(msg));
  });

  return qrPromise;
}

/**
 * Lazily resumes an already-paired socket for this user after server restart
 * if valid local auth credentials still exist on disk.
 */
export function ensureConnectedWhatsAppSocket(
  userId: string,
  sessionId: string
): void {
  if (globalThis.__cieloraWaTestProvider || isServerlessRuntime()) return;
  const registry = getRegistry();
  const key = socketKey(userId, sessionId);
  const existing = registry.get(key);
  if (existing?.sock || existing?.reconnectTimer) return;

  const sessionCreds = path.join(getUserAuthDir(userId, sessionId), "creds.json");
  const legacyCreds = path.join(getUserAuthDir(userId), "creds.json");
  if (!existsSync(sessionCreds) && !existsSync(legacyCreds)) return;

  const entry: ManagedWaSession = {
    userId,
    sessionId,
    sock: null,
    status: "CONNECTING",
    currentQr: null,
    lastError: null,
    qrWaiters: [],
    reconnectTimer: null,
    closingByUser: false,
    hasAnnouncedConnect: true,
  };
  registry.set(key, entry);

  void spawnWhatsAppSocket(entry, false).catch(() => {
    registry.delete(key);
  });
}

/**
 * Logs out and cleanly removes one specific linked device (or all devices for userId if omitted).
 */
export async function disconnectWhatsAppSocket(
  userId: string,
  sessionId?: string
): Promise<void> {
  if (globalThis.__cieloraWaTestProvider?.disconnect) {
    await globalThis.__cieloraWaTestProvider.disconnect(userId);
  }

  const registry = getRegistry();
  const targetKeys = sessionId
    ? [socketKey(userId, sessionId)]
    : Array.from(registry.keys()).filter((k) => k === userId || k.startsWith(`${userId}:`));

  for (const key of targetKeys) {
    const entry = registry.get(key);
    if (!entry) continue;
    entry.closingByUser = true;
    if (entry.reconnectTimer) {
      clearTimeout(entry.reconnectTimer);
      entry.reconnectTimer = null;
    }
    flushWaitersWithError(entry, new Error("WhatsApp link disconnected."));

    if (entry.sock) {
      try {
        if (entry.sock.authState.creds.registered) {
          await entry.sock.logout("User disconnected from Cialora AI");
        }
      } catch {
        // Proceed with socket teardown and auth wipe even if logout stanza fails.
      }
      try {
        await entry.sock.end(undefined);
      } catch {
        // Ignore teardown errors.
      }
      entry.sock = null;
    }
    registry.delete(key);
    clearUserAuthDir(userId, entry.sessionId);
  }

  clearUserAuthDir(userId, sessionId);
}

/**
 * Sends a text message over a specific linked device socket (or the first connected device for userId).
 */
export async function sendLinkedWhatsAppMessage(
  userId: string,
  recipientJid: string,
  text: string,
  sessionId?: string
): Promise<boolean> {
  if (globalThis.__cieloraWaTestProvider?.sendText) {
    return globalThis.__cieloraWaTestProvider.sendText(userId, recipientJid, text);
  }

  const registry = getRegistry();
  let entry: ManagedWaSession | undefined;
  if (sessionId) {
    entry = registry.get(socketKey(userId, sessionId));
  } else {
    for (const [k, v] of registry.entries()) {
      if ((k === userId || k.startsWith(`${userId}:`)) && v.sock && v.status === "CONNECTED") {
        entry = v;
        break;
      }
    }
  }
  if (!entry?.sock || entry.status !== "CONNECTED") {
    return false;
  }

  const normalizedJid = recipientJid.includes("@")
    ? recipientJid
    : `${recipientJid.replace(/\D/g, "")}@s.whatsapp.net`;

  try {
    await entry.sock.sendMessage(normalizedJid, { text });
    return true;
  } catch {
    return false;
  }
}
