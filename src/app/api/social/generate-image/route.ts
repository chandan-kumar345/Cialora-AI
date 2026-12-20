import { NextRequest } from "next/server";
import { put } from "@vercel/blob";
import { z } from "zod";
import { withProtectedRoute } from "@/lib/auth";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 60;

const imageGenSchema = z.object({
  prompt: z.string().trim().min(4, "Enter a visual prompt to generate an image.").max(1400),
  postType: z.enum(["POST", "REEL", "CAROUSEL", "STORY"]).optional().default("POST"),
  aspectRatio: z.enum(["1:1", "4:5", "9:16", "16:9"]).optional(),
});

const IMAGE_MODELS = [
  "gemini-3.1-flash-lite-image",
  "gemini-nano-banana-2.1",
  "gemini-nano-banana-3",
  "gemini-3-pro-image",
];

function resolveAspectRatio(
  postType: "POST" | "REEL" | "CAROUSEL" | "STORY",
  explicit?: "1:1" | "4:5" | "9:16" | "16:9"
): "1:1" | "4:5" | "9:16" | "16:9" {
  if (explicit) return explicit;
  if (postType === "REEL" || postType === "STORY") return "9:16";
  return "4:5";
}

function extractInlineImage(payload: unknown): { data: string; mimeType: string } | null {
  if (!payload || typeof payload !== "object") return null;
  const obj = payload as {
    output_image?: { data?: unknown; mime_type?: unknown; mimeType?: unknown };
    steps?: Array<{
      type?: unknown;
      content?: Array<{
        type?: unknown;
        data?: unknown;
        mime_type?: unknown;
        mimeType?: unknown;
      }>;
    }>;
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { data?: unknown; mimeType?: unknown };
          inline_data?: { data?: unknown; mime_type?: unknown };
        }>;
      };
    }>;
  };

  if (obj.output_image && typeof obj.output_image.data === "string" && obj.output_image.data) {
    return {
      data: obj.output_image.data,
      mimeType:
        (typeof obj.output_image.mime_type === "string" && obj.output_image.mime_type) ||
        (typeof obj.output_image.mimeType === "string" && obj.output_image.mimeType) ||
        "image/png",
    };
  }

  if (Array.isArray(obj.steps)) {
    for (let i = obj.steps.length - 1; i >= 0; i--) {
      const step = obj.steps[i];
      if (!Array.isArray(step?.content)) continue;
      for (let j = step.content.length - 1; j >= 0; j--) {
        const part = step.content[j];
        if (part?.type === "image" && typeof part.data === "string" && part.data) {
          return {
            data: part.data,
            mimeType:
              (typeof part.mime_type === "string" && part.mime_type) ||
              (typeof part.mimeType === "string" && part.mimeType) ||
              "image/png",
          };
        }
      }
    }
  }

  for (const cand of obj.candidates ?? []) {
    for (const part of cand?.content?.parts ?? []) {
      const inline = part?.inlineData || part?.inline_data;
      if (inline && typeof inline.data === "string" && inline.data) {
        const mime =
          (part?.inlineData && typeof part.inlineData.mimeType === "string"
            ? part.inlineData.mimeType
            : undefined) ||
          (part?.inline_data && typeof part.inline_data.mime_type === "string"
            ? part.inline_data.mime_type
            : undefined) ||
          "image/png";
        return { data: inline.data, mimeType: mime };
      }
    }
  }

  return null;
}

function extFromMime(mimeType: string): string {
  if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return "jpg";
  if (mimeType.includes("webp")) return "webp";
  return "png";
}

async function readGoogleErrorDetail(res: Response, apiKey: string): Promise<string> {
  try {
    const json = (await res.json()) as {
      error?: { message?: unknown; status?: unknown; code?: unknown };
    };
    const msg =
      typeof json?.error?.message === "string" ? json.error.message.trim() : "";
    const status =
      typeof json?.error?.status === "string" ? json.error.status.trim() : "";
    const combined = [status, msg].filter(Boolean).join(": ");
    if (!combined) return "";
    return combined.replaceAll(apiKey, "[redacted]").replace(/\s+/g, " ").slice(0, 220);
  } catch {
    return "";
  }
}

