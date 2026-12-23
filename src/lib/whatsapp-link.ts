import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  generateOpaqueToken,
  sha256Hex,
  signChallengePayload,
  verifyChallengeSignature,
} from "@/lib/crypto";
import { prisma } from "@/lib/db";

export const QR_CHALLENGE_TTL_MS = 120 * 1000;
export const MAX_LINKED_DEVICES = 5;

export type ScopedJid =
  | { kind: "cloud"; phoneNumberId: string; waId: string; rawJid: string }
  | { kind: "device"; sessionId: string; rawJid: string }
  | { kind: "legacy"; rawJid: string };

export function makeCloudScopedJid(phoneNumberId: string, contactWaId: string): string {
  const digits = contactWaId.replace(/\D/g, "") || contactWaId.replace(/[^A-Za-z0-9]/g, "");
  return `wa_cloud:${phoneNumberId}:${digits}@s.whatsapp.net`;
}

export function makeDeviceScopedJid(sessionId: string, rawJid: string): string {
  return `wa_dev:${sessionId}:${rawJid}`;
}

export function parseScopedJid(scopedJid: string): ScopedJid {
  if (scopedJid.startsWith("wa_cloud:")) {
    const rest = scopedJid.slice("wa_cloud:".length);
    const sep = rest.indexOf(":");
    if (sep > 0) {
      const phoneNumberId = rest.slice(0, sep);
      const rawJid = rest.slice(sep + 1);
      const waId = rawJid.split("@")[0]?.replace(/\D/g, "") || rawJid;
      return { kind: "cloud", phoneNumberId, waId, rawJid };
    }
  }
  if (scopedJid.startsWith("wa_dev:")) {
    const rest = scopedJid.slice("wa_dev:".length);
    const sep = rest.indexOf(":");
    if (sep > 0) {
      const sessionId = rest.slice(0, sep);
      const rawJid = rest.slice(sep + 1);
      return { kind: "device", sessionId, rawJid };
    }
  }
  return { kind: "legacy", rawJid: scopedJid };
}

export const whatsappLinkConfirmSchema = z.object({
  sessionId: z.string().trim().min(4).max(64).optional(),
  token: z.string().trim().min(10).max(512).optional(),
  deviceName: z.string().trim().min(2).max(120).optional(),
  platform: z.string().trim().min(2).max(64).optional(),
  phoneLabel: z.string().trim().min(4).max(32).optional(),
});

export interface SerializedWhatsAppLinkSession {
  id: string;
  status: string;
  qrPayload: string | null;
  deviceName: string | null;
  platform: string | null;
  phoneLabel: string | null;
  linkMethod: string;
  expiresAt: string | null;
  connectedAt: string | null;
  lastActiveAt: string | null;
}

export function serializeLinkSession(session: {
  id: string;
  status: string;
  qrPayload: string | null;
  deviceName: string | null;
  platform: string | null;
  phoneLabel: string | null;
  linkMethod: string;
  expiresAt: Date | null;
  connectedAt: Date | null;
  lastActiveAt: Date | null;
} | null): SerializedWhatsAppLinkSession | null {
  if (!session) return null;
  return {
    id: session.id,
    status: session.status,
    qrPayload: session.qrPayload,
    deviceName: session.deviceName,
    platform: session.platform,
    phoneLabel: session.phoneLabel,
    linkMethod: session.linkMethod,
    expiresAt: session.expiresAt ? session.expiresAt.toISOString() : null,
    connectedAt: session.connectedAt ? session.connectedAt.toISOString() : null,
    lastActiveAt: session.lastActiveAt
      ? session.lastActiveAt.toISOString()
      : null,
  };
}

/**
 * Derives a readable browser + OS device label from the request User-Agent.
 */
