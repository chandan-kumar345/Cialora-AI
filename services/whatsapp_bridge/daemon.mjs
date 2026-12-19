import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
} from "node:crypto";
import makeWASocket, {
  Browsers,
  BufferJSON,
  DisconnectReason,
  fetchLatestBaileysVersion,
  initAuthCreds,
  makeCacheableSignalKeyStore,
  proto,
} from "@whiskeysockets/baileys";
import { MongoClient } from "mongodb";
import pino from "pino";

const DATABASE_URL = (process.env.DATABASE_URL || "").trim();
const ENCRYPTION_SECRET = (process.env.ENCRYPTION_SECRET || "").trim();
const AI_REPLY_SERVICE_URL = (process.env.AI_REPLY_SERVICE_URL || "")
  .trim()
  .replace(/\/$/, "");
const AI_REPLY_SERVICE_TOKEN = (process.env.AI_REPLY_SERVICE_TOKEN || "").trim();

const WA_QR_LIFETIME_MS = 60_000;
const IDLE_POLL_MS = 1200;
const BUSY_POLL_MS = 250;
const LINKED_DEVICES_PHONE_ID = "LINKED_DEVICES";
const USER_ID_RE = /^[A-Za-z0-9_-]{4,80}$/;

const logger = pino({ level: process.env.LOG_LEVEL || "info" });
const baileysLogger = pino({ level: "silent" });
const sessions = new Map();
let stopping = false;
let client;
let db;