function isQuotaZeroOrBillingError(detail: string): boolean {
  return /limit:\s*0\b|free[_\s-]?tier|billing|paid[_\s-]?tier|zero quota/i.test(
    detail
  );
}

async function waitMs(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

async function tryAiStudioInteractions(
  apiKey: string,
  model: string,
  enrichedPrompt: string,
  aspectRatio: "1:1" | "4:5" | "9:16" | "16:9"
) {
  const res = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/interactions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        model,
        input: enrichedPrompt,
        response_modalities: ["text", "image"],
        response_format: {
          type: "image",
          mime_type: "image/jpeg",
          aspect_ratio: aspectRatio,
          image_size: "1K",
        },
        store: false,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    }
  );
  return res;
}

async function tryAiStudioGenerateContent(
  apiKey: string,
  model: string,
  enrichedPrompt: string,
  aspectRatio: "1:1" | "4:5" | "9:16" | "16:9"
) {
  return fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: enrichedPrompt }] }],
        generationConfig: {
          responseModalities: ["IMAGE", "TEXT"],
          imageConfig: { aspectRatio },
        },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    }
  );
}

async function tryVertexGenerateContent(
  apiKey: string,
  model: string,
  enrichedPrompt: string,
  aspectRatio: "1:1" | "4:5" | "9:16" | "16:9"
) {
  return fetch(
    `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: enrichedPrompt }] }],
        generationConfig: {
          responseModalities: ["IMAGE", "TEXT"],
          imageConfig: { aspectRatio },
        },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    }
  );
}

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return apiError(
        "GEMINI_API_KEY is not configured on the server. Add it in Vercel to generate AI images.",
        503
      );
    }
    if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
      return apiError(
        "Vercel Blob storage is not configured (missing BLOB_READ_WRITE_TOKEN).",
        503
      );
    }

    const input = imageGenSchema.parse(await request.json());
    const aspectRatio = resolveAspectRatio(input.postType, input.aspectRatio);
    const enrichedPrompt = `${input.prompt.trim()}\nClean commercial social media visual (${aspectRatio} aspect ratio), high resolution, sharp focus, balanced lighting, no garbled or misspelled text, no watermarks.`;

    const isVertexExpressKey = apiKey.startsWith("AQ.");
    const errors: string[] = [];
    let quotaZeroCount = 0;
    let rateLimitedCount = 0;
    let generated: { data: string; mimeType: string; model: string } | null = null;

    for (const model of IMAGE_MODELS) {
      if (isVertexExpressKey) {
        // Vertex AI Express Mode keys (AQ.*) should go directly to aiplatform.googleapis.com
        try {
          const vRes = await tryVertexGenerateContent(
            apiKey,
            model,
            enrichedPrompt,
            aspectRatio
          );
          if (vRes.ok) {
            const img = extractInlineImage(await vRes.json());
            if (img) {
              generated = { ...img, model };
              break;
            }
            errors.push(`${model} (Vertex): no image returned`);
          } else {
            const detail = await readGoogleErrorDetail(vRes, apiKey);
            if (vRes.status === 429) {
              rateLimitedCount += 1;
              if (isQuotaZeroOrBillingError(detail)) quotaZeroCount += 1;
            }
            errors.push(
              `${model} (Vertex HTTP ${vRes.status}${detail ? ` - ${detail}` : ""})`
            );
          }
        } catch {
          errors.push(`${model} (Vertex timeout/network)`);
        }
        continue;
      }

      // Standard Google AI Studio key (AIza...): call AI Studio Interactions API first
      let studioStatus = 0;
      let studioDetail = "";
      try {
        let res = await tryAiStudioInteractions(
          apiKey,
          model,
          enrichedPrompt,
          aspectRatio
        );
        if (res.status === 429) {
          studioDetail = await readGoogleErrorDetail(res, apiKey);
          // Retry once only on genuine transient rate limits, never on limit: 0 / billing errors
          if (!isQuotaZeroOrBillingError(studioDetail)) {
            await waitMs(1200);
            res = await tryAiStudioInteractions(
              apiKey,
              model,
              enrichedPrompt,
              aspectRatio
            );
            if (!res.ok) {
              studioDetail = await readGoogleErrorDetail(res, apiKey);
            }
          }
        }

        studioStatus = res.status;
        if (res.ok) {
          const img = extractInlineImage(await res.json());
          if (img) {
            generated = { ...img, model };
            break;
          }
          errors.push(`${model} (AI Studio): no image returned`);
        } else {
          if (!studioDetail) {
            studioDetail = await readGoogleErrorDetail(res, apiKey);
          }
          if (res.status === 429) {
            rateLimitedCount += 1;
            if (isQuotaZeroOrBillingError(studioDetail)) {
              quotaZeroCount += 1;
            }
          }
          errors.push(
            `${model} (AI Studio HTTP ${res.status}${studioDetail ? ` - ${studioDetail}` : ""})`
          );
        }
      } catch {
        errors.push(`${model} (AI Studio timeout/network)`);
      }

      // Fallback to AI Studio generateContent only on endpoint/schema mismatch (400/404)
      if (studioStatus === 400 || studioStatus === 404) {
        try {
          const gcRes = await tryAiStudioGenerateContent(
            apiKey,
            model,
            enrichedPrompt,
            aspectRatio
          );
          if (gcRes.ok) {
            const img = extractInlineImage(await gcRes.json());
            if (img) {
              generated = { ...img, model };
              break;
            }
            errors.push(`${model} (generateContent): no image returned`);
          } else {
            const detail = await readGoogleErrorDetail(gcRes, apiKey);
            if (gcRes.status === 429) {
              rateLimitedCount += 1;
              if (isQuotaZeroOrBillingError(detail)) quotaZeroCount += 1;
            }
            errors.push(
              `${model} (generateContent HTTP ${gcRes.status}${detail ? ` - ${detail}` : ""})`
            );
          }
        } catch {
          errors.push(`${model} (generateContent timeout/network)`);
        }
      }

      // Stop early once multiple models confirm free-tier / billing limit: 0
      if (quotaZeroCount >= 2) {
        break;
      }
    }

    if (!generated) {
      if (quotaZeroCount > 0) {
        return apiError(
          `Your Gemini API project has no image-generation quota on the free tier (limit: 0 / billing required). Link a Cloud Billing account to the Google AI Studio project for GEMINI_API_KEY and retry. Details: ${errors.slice(0, 2).join("; ")}`,
          429
        );
      }
      if (rateLimitedCount > 0 && rateLimitedCount === errors.length) {
        return apiError(
          `Gemini image generation is temporarily rate-limited or out of quota (HTTP 429). Wait a minute or enable/verify billing in Google AI Studio for GEMINI_API_KEY. Details: ${errors.slice(0, 2).join("; ")}`,
          429
        );
      }
      return apiError(
        `AI image generation failed (${errors.slice(0, 3).join("; ")}). Ensure your GEMINI_API_KEY has billing enabled and supports image generation models.`,
        502
      );
    }

    const buffer = Buffer.from(generated.data, "base64");
    if (buffer.length === 0 || buffer.length > 15 * 1024 * 1024) {
      return apiError("Generated image payload was invalid or too large.", 502);
    }

    const safeMime = generated.mimeType.startsWith("image/")
      ? generated.mimeType.split(";")[0].trim()
      : "image/jpeg";
    const ext = extFromMime(safeMime);
    const pathname = `ai-posts/${user.id}/${Date.now()}.${ext}`;

    const blob = await put(pathname, buffer, {
      access: "public",
      contentType: safeMime,
      addRandomSuffix: true,
    });

    return apiOk({
      url: blob.url,
      mimeType: safeMime,
      aspectRatio,
      model: generated.model,
    });
  });
}
