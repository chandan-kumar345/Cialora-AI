import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import {
  normalizeEmailAddr,
  parseEmailCredentials,
  sendEmailViaProvider,
} from "@/lib/email-provider";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const body = (await request.json().catch(() => ({}))) as {
      toEmail?: string;
      subject?: string;
      message?: string;
    };
    const toEmail = normalizeEmailAddr(body.toEmail) || normalizeEmailAddr(user.email);
    if (!toEmail) {
      return apiError("Enter a valid recipient email address.", 400);
    }

    const conn = await prisma.integrationConnection.findUnique({
      where: { userId_provider: { userId: user.id, provider: "SENDGRID_SMTP" } },
      select: { status: true, encryptedConfig: true, displayName: true },
    });
    if (!conn || conn.status !== "CONNECTED" || !conn.encryptedConfig) {
      return apiError(
        "Connect your Email ID (Gmail / Outlook / Zoho / Custom SMTP) or SendGrid/Resend/Brevo in Integrations first.",
        400
      );
    }

    let cfg: Record<string, unknown> = {};
    try {
      cfg = JSON.parse(decryptSecret(conn.encryptedConfig)) as Record<string, unknown>;
    } catch {
      return apiError("Stored email credentials could not be read. Reconnect your provider.", 500);
    }

    const creds = parseEmailCredentials(cfg, { fallbackName: user.workspaceName });
    if (!creds) {
      return apiError(
        "Add your valid Email ID, Password/API Key, and SMTP Host (for SMTP) in Integrations.",
        400
      );
    }

    const subject =
      body.subject?.trim().slice(0, 140) ||
      `Hello from ${creds.fromName} — Cielora AI Email Test`;
    const text =
      body.message?.trim().slice(0, 5000) ||
      `Hi ${user.fullName},\n\nYour ${creds.provider} email account (${creds.fromEmail}) is connected and ready to send campaigns to any recipient!\n\nTime: ${new Date().toISOString()}`;

    const sent = await sendEmailViaProvider({
      creds,
      toEmail,
      subject,
      text,
    });

    if (!sent.ok) {
      return apiError(sent.error || "Email delivery failed.", 502);
    }

    return apiOk({
      ok: true,
      provider: sent.provider,
      toEmail,
      fromEmail: creds.fromEmail,
      messageId: sent.messageId ?? null,
    });
  });
}