export function parseDeviceLabel(userAgent: string): {
  deviceName: string;
  platform: string;
} {
  const ua = userAgent || "";

  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\//i.test(ua)) browser = "Opera";
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = "Safari";

  let platform = "Web";
  if (/Windows/i.test(ua)) platform = "Windows";
  else if (/Macintosh|Mac OS X/i.test(ua)) platform = "macOS";
  else if (/Android/i.test(ua)) platform = "Android";
  else if (/iPhone|iPad/i.test(ua)) platform = "iOS";
  else if (/Linux/i.test(ua)) platform = "Linux";

  return {
    deviceName: `${browser} (${platform})`.slice(0, 120),
    platform: platform.slice(0, 64),
  };
}

/**
 * Transitions stale QR_READY/PAIRING challenges whose TTL elapsed cleanly to EXPIRED.
 */
export async function syncExpiredQrSessions(userId: string): Promise<void> {
  const now = new Date();
  await prisma.whatsAppLinkSession.updateMany({
    where: {
      userId,
      status: { in: ["QR_READY", "PAIRING"] },
      expiresAt: { lte: now },
    },
    data: {
      status: "EXPIRED",
      qrPayload: null,
    },
  });
}

export function isBridgeConfigured(): boolean {
  return Boolean(
    process.env.WHATSAPP_LINK_BRIDGE_URL?.trim() &&
      process.env.WHATSAPP_LINK_BRIDGE_TOKEN?.trim()
  );
}

export function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.VERCEL?.trim() || process.env.AWS_LAMBDA_FUNCTION_NAME?.trim()
  );
}

export function isDaemonEnabled(): boolean {
  return Boolean(
    process.env.WHATSAPP_LINK_DAEMON_ENABLED?.trim() === "true" &&
      process.env.DATABASE_URL?.trim().startsWith("mongodb")
  );
}

export function isQrLinkingSupported(): boolean {
  return isBridgeConfigured() || isDaemonEnabled() || !isServerlessRuntime();
}

export function verifyBridgeToken(authHeader: string | null): boolean {
  const expected = process.env.WHATSAPP_LINK_BRIDGE_TOKEN?.trim();
  if (!expected || !authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }
  const supplied = authHeader.slice(7).trim();
  if (!supplied) return false;
  const expectedDigest = createHash("sha256").update(expected).digest();
  const suppliedDigest = createHash("sha256").update(supplied).digest();
  return timingSafeEqual(expectedDigest, suppliedDigest);
}

/**
 * Mints a signed challenge payload and computes its SHA-256 digest at rest.
 */
export function buildSignedQrChallenge(
  userId: string,
  origin: string
): {
  nonce: string;
  tokenHash: string;
  qrPayload: string;
  expiresAt: Date;
} {
  const nonce = generateOpaqueToken(24);
  const issuedAtSec = Math.floor(Date.now() / 1000);
  const expiresAt = new Date(Date.now() + QR_CHALLENGE_TTL_MS);
  const canonical = `${userId}:${nonce}:${issuedAtSec}`;
  const sig = signChallengePayload(canonical);
  const packedToken = `${nonce}.${issuedAtSec}.${sig}`;
  const cleanOrigin = origin.replace(/\/$/, "");

  return {
    nonce,
    tokenHash: sha256Hex(nonce),
    qrPayload: `${cleanOrigin}/automation?wa_pair=${encodeURIComponent(packedToken)}`,
    expiresAt,
  };
}

/**
 * Validates packed challenge tokens (`nonce.issuedAtSec.sig`) in constant time.
 */
export function verifyPackedChallengeToken(
  userId: string,
  packedToken: string
): { valid: boolean; tokenHash?: string } {
  const parts = packedToken.split(".");
  if (parts.length !== 3) return { valid: false };
  const [nonce, issuedAtSec, sig] = parts;
  if (!nonce || !/^\d+$/.test(issuedAtSec) || !sig) {
    return { valid: false };
  }
  const canonical = `${userId}:${nonce}:${issuedAtSec}`;
  if (!verifyChallengeSignature(canonical, sig)) {
    return { valid: false };
  }
  return { valid: true, tokenHash: sha256Hex(nonce) };
}

/**
 * Requests a live QR reference from an external Multi-Device bridge daemon.
 */
