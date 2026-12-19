import { createHash, timingSafeEqual } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import http from "node:http";
import path from "node:path";
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import pino from "pino";

const PORT = Number(process.env.PORT || 8080);
const BRIDGE_TOKEN = (process.env.WHATSAPP_LINK_BRIDGE_TOKEN || "").trim();
const CIELORA_APP_URL = (process.env.CIELORA_APP_URL || "")
  .trim()
  .replace(/\/$/, "");
const AUTH_BASE_DIR = path.resolve(
  (process.env.WHATSAPP_AUTH_DIR || "./auth-data").trim()
);

const QR_WAIT_TIMEOUT_MS = 18_000;
const WA_QR_LIFETIME_MS = 60_000;
const MAX_BODY_BYTES = 1_000_000;
const USER_ID_RE = /^[A-Za-z0-9_-]{4,80}$/;

const logger = pino({ level: process.env.LOG_LEVEL || "info" });
const baileysLogger = pino({ level: "silent" });
const sessions = new Map();

function sha256Hex(input) {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

function getAuthDir(userId) {
  return path.join(AUTH_BASE_DIR, sha256Hex(userId));
}

function ensureBaseDir() {
  mkdirSync(AUTH_BASE_DIR, { recursive: true });
}

function writeSessionMeta(userId) {
  try {
    const dir = getAuthDir(userId);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      path.join(dir, "meta.json"),
      JSON.stringify({ userId }),
      "utf8"
    );
  } catch (err) {
    logger.warn({ err: String(err) }, "Failed to persist session metadata");
  }
}

function clearAuthDir(userId) {
  try {
    rmSync(getAuthDir(userId), { recursive: true, force: true });
  } catch {
    // Best-effort cleanup.
  }
}

function verifyBearer(authHeader) {
  if (!BRIDGE_TOKEN || typeof authHeader !== "string") return false;
  if (!authHeader.startsWith("Bearer ")) return false;
  const supplied = authHeader.slice(7).trim();
  if (!supplied) return false;
  const expectedDigest = createHash("sha256").update(BRIDGE_TOKEN).digest();
  const suppliedDigest = createHash("sha256").update(supplied).digest();
  return timingSafeEqual(expectedDigest, suppliedDigest);
}

function formatPhoneFromJid(jid) {
  if (!jid) return null;
  const digits = String(jid).split("@")[0]?.split(":")[0]?.replace(/\D/g, "") ?? "";
  if (digits.length < 7 || digits.length > 15) return null;
  return `+${digits}`;
}

function formatPlatformLabel(raw) {
  const value = String(raw || "").toLowerCase();
  if (value === "smba") return "WhatsApp Business (Android)";
  if (value === "smbi") return "WhatsApp Business (iPhone)";
  if (value === "android") return "Android";
  if (value === "iphone" || value === "ios") return "iPhone";
  return "WhatsApp Mobile";
}

function extractIdentity(sock) {
  const me = sock.user ?? sock.authState?.creds?.me;
  const phoneLabel =
    formatPhoneFromJid(me?.phoneNumber) ?? formatPhoneFromJid(me?.id);
  const platform = formatPlatformLabel(sock.authState?.creds?.platform);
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

function flushWaitersWithQr(entry, result) {
  const waiters = entry.qrWaiters.splice(0, entry.qrWaiters.length);
  for (const w of waiters) {
    clearTimeout(w.timer);
    w.resolve(result);
  }
}

function flushWaitersWithError(entry, err) {
  const waiters = entry.qrWaiters.splice(0, entry.qrWaiters.length);
  for (const w of waiters) {
    clearTimeout(w.timer);
    w.reject(err);
  }
}

async function resolveBaileysVersion() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetchLatestBaileysVersion({
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    return res.version;
  } catch {
    return [2, 3000, 1025190524];
  }
}

async function postCieloraEvent(payload) {
  if (!CIELORA_APP_URL || !BRIDGE_TOKEN) return null;
  try {
    const res = await fetch(
      `${CIELORA_APP_URL}/api/whatsapp-link/bridge/events`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${BRIDGE_TOKEN}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
      }
    );
    if (!res.ok) {
      logger.warn(
        { status: res.status, event: payload.event },
        "Cielora callback returned non-OK status"
      );
      return null;
    }
    return await res.json().catch(() => null);
  } catch (err) {
    logger.warn(
      { err: String(err), event: payload.event },
      "Failed to post event to Cielora app"
    );
    return null;
  }
}

