import { writeAuditLog } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";

const GRAPH_VERSION = () => process.env.META_GRAPH_VERSION?.trim() || "v27.0";

export interface SocialMetaOptions {
  hashtags?: string[];
  hashtagPlacement?: "CAPTION" | "FIRST_COMMENT";
  firstComment?: string;
  shareToFeed?: boolean;
  coverUrl?: string;
  altText?: string;
  locationName?: string;
  locationId?: string;
  linkUrl?: string;
  collaborators?: string[];
  audioName?: string;
  audioArtist?: string;
  audioUrl?: string;
  audioId?: string;
  audioVolume?: number;
  videoVolume?: number;
  audioStartSec?: number;
  carouselUrls?: string[];
  userTags?: string[];
}

export interface SocialDispatchDetail {
  postId: string;
  platform: string;
  postType: string;
  title: string;
  outcome: "published" | "processing" | "skipped_no_connection" | "failed";
  reason?: string;
  externalPostId?: string;
}

export interface SocialDispatchSummary {
  attempted: number;
  published: number;
  processing: number;
  failed: number;
  skippedNoConnection: number;
  details: SocialDispatchDetail[];
}

function isPublicHttpsUrl(url: string | null | undefined): url is string {
  return Boolean(url && /^https:\/\//i.test(url.trim()));
}

function parseMetaOptions(raw: string | null | undefined): SocialMetaOptions {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as SocialMetaOptions) : {};
  } catch {
    return {};
  }
}

function formatHashtags(tags: string[] | undefined): string {
  if (!Array.isArray(tags) || tags.length === 0) return "";
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tags) {
    if (typeof t !== "string") continue;
    const clean = t.trim().replace(/^#+/, "").replace(/\s+/g, "");
    if (!clean) continue;
    const lower = clean.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      out.push(`#${clean}`);
    }
  }
  return out.join(" ");
}

function buildCaption(title: string, content: string, opts: SocialMetaOptions): string {
  const parts: string[] = [];
  const head = title.trim();
  const body = content.trim();
  if (head) parts.push(head);
  if (body) parts.push(body);
  if (opts.hashtagPlacement !== "FIRST_COMMENT") {
    const tagLine = formatHashtags(opts.hashtags);
    if (tagLine) parts.push(tagLine);
  }
  return parts.join("\n\n").trim();
}

function buildFirstComment(opts: SocialMetaOptions): string {
  const parts: string[] = [];
  if (opts.firstComment?.trim()) parts.push(opts.firstComment.trim());
  if (opts.hashtagPlacement === "FIRST_COMMENT") {
    const tagLine = formatHashtags(opts.hashtags);
    if (tagLine) parts.push(tagLine);
  }
  return parts.join("\n\n").trim();
}

