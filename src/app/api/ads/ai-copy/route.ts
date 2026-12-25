import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";
import { adAiCopySchema } from "@/lib/validation";

export const runtime = "nodejs";

const AD_COPY_SCHEMA = {
  type: "object",
  properties: {
    headline: { type: "string" },
    primaryText: { type: "string" },
    description: { type: "string" },
    recommendedCta: {
      type: "string",
      enum: [
        "LEARN_MORE",
        "SHOP_NOW",
        "SIGN_UP",
        "CONTACT_US",
        "BOOK_NOW",
        "APPLY_NOW",
        "DOWNLOAD",
        "WHATSAPP_MESSAGE",
      ],
    },
  },
  required: ["headline", "primaryText", "description", "recommendedCta"],
  additionalProperties: false,
};

const SYSTEM_INSTRUCTION = [
  "You are a senior Meta Ads (Instagram & Facebook) direct-response copywriter.",
  "Transform the user's brief offer into a clean, high-converting ad creative.",
  "Fix any typos or rough phrasing from the user prompt. NEVER echo raw broken text verbatim.",
  "NEVER invent fake prices, discounts, deadlines, URLs, or phone numbers.",
  "headline: punchy <= 40 chars (ideal for mobile feed truncation).",
  "primaryText: 1 scroll-stopping hook line + 1-2 short benefit lines (<= 280 chars). Max 2 tasteful emojis.",
  "description: short supporting line <= 60 chars.",
  "recommendedCta: pick the best CTA enum value for the objective.",
  "Respect language: ENGLISH (crisp global English), HINGLISH (natural Latin-script Hinglish), HINDI (Devanagari).",
  "Return pure JSON matching schema — zero markdown fences.",
].join("\n");

function extractText(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const obj = payload as {
    output_text?: unknown;
    steps?: Array<{ type?: unknown; content?: Array<{ type?: unknown; text?: unknown }> }>;
    candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }>;
  };
  if (typeof obj.output_text === "string" && obj.output_text.trim()) {
    return obj.output_text.trim();
  }
  if (Array.isArray(obj.steps)) {
    const out: string[] = [];
    for (let i = obj.steps.length - 1; i >= 0; i--) {
      const s = obj.steps[i];
      if (s?.type !== "model_output") {
        if (out.length > 0) break;
        continue;
      }
      for (const p of s.content ?? []) {
        if (p?.type === "text" && typeof p.text === "string") out.push(p.text);
      }
    }
    const joined = out.reverse().join("").trim();
    if (joined) return joined;
  }
  const cand = obj.candidates?.[0]?.content?.parts
    ?.map((p) => (typeof p.text === "string" ? p.text : ""))
    .join("")
    .trim();
  return cand || null;
}

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return apiError(
        "GEMINI_API_KEY is not configured on the server. Add it in environment variables to enable AI ad copy.",
        503
      );
    }

    const input = adAiCopySchema.parse(await request.json());
    const aiSettings = await prisma.aiReplySettings.findUnique({
      where: { userId: user.id },
      select: { businessDescription: true, instructions: true },
    });

    const model = process.env.AI_REPLY_MODEL?.trim() || "gemini-3.5-flash-lite";
    const promptJson = JSON.stringify({
      brand: {
        workspace_name: user.workspaceName,
        description: aiSettings?.businessDescription || "",
        guidelines: aiSettings?.instructions || "",
      },
      offer_prompt: input.prompt,
      objective: input.objective,
      tone: input.tone,
      language: input.language,
    });

    let rawText: string | null = null;
    const endpoints = [
      {
        url: "https://generativelanguage.googleapis.com/v1beta/interactions",
        body: {
          model,
          system_instruction: SYSTEM_INSTRUCTION,
          input: promptJson,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: AD_COPY_SCHEMA,
          },
          generation_config: { temperature: 0.78, max_output_tokens: 700 },
          store: false,
        },
      },
      {
        url: `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent`,
        body: {
          systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
          contents: [{ role: "user", parts: [{ text: promptJson }] }],
          generationConfig: {
            temperature: 0.78,
            maxOutputTokens: 700,
            responseMimeType: "application/json",
            responseSchema: AD_COPY_SCHEMA,
          },
        },
      },
      {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        body: {
          systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
          contents: [{ role: "user", parts: [{ text: promptJson }] }],
          generationConfig: {
            temperature: 0.78,
            maxOutputTokens: 700,
            responseMimeType: "application/json",
            responseSchema: AD_COPY_SCHEMA,
          },
        },
      },
    ];

    let lastStatus = 0;
    for (const ep of endpoints) {
      try {
        const res = await fetch(ep.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify(ep.body),
          cache: "no-store",
          signal: AbortSignal.timeout(18_000),
        });
        lastStatus = res.status;
        if (res.ok) {
          rawText = extractText(await res.json());
          if (rawText) break;
        }
      } catch {
        // Try next endpoint
      }
    }

    if (!rawText) {
      return apiError(
        `AI ad copywriter unavailable right now (HTTP ${lastStatus || "net"}). Please retry.`,
        502
      );
    }

    try {
      const cleaned = rawText
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "");
      const parsed = JSON.parse(cleaned) as {
        headline?: unknown;
        primaryText?: unknown;
        description?: unknown;
        recommendedCta?: unknown;
      };
      return apiOk({
        headline: typeof parsed.headline === "string" ? parsed.headline.trim().slice(0, 120) : "",
        primaryText:
          typeof parsed.primaryText === "string" ? parsed.primaryText.trim().slice(0, 2000) : "",
        description:
          typeof parsed.description === "string" ? parsed.description.trim().slice(0, 300) : "",
        recommendedCta:
          typeof parsed.recommendedCta === "string" ? parsed.recommendedCta : "LEARN_MORE",
        model,
      });
    } catch {
      return apiError("AI returned an unreadable format. Please retry.", 502);
    }
  });
}
