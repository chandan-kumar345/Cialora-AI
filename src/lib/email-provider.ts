export type EmailProviderKind = "SENDGRID" | "RESEND" | "BREVO";

export interface EmailProviderCreds {
  provider: EmailProviderKind;
  apiKey: string;
  fromEmail: string;
  fromName: string;
  replyTo?: string | null;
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

export function normalizeEmailAddr(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = String(raw).trim().toLowerCase();
  if (!cleaned || cleaned.length > 254 || !SIMPLE_EMAIL_RE.test(cleaned)) return null;
  return cleaned;
}

export function detectEmailProvider(
  apiKey: string,
  explicit?: string | null
): EmailProviderKind {
  const norm = (explicit || "").toUpperCase();
  if (norm === "RESEND" || norm === "BREVO" || norm === "SENDGRID") {
    return norm;
  }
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

  const fromEmail =
    normalizeEmailAddr(options?.fallbackFrom) ||
    normalizeEmailAddr(typeof cfg.fromEmail === "string" ? cfg.fromEmail : null) ||
    normalizeEmailAddr(typeof cfg.accountId === "string" ? cfg.accountId : null);
  if (!fromEmail) return null;

  const provider = detectEmailProvider(
    apiKey,
    typeof cfg.providerType === "string" ? cfg.providerType : null
  );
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

export async function sendEmailViaProvider(
  input: SendEmailInput
): Promise<{ ok: boolean; provider: EmailProviderKind; messageId?: string; error?: string }> {
  const { creds } = input;
  const html = buildEmailHtml(input);
  const subject = input.subject.slice(0, 200);
  const toEmail = input.toEmail.trim();
  const toName = input.toName?.trim() || "";

  try {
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
  } catch {
    return {
      ok: false,
      provider: creds.provider,
      error: `Could not reach ${creds.provider} API.`,
    };
  }
}