function inferMediaType(
  mediaType: string | undefined | null,
  mediaUrl: string | null | undefined,
  postType: string
): "NONE" | "IMAGE" | "VIDEO" {
  if (postType === "REEL") return "VIDEO";
  if (mediaType === "VIDEO" || mediaType === "IMAGE") return mediaType;
  if (!mediaUrl) return "NONE";
  if (/\.(mp4|mov|m4v|webm)(\?.*)?$/i.test(mediaUrl)) return "VIDEO";
  if (/^https?:\/\//i.test(mediaUrl)) return "IMAGE";
  return "NONE";
}

function parseConnectionCredentials(encryptedConfig: string | null): {
  accessToken: string | null;
  accountId: string | null;
} {
  if (!encryptedConfig) return { accessToken: null, accountId: null };
  try {
    const raw = JSON.parse(decryptSecret(encryptedConfig)) as {
      apiKey?: unknown;
      accessToken?: unknown;
      accountId?: unknown;
    };
    const token =
      typeof raw.apiKey === "string" && raw.apiKey.trim()
        ? raw.apiKey.trim()
        : typeof raw.accessToken === "string" && raw.accessToken.trim()
          ? raw.accessToken.trim()
          : null;
    const accountId =
      typeof raw.accountId === "string" && raw.accountId.trim()
        ? raw.accountId.trim()
        : null;
    return { accessToken: token, accountId };
  } catch {
    return { accessToken: null, accountId: null };
  }
}

type PublishResult =
  | { state: "published"; externalId?: string }
  | { state: "processing"; containerId: string }
  | { state: "failed"; error: string };

async function postFirstComment(
  version: string,
  externalPostId: string,
  accessToken: string,
  commentText: string
): Promise<void> {
  if (!commentText) return;
  try {
    await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(externalPostId)}/comments`,
      {
        method: "POST",
        body: new URLSearchParams({
          message: commentText.slice(0, 2200),
          access_token: accessToken,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      }
    );
  } catch {
    // Best-effort first comment — do not roll back a successfully published post
  }
}

async function publishToFacebook(input: {
  pageId: string;
  accessToken: string;
  postType: string;
  mediaType: "NONE" | "IMAGE" | "VIDEO";
  message: string;
  title: string;
  mediaUrl: string | null;
  options: SocialMetaOptions;
}): Promise<PublishResult> {
  const version = GRAPH_VERSION();
  const base = `https://graph.facebook.com/${version}/${encodeURIComponent(input.pageId)}`;
  const placeParam: Record<string, string> =
    input.options.locationId && /^\d+$/.test(input.options.locationId)
      ? { place: input.options.locationId }
      : {};

  try {
    // 1. Facebook Page Story (Photo or Video)
    if (input.postType === "STORY") {
      if (!isPublicHttpsUrl(input.mediaUrl)) {
        return {
          state: "failed",
          error: "Facebook Stories require a public HTTPS image or video URL.",
        };
      }
      if (input.mediaType === "VIDEO") {
        const startRes = await fetch(`${base}/video_stories`, {
          method: "POST",
          body: new URLSearchParams({
            upload_phase: "start",
            access_token: input.accessToken,
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(15_000),
        });
        const startBody = (await startRes.json().catch(() => ({}))) as {
          video_id?: string;
          upload_url?: string;
          error?: { message?: string };
        };
        if (!startRes.ok || !startBody.video_id || !startBody.upload_url) {
          return {
            state: "failed",
            error:
              startBody.error?.message ||
              `Facebook Video Story start failed (HTTP ${startRes.status}).`,
          };
        }
        const upRes = await fetch(startBody.upload_url, {
          method: "POST",
          headers: {
            Authorization: `OAuth ${input.accessToken}`,
            file_url: input.mediaUrl,
          },
          cache: "no-store",
          signal: AbortSignal.timeout(45_000),
        });
        if (!upRes.ok) {
          return {
            state: "failed",
            error: `Facebook Video Story upload failed (HTTP ${upRes.status}).`,
          };
        }
        const finRes = await fetch(`${base}/video_stories`, {
          method: "POST",
          body: new URLSearchParams({
            upload_phase: "finish",
            video_id: startBody.video_id,
            access_token: input.accessToken,
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(20_000),
        });
        const finBody = (await finRes.json().catch(() => ({}))) as {
          post_id?: string;
          error?: { message?: string };
        };
        if (!finRes.ok || finBody.error) {
          return {
            state: "failed",
            error:
              finBody.error?.message ||
              `Facebook Video Story finish failed (HTTP ${finRes.status}).`,
          };
        }
        return { state: "published", externalId: finBody.post_id || startBody.video_id };
      }

      const photoRes = await fetch(`${base}/photos`, {
        method: "POST",
        body: new URLSearchParams({
          url: input.mediaUrl,
          published: "false",
          access_token: input.accessToken,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      const photoBody = (await photoRes.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string };
      };
      if (!photoRes.ok || !photoBody.id) {
        return {
          state: "failed",
          error:
            photoBody.error?.message ||
            `Facebook Story photo upload failed (HTTP ${photoRes.status}).`,
        };
      }
      const storyRes = await fetch(`${base}/photo_stories`, {
        method: "POST",
        body: new URLSearchParams({
          photo_id: photoBody.id,
          access_token: input.accessToken,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      const storyBody = (await storyRes.json().catch(() => ({}))) as {
        post_id?: string;
        error?: { message?: string };
      };
      if (!storyRes.ok || storyBody.error) {
        return {
          state: "failed",
          error:
            storyBody.error?.message ||
            `Facebook Photo Story failed (HTTP ${storyRes.status}).`,
        };
      }
      return { state: "published", externalId: storyBody.post_id || photoBody.id };
    }

    // 2. Facebook Multi-Photo Carousel
    if (input.postType === "CAROUSEL") {
      const urls = [
        ...(isPublicHttpsUrl(input.mediaUrl) ? [input.mediaUrl] : []),
        ...(input.options.carouselUrls ?? []).filter((u) => isPublicHttpsUrl(u)),
      ].slice(0, 10);
      if (urls.length < 2) {
        return {
          state: "failed",
          error: "Facebook Carousels need at least 2 public HTTPS image URLs.",
        };
      }
      const fbids: string[] = [];
      for (const url of urls) {
        const upRes = await fetch(`${base}/photos`, {
          method: "POST",
          body: new URLSearchParams({
            url,
            published: "false",
            access_token: input.accessToken,
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(15_000),
        });
        const upBody = (await upRes.json().catch(() => ({}))) as {
          id?: string;
          error?: { message?: string };
        };
        if (!upRes.ok || !upBody.id) {
          return {
            state: "failed",
            error:
              upBody.error?.message ||
              `Facebook multi-photo upload failed (HTTP ${upRes.status}).`,
          };
        }
        fbids.push(upBody.id);
      }
      const attached: Record<string, string> = {
        message: input.message,
        access_token: input.accessToken,
        ...placeParam,
      };
      fbids.forEach((id, idx) => {
        attached[`attached_media[${idx}]`] = JSON.stringify({ media_fbid: id });
      });
      const feedRes = await fetch(`${base}/feed`, {
        method: "POST",
        body: new URLSearchParams(attached),
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      const feedBody = (await feedRes.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string };
      };
      if (!feedRes.ok || !feedBody.id) {
        return {
          state: "failed",
          error:
            feedBody.error?.message ||
            `Facebook carousel publish failed (HTTP ${feedRes.status}).`,
        };
      }
      return { state: "published", externalId: feedBody.id };
    }

    // 3. Facebook Page Reel (3-step Reels Publishing API via public HTTPS file_url)
    if (input.postType === "REEL") {
      if (!isPublicHttpsUrl(input.mediaUrl)) {
        return {
          state: "failed",
          error:
            "Facebook Reels require a publicly reachable HTTPS MP4/MOV video URL. Upload a video first.",
        };
      }

      const startRes = await fetch(`${base}/video_reels`, {
        method: "POST",
        body: new URLSearchParams({
          upload_phase: "start",
          access_token: input.accessToken,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      const startBody = (await startRes.json().catch(() => ({}))) as {
        video_id?: string;
        upload_url?: string;
        error?: { message?: string };
      };
      if (!startRes.ok || !startBody.video_id || !startBody.upload_url) {
        return {
          state: "failed",
          error:
            startBody.error?.message ||
            `Facebook Reel start failed (HTTP ${startRes.status}).`,
        };
      }

      const uploadRes = await fetch(startBody.upload_url, {
        method: "POST",
        headers: {
          Authorization: `OAuth ${input.accessToken}`,
          file_url: input.mediaUrl,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(45_000),
      });
      const uploadBody = (await uploadRes.json().catch(() => ({}))) as {
        success?: boolean;
        error?: { message?: string };
      };
      if (!uploadRes.ok || uploadBody.error) {
        return {
          state: "failed",
          error:
            uploadBody.error?.message ||
            `Facebook Reel video transfer failed (HTTP ${uploadRes.status}).`,
        };
      }

      const finishRes = await fetch(`${base}/video_reels`, {
        method: "POST",
        body: new URLSearchParams({
          upload_phase: "finish",
          video_id: startBody.video_id,
          video_state: "PUBLISHED",
          description: input.message,
          access_token: input.accessToken,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });
      const finishBody = (await finishRes.json().catch(() => ({}))) as {
        success?: boolean;
        post_id?: string;
        error?: { message?: string };
      };
      if (!finishRes.ok || finishBody.error) {
        return {
          state: "failed",
          error:
            finishBody.error?.message ||
            `Facebook Reel publish failed (HTTP ${finishRes.status}).`,
        };
      }
      return {
        state: "published",
        externalId: finishBody.post_id || startBody.video_id,
      };
    }

    // 4. Facebook Feed Video
    if (input.mediaType === "VIDEO") {
      if (!isPublicHttpsUrl(input.mediaUrl)) {
        return {
          state: "failed",
          error: "Facebook video posts require a public HTTPS video URL.",
        };
      }
      const res = await fetch(`${base}/videos`, {
        method: "POST",
        body: new URLSearchParams({
          file_url: input.mediaUrl,
          title: input.title,
          description: input.message,
          access_token: input.accessToken,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(30_000),
      });
      const body = (await res.json().catch(() => ({}))) as {
        id?: string;
        post_id?: string;
        error?: { message?: string };
      };
      if (!res.ok) {
        return {
          state: "failed",
          error:
            body.error?.message || `Facebook video API returned HTTP ${res.status}.`,
        };
      }
      return { state: "published", externalId: body.post_id || body.id };
    }

    // 5. Facebook Feed Photo or Text (+ optional Link preview / Place tag)
    const isPhoto = input.mediaType === "IMAGE" && isPublicHttpsUrl(input.mediaUrl);
    const paramsObj: Record<string, string> = {
      access_token: input.accessToken,
      ...placeParam,
    };
    if (isPhoto) {
      paramsObj.url = input.mediaUrl!;
      paramsObj.caption = input.message;
    } else {
      paramsObj.message = input.message;
      if (input.options.linkUrl && isPublicHttpsUrl(input.options.linkUrl)) {
        paramsObj.link = input.options.linkUrl;
      }
    }
    const params = new URLSearchParams(paramsObj);
    const res = await fetch(`${base}/${isPhoto ? "photos" : "feed"}`, {
      method: "POST",
      body: params,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as {
      id?: string;
      post_id?: string;
      error?: { message?: string };
    };
    if (!res.ok) {
      return {
        state: "failed",
        error: body.error?.message || `Facebook API returned HTTP ${res.status}.`,
      };
    }
    return { state: "published", externalId: body.post_id || body.id };
  } catch {
    return { state: "failed", error: "Could not reach Facebook Graph API." };
  }
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function isMediaNotReadyError(body: {
  error?: { message?: string; error_user_msg?: string; code?: number; error_subcode?: number };
}): boolean {
  const code = body.error?.code;
  const subcode = body.error?.error_subcode;
  const msg = `${body.error?.message || ""} ${body.error?.error_user_msg || ""}`;
  return (
    code === 9007 ||
    subcode === 2207027 ||
    /media id is not available|not ready for publishing|still processing/i.test(msg)
  );
}

async function publishInstagramContainer(
  base: string,
  containerId: string,
  accessToken: string
): Promise<PublishResult> {
  const maxPublishAttempts = 3;
  for (let attempt = 0; attempt < maxPublishAttempts; attempt += 1) {
    const pubRes = await fetch(`${base}/media_publish`, {
      method: "POST",
      body: new URLSearchParams({
        creation_id: containerId,
        access_token: accessToken,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const pubBody = (await pubRes.json().catch(() => ({}))) as {
      id?: string;
      error?: {
        message?: string;
        error_user_msg?: string;
        code?: number;
        error_subcode?: number;
      };
    };
    if (pubRes.ok && pubBody.id) {
      return { state: "published", externalId: pubBody.id };
    }
    if (isMediaNotReadyError(pubBody)) {
      if (attempt < maxPublishAttempts - 1) {
        await sleep(2500);
        continue;
      }
      // Keep retrying automatically on the next scheduler cycle rather than failing prematurely
      return { state: "processing", containerId };
    }
    return {
      state: "failed",
      error:
        pubBody.error?.error_user_msg ||
        pubBody.error?.message ||
        `Instagram publish failed (HTTP ${pubRes.status}).`,
    };
  }
  return { state: "processing", containerId };
}

async function checkInstagramContainerStatus(
  version: string,
  containerId: string,
  accessToken: string
): Promise<{ code: string; detail?: string }> {
  const statusUrl = new URL(
    `https://graph.facebook.com/${version}/${encodeURIComponent(containerId)}`
  );
  statusUrl.searchParams.set("fields", "status_code,status");
  statusUrl.searchParams.set("access_token", accessToken);

  const res = await fetch(statusUrl, {
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await res.json().catch(() => ({}))) as {
    status_code?: string;
    status?: string;
    error?: { message?: string };
  };
  if (!res.ok) {
    return {
      code: "ERROR",
      detail: body.error?.message || `Container status HTTP ${res.status}`,
    };
  }
  return { code: body.status_code || "IN_PROGRESS", detail: body.status };
}

function cleanUserHandles(arr: string[] | undefined, max: number): string[] {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((h) => h.trim().replace(/^@+/, ""))
    .filter((h) => /^[a-zA-Z0-9._]{1,30}$/.test(h))
    .slice(0, max);
}

async function publishToInstagram(input: {
  igUserId: string;
  accessToken: string;
  postType: string;
  mediaType: "NONE" | "IMAGE" | "VIDEO";
  caption: string;
  mediaUrl: string | null;
  existingContainerId: string | null;
  options: SocialMetaOptions;
}): Promise<PublishResult> {
  const version = GRAPH_VERSION();
  const base = `https://graph.facebook.com/${version}/${encodeURIComponent(input.igUserId)}`;
  const collaborators = cleanUserHandles(input.options.collaborators, 3);
  const locationParam: Record<string, string> =
    input.options.locationId && /^\d+$/.test(input.options.locationId)
      ? { location_id: input.options.locationId }
      : {};

  try {
    let containerId = input.existingContainerId;
    const isReelOrVideo =
      input.postType === "REEL" ||
      (input.postType !== "CAROUSEL" && input.mediaType === "VIDEO");
    const isStory = input.postType === "STORY";
    const isCarousel = input.postType === "CAROUSEL";

    if (!containerId) {
      if (isCarousel) {
        const urls = [
          ...(isPublicHttpsUrl(input.mediaUrl) ? [input.mediaUrl] : []),
          ...(input.options.carouselUrls ?? []).filter((u) => isPublicHttpsUrl(u)),
        ].slice(0, 10);
        if (urls.length < 2) {
          return {
            state: "failed",
            error: "Instagram Carousels require at least 2 public HTTPS image/video URLs.",
          };
        }
        const childIds: string[] = [];
        for (const url of urls) {
          const isVid = /\.(mp4|mov|m4v|webm)(\?.*)?$/i.test(url);
          const cRes = await fetch(`${base}/media`, {
            method: "POST",
            body: new URLSearchParams({
              is_carousel_item: "true",
              ...(isVid
                ? { media_type: "VIDEO", video_url: url }
                : {
                    image_url: url,
                    ...(input.options.altText ? { alt_text: input.options.altText.slice(0, 500) } : {}),
                  }),
              access_token: input.accessToken,
            }),
            cache: "no-store",
            signal: AbortSignal.timeout(20_000),
          });
          const cBody = (await cRes.json().catch(() => ({}))) as {
            id?: string;
            error?: { message?: string };
          };
          if (!cRes.ok || !cBody.id) {
            return {
              state: "failed",
              error:
                cBody.error?.message ||
                `Instagram carousel item failed (HTTP ${cRes.status}).`,
            };
          }
          childIds.push(cBody.id);
        }

        const parentParams: Record<string, string> = {
          media_type: "CAROUSEL",
          children: childIds.join(","),
          caption: input.caption,
          ...locationParam,
          access_token: input.accessToken,
        };
        if (collaborators.length > 0) {
          parentParams.collaborators = JSON.stringify(collaborators);
        }
        const parentRes = await fetch(`${base}/media`, {
          method: "POST",
          body: new URLSearchParams(parentParams),
          cache: "no-store",
          signal: AbortSignal.timeout(20_000),
        });
        const parentBody = (await parentRes.json().catch(() => ({}))) as {
          id?: string;
          error?: { message?: string };
        };
        if (!parentRes.ok || !parentBody.id) {
          return {
            state: "failed",
            error:
              parentBody.error?.message ||
              `Instagram carousel container failed (HTTP ${parentRes.status}).`,
          };
        }
        containerId = parentBody.id;
      } else {
        if (!isPublicHttpsUrl(input.mediaUrl)) {
          return {
            state: "failed",
            error: isReelOrVideo
              ? "Instagram Reels require a publicly reachable HTTPS MP4/MOV video URL."
              : "Instagram Graph API requires a publicly reachable HTTPS image/video URL.",
          };
        }

        const paramsObj: Record<string, string> = {
          access_token: input.accessToken,
        };
        if (isStory) {
          paramsObj.media_type = "STORIES";
          if (input.mediaType === "VIDEO") {
            paramsObj.video_url = input.mediaUrl;
          } else {
            paramsObj.image_url = input.mediaUrl;
          }
        } else if (isReelOrVideo) {
          paramsObj.media_type = "REELS";
          paramsObj.video_url = input.mediaUrl;
          paramsObj.caption = input.caption;
          paramsObj.share_to_feed =
            input.options.shareToFeed === false ? "false" : "true";
          Object.assign(paramsObj, locationParam);
          if (input.options.coverUrl && isPublicHttpsUrl(input.options.coverUrl)) {
            paramsObj.cover_url = input.options.coverUrl;
          }
          if (input.options.audioName?.trim()) {
            paramsObj.audio_name = input.options.audioName.trim().slice(0, 100);
          }
          if (input.options.audioId && /^\d{1,64}$/.test(input.options.audioId.trim())) {
            const audioVol =
              typeof input.options.audioVolume === "number"
                ? Math.max(0, Math.min(100, Math.round(input.options.audioVolume)))
                : 100;
            const videoVol =
              typeof input.options.videoVolume === "number"
                ? Math.max(0, Math.min(100, Math.round(input.options.videoVolume)))
                : 100;
            paramsObj.audio_configuration = JSON.stringify({
              audio_id: input.options.audioId.trim(),
              audio_volume: audioVol,
              video_volume: videoVol,
            });
          }
          if (collaborators.length > 0) {
            paramsObj.collaborators = JSON.stringify(collaborators);
          }
        } else {
          paramsObj.image_url = input.mediaUrl;
          paramsObj.caption = input.caption;
          Object.assign(paramsObj, locationParam);
          if (input.options.altText?.trim()) {
            paramsObj.alt_text = input.options.altText.trim().slice(0, 500);
          }
          if (collaborators.length > 0) {
            paramsObj.collaborators = JSON.stringify(collaborators);
          }
        }

        const createRes = await fetch(`${base}/media`, {
          method: "POST",
          body: new URLSearchParams(paramsObj),
          cache: "no-store",
          signal: AbortSignal.timeout(20_000),
        });
        const createBody = (await createRes.json().catch(() => ({}))) as {
          id?: string;
          error?: { message?: string };
        };
        if (!createRes.ok || !createBody.id) {
          return {
            state: "failed",
            error:
              createBody.error?.message ||
              `Instagram media container failed (HTTP ${createRes.status}).`,
          };
        }
        containerId = createBody.id;
      }
    }

    // Always poll container status for ALL Instagram media types (including image Stories & Posts),
    // because Meta processes Story/Image containers asynchronously and returns "Media ID is not available" (9007)
    // if media_publish is called before status_code === FINISHED.
    const maxAttempts = isReelOrVideo || isCarousel ? 8 : 7;
    const pollDelayMs = isReelOrVideo || isCarousel ? 3000 : 2000;
    for (let i = 0; i < maxAttempts; i += 1) {
      const check = await checkInstagramContainerStatus(
        version,
        containerId,
        input.accessToken
      );
      if (check.code === "FINISHED" || check.code === "PUBLISHED") {
        return publishInstagramContainer(base, containerId, input.accessToken);
      }
      if (check.code === "ERROR" || check.code === "EXPIRED") {
        return {
          state: "failed",
          error:
            check.detail || `Instagram media processing ${check.code.toLowerCase()}.`,
        };
      }
      if (i < maxAttempts - 1) {
        await sleep(pollDelayMs);
      }
    }

    return { state: "processing", containerId };
  } catch {
    return { state: "failed", error: "Could not reach Instagram Graph API." };
  }
}

async function resolveLinkedInAuthorUrn(
  accessToken: string,
  accountId: string | null
): Promise<string | null> {
  const clean = accountId?.trim() || "";
  if (clean.startsWith("urn:li:")) return clean;

  // Try OpenID Connect /v2/userinfo to resolve member URN cleanly
  try {
    const res = await fetch("https://api.linkedin.com/v2/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) {
      const body = (await res.json().catch(() => ({}))) as { sub?: string };
      if (body.sub && typeof body.sub === "string") {
        return `urn:li:person:${body.sub.trim()}`;
      }
    }
  } catch {
    // Fall back to configured accountId if present
  }

  if (clean) {
    return /^\d+$/.test(clean)
      ? `urn:li:organization:${clean}`
      : `urn:li:person:${clean}`;
  }
  return null;
}

const LINKEDIN_API_VERSION = () =>
  process.env.LINKEDIN_API_VERSION?.trim() || "202609";

function formatLinkedInError(
  status: number,
  body: { message?: string; error_description?: string; serviceErrorCode?: number } | null
): string {
  const detail =
    body?.message || body?.error_description || "";
  if (status === 401) {
    return detail
      ? `LinkedIn token expired or invalid (${detail}). Reconnect LinkedIn in Integrations.`
      : "LinkedIn access token expired or invalid. Reconnect LinkedIn in Integrations.";
  }
  if (status === 403) {
    return detail
      ? `LinkedIn permission denied (${detail}). Confirm the "Share on LinkedIn" (w_member_social) product is enabled and reconnect.`
      : 'LinkedIn permission denied (HTTP 403). Enable "Share on LinkedIn" (w_member_social) in your LinkedIn app and reconnect.';
  }
  return detail
    ? `LinkedIn API error (HTTP ${status}): ${detail}`
    : `LinkedIn API returned HTTP ${status}.`;
}

async function uploadImageBytesToLinkedIn(
  uploadUrl: string,
  accessToken: string,
  imageUrl: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const imgRes = await fetch(imageUrl, {
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!imgRes.ok) {
    return {
      ok: false,
      error: `Could not download image URL for LinkedIn upload (HTTP ${imgRes.status}).`,
    };
  }
  const imgBytes = await imgRes.arrayBuffer();
  const contentType = imgRes.headers.get("content-type") || "image/jpeg";

  let putRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": contentType,
    },
    body: imgBytes,
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  // Some presigned storage upload URLs reject Authorization headers
  if (putRes.status === 401 || putRes.status === 403) {
    putRes = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": contentType },
      body: imgBytes,
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
  }
  if (!putRes.ok) {
    return { ok: false, error: `LinkedIn image binary upload failed (HTTP ${putRes.status}).` };
  }
  return { ok: true };
}

async function uploadLinkedInRestImage(
  accessToken: string,
  authorUrn: string,
  imageUrl: string
): Promise<{ imageUrn: string } | { error: string; status?: number }> {
  const regRes = await fetch(
    "https://api.linkedin.com/rest/images?action=initializeUpload",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "X-Restli-Protocol-Version": "2.0.0",
        "Linkedin-Version": LINKEDIN_API_VERSION(),
      },
      body: JSON.stringify({
        initializeUploadRequest: { owner: authorUrn },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    }
  );
  const regBody = (await regRes.json().catch(() => ({}))) as {
    value?: { uploadUrl?: string; image?: string };
    message?: string;
    error_description?: string;
  };
  const uploadUrl = regBody.value?.uploadUrl;
  const imageUrn = regBody.value?.image;
  if (!regRes.ok || !uploadUrl || !imageUrn) {
    return {
      status: regRes.status,
      error: formatLinkedInError(regRes.status, regBody),
    };
  }
  const put = await uploadImageBytesToLinkedIn(uploadUrl, accessToken, imageUrl);
  if (!put.ok) return { error: put.error };
  return { imageUrn };
}

async function uploadLinkedInImageAsset(
  accessToken: string,
  authorUrn: string,
  imageUrl: string
): Promise<{ assetUrn: string } | { error: string }> {
  const regRes = await fetch("https://api.linkedin.com/v2/assets?action=registerUpload", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "X-Restli-Protocol-Version": "2.0.0",
    },
    body: JSON.stringify({
      registerUploadRequest: {
        recipes: ["urn:li:digitalmediaRecipe:feedshare-image"],
        owner: authorUrn,
        serviceRelationships: [
          {
            relationshipType: "OWNER",
            identifier: "urn:li:userGeneratedContent",
          },
        ],
      },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const regBody = (await regRes.json().catch(() => ({}))) as {
    value?: {
      asset?: string;
      uploadMechanism?: {
        "com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest"?: {
          uploadUrl?: string;
        };
      };
    };
    message?: string;
    error_description?: string;
  };
  const uploadUrl =
    regBody.value?.uploadMechanism?.[
      "com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest"
    ]?.uploadUrl;
  const assetUrn = regBody.value?.asset;

  if (!regRes.ok || !uploadUrl || !assetUrn) {
    return {
      error: formatLinkedInError(regRes.status, regBody),
    };
  }

  const put = await uploadImageBytesToLinkedIn(uploadUrl, accessToken, imageUrl);
  if (!put.ok) return { error: put.error };
  return { assetUrn };
}

async function publishToLinkedIn(input: {
  accountId: string | null;
  accessToken: string;
  mediaType: "NONE" | "IMAGE" | "VIDEO";
  title: string;
  message: string;
  mediaUrl: string | null;
  options: SocialMetaOptions;
}): Promise<PublishResult> {
  if (input.mediaType === "VIDEO") {
    return {
      state: "failed",
      error:
        "LinkedIn video auto-publishing isn't supported yet. Switch to an Image or Text/Link post, or upload the video directly on LinkedIn.",
    };
  }

  try {
    const authorUrn = await resolveLinkedInAuthorUrn(
      input.accessToken,
      input.accountId
    );
    if (!authorUrn) {
      return {
        state: "failed",
        error:
          "Could not resolve LinkedIn author URN. Reconnect LinkedIn in Integrations or add your urn:li:person:... / urn:li:organization:... ID.",
      };
    }

    // 1. Primary: Modern versioned LinkedIn Posts API (POST /rest/posts)
    let restContent: Record<string, unknown> | undefined;
    let restInitFallback = false;

    if (input.mediaType === "IMAGE" && isPublicHttpsUrl(input.mediaUrl)) {
      const uploaded = await uploadLinkedInRestImage(
        input.accessToken,
        authorUrn,
        input.mediaUrl
      );
      if ("error" in uploaded) {
        if (uploaded.status === 404 || uploaded.status === 426 || uploaded.status === 400) {
          restInitFallback = true;
        } else {
          return { state: "failed", error: uploaded.error };
        }
      } else {
        restContent = {
          media: {
            id: uploaded.imageUrn,
            title: input.title.slice(0, 200),
            ...(input.options.altText?.trim()
              ? { altText: input.options.altText.trim().slice(0, 400) }
              : {}),
          },
        };
      }
    } else if (input.options.linkUrl && isPublicHttpsUrl(input.options.linkUrl)) {
      restContent = {
        article: {
          source: input.options.linkUrl,
          title: input.title.slice(0, 200),
        },
      };
    }

    if (!restInitFallback) {
      const restRes = await fetch("https://api.linkedin.com/rest/posts", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${input.accessToken}`,
          "Content-Type": "application/json",
          "X-Restli-Protocol-Version": "2.0.0",
          "Linkedin-Version": LINKEDIN_API_VERSION(),
        },
        body: JSON.stringify({
          author: authorUrn,
          commentary: input.message.slice(0, 3000),
          visibility: "PUBLIC",
          distribution: {
            feedDistribution: "MAIN_FEED",
            targetEntities: [],
            thirdPartyDistributionChannels: [],
          },
          lifecycleState: "PUBLISHED",
          isReshareDisabledByAuthor: false,
          ...(restContent ? { content: restContent } : {}),
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });

      if (restRes.ok) {
        const restBody = (await restRes.json().catch(() => ({}))) as { id?: string };
        const externalId =
          restRes.headers.get("x-restli-id") || restBody.id || undefined;
        return { state: "published", externalId };
      }

      const restErrBody = (await restRes.json().catch(() => ({}))) as {
        message?: string;
        error_description?: string;
        serviceErrorCode?: number;
      };
      // Only fall back to legacy ugcPosts when version/endpoint itself is rejected
      if (restRes.status !== 404 && restRes.status !== 426 && restRes.status !== 410) {
        return {
          state: "failed",
          error: formatLinkedInError(restRes.status, restErrBody),
        };
      }
    }

    // 2. Fallback: Legacy LinkedIn v2/ugcPosts (for older apps/versions)
    let shareMediaCategory: "NONE" | "ARTICLE" | "IMAGE" = "NONE";
    let media: Array<Record<string, unknown>> | undefined;

    if (input.mediaType === "IMAGE" && isPublicHttpsUrl(input.mediaUrl)) {
      const uploaded = await uploadLinkedInImageAsset(
        input.accessToken,
        authorUrn,
        input.mediaUrl
      );
      if ("error" in uploaded) {
        return { state: "failed", error: uploaded.error };
      }
      shareMediaCategory = "IMAGE";
      media = [
        {
          status: "READY",
          media: uploaded.assetUrn,
          title: { text: input.title.slice(0, 200) },
          ...(input.options.altText?.trim()
            ? { description: { text: input.options.altText.trim().slice(0, 400) } }
            : {}),
        },
      ];
    } else if (input.options.linkUrl && isPublicHttpsUrl(input.options.linkUrl)) {
      shareMediaCategory = "ARTICLE";
      media = [
        {
          status: "READY",
          originalUrl: input.options.linkUrl,
          title: { text: input.title.slice(0, 200) },
        },
      ];
    }

    const res = await fetch("https://api.linkedin.com/v2/ugcPosts", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
        "Content-Type": "application/json",
        "X-Restli-Protocol-Version": "2.0.0",
      },
      body: JSON.stringify({
        author: authorUrn,
        lifecycleState: "PUBLISHED",
        specificContent: {
          "com.linkedin.ugc.ShareContent": {
            shareCommentary: { text: input.message.slice(0, 3000) },
            shareMediaCategory,
            ...(media ? { media } : {}),
          },
        },
        visibility: {
          "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC",
        },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });

    const body = (await res.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
      error_description?: string;
      serviceErrorCode?: number;
    };
    if (!res.ok) {
      return {
        state: "failed",
        error: formatLinkedInError(res.status, body),
      };
    }

    const externalId = res.headers.get("x-restli-id") || body.id || undefined;
    return { state: "published", externalId };
  } catch (err) {
    return {
      state: "failed",
      error:
        err instanceof Error
          ? `LinkedIn request failed: ${err.message}`
          : "Could not reach LinkedIn API.",
    };
  }
}

/**
 * Publishes due SCHEDULED/PROCESSING social posts for one user (or across all users when userId is null).
 * Uses optimistic status claiming so concurrent cron + daemon ticks never double-publish.
 */
export async function dispatchDueSocialPosts(
  userId: string | null,
  options?: { postId?: string; actorEmail?: string }
): Promise<SocialDispatchSummary> {
  const now = new Date();
  const candidates = await prisma.socialPost.findMany({
    where: {
      ...(userId ? { userId } : {}),
      ...(options?.postId
        ? { id: options.postId }
        : {
            OR: [
              { status: "SCHEDULED", scheduledAt: { lte: now } },
              { status: "PROCESSING" },
            ],
          }),
    },
    orderBy: { scheduledAt: "asc" },
    take: 25,
  });

  if (candidates.length === 0) {
    return {
      attempted: 0,
      published: 0,
      processing: 0,
      failed: 0,
      skippedNoConnection: 0,
      details: [],
    };
  }

  const userIds = Array.from(new Set(candidates.map((p) => p.userId)));
  const connections = await prisma.integrationConnection.findMany({
    where: {
      userId: { in: userIds },
      provider: { in: ["INSTAGRAM", "FACEBOOK", "LINKEDIN"] },
      status: "CONNECTED",
    },
  });
  const connMap = new Map(
    connections.map((c) => [`${c.userId}:${c.provider}`, c])
  );

  const summary: SocialDispatchSummary = {
    attempted: 0,
    published: 0,
    processing: 0,
    failed: 0,
    skippedNoConnection: 0,
    details: [],
  };

  for (const post of candidates) {
    const resolvedPostType = ["REEL", "CAROUSEL", "STORY"].includes(post.postType)
      ? post.postType
      : "POST";
    const resolvedMediaType = inferMediaType(
      post.mediaType,
      post.mediaUrl,
      resolvedPostType
    );
    const metaOptions = parseMetaOptions(post.metaOptionsJson);

    const allowedFrom = options?.postId
      ? [post.status]
      : ["SCHEDULED", "PROCESSING"];
    if (
      post.status === "PUBLISHING" ||
      (post.status === "PUBLISHED" && Boolean(post.externalPostId))
    ) {
      continue;
    }

    if (
      post.platform !== "INSTAGRAM" &&
      post.platform !== "FACEBOOK" &&
      post.platform !== "LINKEDIN"
    ) {
      summary.attempted += 1;
      summary.skippedNoConnection += 1;
      summary.details.push({
        postId: post.id,
        platform: post.platform,
        postType: resolvedPostType,
        title: post.title,
        outcome: "skipped_no_connection",
        reason: `Auto-dispatch supports Instagram, Facebook & LinkedIn (${post.platform} requires manual publishing).`,
      });
      continue;
    }

    const conn = connMap.get(`${post.userId}:${post.platform}`);
    const { accessToken, accountId } = parseConnectionCredentials(
      conn?.encryptedConfig ?? null
    );
    const resolvedAccountId = conn?.providerAccountId || accountId;

    const missingMetaAccount =
      post.platform !== "LINKEDIN" && !resolvedAccountId;
    if (!conn || !accessToken || missingMetaAccount) {
      summary.attempted += 1;
      summary.skippedNoConnection += 1;
      const platformLabel =
        post.platform === "INSTAGRAM"
          ? "Instagram Business"
          : post.platform === "FACEBOOK"
            ? "Facebook Page"
            : "LinkedIn";
      const reason =
        post.platform === "LINKEDIN"
          ? "Connect LinkedIn in Integrations with an OAuth Access Token (w_member_social or w_organization_social)."
          : `Connect ${platformLabel} in Integrations via Continue with Facebook (or paste a real Page token & ID).`;
      await prisma.socialPost.update({
        where: { id: post.id },
        data: { lastError: reason },
      });
      summary.details.push({
        postId: post.id,
        platform: post.platform,
        postType: resolvedPostType,
        title: post.title,
        outcome: "skipped_no_connection",
        reason,
      });
      continue;
    }

    const claim = await prisma.socialPost.updateMany({
      where: {
        id: post.id,
        status: { in: allowedFrom },
      },
      data: { status: "PUBLISHING" },
    });
    if (claim.count === 0) {
      continue;
    }

    summary.attempted += 1;
    const messageText = buildCaption(post.title, post.content, metaOptions);
    const result: PublishResult =
      post.platform === "FACEBOOK"
        ? await publishToFacebook({
            pageId: resolvedAccountId!,
            accessToken,
            postType: resolvedPostType,
            mediaType: resolvedMediaType,
            title: post.title,
            message: messageText,
            mediaUrl: post.mediaUrl,
            options: metaOptions,
          })
        : post.platform === "LINKEDIN"
          ? await publishToLinkedIn({
              accountId: resolvedAccountId,
              accessToken,
              mediaType: resolvedMediaType,
              title: post.title,
              message: messageText,
              mediaUrl: post.mediaUrl,
              options: metaOptions,
            })
          : await publishToInstagram({
              igUserId: resolvedAccountId!,
              accessToken,
              postType: resolvedPostType,
              mediaType: resolvedMediaType,
              caption: messageText,
              mediaUrl: post.mediaUrl,
              existingContainerId: post.containerId,
              options: metaOptions,
            });

    if (result.state === "published") {
      // Auto-post First Comment (Meta IG/FB only; LinkedIn does not use IG first-comment pattern here)
      const firstCommentText = buildFirstComment(metaOptions);
      if (
        result.externalId &&
        firstCommentText &&
        resolvedPostType !== "STORY" &&
        post.platform !== "LINKEDIN"
      ) {
        await postFirstComment(
          GRAPH_VERSION(),
          result.externalId,
          accessToken,
          firstCommentText
        );
      }

      await prisma.socialPost.update({
        where: { id: post.id },
        data: {
          status: "PUBLISHED",
          publishedAt: new Date(),
          externalPostId: result.externalId ?? null,
          containerId: null,
          lastError: null,
        },
      });
      await prisma.notification.create({
        data: {
          userId: post.userId,
          title: `Published ${resolvedPostType} to ${
            post.platform === "INSTAGRAM"
              ? "Instagram"
              : post.platform === "FACEBOOK"
                ? "Facebook"
                : "LinkedIn"
          }`,
          message: `"${post.title}" went live automatically.`,
          category: "AUTOMATION",
          actionUrl: post.campaignId ? `/campaigns/${post.campaignId}` : "/social",
        },
      });
      await writeAuditLog({
        userId: post.userId,
        actorEmail: options?.actorEmail ?? "system:social-scheduler",
        action: "SOCIAL_POST_PUBLISHED",
        entityType: "SocialPost",
        entityId: post.id,
        metadata: {
          platform: post.platform,
          postType: resolvedPostType,
          externalPostId: result.externalId ?? null,
        },
      });
      summary.published += 1;
      summary.details.push({
        postId: post.id,
        platform: post.platform,
        postType: resolvedPostType,
        title: post.title,
        outcome: "published",
        externalPostId: result.externalId,
      });
    } else if (result.state === "processing") {
      await prisma.socialPost.update({
        where: { id: post.id },
        data: {
          status: "PROCESSING",
          containerId: result.containerId,
          lastError: null,
        },
      });
      summary.processing += 1;
      summary.details.push({
        postId: post.id,
        platform: post.platform,
        postType: resolvedPostType,
        title: post.title,
        outcome: "processing",
        reason:
          "Instagram is finishing media processing — will publish automatically on the next check.",
      });
    } else {
      await prisma.socialPost.update({
        where: { id: post.id },
        data: {
          status: "FAILED",
          lastError: result.error,
          containerId: post.containerId,
        },
      });
      summary.failed += 1;
      summary.details.push({
        postId: post.id,
        platform: post.platform,
        postType: resolvedPostType,
        title: post.title,
        outcome: "failed",
        reason: result.error,
      });
    }
  }

  return summary;
}