async function teardownEntry(entry) {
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
      // Ignore already-closed socket teardown errors.
    }
    entry.sock = null;
  }
}

async function spawnSocket(entry, freshRegistration) {
  ensureBaseDir();
  if (freshRegistration) {
    clearAuthDir(entry.userId);
  }
  writeSessionMeta(entry.userId);

  const authDir = getAuthDir(entry.userId);
  const { state, saveCreds } = await useMultiFileAuthState(authDir);
  const version = await resolveBaileysVersion();
  entry.closingByUser = false;

  const sock = makeWASocket({
    version,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, baileysLogger),
    },
    logger: baileysLogger,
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
      const remoteJid = msg.key?.remoteJid;
      if (!remoteJid || msg.key?.fromMe) continue;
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
      const messageId = msg.key?.id;
      if (!trimmed || !messageId || trimmed.length > 4000) continue;

      const tsSeconds =
        typeof msg.messageTimestamp === "number"
          ? msg.messageTimestamp
          : Number(msg.messageTimestamp ?? 0);
      const customerMessageAt =
        Number.isFinite(tsSeconds) && tsSeconds > 0
          ? new Date(tsSeconds * 1000).toISOString()
          : new Date().toISOString();

      const decision = await postCieloraEvent({
        event: "message",
        userId: entry.userId,
        sessionId: entry.sessionId || undefined,
        remoteJid,
        messageId,
        body: trimmed,
        customerMessageAt,
      });

      if (decision?.eventId && typeof decision?.sendReply === "string" && decision.sendReply.trim()) {
        let sent = false;
        try {
          if (entry.sock === sock && entry.status === "CONNECTED") {
            await sock.sendMessage(remoteJid, { text: decision.sendReply });
            sent = true;
          }
        } catch (err) {
          logger.warn({ err: String(err) }, "Failed to send WhatsApp reply");
        }
        await postCieloraEvent({
          event: "delivery",
          userId: entry.userId,
          eventId: decision.eventId,
          sent,
          sentReply: sent ? decision.sendReply : undefined,
        });
      }
    }
  });

  sock.ev.on("connection.update", async (update) => {
    if (entry.sock !== sock) return;

    if (update.qr) {
      const expiresAt = new Date(Date.now() + WA_QR_LIFETIME_MS).toISOString();
      const hadWaiters = entry.qrWaiters.length > 0;
      entry.status = "QR_READY";
      entry.lastError = null;
      flushWaitersWithQr(entry, { qr: update.qr, expiresAt });

      // Notify Cielora on rotated QR updates after the initial HTTP QR response
      if (!hadWaiters) {
        void postCieloraEvent({
          event: "qr",
          userId: entry.userId,
          sessionId: entry.sessionId || undefined,
          qr: update.qr,
          expiresAt,
        });
      }
    }

    if (update.isNewLogin) {
      entry.status = "PAIRING";
      void postCieloraEvent({
        event: "pairing",
        userId: entry.userId,
        sessionId: entry.sessionId || undefined,
        expiresAt: new Date(Date.now() + 90_000).toISOString(),
      });
    }

    if (update.connection === "open") {
      entry.status = "CONNECTED";
      entry.lastError = null;
      const identity = extractIdentity(sock);
      logger.info({ userHash: sha256Hex(entry.userId).slice(0, 12) }, "WhatsApp connected");
      void postCieloraEvent({
        event: "connected",
        userId: entry.userId,
        sessionId: entry.sessionId || undefined,
        deviceName: identity.deviceName,
        platform: identity.platform,
        phoneLabel: identity.phoneLabel ?? undefined,
      });
    }

    if (update.connection === "close") {
      if (entry.closingByUser) return;
      const statusCode = update.lastDisconnect?.error?.output?.statusCode;
      const isRegistered = Boolean(sock.authState?.creds?.registered);

      if (
        statusCode === DisconnectReason.restartRequired ||
        (statusCode !== DisconnectReason.loggedOut && isRegistered)
      ) {
        entry.sock = null;
        if (!entry.reconnectTimer) {
          entry.reconnectTimer = setTimeout(() => {
            entry.reconnectTimer = null;
            void spawnSocket(entry, false).catch((err) => {
              logger.warn({ err: String(err) }, "Reconnect failed");
            });
          }, 800);
        }
        return;
      }

      entry.sock = null;

      if (statusCode === DisconnectReason.loggedOut) {
        entry.status = "DISCONNECTED";
        clearAuthDir(entry.userId);
        flushWaitersWithError(
          entry,
          new Error("WhatsApp session logged out. Please generate a new QR.")
        );
        sessions.delete(entry.userId);
        void postCieloraEvent({
          event: "disconnected",
          userId: entry.userId,
        });
        return;
      }

      const timedOut = statusCode === DisconnectReason.timedOut;
      entry.status = timedOut ? "EXPIRED" : "ERROR";
      entry.lastError = timedOut
        ? "QR code expired before scanning. Click Refresh QR to try again."
        : update.lastDisconnect?.error?.message ||
          "Could not maintain WhatsApp QR session.";
      flushWaitersWithError(entry, new Error(entry.lastError));
      clearAuthDir(entry.userId);
      sessions.delete(entry.userId);
      void postCieloraEvent({
        event: "expired",
        userId: entry.userId,
        sessionId: entry.sessionId || undefined,
      });
    }
  });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function resumeSavedSessions() {
  try {
    ensureBaseDir();
    for (const dirName of readdirSync(AUTH_BASE_DIR)) {
      const dir = path.join(AUTH_BASE_DIR, dirName);
      const credsFile = path.join(dir, "creds.json");
      const metaFile = path.join(dir, "meta.json");
      if (!existsSync(credsFile) || !existsSync(metaFile)) continue;
      const meta = JSON.parse(readFileSync(metaFile, "utf8"));
      if (typeof meta?.userId !== "string" || !USER_ID_RE.test(meta.userId)) {
        continue;
      }
      const entry = {
        userId: meta.userId,
        sessionId: null,
        sock: null,
        status: "CONNECTING",
        lastError: null,
        qrWaiters: [],
        reconnectTimer: null,
        closingByUser: false,
      };
      sessions.set(meta.userId, entry);
      void spawnSocket(entry, false).catch((err) => {
        logger.warn({ err: String(err) }, "Failed to resume saved WhatsApp session");
        sessions.delete(meta.userId);
      });
    }
  } catch (err) {
    logger.warn({ err: String(err) }, "Startup session scan skipped");
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://localhost:${PORT}`);
  const method = req.method || "GET";

  if (method === "GET" && url.pathname === "/health") {
    let connected = 0;
    for (const entry of sessions.values()) {
      if (entry.status === "CONNECTED") connected += 1;
    }
    return sendJson(res, 200, {
      ok: true,
      activeSessions: sessions.size,
      connectedSessions: connected,
      callbackConfigured: Boolean(CIELORA_APP_URL),
    });
  }

  if (!BRIDGE_TOKEN) {
    return sendJson(res, 503, {
      error: "WHATSAPP_LINK_BRIDGE_TOKEN is not configured on the bridge service.",
    });
  }

  if (!verifyBearer(req.headers.authorization)) {
    return sendJson(res, 401, { error: "Unauthorized" });
  }

  const qrMatch = url.pathname.match(/^\/v1\/sessions\/([^/]+)\/qr$/);
  if (method === "POST" && qrMatch) {
    const userId = decodeURIComponent(qrMatch[1]);
    if (!USER_ID_RE.test(userId)) {
      return sendJson(res, 400, { error: "Invalid user identifier" });
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }

    const prev = sessions.get(userId);
    if (prev && prev.status === "CONNECTED" && prev.sock?.authState?.creds?.registered) {
      return sendJson(res, 409, {
        error: "Disconnect the current WhatsApp device before generating a new QR code.",
      });
    }
    if (prev) {
      await teardownEntry(prev);
      sessions.delete(userId);
    }

    const entry = {
      userId,
      sessionId: typeof body.sessionId === "string" ? body.sessionId : null,
      sock: null,
      status: "CONNECTING",
      lastError: null,
      qrWaiters: [],
      reconnectTimer: null,
      closingByUser: false,
    };
    sessions.set(userId, entry);

    const qrPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = entry.qrWaiters.findIndex((w) => w.timer === timer);
        if (idx !== -1) entry.qrWaiters.splice(idx, 1);
        reject(
          new Error(
            entry.lastError ||
              "Timed out waiting for WhatsApp QR servers. Retry Refresh QR."
          )
        );
      }, QR_WAIT_TIMEOUT_MS);
      entry.qrWaiters.push({ resolve, reject, timer });
    });

    void spawnSocket(entry, true).catch((err) => {
      const message =
        err instanceof Error
          ? err.message
          : "Failed to initialize WhatsApp Linked Devices client.";
      entry.status = "ERROR";
      entry.lastError = message;
      flushWaitersWithError(entry, new Error(message));
    });

    try {
      const result = await qrPromise;
      return sendJson(res, 201, result);
    } catch (err) {
      await teardownEntry(entry);
      sessions.delete(userId);
      return sendJson(res, 503, {
        error: err instanceof Error ? err.message : "Could not generate QR code.",
      });
    }
  }

  const sendMatch = url.pathname.match(/^\/v1\/sessions\/([^/]+)\/send$/);
  if (method === "POST" && sendMatch) {
    const userId = decodeURIComponent(sendMatch[1]);
    if (!USER_ID_RE.test(userId)) {
      return sendJson(res, 400, { error: "Invalid user identifier" });
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }

    const recipientJid =
      typeof body.recipientJid === "string" ? body.recipientJid.trim() : "";
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!recipientJid || !text || text.length > 4000) {
      return sendJson(res, 400, { error: "recipientJid and text are required." });
    }

    const entry = sessions.get(userId);
    if (!entry?.sock || entry.status !== "CONNECTED") {
      return sendJson(res, 409, { error: "WhatsApp session is not connected." });
    }

    const normalizedJid = recipientJid.includes("@")
      ? recipientJid
      : `${recipientJid.replace(/\D/g, "")}@s.whatsapp.net`;

    try {
      await entry.sock.sendMessage(normalizedJid, { text });
      return sendJson(res, 200, { sent: true });
    } catch (err) {
      logger.warn({ err: String(err) }, "Outbound sendMessage failed");
      return sendJson(res, 502, { sent: false, error: "Failed to send message." });
    }
  }

  const deleteMatch = url.pathname.match(/^\/v1\/sessions\/([^/]+)$/);
  if (method === "DELETE" && deleteMatch) {
    const userId = decodeURIComponent(deleteMatch[1]);
    if (!USER_ID_RE.test(userId)) {
      return sendJson(res, 400, { error: "Invalid user identifier" });
    }

    const entry = sessions.get(userId);
    if (entry) {
      entry.closingByUser = true;
      if (entry.reconnectTimer) {
        clearTimeout(entry.reconnectTimer);
        entry.reconnectTimer = null;
      }
      flushWaitersWithError(entry, new Error("WhatsApp link disconnected."));
      if (entry.sock) {
        try {
          if (entry.sock.authState?.creds?.registered) {
            await entry.sock.logout("User disconnected from Cielora AI");
          }
        } catch {
          // Proceed with teardown and key cleanup even if logout stanza fails.
        }
        try {
          await entry.sock.end(undefined);
        } catch {
          // Ignore teardown errors.
        }
        entry.sock = null;
      }
      sessions.delete(userId);
    }

    clearAuthDir(userId);
    return sendJson(res, 200, { disconnected: true });
  }

  return sendJson(res, 404, { error: "Not found" });
});

server.listen(PORT, "0.0.0.0", () => {
  logger.info(
    {
      port: PORT,
      authDir: AUTH_BASE_DIR,
      tokenConfigured: Boolean(BRIDGE_TOKEN),
      callbackConfigured: Boolean(CIELORA_APP_URL),
    },
    "Cielora WhatsApp bridge listening"
  );
  resumeSavedSessions();
});

async function shutdown() {
  server.close();
  for (const entry of sessions.values()) {
    await teardownEntry(entry);
  }
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
