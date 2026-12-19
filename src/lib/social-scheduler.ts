import { writeAuditLog } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";

const GRAPH_VERSION = () => process.env.META_GRAPH_VERSION?.trim() || "v27.0";

export interface SocialDispatchDetail {
  postId: string;
  platform: string;
  title: string;
  outcome: "published" | "skipped_no_connection" | "failed";
  reason?: string;
  externalPostId?: string;
}

export interface SocialDispatchSummary {
  attempted: number;
  published: number;
  failed: number;
  skippedNoConnection: number;
  details: SocialDispatchDetail[];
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

async function publishToFacebook(input: {
  pageId: string;
  accessToken: string;
  message: string;
  mediaUrl: string | null;
}): Promise<{ ok: boolean; externalId?: string; error?: string }> {
  const base = `https://graph.facebook.com/${GRAPH_VERSION()}/${encodeURIComponent(input.pageId)}`;
  try {
    const isPhoto = Boolean(input.mediaUrl && /^https:\/\//i.test(input.mediaUrl));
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
        ok: false,
        error: body.error?.message || `Facebook API returned HTTP ${res.status}.`,
      };
    }
    return { ok: true, externalId: body.post_id || body.id };
  } catch {
    return { ok: false, error: "Could not reach Facebook Graph API." };
  }
}

async function publishToInstagram(input: {
  igUserId: string;
  accessToken: string;
  caption: string;
  mediaUrl: string | null;
}): Promise<{ ok: boolean; externalId?: string; error?: string }> {
  if (!input.mediaUrl || !/^https:\/\//i.test(input.mediaUrl)) {
    return {
      ok: false,
      error: "Instagram Graph API requires a public HTTPS image URL to publish.",
    };
  }
  const base = `https://graph.facebook.com/${GRAPH_VERSION()}/${encodeURIComponent(input.igUserId)}`;
  try {
    const createRes = await fetch(`${base}/media`, {
      method: "POST",
      body: new URLSearchParams({
        image_url: input.mediaUrl,
        caption: input.caption,
        access_token: input.accessToken,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const createBody = (await createRes.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string };
    };
    if (!createRes.ok || !createBody.id) {
      return {
        ok: false,
        error:
          createBody.error?.message ||
          `Instagram media container failed (HTTP ${createRes.status}).`,
      };
    }

    const pubRes = await fetch(`${base}/media_publish`, {
      method: "POST",
      body: new URLSearchParams({
        creation_id: createBody.id,
        access_token: input.accessToken,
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
        ok: false,
        error:
          pubBody.error?.message ||
          `Instagram publish failed (HTTP ${pubRes.status}).`,
      };
    }
    return { ok: true, externalId: pubBody.id };
  } catch {
    return { ok: false, error: "Could not reach Instagram Graph API." };
  }
}

/**
 * Publishes due SCHEDULED social posts (or a single postId) for one user via Meta Graph API.
 * Posts without a connected account/token remain SCHEDULED with an honest skipped status.
 */
export async function dispatchDueSocialPosts(
  userId: string,
  options?: { postId?: string; actorEmail?: string }
): Promise<SocialDispatchSummary> {
  const now = new Date();
  const posts = await prisma.socialPost.findMany({
    where: {
      userId,
      ...(options?.postId
        ? { id: options.postId }
        : { status: "SCHEDULED", scheduledAt: { lte: now } }),
    },
    orderBy: { scheduledAt: "asc" },
    take: 25,
  });

  if (posts.length === 0) {
    return {
      attempted: 0,
      published: 0,
      failed: 0,
      skippedNoConnection: 0,
      details: [],
    };
  }

  const connections = await prisma.integrationConnection.findMany({
    where: {
      userId,
      provider: { in: ["INSTAGRAM", "FACEBOOK"] },
      status: "CONNECTED",
    },
  });
  const connByProvider = new Map(connections.map((c) => [c.provider, c]));

  const summary: SocialDispatchSummary = {
    attempted: posts.length,
    published: 0,
    failed: 0,
    skippedNoConnection: 0,
    details: [],
  };

  for (const post of posts) {
    if (post.platform !== "INSTAGRAM" && post.platform !== "FACEBOOK") {
      summary.skippedNoConnection += 1;
      summary.details.push({
        postId: post.id,
        platform: post.platform,
        title: post.title,
        outcome: "skipped_no_connection",
        reason: `Auto-dispatch is configured for Instagram and Facebook (${post.platform} requires manual publishing).`,
      });
      continue;
    }

    const conn = connByProvider.get(post.platform);
    const { accessToken, accountId } = parseConnectionCredentials(
      conn?.encryptedConfig ?? null
    );
    const resolvedAccountId = conn?.providerAccountId || accountId;

    if (!conn || !accessToken || !resolvedAccountId) {
      summary.skippedNoConnection += 1;
      summary.details.push({
        postId: post.id,
        platform: post.platform,
        title: post.title,
        outcome: "skipped_no_connection",
        reason: `Connect ${post.platform === "INSTAGRAM" ? "Instagram Business" : "Facebook Page"} in Integrations with an Account ID and Page token first.`,
      });
      continue;
    }

    const result =
      post.platform === "FACEBOOK"
        ? await publishToFacebook({
            pageId: resolvedAccountId,
            accessToken,
            message: `${post.title}\n\n${post.content}`.trim(),
            mediaUrl: post.mediaUrl,
          })
        : await publishToInstagram({
            igUserId: resolvedAccountId,
            accessToken,
            caption: `${post.title}\n\n${post.content}`.trim(),
            mediaUrl: post.mediaUrl,
          });

    if (result.ok) {
      await prisma.socialPost.update({
        where: { id: post.id },
        data: { status: "PUBLISHED", publishedAt: new Date() },
      });
      await prisma.notification.create({
        data: {
          userId,
          title: `Published to ${post.platform === "INSTAGRAM" ? "Instagram" : "Facebook"}`,
          message: `"${post.title}" went live successfully.`,
          category: "AUTOMATION",
          actionUrl: "/automation",
        },
      });
      await writeAuditLog({
        userId,
        actorEmail: options?.actorEmail,
        action: "SOCIAL_POST_PUBLISHED",
        entityType: "SocialPost",
        entityId: post.id,
        metadata: {
          platform: post.platform,
          externalPostId: result.externalId ?? null,
        },
      });
      summary.published += 1;
      summary.details.push({
        postId: post.id,
        platform: post.platform,
        title: post.title,
        outcome: "published",
        externalPostId: result.externalId,
      });
    } else {
      summary.failed += 1;
      summary.details.push({
        postId: post.id,
        platform: post.platform,
        title: post.title,
        outcome: "failed",
        reason: result.error || "Meta API publish failed.",
      });
    }
  }

  return summary;
}
