import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";

const GRAPH_VERSION = () => process.env.META_GRAPH_VERSION?.trim() || "v27.0";

export interface PostMetricSyncDetail {
  postId: string;
  platform: string;
  externalPostId: string;
  outcome: "synced" | "skipped_no_connection" | "failed";
  likesCount?: number;
  commentsCount?: number;
  sharesCount?: number;
  reachCount?: number;
  warning?: string;
  error?: string;
}

export interface SocialMetricsSyncSummary {
  totalChecked: number;
  synced: number;
  failed: number;
  skippedNoConnection: number;
  warnings: string[];
  details: PostMetricSyncDetail[];
}

function parseConnectionCredentials(encryptedConfig: string | null): {
  accessToken: string | null;
} {
  if (!encryptedConfig) return { accessToken: null };
  try {
    const raw = JSON.parse(decryptSecret(encryptedConfig)) as {
      apiKey?: unknown;
      accessToken?: unknown;
    };
    const token =
      typeof raw.apiKey === "string" && raw.apiKey.trim()
        ? raw.apiKey.trim()
        : typeof raw.accessToken === "string" && raw.accessToken.trim()
          ? raw.accessToken.trim()
          : null;
    return { accessToken: token };
  } catch {
    return { accessToken: null };
  }
}

function toSafeInt(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return Math.round(value);
  }
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (Number.isFinite(n) && n >= 0) return Math.round(n);
  }
  return undefined;
}

function isPermissionError(message: string | undefined): boolean {
  if (!message) return false;
  return /permission|instagram_manage_insights|read_insights|\(#10\)|\(#200\)|authorized/i.test(
    message
  );
}

interface MetaGraphError {
  message?: string;
  code?: number;
}

