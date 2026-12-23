import { NextRequest, NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { requireAuthContext } from "@/lib/auth";
import { apiError } from "@/lib/security";

export const runtime = "nodejs";

const ALLOWED_CONTENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
  "audio/ogg",
  "audio/x-m4a",
  "audio/aac",
];

export async function POST(request: NextRequest) {
  if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    return apiError(
      "Media upload storage is not configured (missing BLOB_READ_WRITE_TOKEN). Paste a public HTTPS URL instead.",
      503
    );
  }

  const body = (await request.json().catch(() => null)) as HandleUploadBody | null;
  if (!body || typeof body !== "object" || !("type" in body)) {
    return apiError("Invalid upload request.", 400);
  }

  let uploaderUserId = "webhook";
  if (body.type === "blob.generate-client-token") {
    try {
      const auth = await requireAuthContext(request);
      uploaderUserId = auth.user.id;
    } catch {
      return apiError("Authentication required.", 401);
    }
  }

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const cleanPath = pathname.replace(/[^a-zA-Z0-9._-]/g, "");
        if (!cleanPath) {
          throw new Error("Invalid filename.");
        }
        return {
          allowedContentTypes: ALLOWED_CONTENT_TYPES,
          addRandomSuffix: true,
          maximumSizeInBytes: 100 * 1024 * 1024, // 100 MB (Reels & HD photos)
          tokenPayload: JSON.stringify({ userId: uploaderUserId }),
        };
      },
      onUploadCompleted: async () => {
        // Blob URL is returned directly to the client and persisted on SocialPost creation.
      },
    });
    return NextResponse.json(jsonResponse);
  } catch (err) {
    return apiError(
      err instanceof Error ? err.message : "Could not authorize media upload.",
      400
    );
  }
}
