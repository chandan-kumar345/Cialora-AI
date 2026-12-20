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

    const errors: string[] = [];
    let generated: { data: string; mimeType: string; model: string } | null = null;

    for (const model of IMAGE_MODELS) {
      // 1) Try Gemini v1beta Interactions API
      try {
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
            signal: AbortSignal.timeout(40_000),
          }
        );

        if (res.ok) {
          const json: unknown = await res.json();
          const img = extractInlineImage(json);
          if (img) {
            generated = { ...img, model };
            break;
          }
          errors.push(`${model} (AI Studio): no image returned`);
        } else {
          errors.push(`${model} (AI Studio HTTP ${res.status})`);
        }
      } catch {
        errors.push(`${model} (AI Studio timeout/network)`);
      }

      // 2) Try Vertex AI Express Mode (for AQ.* keys)
      try {
        const vRes = await fetch(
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
            signal: AbortSignal.timeout(40_000),
          }
        );
        if (vRes.ok) {
          const vJson: unknown = await vRes.json();
          const img = extractInlineImage(vJson);
          if (img) {
            generated = { ...img, model };
            break;
          }
          errors.push(`${model} (Vertex): no image returned`);
        } else {
          errors.push(`${model} (Vertex HTTP ${vRes.status})`);
        }
      } catch {
        errors.push(`${model} (Vertex timeout/network)`);
      }
    }

    if (!generated) {
      return apiError(
        `AI image generation failed (${errors.slice(0, 3).join("; ")}). Ensure your GEMINI_API_KEY supports image generation models.`,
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