function sha256Hex(input) {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

function getAesKey() {
  if (!ENCRYPTION_SECRET) {
    throw new Error("ENCRYPTION_SECRET is required for daemon auth storage.");
  }
  if (/^[0-9a-fA-F]{64}$/.test(ENCRYPTION_SECRET)) {
    return Buffer.from(ENCRYPTION_SECRET, "hex");
  }
  return createHash("sha256").update(ENCRYPTION_SECRET, "utf8").digest();
}

function encryptText(plaintext) {
  const key = getAesKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

function decryptText(payload) {
  const parts = String(payload || "").split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Invalid encrypted auth payload");
  }
  const key = getAesKey();
  const iv = Buffer.from(parts[1], "base64url");
  const tag = Buffer.from(parts[2], "base64url");
  const data = Buffer.from(parts[3], "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

function parseDbNameFromUrl(url) {
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname.replace(/^\//, "");
    return pathname || "cielora_ai";
  } catch {
    return "cielora_ai";
  }
}

function newId() {
  return randomUUID().replace(/-/g, "").slice(0, 25);
}

function formatPhoneFromJid(jid) {
  if (!jid) return null;
  const digits =
    String(jid).split("@")[0]?.split(":")[0]?.replace(/\D/g, "") ?? "";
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

function decodeStringList(value) {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item) => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

function normalizeForMatching(value) {
  return String(value || "")
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function containsPhrase(message, phrase) {
  return Boolean(phrase) && ` ${message} `.includes(` ${phrase} `);
}

async function suggestReply({ customerMessage, settings, rules, examples }) {
  const customerText = normalizeForMatching(customerMessage);
  const handoffKeywords = decodeStringList(settings.handoffKeywordsJson)
    .map(normalizeForMatching)
    .filter(Boolean);

  if (handoffKeywords.some((kw) => containsPhrase(customerText, kw))) {
    return {
      reply: settings.handoffMessage,
      confidence: 1,
      source: "HANDOFF",
      needsReview: true,
      reason: "This message matches a human handoff keyword.",
    };
  }

  for (const rule of [...rules]
    .filter((r) => r.isActive)
    .sort((a, b) => a.priority - b.priority)) {
    const terms = decodeStringList(rule.termsJson)
      .map(normalizeForMatching)
      .filter(Boolean);
    if (terms.some((term) => containsPhrase(customerText, term))) {
      return {
        reply: rule.replyText,
        confidence: 0.98,
        source: "FAQ",
        needsReview: false,
      };
    }
  }

  if (!AI_REPLY_SERVICE_URL || !AI_REPLY_SERVICE_TOKEN) {
    return {
      reply: "",
      confidence: 0,
      source: "AI",
      needsReview: true,
      reason:
        "Add FAQ rules or configure the AI reply service to draft AI replies.",
    };
  }

  try {
    const response = await fetch(`${AI_REPLY_SERVICE_URL}/v1/reply`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${AI_REPLY_SERVICE_TOKEN}`,
      },
      body: JSON.stringify({
        customer_message: customerMessage,
        business: {
          description: settings.businessDescription || "",
          tone: settings.tone || "FRIENDLY",
          instructions: settings.instructions || "",
        },
        examples: examples.slice(0, 12).map((ex) => ({
          customer_message: ex.customerMessage,
          approved_reply: ex.approvedReply,
        })),
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const result = await response.json();
    if (
      typeof result?.reply !== "string" ||
      typeof result?.confidence !== "number" ||
      !Number.isFinite(result.confidence)
    ) {
      throw new Error("Invalid AI reply payload");
    }
    const reply = result.reply.trim().slice(0, 1024);
    const confidence = Math.max(0, Math.min(1, result.confidence));
    const handoff = Boolean(result.handoff);
    return {
      reply: handoff ? settings.handoffMessage : reply,
      confidence,
      source: handoff ? "HANDOFF" : "AI",
      needsReview: handoff || confidence < settings.confidenceThreshold,
      reason: handoff ? "The AI recommends a human handoff." : undefined,
    };
  } catch {
    return {
      reply: "",
      confidence: 0,
      source: "AI",
      needsReview: true,
      reason:
        "The AI reply service could not generate a response. Review and reply manually.",
    };
  }
}

async function clearMongoAuth(userId) {
  const userHash = sha256Hex(userId);
  await db.collection("WhatsAppBridgeAuth").deleteMany({ userHash });
}

async function useMongoAuthState(userId) {
  const col = db.collection("WhatsAppBridgeAuth");
  const userHash = sha256Hex(userId);
  const docs = await col.find({ userHash }).toArray();
  const cache = new Map();

  for (const doc of docs) {
    try {
      const json = decryptText(doc.ciphertext);
      cache.set(doc.keyId, JSON.parse(json, BufferJSON.reviver));
    } catch {
      logger.warn({ userHash: userHash.slice(0, 10) }, "Skipped unreadable auth doc");
    }
  }

  const creds = cache.get("creds") ?? initAuthCreds();
  cache.set("creds", creds);

  const persist = async (keyId, value) => {
    const docId = `${userHash}:${keyId}`;
    if (value === null || value === undefined) {
      cache.delete(keyId);
      await col.deleteOne({ _id: docId });
      return;
    }
    cache.set(keyId, value);
    const ciphertext = encryptText(JSON.stringify(value, BufferJSON.replacer));
    await col.updateOne(
      { _id: docId },
      {
        $set: {
          userHash,
          userId,
          keyId,
          ciphertext,
          updatedAt: new Date(),
        },
      },
      { upsert: true }
    );
  };

  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const out = {};
          for (const id of ids) {
            let value = cache.get(`${type}:${id}`);
            if (type === "app-state-sync-key" && value) {
              value = proto.Message.AppStateSyncKeyData.fromObject(value);
            }
            if (value !== null && value !== undefined) {
              out[id] = value;
            }
          }
          return out;
        },
        set: async (data) => {
          const ops = [];
          const now = new Date();
          for (const category of Object.keys(data)) {
            const entries = data[category] || {};
            for (const id of Object.keys(entries)) {
              const keyId = `${category}:${id}`;
              const docId = `${userHash}:${keyId}`;
              const value = entries[id];
              if (value) {
                cache.set(keyId, value);
                const ciphertext = encryptText(
                  JSON.stringify(value, BufferJSON.replacer)
                );
                ops.push({
                  updateOne: {
                    filter: { _id: docId },
                    update: {
                      $set: { userHash, userId, keyId, ciphertext, updatedAt: now },
                    },
                    upsert: true,
                  },
                });
              } else {
                cache.delete(keyId);
                ops.push({ deleteOne: { filter: { _id: docId } } });
              }
            }
          }
          if (ops.length > 0) {
            await col.bulkWrite(ops, { ordered: false });
          }
        },
      },
    },
    saveCreds: async () => {
      await persist("creds", creds);
    },
  };
}

async function resolveBaileysVersion() {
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

async function teardownEntry(entry) {
  entry.closingByUser = true;
  if (entry.reconnectTimer) {
    clearTimeout(entry.reconnectTimer);
    entry.reconnectTimer = null;
  }
  if (entry.sock) {
    try {
      await entry.sock.end(undefined);
    } catch {
      // Ignore already-closed socket errors.
    }
    entry.sock = null;
  }
}

async function markDisconnectedInDb(userId) {
  const now = new Date();
  await db.collection("WhatsAppLinkSession").updateMany(
    {
      userId,
      status: { $in: ["CONNECTED", "QR_READY", "PAIRING"] },
      revokedAt: null,
    },
    { $set: { status: "DISCONNECTED", qrPayload: null, revokedAt: now, updatedAt: now } }
  );

  const cloud = await db.collection("IntegrationConnection").findOne({
    userId,
    provider: "WHATSAPP_CLOUD",
    status: "CONNECTED",
    providerAccountId: { $ne: null },
  });
  if (!cloud) {
    await db
      .collection("AiReplySettings")
      .updateMany(
        { userId, enabled: true },
        { $set: { enabled: false, updatedAt: now } }
      );
  }
}

async function handleInboundMessage(entry, sock, msg) {
  const remoteJid = msg.key?.remoteJid;
  if (!remoteJid || msg.key?.fromMe) return;
  if (
    remoteJid === "status@broadcast" ||
    remoteJid.endsWith("@g.us") ||
    remoteJid.endsWith("@broadcast")
  ) {
    return;
  }

  const body =
    msg.message?.conversation ||
    msg.message?.extendedTextMessage?.text ||
    msg.message?.imageMessage?.caption ||
    msg.message?.videoMessage?.caption ||
    "";
  const trimmed = body.trim();
  const messageId = msg.key?.id;
  if (!trimmed || !messageId || trimmed.length > 4000) return;

  const now = new Date();
  const tsSeconds =
    typeof msg.messageTimestamp === "number"
      ? msg.messageTimestamp
      : Number(msg.messageTimestamp ?? 0);
  const customerMessageAt =
    Number.isFinite(tsSeconds) && tsSeconds > 0
      ? new Date(tsSeconds * 1000)
      : now;

  await db
    .collection("WhatsAppLinkSession")
    .updateMany(
      { userId: entry.userId, status: "CONNECTED", revokedAt: null },
      { $set: { lastActiveAt: now, updatedAt: now } }
    );

  const settings = await db
    .collection("AiReplySettings")
    .findOne({ userId: entry.userId });
  if (!settings?.enabled) return;

  const [rules, examples] = await Promise.all([
    db
      .collection("AiReplyRule")
      .find({ userId: entry.userId, isActive: true })
      .sort({ priority: 1 })
      .toArray(),
    db
      .collection("AiReplyExample")
      .find({ userId: entry.userId, isActive: true })
      .sort({ createdAt: -1 })
      .limit(12)
      .toArray(),
  ]);

  const suggestion = await suggestReply({
    customerMessage: trimmed,
    settings,
    rules,
    examples,
  });

  const sendAuto =
    settings.mode === "AUTO" &&
    !suggestion.needsReview &&
    Boolean(suggestion.reply.trim()) &&
    suggestion.confidence >= settings.confidenceThreshold;

  const uniqueMsgId = `wa_link:${entry.userId}:${messageId}`;
  const eventId = newId();
  try {
    await db.collection("AiReplyEvent").insertOne({
      _id: eventId,
      userId: entry.userId,
      metaMessageId: uniqueMsgId,
      phoneNumberId: LINKED_DEVICES_PHONE_ID,
      contactWaId: remoteJid,
      customerMessage: trimmed,
      customerMessageAt,
      suggestedReply: suggestion.reply || null,
      sentReply: null,
      source: suggestion.source,
      status: sendAuto ? "SENDING" : "PENDING_REVIEW",
      confidence: suggestion.confidence,
      errorCode: suggestion.reason?.slice(0, 120) ?? null,
      createdAt: now,
      updatedAt: now,
    });
  } catch (err) {
    if (err && err.code === 11000) return;
    throw err;
  }

  if (!sendAuto) return;

  let sent = false;
  try {
    if (entry.sock === sock && entry.status === "CONNECTED") {
      await sock.sendMessage(remoteJid, { text: suggestion.reply });
      sent = true;
    }
  } catch (err) {
    logger.warn({ err: String(err) }, "Auto-reply send failed");
  }

  await db.collection("AiReplyEvent").updateOne(
    { _id: eventId },
    {
      $set: {
        status: sent ? "SENT" : "SEND_FAILED",
        sentReply: sent ? suggestion.reply : null,
        errorCode: sent ? null : "LINKED_DEVICE_SEND_FAILED",
        updatedAt: new Date(),
      },
    }
  );
}

async function spawnSocket(entry, freshRegistration, onFirstQr, onQrError) {
  if (freshRegistration) {
    await clearMongoAuth(entry.userId);
  }
  const { state, saveCreds } = await useMongoAuthState(entry.userId);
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
  let settledQr = false;

  sock.ev.on("creds.update", () => {
    void saveCreds().catch((err) => {
      logger.warn({ err: String(err) }, "Failed to persist WhatsApp creds");
    });
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    for (const msg of messages) {
      await handleInboundMessage(entry, sock, msg).catch((err) => {
        logger.warn({ err: String(err) }, "Inbound message handling failed");
      });
    }
  });

  sock.ev.on("connection.update", async (update) => {
    if (entry.sock !== sock) return;

    if (update.qr) {
      const now = new Date();
      const expiresAt = new Date(Date.now() + WA_QR_LIFETIME_MS);
      entry.status = "QR_READY";
      await db.collection("WhatsAppLinkSession").updateMany(
        {
          userId: entry.userId,
          ...(entry.sessionId ? { _id: entry.sessionId } : {}),
          status: { $in: ["QR_READY", "PAIRING"] },
          revokedAt: null,
        },
        { $set: { qrPayload: update.qr, expiresAt, updatedAt: now } }
      );
      if (!settledQr && onFirstQr) {
        settledQr = true;
        onFirstQr();
      }
    }

    if (update.isNewLogin) {
      const now = new Date();
      entry.status = "PAIRING";
      await db.collection("WhatsAppLinkSession").updateMany(
        {
          userId: entry.userId,
          ...(entry.sessionId ? { _id: entry.sessionId } : {}),
          status: { $in: ["QR_READY", "PAIRING"] },
          revokedAt: null,
        },
        {
          $set: {
            status: "PAIRING",
            qrPayload: null,
            expiresAt: new Date(Date.now() + 90_000),
            updatedAt: now,
          },
        }
      );
    }

    if (update.connection === "open") {
      entry.status = "CONNECTED";
      const now = new Date();
      const identity = extractIdentity(sock);
      const target = await db.collection("WhatsAppLinkSession").findOne(
        {
          userId: entry.userId,
          status: { $in: ["QR_READY", "PAIRING", "CONNECTED"] },
          revokedAt: null,
        },
        { sort: { createdAt: -1 } }
      );

      if (target) {
        entry.sessionId = target._id;
        const isFirst = target.status !== "CONNECTED";
        await db.collection("WhatsAppLinkSession").updateOne(
          { _id: target._id },
          {
            $set: {
              status: "CONNECTED",
              qrPayload: null,
              deviceName: identity.deviceName,
              platform: identity.platform,
              phoneLabel: identity.phoneLabel ?? null,
              linkMethod: "LINKED_DEVICES",
              expiresAt: null,
              connectedAt: target.connectedAt ?? now,
              lastActiveAt: now,
              revokedAt: null,
              updatedAt: now,
            },
          }
        );

        if (isFirst) {
          await db.collection("Notification").insertOne({
            _id: newId(),
            userId: entry.userId,
            title: "WhatsApp device linked",
            message: `${identity.deviceName} is now linked to your workspace for AI reply automation.`,
            category: "INTEGRATION",
            isRead: false,
            actionUrl: "/automation",
            createdAt: now,
          });
          await db.collection("AuditLog").insertOne({
            _id: newId(),
            userId: entry.userId,
            actorEmail: null,
            action: "WHATSAPP_LINK_CONNECTED",
            entityType: "WhatsAppLinkSession",
            entityId: target._id,
            ipAddress: null,
            userAgent: null,
            metadataJson: JSON.stringify({
              deviceName: identity.deviceName,
              platform: identity.platform,
            }),
            createdAt: now,
          });
        }
      }
      logger.info({ userHash: sha256Hex(entry.userId).slice(0, 10) }, "Connected");
    }

    if (update.connection === "close") {
      if (entry.closingByUser || stopping) return;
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
          }, 1000);
        }
        return;
      }

      entry.sock = null;
      if (statusCode === DisconnectReason.loggedOut) {
        entry.status = "DISCONNECTED";
        await clearMongoAuth(entry.userId);
        await markDisconnectedInDb(entry.userId);
        sessions.delete(entry.userId);
        return;
      }

      const timedOut = statusCode === DisconnectReason.timedOut;
      const msg = timedOut
        ? "QR code expired before scanning. Click Refresh QR to try again."
        : update.lastDisconnect?.error?.message ||
          "Could not maintain WhatsApp QR session.";
      entry.status = timedOut ? "EXPIRED" : "ERROR";
      if (!settledQr && onQrError) {
        settledQr = true;
        onQrError(msg);
      }
      await db.collection("WhatsAppLinkSession").updateMany(
        {
          userId: entry.userId,
          ...(entry.sessionId ? { _id: entry.sessionId } : {}),
          status: { $in: ["QR_READY", "PAIRING"] },
          revokedAt: null,
        },
        { $set: { status: "EXPIRED", qrPayload: null, updatedAt: new Date() } }
      );
      await clearMongoAuth(entry.userId);
      sessions.delete(entry.userId);
    }
  });
}

async function finishCommand(cmdId, status, errorMessage = null) {
  await db.collection("WhatsAppBridgeCommand").updateOne(
    { _id: cmdId },
    {
      $set: {
        status,
        errorMessage,
        processedAt: new Date(),
        updatedAt: new Date(),
      },
    }
  );
}

async function processCommand(cmd) {
  const userId = cmd.userId;
  if (!USER_ID_RE.test(String(userId || ""))) {
    await finishCommand(cmd._id, "FAILED", "Invalid user identifier.");
    return;
  }

  if (cmd.type === "START_QR") {
    const prev = sessions.get(userId);
    if (prev && prev.status === "CONNECTED" && prev.sock?.authState?.creds?.registered) {
      await finishCommand(
        cmd._id,
        "FAILED",
        "Disconnect the current WhatsApp device before generating a new QR code."
      );
      return;
    }
    if (prev) {
      await teardownEntry(prev);
      sessions.delete(userId);
    }

    const entry = {
      userId,
      sessionId: cmd.sessionId || null,
      sock: null,
      status: "CONNECTING",
      reconnectTimer: null,
      closingByUser: false,
    };
    sessions.set(userId, entry);

    let done = false;
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          void finishCommand(
            cmd._id,
            "FAILED",
            "Timed out waiting for WhatsApp QR servers. Click Refresh QR to retry."
          ).finally(resolve);
        }
      }, 18_000);

      void spawnSocket(
        entry,
        true,
        () => {
          if (!done) {
            done = true;
            clearTimeout(timer);
            void finishCommand(cmd._id, "DONE").finally(resolve);
          }
        },
        (errMsg) => {
          if (!done) {
            done = true;
            clearTimeout(timer);
            void finishCommand(cmd._id, "FAILED", errMsg).finally(resolve);
          }
        }
      ).catch((err) => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          void finishCommand(
            cmd._id,
            "FAILED",
            err instanceof Error ? err.message : "Could not initialize WhatsApp client."
          ).finally(resolve);
        }
      });
    });
    return;
  }

  if (cmd.type === "DISCONNECT") {
    const entry = sessions.get(userId);
    if (entry) {
      entry.closingByUser = true;
      if (entry.reconnectTimer) {
        clearTimeout(entry.reconnectTimer);
        entry.reconnectTimer = null;
      }
      if (entry.sock) {
        try {
          if (entry.sock.authState?.creds?.registered) {
            await entry.sock.logout("User disconnected from Cielora AI");
          }
        } catch {
          // Proceed with cleanup.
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
    await clearMongoAuth(userId);
    await finishCommand(cmd._id, "DONE");
    return;
  }

  if (cmd.type === "SEND_TEXT") {
    const entry = sessions.get(userId);
    if (!entry?.sock || entry.status !== "CONNECTED") {
      await finishCommand(cmd._id, "FAILED", "WhatsApp session is not connected.");
      return;
    }
    let payload;
    try {
      payload = JSON.parse(cmd.payloadJson || "{}");
    } catch {
      await finishCommand(cmd._id, "FAILED", "Invalid message payload.");
      return;
    }
    const recipientJid = String(payload.recipientJid || "").trim();
    const text = String(payload.text || "").trim();
    if (!recipientJid || !text) {
      await finishCommand(cmd._id, "FAILED", "Missing recipient or text.");
      return;
    }
    const normalizedJid = recipientJid.includes("@")
      ? recipientJid
      : `${recipientJid.replace(/\D/g, "")}@s.whatsapp.net`;
    try {
      await entry.sock.sendMessage(normalizedJid, { text });
      await finishCommand(cmd._id, "DONE");
    } catch (err) {
      await finishCommand(
        cmd._id,
        "FAILED",
        err instanceof Error ? err.message : "WhatsApp send failed."
      );
    }
    return;
  }

  await finishCommand(cmd._id, "FAILED", `Unknown command type: ${cmd.type}`);
}

async function resumeRegisteredSessions() {
  const credDocs = await db
    .collection("WhatsAppBridgeAuth")
    .find({ keyId: "creds" })
    .project({ userId: 1 })
    .toArray();

  for (const doc of credDocs) {
    const userId = doc.userId;
    if (!USER_ID_RE.test(String(userId || "")) || sessions.has(userId)) continue;
    const active = await db.collection("WhatsAppLinkSession").findOne({
      userId,
      status: "CONNECTED",
      revokedAt: null,
    });
    if (!active) continue;

    const entry = {
      userId,
      sessionId: active._id,
      sock: null,
      status: "CONNECTING",
      reconnectTimer: null,
      closingByUser: false,
    };
    sessions.set(userId, entry);
    void spawnSocket(entry, false).catch((err) => {
      logger.warn({ err: String(err) }, "Failed to resume saved session");
      sessions.delete(userId);
    });
  }
}

async function main() {
  if (!DATABASE_URL || !DATABASE_URL.startsWith("mongodb")) {
    throw new Error("MongoDB DATABASE_URL is required for WhatsApp bridge daemon.");
  }
  getAesKey();

  client = new MongoClient(DATABASE_URL, { maxPoolSize: 5 });
  await client.connect();
  db = client.db(parseDbNameFromUrl(DATABASE_URL));
  logger.info("WhatsApp bridge daemon connected to MongoDB");

  await resumeRegisteredSessions();

  while (!stopping) {
    try {
      const now = new Date();
      const cmd = await db.collection("WhatsAppBridgeCommand").findOneAndUpdate(
        {
          status: "PENDING",
          $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
        },
        { $set: { status: "PROCESSING", updatedAt: now } },
        { sort: { createdAt: 1 }, returnDocument: "after" }
      );

      if (cmd) {
        await processCommand(cmd).catch(async (err) => {
          logger.error({ err: String(err), cmdId: cmd._id }, "Command failed");
          await finishCommand(
            cmd._id,
            "FAILED",
            err instanceof Error ? err.message : "Daemon command error."
          ).catch(() => undefined);
        });
        await new Promise((r) => setTimeout(r, BUSY_POLL_MS));
      } else {
        await new Promise((r) => setTimeout(r, IDLE_POLL_MS));
      }
    } catch (err) {
      logger.warn({ err: String(err) }, "Daemon poll loop error");
      await new Promise((r) => setTimeout(r, 2500));
    }
  }
}

async function shutdown() {
  if (stopping) return;
  stopping = true;
  logger.info("Shutting down WhatsApp bridge daemon...");
  for (const entry of sessions.values()) {
    await teardownEntry(entry);
  }
  if (client) {
    await client.close().catch(() => undefined);
  }
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

void main().catch((err) => {
  logger.fatal({ err: String(err) }, "WhatsApp bridge daemon fatal error");
  process.exit(1);
});