async function fetchJson(url: string): Promise<{
  ok: boolean;
  status: number;
  body: Record<string, unknown>;
}> {
  const res = await fetch(url, {
    method: "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, body };
}

function extractInsightValue(
  body: Record<string, unknown>,
  metricName: string
): number | undefined {
  const data = body.data;
  if (!Array.isArray(data)) return undefined;
  const entry = data.find(
    (item) =>
      item &&
      typeof item === "object" &&
      (item as { name?: unknown }).name === metricName
  ) as { values?: Array<{ value?: unknown }>; total_value?: { value?: unknown } } | undefined;
  if (!entry) return undefined;
  const v = entry.values?.[0]?.value ?? entry.total_value?.value;
  return toSafeInt(v);
}

async function fetchFacebookMetrics(
  externalPostId: string,
  accessToken: string
): Promise<{
  likesCount?: number;
  commentsCount?: number;
  sharesCount?: number;
  reachCount?: number;
  warning?: string;
  error?: string;
}> {
  const version = GRAPH_VERSION();
  const encId = encodeURIComponent(externalPostId);
  const encTok = encodeURIComponent(accessToken);

  const primaryUrl = `https://graph.facebook.com/${version}/${encId}?fields=shares,reactions.summary(true).limit(0),likes.summary(true).limit(0),comments.summary(true).limit(0)&access_token=${encTok}`;
  let res = await fetchJson(primaryUrl);

  // Some video/photo object IDs reject `shares` or `reactions` — retry a slimmer field list
  if (!res.ok) {
    const errMsg = (res.body.error as MetaGraphError | undefined)?.message || "";
    if (/nonexisting field|shares|reactions/i.test(errMsg)) {
      const slimUrl = `https://graph.facebook.com/${version}/${encId}?fields=likes.summary(true).limit(0),comments.summary(true).limit(0)&access_token=${encTok}`;
      res = await fetchJson(slimUrl);
    }
  }

  let likesCount: number | undefined;
  let commentsCount: number | undefined;
  let sharesCount: number | undefined;
  let reachCount: number | undefined;
  let warning: string | undefined;

  if (!res.ok) {
    const errMsg =
      (res.body.error as MetaGraphError | undefined)?.message ||
      `Facebook Graph HTTP ${res.status}`;
    return { error: errMsg };
  }

  const reactions = res.body.reactions as { summary?: { total_count?: unknown } } | undefined;
  const likes = res.body.likes as { summary?: { total_count?: unknown } } | undefined;
  const comments = res.body.comments as { summary?: { total_count?: unknown } } | undefined;
  const shares = res.body.shares as { count?: unknown } | undefined;

  likesCount =
    toSafeInt(reactions?.summary?.total_count) ??
    toSafeInt(likes?.summary?.total_count);
  commentsCount = toSafeInt(comments?.summary?.total_count);
  sharesCount = toSafeInt(shares?.count);

  // Reach via Facebook Post Insights (requires `read_insights` on Page token)
  const reachMetrics = [
    "post_impressions_unique",
    "post_impressions_organic_unique",
    "post_media_view",
  ];
  for (const metric of reachMetrics) {
    const insUrl = `https://graph.facebook.com/${version}/${encId}/insights?metric=${metric}&access_token=${encTok}`;
    const insRes = await fetchJson(insUrl);
    if (insRes.ok) {
      const val = extractInsightValue(insRes.body, metric);
      if (val !== undefined) {
        reachCount = val;
        break;
      }
      // Valid empty insights response means 0 reach so far — stop probing fallbacks
      if (Array.isArray(insRes.body.data)) {
        reachCount = 0;
        break;
      }
    } else {
      const insErr = (insRes.body.error as MetaGraphError | undefined)?.message;
      if (isPermissionError(insErr)) {
        warning = "Facebook Reach needs read_insights permission in Meta App.";
        break;
      }
    }
  }

  return { likesCount, commentsCount, sharesCount, reachCount, warning };
}

async function fetchInstagramMetrics(
  externalPostId: string,
  accessToken: string,
  postType: string
): Promise<{
  likesCount?: number;
  commentsCount?: number;
  sharesCount?: number;
  reachCount?: number;
  warning?: string;
  error?: string;
}> {
  const version = GRAPH_VERSION();
  const encId = encodeURIComponent(externalPostId);
  const encTok = encodeURIComponent(accessToken);

  const basicUrl = `https://graph.facebook.com/${version}/${encId}?fields=like_count,comments_count&access_token=${encTok}`;
  const basicRes = await fetchJson(basicUrl);
  if (!basicRes.ok) {
    const errMsg =
      (basicRes.body.error as MetaGraphError | undefined)?.message ||
      `Instagram Graph HTTP ${basicRes.status}`;
    return { error: errMsg };
  }

  const likesCount = toSafeInt(basicRes.body.like_count);
  const commentsCount = toSafeInt(basicRes.body.comments_count);
  let sharesCount: number | undefined;
  let reachCount: number | undefined;
  let warning: string | undefined;

  // Reach & Shares require `instagram_manage_insights`
  const metricList = postType === "STORY" ? "reach" : "reach,shares";
  let insRes = await fetchJson(
    `https://graph.facebook.com/${version}/${encId}/insights?metric=${metricList}&access_token=${encTok}`
  );

  if (!insRes.ok && metricList !== "reach") {
    const errMsg = (insRes.body.error as MetaGraphError | undefined)?.message;
    if (!isPermissionError(errMsg)) {
      insRes = await fetchJson(
        `https://graph.facebook.com/${version}/${encId}/insights?metric=reach&access_token=${encTok}`
      );
    }
  }

  if (insRes.ok) {
    reachCount = extractInsightValue(insRes.body, "reach");
    sharesCount = extractInsightValue(insRes.body, "shares");
  } else {
    const insErr = (insRes.body.error as MetaGraphError | undefined)?.message;
    if (isPermissionError(insErr)) {
      warning =
        "Instagram Reach & Shares need instagram_manage_insights permission in Meta App.";
    } else if (insErr) {
      warning = `Instagram insights unavailable: ${insErr.slice(0, 120)}`;
    }
  }

  return { likesCount, commentsCount, sharesCount, reachCount, warning };
}

export async function syncUserSocialMetrics(
  userId: string,
  options?: { postId?: string; limit?: number }
): Promise<SocialMetricsSyncSummary> {
  const limit = Math.min(Math.max(options?.limit ?? 25, 1), 50);
  const posts = await prisma.socialPost.findMany({
    where: {
      userId,
      status: "PUBLISHED",
      externalPostId: { not: null },
      platform: { in: ["INSTAGRAM", "FACEBOOK", "LINKEDIN"] },
      ...(options?.postId ? { id: options.postId } : {}),
    },
    orderBy: [{ publishedAt: "desc" }, { updatedAt: "desc" }],
    take: limit,
  });

  if (posts.length === 0) {
    return {
      totalChecked: 0,
      synced: 0,
      failed: 0,
      skippedNoConnection: 0,
      warnings: [],
      details: [],
    };
  }

  const conns = await prisma.integrationConnection.findMany({
    where: {
      userId,
      provider: { in: ["INSTAGRAM", "FACEBOOK", "LINKEDIN"] },
      status: "CONNECTED",
    },
  });
  const tokenByProvider = new Map<string, string>();
  for (const conn of conns) {
    const { accessToken } = parseConnectionCredentials(conn.encryptedConfig);
    if (accessToken) tokenByProvider.set(conn.provider, accessToken);
  }

  let synced = 0;
  let failed = 0;
  let skippedNoConnection = 0;
  const warningSet = new Set<string>();
  const details: PostMetricSyncDetail[] = [];

  for (const post of posts) {
    const extId = post.externalPostId?.trim();
    if (!extId) continue;
    const token = tokenByProvider.get(post.platform);
    if (!token) {
      skippedNoConnection += 1;
      const label =
        post.platform === "INSTAGRAM"
          ? "Instagram"
          : post.platform === "FACEBOOK"
            ? "Facebook"
            : "LinkedIn";
      details.push({
        postId: post.id,
        platform: post.platform,
        externalPostId: extId,
        outcome: "skipped_no_connection",
        warning: `Connect ${label} in Integrations to sync metrics.`,
      });
      continue;
    }

    if (post.platform === "LINKEDIN") {
      try {
        const res = await fetch(
          `https://api.linkedin.com/v2/socialActions/${encodeURIComponent(extId)}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
              "X-Restli-Protocol-Version": "2.0.0",
            },
            cache: "no-store",
            signal: AbortSignal.timeout(12_000),
          }
        );
        if (!res.ok) {
          warningSet.add(
            "LinkedIn engagement metrics need r_organization_social / Community Management API access."
          );
          details.push({
            postId: post.id,
            platform: post.platform,
            externalPostId: extId,
            outcome: "failed",
            error: `LinkedIn socialActions returned HTTP ${res.status}.`,
          });
          failed += 1;
          continue;
        }
        const body = (await res.json().catch(() => ({}))) as {
          likesSummary?: { totalLikes?: number };
          commentsSummary?: { totalFirstLevelComments?: number };
        };
        const likesCount = toSafeInt(body.likesSummary?.totalLikes);
        const commentsCount = toSafeInt(body.commentsSummary?.totalFirstLevelComments);
        const updateData: { likesCount?: number; commentsCount?: number } = {};
        if (likesCount !== undefined) updateData.likesCount = likesCount;
        if (commentsCount !== undefined) updateData.commentsCount = commentsCount;
        if (Object.keys(updateData).length > 0) {
          await prisma.socialPost.update({
            where: { id: post.id },
            data: updateData,
          });
        }
        synced += 1;
        details.push({
          postId: post.id,
          platform: post.platform,
          externalPostId: extId,
          outcome: "synced",
          likesCount: likesCount ?? post.likesCount,
          commentsCount: commentsCount ?? post.commentsCount,
        });
      } catch (err) {
        failed += 1;
        details.push({
          postId: post.id,
          platform: post.platform,
          externalPostId: extId,
          outcome: "failed",
          error: err instanceof Error ? err.message : "LinkedIn metric sync error.",
        });
      }
      continue;
    }

    try {
      const result =
        post.platform === "FACEBOOK"
          ? await fetchFacebookMetrics(extId, token)
          : await fetchInstagramMetrics(extId, token, post.postType || "POST");

      if (result.error) {
        failed += 1;
        details.push({
          postId: post.id,
          platform: post.platform,
          externalPostId: extId,
          outcome: "failed",
          error: result.error,
        });
        continue;
      }

      if (result.warning) warningSet.add(result.warning);

      const updateData: {
        likesCount?: number;
        commentsCount?: number;
        sharesCount?: number;
        reachCount?: number;
      } = {};
      if (result.likesCount !== undefined) updateData.likesCount = result.likesCount;
      if (result.commentsCount !== undefined)
        updateData.commentsCount = result.commentsCount;
      if (result.sharesCount !== undefined) updateData.sharesCount = result.sharesCount;
      if (result.reachCount !== undefined) updateData.reachCount = result.reachCount;

      if (Object.keys(updateData).length > 0) {
        await prisma.socialPost.update({
          where: { id: post.id },
          data: updateData,
        });
      }

      synced += 1;
      details.push({
        postId: post.id,
        platform: post.platform,
        externalPostId: extId,
        outcome: "synced",
        likesCount: result.likesCount ?? post.likesCount,
        commentsCount: result.commentsCount ?? post.commentsCount,
        sharesCount: result.sharesCount ?? post.sharesCount,
        reachCount: result.reachCount ?? post.reachCount,
        ...(result.warning ? { warning: result.warning } : {}),
      });
    } catch (err) {
      failed += 1;
      details.push({
        postId: post.id,
        platform: post.platform,
        externalPostId: extId,
        outcome: "failed",
        error: err instanceof Error ? err.message : "Metric sync error.",
      });
    }
  }

  return {
    totalChecked: posts.length,
    synced,
    failed,
    skippedNoConnection,
    warnings: Array.from(warningSet),
    details,
  };
}
