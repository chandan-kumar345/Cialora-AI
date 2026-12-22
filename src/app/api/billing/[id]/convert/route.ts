import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { buildDocNumber, generateBlueprintRef } from "@/lib/billing";
import { prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";
type RouteParams = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const quote = await prisma.billingDocument.findFirst({
      where: { id, userId: user.id, docType: "QUOTATION" },
    });
    if (!quote) return apiError("Quotation not found.", 404);

    const now = new Date();
    const due = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000);
    const invCount = await prisma.billingDocument.count({
      where: { userId: user.id, docType: "INVOICE" },
    });

    let docNumber = buildDocNumber("INVOICE", invCount + 1, now);
    for (let i = 0; i < 10; i++) {
      const candidate = buildDocNumber("INVOICE", invCount + 1 + i, now);
      const clash = await prisma.billingDocument.findFirst({
        where: { userId: user.id, docNumber: candidate },
        select: { id: true },
      });
      if (!clash) {
        docNumber = candidate;
        break;
      }
    }

    const invoice = await prisma.$transaction(async (tx) => {
      const created = await tx.billingDocument.create({
        data: {
          userId: user.id,
          leadId: quote.leadId,
          docType: "INVOICE",
          docNumber,
          shareToken: crypto.randomBytes(18).toString("base64url"),
          status: "DRAFT",
          currency: quote.currency,
          issueDate: now,
          dueDate: due,
          clientName: quote.clientName,
          clientPhone: quote.clientPhone,
          clientEmail: quote.clientEmail,
          clientCompany: quote.clientCompany,
          clientAddress: quote.clientAddress,
          clientTaxId: quote.clientTaxId,
          businessSnapshotJson: quote.businessSnapshotJson,
          itemsJson: quote.itemsJson,
          taxMode: quote.taxMode,
          discountType: quote.discountType,
          discountValue: quote.discountValue,
          shippingFeeCents: quote.shippingFeeCents,
          subtotalCents: quote.subtotalCents,
          discountCents: quote.discountCents,
          taxCents: quote.taxCents,
          totalCents: quote.totalCents,
          amountPaidCents: 0,
          notes: quote.notes,
          terms: quote.terms,
          bankDetails: quote.bankDetails,
          sourceQuoteId: quote.id,
          ownerSignatureDataUrl: quote.ownerSignatureDataUrl,
          ownerSignatoryName: quote.ownerSignatoryName,
          ownerSignatoryTitle: quote.ownerSignatoryTitle,
          ownerSignatureInkColor: quote.ownerSignatureInkColor,
          ownerSignedAt: quote.ownerSignedAt,
          clientSignatureDataUrl: quote.clientSignatureDataUrl,
          clientSignedName: quote.clientSignedName,
          clientSignedAt: quote.clientSignedAt,
          blueprintRef:
            quote.blueprintRef ||
            (quote.ownerSignatureDataUrl || quote.clientSignatureDataUrl
              ? generateBlueprintRef(docNumber)
              : null),
        },
      });

      await tx.billingDocument.update({
        where: { id: quote.id },
        data: { status: "CONVERTED" },
      });

      return created;
    });

    return apiOk({ invoice }, 201);
  });
}
