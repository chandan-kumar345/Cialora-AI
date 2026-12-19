import { writeAuditLog } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";

const GRAPH_VERSION = () => process.env.META_GRAPH_VERSION?.trim() || "v27.0";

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

async function publishToFacebook(input: {
  pageId: string;
  accessToken: string;
  postType: string;
  mediaType: "NONE" | "IMAGE" | "VIDEO";
  message: string;
  title: string;
  mediaUrl: string | null;
}): Promise<PublishResult> {
  const version = GRAPH_VERSION();
  const base = `https://graph.facebook.com/${version}/${encodeURIComponent(input.pageId)}`;

  try {
    // 1. Facebook Page Reel (3-step Reels Publishing API via public HTTPS file_url)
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

    // 2. Facebook Feed Video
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

    // 3. Facebook Feed Photo or Text
    const isPhoto = input.mediaType === "IMAGE" && isPublicHttpsUrl(input.mediaUrl);
    const params = new URLSearchParams({
      access_token: input.accessToken,
      ...(isPhoto
        ? { url: input.mediaUrl!, caption: input.message }
        : { message: input.message }),
    });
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

async function publishInstagramContainer(
  base: string,
  containerId: string,
  accessToken: string
): Promise<PublishResult> {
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
    error?: { message?: string };
  };
  if (!pubRes.ok || !pubBody.id) {
    return {
      state: "failed",
      error:
        pubBody.error?.message ||
        `Instagram publish failed (HTTP ${pubRes.status}).`,
    };
  }
  return { state: "published", externalId: pubBody.id };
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

async function publishToInstagram(input: {
  igUserId: string;
  accessToken: string;
  postType: string;
  mediaType: "NONE" | "IMAGE" | "VIDEO";
  caption: string;
  mediaUrl: string | null;
  existingContainerId: string | null;
}): Promise<PublishResult> {
  const version = GRAPH_VERSION();
  const base = `https://graph.facebook.com/${version}/${encodeURIComponent(input.igUserId)}`;

  try {
    // Resume polling if an async Reels/Video container was already created
    let containerId = input.existingContainerId;
    const isReelOrVideo = input.postType === "REEL" || input.mediaType === "VIDEO";

    if (!containerId) {
      if (!isPublicHttpsUrl(input.mediaUrl)) {
        return {
          state: "failed",
          error: isReelOrVideo
            ? "Instagram Reels require a publicly reachable HTTPS MP4/MOV video URL. Upload a video first."
            : "Instagram Graph API requires a publicly reachable HTTPS image URL to publish.",
        };
      }

      const params = isReelOrVideo
        ? new URLSearchParams({
            media_type: "REELS",
            video_url: input.mediaUrl,
            caption: input.caption,
            share_to_feed: "true",
            access_token: input.accessToken,
          })
        : new URLSearchParams({
            image_url: input.mediaUrl,
            caption: input.caption,
            access_token: input.accessToken,
          });

      const createRes = await fetch(`${base}/media`, {
        method: "POST",
        body: params,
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

    if (!isReelOrVideo) {
      return publishInstagramContainer(base, containerId, input.accessToken);
    }

    // For Reels/Videos, poll Meta's transcoder briefly inline (up to ~18s).
    // If still IN_PROGRESS, persist containerId as PROCESSING so the next tick publishes it.
    const maxAttempts = 6;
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
          error: check.detail || `Instagram Reel processing ${check.code.toLowerCase()}.`,
        };
      }
      if (i < maxAttempts - 1) {
        await sleep(3000);
      }
    }

    return { state: "processing", containerId };
  } catch {
    return { state: "failed", error: "Could not reach Instagram Graph API." };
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
      provider: { in: ["INSTAGRAM", "FACEBOOK"] },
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
    const resolvedPostType = post.postType === "REEL" ? "REEL" : "POST";
    const resolvedMediaType = inferMediaType(
      post.mediaType,
      post.mediaUrl,
      resolvedPostType
    );

    // If manual postId trigger on a DRAFT/FAILED post, allow claiming it too.
    const allowedFrom = options?.postId
      ? [post.status]
      : ["SCHEDULED", "PROCESSING"];
    if (post.status === "PUBLISHING" || post.status === "PUBLISHED") {
      continue;
    }

    if (post.platform !== "INSTAGRAM" && post.platform !== "FACEBOOK") {
      summary.attempted += 1;
      summary.skippedNoConnection += 1;
      summary.details.push({
        postId: post.id,
        platform: post.platform,
        postType: resolvedPostType,
        title: post.title,
        outcome: "skipped_no_connection",
        reason: `Auto-dispatch supports Instagram & Facebook (${post.platform} requires manual publishing).`,
      });
      continue;
    }

    const conn = connMap.get(`${post.userId}:${post.platform}`);
    const { accessToken, accountId } = parseConnectionCredentials(
      conn?.encryptedConfig ?? null
    );
    const resolvedAccountId = conn?.providerAccountId || accountId;

    if (!conn || !accessToken || !resolvedAccountId) {
      summary.attempted += 1;
      summary.skippedNoConnection += 1;
      const reason = `Connect ${
        post.platform === "INSTAGRAM" ? "Instagram Business" : "Facebook Page"
      } in Integrations via Continue with Facebook (or paste a real Page token & ID).`;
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

    // Atomic claim to prevent duplicate publishing under concurrent ticks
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
    const messageText = `${post.title}\n\n${post.content}`.trim();
    const result: PublishResult =
      post.platform === "FACEBOOK"
        ? await publishToFacebook({
            pageId: resolvedAccountId,
            accessToken,
            postType: resolvedPostType,
            mediaType: resolvedMediaType,
            title: post.title,
            message: messageText,
            mediaUrl: post.mediaUrl,
          })
        : await publishToInstagram({
            igUserId: resolvedAccountId,
            accessToken,
            postType: resolvedPostType,
            mediaType: resolvedMediaType,
            caption: messageText,
            mediaUrl: post.mediaUrl,
            existingContainerId: post.containerId,
          });

    if (result.state === "published") {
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
          title: `Published ${resolvedPostType === "REEL" ? "Reel" : "Post"} to ${
            post.platform === "INSTAGRAM" ? "Instagram" : "Facebook"
          }`,
          message: `"${post.title}" went live automatically.`,
          category: "AUTOMATION",
          actionUrl: "/automation",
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
        reason: "Instagram is finishing video processing — will publish automatically on the next check.",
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