export async function fetchBridgeQrPayload(
  userId: string,
  sessionNonce: string,
  sessionId?: string
): Promise<{ qr: string; expiresAt: Date | null } | null> {
  const bridgeUrl = process.env.WHATSAPP_LINK_BRIDGE_URL?.trim();
  const bridgeToken = process.env.WHATSAPP_LINK_BRIDGE_TOKEN?.trim();
  if (!bridgeUrl || !bridgeToken) return null;

  try {
    const res = await fetch(
      `${bridgeUrl.replace(/\/$/, "")}/v1/sessions/${encodeURIComponent(userId)}/qr`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${bridgeToken}`,
        },
        body: JSON.stringify({ challenge: sessionNonce, sessionId }),
        cache: "no-store",
        signal: AbortSignal.timeout(22000),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { qr?: unknown; expiresAt?: unknown };
    if (typeof data.qr !== "string" || !data.qr.trim()) return null;
    const parsedExp =
      typeof data.expiresAt === "string" ? new Date(data.expiresAt) : null;
    const expiresAt =
      parsedExp && Number.isFinite(parsedExp.getTime()) ? parsedExp : null;
    return { qr: data.qr.trim(), expiresAt };
  } catch {
    return null;
  }
}

export async function sendBridgeTextMessage(
  userId: string,
  recipientJid: string,
  text: string,
  sessionId?: string
): Promise<boolean> {
  const bridgeUrl = process.env.WHATSAPP_LINK_BRIDGE_URL?.trim();
  const bridgeToken = process.env.WHATSAPP_LINK_BRIDGE_TOKEN?.trim();
  if (!bridgeUrl || !bridgeToken) return false;

  try {
    const res = await fetch(
      `${bridgeUrl.replace(/\/$/, "")}/v1/sessions/${encodeURIComponent(userId)}/send`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${bridgeToken}`,
        },
        body: JSON.stringify({
          recipientJid,
          text,
          ...(sessionId ? { sessionId } : {}),
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Enqueues a command for the persistent Vercel WhatsApp daemon (MongoDB-backed).
 */
export async function queueDaemonCommand(input: {
  userId: string;
  sessionId?: string;
  type: "START_QR" | "DISCONNECT" | "SEND_TEXT";
  payload?: Record<string, unknown>;
  ttlMs?: number;
}): Promise<string> {
  const ttlMs = input.ttlMs ?? 30_000;
  const cmd = await prisma.whatsAppBridgeCommand.create({
    data: {
      userId: input.userId,
      sessionId: input.sessionId ?? null,
      type: input.type,
      payloadJson: input.payload ? JSON.stringify(input.payload) : null,
      status: "PENDING",
      expiresAt: new Date(Date.now() + ttlMs),
    },
    select: { id: true },
  });
  return cmd.id;
}

export async function waitForDaemonCommand(
  commandId: string,
  timeoutMs = 20_000
): Promise<{ status: string; errorMessage: string | null }> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const cmd = await prisma.whatsAppBridgeCommand.findUnique({
      where: { id: commandId },
      select: { status: true, errorMessage: true },
    });
    if (!cmd) return { status: "FAILED", errorMessage: "Bridge command disappeared." };
    if (cmd.status === "DONE" || cmd.status === "FAILED") {
      return cmd;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return {
    status: "TIMEOUT",
    errorMessage:
      "WhatsApp bridge worker did not respond in time. Please wait a moment and click Refresh QR.",
  };
}

export async function disconnectBridgeSession(
  userId: string,
  sessionId?: string
): Promise<void> {
  const bridgeUrl = process.env.WHATSAPP_LINK_BRIDGE_URL?.trim();
  const bridgeToken = process.env.WHATSAPP_LINK_BRIDGE_TOKEN?.trim();
  if (!bridgeUrl || !bridgeToken) return;

  try {
    const qs = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : "";
    await fetch(
      `${bridgeUrl.replace(/\/$/, "")}/v1/sessions/${encodeURIComponent(userId)}${qs}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${bridgeToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      }
    );
  } catch {
    // Bridge disconnect best-effort; DB revocation remains authoritative.
  }
}
