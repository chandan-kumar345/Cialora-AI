import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";

type StoredRule = {
  id: string;
  title: string;
  termsJson: string;
  replyText: string;
  priority: number;
  isActive: boolean;
};

type ReplySettings = {
  mode: string;
  confidenceThreshold: number;
  businessDescription: string;
  tone: string;
  instructions: string;
  handoffKeywordsJson: string;
  handoffMessage: string;
};

type ReplyExample = { customerMessage: string; approvedReply: string };

export type ReplySuggestion = {
  reply: string;
  confidence: number;
  source: "FAQ" | "AI" | "HANDOFF";
  needsReview: boolean;
  reason?: string;
  errorCode?: string;
};

export function decodeStringList(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

function normalizeForMatching(value: string): string {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function containsPhrase(message: string, phrase: string): boolean {
  return Boolean(phrase) && (" " + message + " ").includes(" " + phrase + " ");
}

function isServiceReply(value: unknown): value is { reply: string; confidence: number; handoff?: boolean } {
  if (!value || typeof value !== "object") return false;
  const candidate = value as { reply?: unknown; confidence?: unknown; handoff?: unknown };
  return (
    typeof candidate.reply === "string" &&
    typeof candidate.confidence === "number" &&
    Number.isFinite(candidate.confidence) &&
    (candidate.handoff === undefined || typeof candidate.handoff === "boolean")
  );
}

export async function suggestReply(input: {
  customerMessage: string;
  settings: ReplySettings;
  rules: StoredRule[];
  examples: ReplyExample[];
}): Promise<ReplySuggestion> {
  const customerText = normalizeForMatching(input.customerMessage);
  const handoffKeywords = decodeStringList(input.settings.handoffKeywordsJson)
    .map(normalizeForMatching)
    .filter(Boolean);

  if (handoffKeywords.some((keyword) => containsPhrase(customerText, keyword))) {
    return {
      reply: input.settings.handoffMessage,
      confidence: 1,
      source: "HANDOFF",
      needsReview: true,
      reason: "This message matches a human handoff keyword.",
    };
  }

  for (const rule of [...input.rules]
    .filter((item) => item.isActive)
    .sort((a, b) => a.priority - b.priority)) {
    const terms = decodeStringList(rule.termsJson).map(normalizeForMatching).filter(Boolean);
    if (terms.some((term) => containsPhrase(customerText, term))) {
      return {
        reply: rule.replyText,
        confidence: 0.98,
        source: "FAQ",
        needsReview: false,
      };
    }
  }

  const serviceUrl = process.env.AI_REPLY_SERVICE_URL?.trim();
  const serviceToken = process.env.AI_REPLY_SERVICE_TOKEN?.trim();
  if (!serviceUrl || !serviceToken) {
    return {
      reply: "",
      confidence: 0,
      source: "AI",
      needsReview: true,
      errorCode: "AI_SERVICE_NOT_CONFIGURED",
      reason: "The Python AI reply service is not configured. Priority FAQ rules still work automatically; add AI_REPLY_SERVICE_URL & TOKEN for Gemini replies.",
    };
  }

  try {
    const response = await fetch(`${serviceUrl.replace(/\/$/, "")}/v1/reply`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${serviceToken}`,
      },
      body: JSON.stringify({
        customer_message: input.customerMessage,
        business: {
          description: input.settings.businessDescription,
          tone: input.settings.tone,
          instructions: input.settings.instructions,
        },
        examples: input.examples.slice(0, 12).map((example) => ({
          customer_message: example.customerMessage,
          approved_reply: example.approvedReply,
        })),
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      const code =
        response.status === 401
          ? "AI_SERVICE_SSO_OR_AUTH_401"
          : response.status === 503
            ? "AI_SERVICE_NO_KEY_503"
            : `AI_SERVICE_HTTP_${response.status}`;
      const reason =
        response.status === 401
          ? "AI service returned HTTP 401 (check Vercel SSO Protection on cielora-ai-reply and AI_REPLY_SERVICE_TOKEN). Priority FAQ rules still auto-reply in AUTO mode."
          : response.status === 503
            ? "AI service returned HTTP 503 (GEMINI_API_KEY is missing on cielora-ai-reply). Priority FAQ rules still auto-reply in AUTO mode."
            : `AI service returned HTTP ${response.status}. Review and reply manually.`;
      return {
        reply: "",
        confidence: 0,
        source: "AI",
        needsReview: true,
        errorCode: code,
        reason,
      };
    }
    const result: unknown = await response.json();
    if (!isServiceReply(result)) throw new Error("AI service returned an invalid reply.");

    const reply = result.reply.trim().slice(0, 1024);
    const confidence = Math.max(0, Math.min(1, result.confidence));
    const handoff = Boolean(result.handoff);
    return {
      reply: handoff ? input.settings.handoffMessage : reply,
      confidence,
      source: handoff ? "HANDOFF" : "AI",
      needsReview: handoff || confidence < input.settings.confidenceThreshold,
      reason: handoff ? "The AI recommends a human handoff." : undefined,
    };
  } catch {
    return {
      reply: "",
      confidence: 0,
      source: "AI",
      needsReview: true,
      errorCode: "AI_SERVICE_UNREACHABLE",
      reason: "The AI reply service could not be reached. Review manually or rely on Priority FAQ rules.",
    };
  }
}

export async function getWhatsAppCredentials(userId: string, phoneNumberId: string) {
  const connection = await prisma.integrationConnection.findFirst({
    where: { userId, provider: "WHATSAPP_CLOUD", providerAccountId: phoneNumberId, status: "CONNECTED" },
    select: { encryptedConfig: true },
  });
  if (!connection?.encryptedConfig) return null;

  try {
    const config = JSON.parse(decryptSecret(connection.encryptedConfig)) as {
      apiKey?: string;
      accountId?: string;
    };
    if (!config.apiKey || config.accountId !== phoneNumberId) return null;
    return { accessToken: config.apiKey };
  } catch {
    return null;
  }
}

export async function sendWhatsAppText(input: {
  phoneNumberId: string;
  recipient: string;
  accessToken: string;
  text: string;
}): Promise<boolean> {
  const version = process.env.META_GRAPH_VERSION?.trim() || "v27.0";
  try {
    const response = await fetch(
      `https://graph.facebook.com/${version}/${input.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${input.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: input.recipient,
          type: "text",
          text: { body: input.text, preview_url: false },
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      }
    );
    return response.ok;
  } catch {
    return false;
  }
}
