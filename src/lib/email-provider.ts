import nodemailer from "nodemailer";

export type EmailProviderKind = "SMTP" | "SENDGRID" | "RESEND" | "BREVO";

export interface EmailProviderCreds {
  provider: EmailProviderKind;
  apiKey: string; // SMTP password / App Password when provider === "SMTP"
  fromEmail: string;
  fromName: string;
  replyTo?: string | null;
  smtpHost?: string | null;
  smtpPort?: number | null;
  smtpSecure?: boolean | null;
  smtpUser?: string | null;
}

export interface SendEmailInput {
  creds: EmailProviderCreds;
  toEmail: string;
  toName?: string | null;
  subject: string;
  text: string;
  html?: string | null;
  mediaUrl?: string | null;
  links?: Array<{ label: string; url: string }>;
  unsubscribeUrl?: string | null;
}

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;
const SAFE_SMTP_HOST_RE = /^(?=.{3,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export function normalizeEmailAddr(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = String(raw).trim().toLowerCase();
  if (!cleaned || cleaned.length > 254 || !SIMPLE_EMAIL_RE.test(cleaned)) return null;
  return cleaned;
}

/**
 * Rejects localhost, loopback, link-local, and RFC1918 private IPs to prevent SSRF via SMTP host.
 */
export function isSafeSmtpHost(raw: string | null | undefined): boolean {
  const host = (raw || "").trim().toLowerCase();
  if (!host || !SAFE_SMTP_HOST_RE.test(host)) return false;
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return false;
  }
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 127 || a === 10 || a === 0) return false;
    if (a === 169 && b === 254) return false;
    if (a === 192 && b === 168) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
  }
  return true;
}

export function detectEmailProvider(
  apiKey: string,
  explicit?: string | null,
  smtpHost?: string | null
): EmailProviderKind {
  const norm = (explicit || "").toUpperCase();
  if (norm === "SMTP" || norm === "RESEND" || norm === "BREVO" || norm === "SENDGRID") {
    return norm;
  }
  if (smtpHost && smtpHost.trim()) return "SMTP";
  const key = apiKey.trim();
  if (key.startsWith("re_")) return "RESEND";
  if (key.startsWith("xkeysib-")) return "BREVO";
  return "SENDGRID";
}

