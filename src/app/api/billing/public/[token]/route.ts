import { NextRequest } from "next/server";
import { parseBusinessSnapshot, parseItemsJson } from "@/lib/billing";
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
      business: parseBusinessSnapshot(doc.businessSnapshotJson),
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
    },
  });
}

export async function POST(_request: NextRequest, context: RouteParams) {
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
    return apiOk({ status: doc.status, alreadyAccepted: true });
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.billingDocument.update({
      where: { id: doc.id },
      data: { status: "ACCEPTED", acceptedAt: now },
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
        title: "Quotation accepted!",
        message: `${doc.clientName} accepted quotation ${doc.docNumber}. Ready to convert to invoice.`,
        category: "LEAD",
        actionUrl: "/quotes",
      },
    });
  });

  return apiOk({ status: "ACCEPTED", acceptedAt: now.toISOString() });
}
