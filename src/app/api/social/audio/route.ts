import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { apiOk } from "@/lib/security";

export const runtime = "nodejs";

export interface IgAudioTrack {
  id: string;
  title: string;
  artist: string;
  durationSec: number | null;
  previewUrl: string | null;
  audioType: "music" | "original_sound";
}

function getGraphVersion(): string {
  const raw = process.env.META_GRAPH_VERSION?.trim() || "v27.0";
  return /^v\d+\.\d+$/.test(raw) ? raw : "v27.0";
}

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const q = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 80);
    const typeParam = request.nextUrl.searchParams.get("type");
    const audioType: "music" | "original_sound" =
      typeParam === "original_sound" ? "original_sound" : "music";

    const conn = await prisma.integrationConnection.findFirst({
      where: {
        userId: user.id,
        provider: "INSTAGRAM",
        status: "CONNECTED",
      },
      select: {
        providerAccountId: true,
        encryptedConfig: true,
      },
    });

    if (!conn?.encryptedConfig || !conn.providerAccountId) {
      return apiOk({
        available: false,
        tracks: [] as IgAudioTrack[],
        message: "Connect Instagram in Integrations to browse Meta's Audio Library, or upload your own MP3/M4A/WAV track.",
      });
    }

    let accessToken = "";
    try {
      const parsed = JSON.parse(decryptSecret(conn.encryptedConfig)) as {
        apiKey?: string;
        accessToken?: string;
      };
      accessToken = (parsed.apiKey || parsed.accessToken || "").trim();
    } catch {
      accessToken = "";
    }

    if (!accessToken) {
      return apiOk({
        available: false,
        tracks: [] as IgAudioTrack[],
        message: "Instagram token could not be decrypted. Reconnect Instagram in Integrations.",
      });
    }

    try {
      const version = getGraphVersion();
      const url = new URL(`https://graph.facebook.com/${version}/ig_audio`);
      url.searchParams.set("user_id", conn.providerAccountId);
      url.searchParams.set("audio_type", audioType);
      url.searchParams.set("limit", "15");
      url.searchParams.set(
        "fields",
        "id,title,display_artist,duration_in_ms,progressive_download_url,cover_artwork_thumbnail_uri"
      );
      if (q) {
        url.searchParams.set("q", q);
      }

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });

      const body = (await res.json().catch(() => ({}))) as {
        data?: Array<{
          id?: string;
          audio_asset_id?: string;
          title?: string;
          display_artist?: string;
          duration_in_ms?: number;
          progressive_download_url?: string;
        }>;
        error?: { message?: string };
      };

      if (!res.ok) {
        return apiOk({
          available: false,
          tracks: [] as IgAudioTrack[],
          message:
            body.error?.message ||
            "Meta Audio API is not enabled on this app/account yet. You can still enter a track name or upload an MP3/M4A/WAV file.",
        });
      }

      const tracks: IgAudioTrack[] = [];
      for (const item of body.data ?? []) {
        const id = String(item.audio_asset_id || item.id || "").trim();
        if (!id || !/^\d{1,64}$/.test(id)) continue;
        tracks.push({
          id,
          title: (item.title || `Track ${id}`).slice(0, 100),
          artist: (item.display_artist || (audioType === "original_sound" ? "Original audio" : "Instagram Music")).slice(0, 100),
          durationSec:
            typeof item.duration_in_ms === "number" && Number.isFinite(item.duration_in_ms)
              ? Math.round(item.duration_in_ms / 1000)
              : null,
          previewUrl:
            typeof item.progressive_download_url === "string" &&
            /^https:\/\//i.test(item.progressive_download_url)
              ? item.progressive_download_url
              : null,
          audioType,
        });
      }

      return apiOk({
        available: true,
        tracks,
        ...(tracks.length === 0
          ? { message: q ? `No Instagram audio found for "${q}".` : "No trending Instagram audio returned for this account." }
          : {}),
      });
    } catch {
      return apiOk({
        available: false,
        tracks: [] as IgAudioTrack[],
        message: "Could not reach Instagram Audio API right now. Upload your own audio file or type a track name instead.",
      });
    }
  });
}
