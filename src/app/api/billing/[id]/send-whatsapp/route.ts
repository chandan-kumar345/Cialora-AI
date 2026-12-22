import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import {
  buildWhatsAppDocumentMessage,
  parseBusinessSnapshot,
  parseItemsJson,
} from "@/lib/billing";
import { prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";
import { queueDaemonCommand, waitForDaemonCommand } from "@/lib/whatsapp-link";

export const runtime = "nodejs";
type RouteParams = { params: Promise<{ id: string }> };

function resolveOrigin(request: NextRequest): string {
  const configured = process.env.APP_ORIGIN?.trim().replace(/\/$/, "");
  if (configured) return configured;
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0].trim() ||
    request.headers.get("host");
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0].trim() || "https";
  if (host) return `${proto}://${host}`;
  return new URL(request.url).origin;
}

export async function POST(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const doc = await prisma.billingDocument.findFirst({
      where: { id, userId: user.id },
    });
    if (!doc) return apiError("Document not found.", 404);

    const digits = String(doc.clientPhone || "").replace(/\D/g, "");
    if (digits.length < 7) {
      return apiError(
        "Add a valid client phone number before sending via WhatsApp.",
        400
      );
    }

    const origin = resolveOrigin(request);
    const shareUrl = `${origin}/q/${doc.shareToken}`;
    const biz = parseBusinessSnapshot(doc.businessSnapshotJson);
    const items = parseItemsJson(doc.itemsJson);

    const message = buildWhatsAppDocumentMessage({
      docType: doc.docType,
      docNumber: doc.docNumber,
      businessName: biz.businessName || user.workspaceName,
      clientName: doc.clientName,
      currency: doc.currency,
      locale: user.locale,
      items,
      subtotalCents: doc.subtotalCents,
      discountCents: doc.discountCents,
      taxCents: doc.taxCents,
      shippingFeeCents: doc.shippingFeeCents,
      totalCents: doc.totalCents,
      amountPaidCents: doc.amountPaidCents,
      dueDate: doc.dueDate,
      shareUrl,
      bankDetails: doc.bankDetails,
    });

    const waUrl = `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;

    const session = await prisma.whatsAppLinkSession.findFirst({
      where: { userId: user.id, status: "CONNECTED", revokedAt: null },
      select: { id: true },
    });

    if (!session) {
      return apiOk({
        sentViaDaemon: false,
        waUrl,
        shareUrl,
        message:
          "WhatsApp Linked Devices is not connected. Opening direct WhatsApp link instead.",
      });
    }

    const cmdId = await queueDaemonCommand({
      userId: user.id,
      sessionId: session.id,
      type: "SEND_TEXT",
      payload: {
        recipientJid: `${digits}@s.whatsapp.net`,
        text: message,
      },
      ttlMs: 30_000,
    });
    const outcome = await waitForDaemonCommand(cmdId, 20_000);

    if (outcome.status !== "DONE") {
      return apiOk({
        sentViaDaemon: false,
        waUrl,
        shareUrl,
        message:
          outcome.errorMessage ||
          "Could not dispatch via connected WhatsApp right now. You can send via the direct WhatsApp link.",
      });
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.billingDocument.update({
        where: { id: doc.id },
        data: {
          sentViaWhatsAppAt: now,
          ...(doc.status === "DRAFT" ? { status: "SENT" } : {}),
        },
      });
      if (doc.leadId && doc.docType === "QUOTATION") {
        await tx.lead.updateMany({
          where: {
            id: doc.leadId,
            userId: user.id,
            stage: { in: ["NEW", "CONTACTED", "QUALIFIED"] },
          },
          data: { stage: "PROPOSAL" },
        });
      }
      await tx.notification.create({
        data: {
          userId: user.id,
          title: `${doc.docType === "INVOICE" ? "Invoice" : "Quotation"} sent on WhatsApp`,
          message: `${doc.docNumber} was sent to ${doc.clientName} (${doc.clientPhone}).`,
          category: "LEAD",
          actionUrl: "/quotes",
        },
      });
    });

    return apiOk({
      sentViaDaemon: true,
      waUrl,
      shareUrl,
      message: `${doc.docNumber} sent to ${doc.clientName} on WhatsApp!`,
    });
  });
}
