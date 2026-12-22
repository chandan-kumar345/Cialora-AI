import { NextRequest } from "next/server";
import {
  generateBlueprintRef,
  parseBusinessSnapshot,
  parseItemsJson,
  publicAcceptSchema,
} from "@/lib/billing";
import { prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";
type RouteParams = { params: Promise<{ token: string }> };

export async function GET(_request: NextRequest, context: RouteParams) {
  const { token } = await context.params;
  if (!token || token.length < 12) {
    return apiError("Invalid link.", 400);
  }
  const doc = await prisma.billingDocument.findUnique({
    where: { shareToken: token },
  });
  if (!doc) return apiError("Quotation or Invoice not found.", 404);

  const snapshot = parseBusinessSnapshot(doc.businessSnapshotJson);
  let ownerSigDataUrl = doc.ownerSignatureDataUrl || snapshot.signatureDataUrl || null;
  let ownerSignatoryName = doc.ownerSignatoryName || snapshot.signatoryName || null;
  let ownerSignatoryTitle = doc.ownerSignatoryTitle || snapshot.signatoryTitle || null;
  let ownerSignatureInkColor =
    doc.ownerSignatureInkColor || snapshot.signatureInkColor || "#1d4ed8";
  let ownerSignedAt = doc.ownerSignedAt
    ? doc.ownerSignedAt.toISOString()
    : snapshot.signatureUpdatedAt || null;
  let sealEnabled = Boolean(snapshot.sealEnabled);
  let sealText = snapshot.sealText || "";

  // Live fallback to owner's saved blueprint for older unsigned documents
  if (!doc.ownerSignatureDataUrl) {
    const ownerProfile = await prisma.businessBillingProfile.findUnique({
      where: { userId: doc.userId },
      select: {
        signatureDataUrl: true,
        signatoryName: true,
        signatoryTitle: true,
        signatureInkColor: true,
        signatureUpdatedAt: true,
        sealEnabled: true,
        sealText: true,
      },
    });
    if (ownerProfile) {
      if (!ownerSigDataUrl && ownerProfile.signatureDataUrl) {
        ownerSigDataUrl = ownerProfile.signatureDataUrl;
        ownerSignatoryName = ownerSignatoryName || ownerProfile.signatoryName || null;
        ownerSignatoryTitle =
          ownerSignatoryTitle || ownerProfile.signatoryTitle || "Authorized Signatory";
        ownerSignatureInkColor = ownerProfile.signatureInkColor || "#1d4ed8";
        ownerSignedAt = ownerProfile.signatureUpdatedAt
          ? ownerProfile.signatureUpdatedAt.toISOString()
          : null;
      }
      if (!sealEnabled && ownerProfile.sealEnabled) {
        sealEnabled = true;
      }
      if (!sealText && ownerProfile.sealText) {
        sealText = ownerProfile.sealText;
      }
    }
  }

  return apiOk({
    document: {
      docType: doc.docType,
      docNumber: doc.docNumber,
      status: doc.status,
      currency: doc.currency,
      issueDate: doc.issueDate,
      dueDate: doc.dueDate,
      clientName: doc.clientName,
      clientPhone: doc.clientPhone,
      clientEmail: doc.clientEmail,
      clientCompany: doc.clientCompany,
      clientAddress: doc.clientAddress,
      clientTaxId: doc.clientTaxId,
      business: {
        ...snapshot,
        signatureDataUrl: ownerSigDataUrl || "",
        signatoryName: ownerSignatoryName || "",
        signatoryTitle: ownerSignatoryTitle || "Authorized Signatory",
        signatureInkColor: ownerSignatureInkColor,
        signatureUpdatedAt: ownerSignedAt,
        sealEnabled,
        sealText,
      },
      items: parseItemsJson(doc.itemsJson),
      taxMode: doc.taxMode,
      discountType: doc.discountType,
      discountValue: doc.discountValue,
      shippingFeeCents: doc.shippingFeeCents,
      subtotalCents: doc.subtotalCents,
      discountCents: doc.discountCents,
      taxCents: doc.taxCents,
      totalCents: doc.totalCents,
      amountPaidCents: doc.amountPaidCents,
      notes: doc.notes,
      terms: doc.terms,
      bankDetails: doc.bankDetails,
      acceptedAt: doc.acceptedAt,
      paidAt: doc.paidAt,
      ownerSignatureDataUrl: ownerSigDataUrl,
      ownerSignatoryName,
      ownerSignatoryTitle,
      ownerSignatureInkColor,
      ownerSignedAt,
      clientSignatureDataUrl: doc.clientSignatureDataUrl,
      clientSignedName: doc.clientSignedName,
      clientSignedAt: doc.clientSignedAt,
      blueprintRef: doc.blueprintRef,
    },
  });
}

export async function POST(request: NextRequest, context: RouteParams) {
  const { token } = await context.params;
  if (!token || token.length < 12) {
    return apiError("Invalid link.", 400);
  }
  const doc = await prisma.billingDocument.findUnique({
    where: { shareToken: token },
  });
  if (!doc) return apiError("Quotation not found.", 404);
  if (doc.docType !== "QUOTATION") {
    return apiError("Only quotations can be accepted online.", 400);
  }
  if (doc.status === "ACCEPTED" || doc.status === "CONVERTED") {
    return apiOk({
      status: doc.status,
      alreadyAccepted: true,
      acceptedAt: doc.acceptedAt,
      clientSignedName: doc.clientSignedName,
      clientSignatureDataUrl: doc.clientSignatureDataUrl,
      clientSignedAt: doc.clientSignedAt,
      blueprintRef: doc.blueprintRef,
    });
  }

  let rawBody: unknown = {};
  try {
    const text = await request.text();
    if (text.trim()) rawBody = JSON.parse(text);
  } catch {
    return apiError("Invalid request payload.", 400);
  }
  const parsed = publicAcceptSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message || "Invalid signature data.",
      400
    );
  }

  const now = new Date();
  const signerName = parsed.data.signerName?.trim() || doc.clientName;
  const clientSig = parsed.data.signatureDataUrl ? parsed.data.signatureDataUrl : null;
  const blueprintRef = doc.blueprintRef || generateBlueprintRef(doc.docNumber);

  // Freeze owner's saved signature blueprint onto the accepted document if not already frozen
  let ownerSig = doc.ownerSignatureDataUrl;
  let ownerName = doc.ownerSignatoryName;
  let ownerTitle = doc.ownerSignatoryTitle;
  let ownerInk = doc.ownerSignatureInkColor;
  let ownerAt = doc.ownerSignedAt;
  const snapshot = parseBusinessSnapshot(doc.businessSnapshotJson);
  let nextSnapshotJson = doc.businessSnapshotJson;

  if (!ownerSig) {
    const ownerProfile = await prisma.businessBillingProfile.findUnique({
      where: { userId: doc.userId },
      select: {
        signatureDataUrl: true,
        signatoryName: true,
        signatoryTitle: true,
        signatureInkColor: true,
        signatureUpdatedAt: true,
        sealEnabled: true,
        sealText: true,
      },
    });
    if (ownerProfile) {
      ownerSig = ownerProfile.signatureDataUrl || null;
      ownerName = ownerName || ownerProfile.signatoryName || null;
      ownerTitle = ownerTitle || ownerProfile.signatoryTitle || "Authorized Signatory";
      ownerInk = ownerInk || ownerProfile.signatureInkColor || "#1d4ed8";
      ownerAt = ownerSig ? ownerProfile.signatureUpdatedAt || now : null;
      nextSnapshotJson = JSON.stringify({
        ...snapshot,
        signatureDataUrl: ownerSig || "",
        signatoryName: ownerName || "",
        signatoryTitle: ownerTitle || "Authorized Signatory",
        signatureInkColor: ownerInk,
        signatureUpdatedAt: ownerAt ? ownerAt.toISOString() : null,
        sealEnabled: Boolean(snapshot.sealEnabled || ownerProfile.sealEnabled),
        sealText: snapshot.sealText || ownerProfile.sealText || "",
      });
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.billingDocument.update({
      where: { id: doc.id },
      data: {
        status: "ACCEPTED",
        acceptedAt: now,
        clientSignatureDataUrl: clientSig,
        clientSignedName: signerName,
        clientSignedAt: now,
        ownerSignatureDataUrl: ownerSig,
        ownerSignatoryName: ownerName,
        ownerSignatoryTitle: ownerTitle,
        ownerSignatureInkColor: ownerInk,
        ownerSignedAt: ownerAt,
        blueprintRef,
        businessSnapshotJson: nextSnapshotJson,
      },
    });
    if (doc.leadId) {
      await tx.lead.updateMany({
        where: {
          id: doc.leadId,
          userId: doc.userId,
          stage: { in: ["NEW", "CONTACTED", "QUALIFIED"] },
        },
        data: { stage: "PROPOSAL" },
      });
    }
    await tx.notification.create({
      data: {
        userId: doc.userId,
        title: clientSig ? "Quotation digitally signed!" : "Quotation accepted!",
        message: `${signerName} ${
          clientSig ? "digitally signed & " : ""
        }accepted ${doc.docNumber}. Blueprint saved (${blueprintRef}).`,
        category: "LEAD",
        actionUrl: "/quotes",
      },
    });
  });

  return apiOk({
    status: "ACCEPTED",
    acceptedAt: now.toISOString(),
    clientSignedName: signerName,
    clientSignatureDataUrl: clientSig,
    clientSignedAt: now.toISOString(),
    ownerSignatureDataUrl: ownerSig,
    ownerSignatoryName: ownerName,
    ownerSignatoryTitle: ownerTitle,
    ownerSignatureInkColor: ownerInk,
    ownerSignedAt: ownerAt ? ownerAt.toISOString() : null,
    blueprintRef,
  });
}
