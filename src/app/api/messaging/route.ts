import { NextRequest } from "next/server";
import { withProtectedRoute, writeAuditLog } from "@/lib/auth";
import {
  DEFAULT_CLOUD_DELAY_MS,
  DEFAULT_GENERIC_DELAY_MS,
  DEFAULT_QR_DELAY_MS,
  decodeBulkMeta,
  dispatchBulkMessage,
  encodeBulkMeta,
  resolveBulkRecipientsForUser,
  validateWhatsAppMediaUrl,
} from "@/lib/bulk-messaging";
import { prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";
import { bulkMessageCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 60;

function serializeBroadcast(row: {
  id: string;
  title: string;
  channel: string;
  subject: string | null;
  body: string;
  audienceFilter: string;
  recipientCount: number;
  deliveredCount: number;
  failedCount: number;
  status: string;
  scheduledAt: Date | null;
  sentAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  campaign: { id: string; name: string } | null;
}) {
  const meta = decodeBulkMeta(row.audienceFilter);
  const pendingCount = meta.recipients.filter((r) => r.status === "PENDING").length;
  return {
    id: row.id,
    title: row.title,
    channel: row.channel,
    subject: row.subject,
    body: row.body,
    audienceFilter: meta.filter,
    messageCategory: meta.messageCategory || "MARKETING",
    footerText: meta.footerText ?? null,
    links: meta.links ?? [],
    recipientCount: row.recipientCount,
    deliveredCount: row.deliveredCount,
    failedCount: row.failedCount,
    pendingCount,
    status: row.status,
    scheduledAt: row.scheduledAt ? row.scheduledAt.toISOString() : null,
    sentAt: row.sentAt ? row.sentAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    campaign: row.campaign,
    providerMode: meta.providerMode,
    deviceSessionId: meta.deviceSessionId ?? null,
    templateName: meta.templateName ?? null,
    templateLanguage: meta.templateLanguage ?? null,
    mediaUrl: meta.mediaUrl ?? null,
    delayMs: meta.delayMs,
    lastError: meta.lastError ?? null,
    invalidCount: meta.invalidCount ?? 0,
    duplicateCount: meta.duplicateCount ?? 0,
    hasRecipientDetails: meta.recipients.length > 0,
  };
}

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const rows = await prisma.bulkMessage.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        campaign: {
          select: { id: true, name: true },
        },
      },
    });
    return apiOk({ messages: rows.map(serializeBroadcast) });
  });
}

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const body = await request.json();
    const data = bulkMessageCreateSchema.parse(body);

    if (data.campaignId) {
      const ownedCampaign = await prisma.campaign.findFirst({
        where: { id: data.campaignId, userId: user.id },
        select: { id: true },
      });
      if (!ownedCampaign) {
        return apiError("Linked campaign not found.", 404);
      }
    }

    if (data.channel === "WHATSAPP" && data.mediaUrl && !validateWhatsAppMediaUrl(data.mediaUrl)) {
      return apiError("WhatsApp media attachment must be a valid public HTTPS URL.", 400);
    }

    const resolved = await resolveBulkRecipientsForUser({
      userId: user.id,
      channel: data.channel,
      audienceFilter: data.audienceFilter,
      tags: data.tags,
      leadIds: data.leadIds,
      customContactsText: data.customContactsText,
      skipDuplicates: data.skipDuplicates,
    });

    if (resolved.recipients.length === 0) {
      const hint =
        data.channel === "EMAIL"
          ? "No valid email recipients found for this audience."
          : "No valid phone recipients found for this audience (include country code, e.g. +919876543210).";
      return apiError(hint, 400);
    }

    if (data.deviceSessionId && data.channel === "WHATSAPP") {
      const ownedDevice = await prisma.whatsAppLinkSession.findFirst({
        where: { id: data.deviceSessionId, userId: user.id, revokedAt: null },
        select: { id: true },
      });
      if (!ownedDevice) {
        return apiError("Selected WhatsApp linked device was not found.", 404);
      }
    }

    const defaultDelay =
      data.channel === "WHATSAPP"
        ? data.providerMode === "QR_DEVICE"
          ? DEFAULT_QR_DELAY_MS
          : DEFAULT_CLOUD_DELAY_MS
        : DEFAULT_GENERIC_DELAY_MS;
    const delayMs =
      typeof data.delayMs === "number" ? data.delayMs : defaultDelay;

    const scheduledAt =
      !data.sendImmediately && data.scheduledAt ? new Date(data.scheduledAt) : null;
    const initialStatus = scheduledAt ? "SCHEDULED" : "DRAFT";

    const metaJson = encodeBulkMeta({
      filter: data.audienceFilter,
      messageCategory: data.messageCategory,
      footerText: data.footerText?.trim() || null,
      links: data.links ?? [],
      tags: data.tags,
      leadIds: data.leadIds,
      customContactsText:
        data.audienceFilter === "CUSTOM_LIST" ? data.customContactsText ?? null : null,
      providerMode: data.channel === "WHATSAPP" ? data.providerMode : "AUTO",
      deviceSessionId:
        data.channel === "WHATSAPP" && data.providerMode === "QR_DEVICE"
          ? data.deviceSessionId ?? null
          : null,
      templateName: data.channel === "WHATSAPP" ? data.templateName ?? null : null,
      templateLanguage:
        data.channel === "WHATSAPP" ? data.templateLanguage?.trim() || "en_US" : null,
      templateParams:
        data.channel === "WHATSAPP" ? data.templateParams ?? [] : undefined,
      templateHeaderHasImage:
        data.channel === "WHATSAPP" ? Boolean(data.templateHeaderHasImage) : false,
      mediaUrl: validateWhatsAppMediaUrl(data.mediaUrl),
      fromEmail: data.channel === "EMAIL" ? data.fromEmail?.trim() || null : null,
      fromPhone: data.channel === "SMS" ? data.fromPhone?.trim() || null : null,
      delayMs,
      skipDuplicates: data.skipDuplicates,
      invalidCount: resolved.invalidCount,
      duplicateCount: resolved.duplicateCount,
      lastError: null,
      recipients: resolved.recipients,
    });

    const created = await prisma.bulkMessage.create({
      data: {
        userId: user.id,
        campaignId: data.campaignId ?? null,
        title: data.title,
        channel: data.channel,
        subject: data.channel === "EMAIL" ? data.subject ?? null : null,
        body: data.body,
        audienceFilter: metaJson,
        recipientCount: resolved.recipients.length,
        deliveredCount: 0,
        failedCount: 0,
        status: initialStatus,
        scheduledAt,
        sentAt: null,
      },
      include: {
        campaign: { select: { id: true, name: true } },
      },
    });

    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: data.sendImmediately
        ? "BULK_BROADCAST_STARTED"
        : scheduledAt
          ? "BULK_BROADCAST_SCHEDULED"
          : "BULK_BROADCAST_DRAFTED",
      entityType: "BulkMessage",
      entityId: created.id,
      metadata: {
        channel: created.channel,
        recipientCount: created.recipientCount,
        providerMode: data.providerMode,
      },
    });

    if (data.sendImmediately) {
      const dispatch = await dispatchBulkMessage(created.id, user.id);
      const refreshed = await prisma.bulkMessage.findUnique({
        where: { id: created.id },
        include: { campaign: { select: { id: true, name: true } } },
      });
      return apiOk(
        {
          message: refreshed ? serializeBroadcast(refreshed) : serializeBroadcast(created),
          dispatch,
        },
        dispatch.status === "FAILED" ? 200 : 201
      );
    }

    return apiOk({ message: serializeBroadcast(created) }, 201);
  });
}