export function parseEmailCredentials(
  cfg: Record<string, unknown>,
  options?: { fallbackFrom?: string | null; fallbackName?: string | null }
): EmailProviderCreds | null {
  const apiKey = typeof cfg.apiKey === "string" ? cfg.apiKey.trim() : "";
  if (!apiKey) return null;

  const smtpHost =
    typeof cfg.smtpHost === "string" && cfg.smtpHost.trim()
      ? cfg.smtpHost.trim().toLowerCase()
      : null;

  const fromEmail =
    normalizeEmailAddr(options?.fallbackFrom) ||
    normalizeEmailAddr(typeof cfg.fromEmail === "string" ? cfg.fromEmail : null) ||
    normalizeEmailAddr(typeof cfg.smtpUser === "string" ? cfg.smtpUser : null) ||
    normalizeEmailAddr(typeof cfg.accountId === "string" ? cfg.accountId : null);
  if (!fromEmail) return null;

  const provider = detectEmailProvider(
    apiKey,
    typeof cfg.providerType === "string" ? cfg.providerType : null,
    smtpHost
  );

  if (provider === "SMTP") {
    if (!smtpHost || !isSafeSmtpHost(smtpHost)) return null;
    const rawPort = Number(cfg.smtpPort ?? 465);
    const smtpPort =
      Number.isInteger(rawPort) && rawPort >= 1 && rawPort <= 65535 ? rawPort : 465;
    const smtpSecure =
      typeof cfg.smtpSecure === "boolean" ? cfg.smtpSecure : smtpPort === 465;
    const smtpUser =
      (typeof cfg.smtpUser === "string" && cfg.smtpUser.trim()) || fromEmail;
    const fromName =
      (typeof cfg.fromName === "string" && cfg.fromName.trim()) ||
      options?.fallbackName?.trim() ||
      fromEmail.split("@")[0];
    const replyTo = normalizeEmailAddr(typeof cfg.replyTo === "string" ? cfg.replyTo : null);
    return {
      provider: "SMTP",
      apiKey,
      fromEmail,
      fromName,
      replyTo,
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
    };
  }

  const fromName =
    (typeof cfg.fromName === "string" && cfg.fromName.trim()) ||
    options?.fallbackName?.trim() ||
    "Cielora AI";
  const replyTo = normalizeEmailAddr(typeof cfg.replyTo === "string" ? cfg.replyTo : null);

  return { provider, apiKey, fromEmail, fromName, replyTo };
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function buildEmailHtml(input: SendEmailInput): string {
  if (input.html?.trim()) return input.html.trim();
  const safeLinks = (input.links || []).filter(
    (l) => l && l.url && /^https:\/\/[^\s]+$/i.test(l.url.trim())
  );
  const imgHtml =
    input.mediaUrl && /^https:\/\/[^\s]+$/i.test(input.mediaUrl.trim())
      ? `<div style="margin-bottom:16px"><img src="${escapeHtml(input.mediaUrl.trim())}" alt="" style="max-width:100%;border-radius:14px;display:block" /></div>`
      : "";
  const btnsHtml = safeLinks.length
    ? `<div style="margin-top:20px">${safeLinks
        .map(
          (l) =>
            `<a href="${escapeHtml(l.url.trim())}" style="display:inline-block;margin:0 8px 8px 0;padding:11px 20px;border-radius:999px;background:linear-gradient(90deg,#7c3aed,#d946ef);color:#ffffff;text-decoration:none;font-weight:700;font-size:13px">${escapeHtml(l.label)}</a>`
        )
        .join("")}</div>`
    : "";
  const bodyHtml = escapeHtml(input.text).replace(/\r?\n/g, "<br />");
  const unsubHtml = input.unsubscribeUrl
    ? `<div style="margin-top:24px;padding-top:12px;border-top:1px solid #f1f5f9;font-size:11px;color:#94a3b8">Sent via ${escapeHtml(input.creds.fromName)} · <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#64748b">Unsubscribe</a></div>`
    : `<div style="margin-top:24px;padding-top:12px;border-top:1px solid #f1f5f9;font-size:11px;color:#94a3b8">Sent via ${escapeHtml(input.creds.fromName)}</div>`;

  return `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;line-height:1.6;color:#0f172a;max-width:600px;margin:0 auto;padding:20px;border:1px solid #ede9fe;border-radius:18px;background:#ffffff">${imgHtml}<div>${bodyHtml}</div>${btnsHtml}${unsubHtml}</div>`;
}

// Optional test transport override for unit tests
type SmtpSendFn = (
  creds: EmailProviderCreds,
  mailOptions: Record<string, unknown>
) => Promise<{ messageId?: string }>;
let testSmtpSender: SmtpSendFn | undefined;
export function setSmtpSenderForTests(fn: SmtpSendFn | undefined) {
  testSmtpSender = fn;
}

export async function sendEmailViaProvider(
  input: SendEmailInput
): Promise<{ ok: boolean; provider: EmailProviderKind; messageId?: string; error?: string }> {
  const { creds } = input;
  const html = buildEmailHtml(input);
  const subject = input.subject.slice(0, 200);
  const toEmail = input.toEmail.trim();
  const toName = input.toName?.trim() || "";

  try {
    if (creds.provider === "SMTP") {
      if (!creds.smtpHost || !isSafeSmtpHost(creds.smtpHost)) {
        return {
          ok: false,
          provider: "SMTP",
          error: "Invalid or blocked SMTP hostname.",
        };
      }
      const mailOptions: Record<string, unknown> = {
        from: `"${creds.fromName.replaceAll('"', "")}" <${creds.fromEmail}>`,
        to: toName ? `"${toName.replaceAll('"', "")}" <${toEmail}>` : toEmail,
        subject,
        text: input.text,
        html,
        ...(creds.replyTo ? { replyTo: creds.replyTo } : {}),
        ...(input.unsubscribeUrl
          ? { headers: { "List-Unsubscribe": `<${input.unsubscribeUrl}>` } }
          : {}),
      };
      if (testSmtpSender) {
        const res = await testSmtpSender(creds, mailOptions);
        return { ok: true, provider: "SMTP", messageId: res.messageId };
      }

      const transporter = nodemailer.createTransport({
        host: creds.smtpHost,
        port: creds.smtpPort ?? 465,
        secure: creds.smtpSecure ?? (creds.smtpPort ?? 465) === 465,
        auth: {
          user: creds.smtpUser || creds.fromEmail,
          pass: creds.apiKey,
        },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });

      const info = await transporter.sendMail(mailOptions);
      return { ok: true, provider: "SMTP", messageId: info.messageId || undefined };
    }

    if (creds.provider === "RESEND") {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${creds.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: creds.fromName ? `${creds.fromName} <${creds.fromEmail}>` : creds.fromEmail,
          to: [toName ? `${toName} <${toEmail}>` : toEmail],
          subject,
          text: input.text,
          html,
          ...(creds.replyTo ? { reply_to: creds.replyTo } : {}),
          ...(input.unsubscribeUrl
            ? { headers: { "List-Unsubscribe": `<${input.unsubscribeUrl}>` } }
            : {}),
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(12_000),
      });
      const json = (await res.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
      };
      if (!res.ok) {
        return {
          ok: false,
          provider: "RESEND",
          error: (json.message || `Resend HTTP ${res.status}`).slice(0, 180),
        };
      }
      return { ok: true, provider: "RESEND", messageId: json.id };
    }

    if (creds.provider === "BREVO") {
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": creds.apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sender: { name: creds.fromName, email: creds.fromEmail },
          to: [{ email: toEmail, ...(toName ? { name: toName } : {}) }],
          subject,
          textContent: input.text,
          htmlContent: html,
          ...(creds.replyTo ? { replyTo: { email: creds.replyTo } } : {}),
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(12_000),
      });
      const json = (await res.json().catch(() => ({}))) as {
        messageId?: string;
        message?: string;
      };
      if (!res.ok) {
        return {
          ok: false,
          provider: "BREVO",
          error: (json.message || `Brevo HTTP ${res.status}`).slice(0, 180),
        };
      }
      return { ok: true, provider: "BREVO", messageId: json.messageId };
    }

    // Default: SendGrid v3 Mail Send
    const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        personalizations: [
          {
            to: [{ email: toEmail, ...(toName ? { name: toName } : {}) }],
          },
        ],
        from: { email: creds.fromEmail, name: creds.fromName },
        ...(creds.replyTo ? { reply_to: { email: creds.replyTo } } : {}),
        subject,
        ...(input.unsubscribeUrl
          ? { headers: { "List-Unsubscribe": `<${input.unsubscribeUrl}>` } }
          : {}),
        content: [
          { type: "text/plain", value: input.text },
          { type: "text/html", value: html },
        ],
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as {
        errors?: Array<{ message?: string }>;
      };
      return {
        ok: false,
        provider: "SENDGRID",
        error: (json.errors?.[0]?.message || `SendGrid HTTP ${res.status}`).slice(0, 180),
      };
    }
    return {
      ok: true,
      provider: "SENDGRID",
      messageId: res.headers.get("x-message-id") || undefined,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : "";
    const msg =
      creds.provider === "SMTP" && rawMsg
        ? rawMsg.includes("Invalid login") || rawMsg.includes("535")
          ? "SMTP login rejected — verify your email ID and App Password."
          : rawMsg.slice(0, 180)
        : `Could not reach ${creds.provider} server.`;
    return { ok: false, provider: creds.provider, error: msg };
  }
}
