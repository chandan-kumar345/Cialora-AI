import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import {
  billingDocUpdateSchema,
  calculateBillingTotals,
  generateBlueprintRef,
  parseItemsJson,
  type BillingDiscountType,
  type BillingTaxMode,
} from "@/lib/billing";
import { prisma } from "@/lib/db";
import { toMinorUnits } from "@/lib/format";
import { apiError, apiOk } from "@/lib/security";
import { awardPointsForCompletedOrder } from "@/lib/loyalty";

export const runtime = "nodejs";
type RouteParams = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const doc = await prisma.billingDocument.findFirst({
      where: { id, userId: user.id },
    });
    if (!doc) return apiError("Document not found.", 404);
    return apiOk({ document: doc });
  });
}

export async function PATCH(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const existing = await prisma.billingDocument.findFirst({
      where: { id, userId: user.id },
    });
    if (!existing) return apiError("Document not found.", 404);

    const body = await request.json();
    const data = billingDocUpdateSchema.parse(body);

    const nextItems = data.items ?? parseItemsJson(existing.itemsJson);
    const nextCurrency = (data.currency ?? existing.currency).toUpperCase();
    const nextTaxMode = (data.taxMode ?? existing.taxMode) as BillingTaxMode;
    const nextDiscountType = (data.discountType ??
      existing.discountType) as BillingDiscountType;
    const nextDiscountValue = data.discountValue ?? existing.discountValue;
    const nextShippingMajor =
      data.shippingFee !== undefined
        ? data.shippingFee
        : existing.shippingFeeCents / 100;

    const totals = calculateBillingTotals({
      items: nextItems,
      taxMode: nextTaxMode,
      discountType: nextDiscountType,
      discountValue: nextDiscountValue,
      shippingFee: nextShippingMajor,
      currency: nextCurrency,
    });

    const nextAmountPaidCents =
      data.amountPaid !== undefined
        ? Math.min(totals.totalCents, Math.max(0, toMinorUnits(data.amountPaid, nextCurrency)))
        : data.status === "PAID"
          ? totals.totalCents
          : existing.amountPaidCents;

    const nextStatus = data.status ?? existing.status;
    const now = new Date();
    const sigUpdateProvided = data.ownerSignatureDataUrl !== undefined;
    const nextOwnerSig = sigUpdateProvided
      ? data.ownerSignatureDataUrl || null
      : existing.ownerSignatureDataUrl;
    const shouldStampBlueprint = Boolean(nextOwnerSig) && !existing.blueprintRef;

    const updated = await prisma.billingDocument.update({
      where: { id: existing.id },
      data: {
        ...(data.leadId !== undefined ? { leadId: data.leadId } : {}),
        ...(data.docType !== undefined ? { docType: data.docType } : {}),
        ...(data.docNumber !== undefined ? { docNumber: data.docNumber } : {}),
        status: nextStatus,
        currency: nextCurrency,
        ...(data.issueDate ? { issueDate: new Date(data.issueDate) } : {}),
        ...(data.dueDate !== undefined
          ? { dueDate: data.dueDate ? new Date(data.dueDate) : null }
          : {}),
        ...(data.clientName !== undefined ? { clientName: data.clientName } : {}),
        ...(data.clientPhone !== undefined ? { clientPhone: data.clientPhone || null } : {}),
        ...(data.clientEmail !== undefined ? { clientEmail: data.clientEmail || null } : {}),
        ...(data.clientCompany !== undefined
          ? { clientCompany: data.clientCompany || null }
          : {}),
        ...(data.clientAddress !== undefined
          ? { clientAddress: data.clientAddress || null }
          : {}),
        ...(data.clientTaxId !== undefined ? { clientTaxId: data.clientTaxId || null } : {}),
        ...(data.businessProfile
          ? { businessSnapshotJson: JSON.stringify(data.businessProfile) }
          : {}),
        itemsJson: JSON.stringify(nextItems),
        taxMode: nextTaxMode,
        discountType: nextDiscountType,
        discountValue: nextDiscountValue,
        shippingFeeCents: totals.shippingFeeCents,
        subtotalCents: totals.subtotalCents,
        discountCents: totals.discountCents,
        taxCents: totals.taxCents,
        totalCents: totals.totalCents,
        amountPaidCents: nextAmountPaidCents,
        ...(data.notes !== undefined ? { notes: data.notes || null } : {}),
        ...(data.terms !== undefined ? { terms: data.terms || null } : {}),
        ...(data.bankDetails !== undefined ? { bankDetails: data.bankDetails || null } : {}),
        ...(sigUpdateProvided
          ? {
              ownerSignatureDataUrl: nextOwnerSig,
              ownerSignedAt: nextOwnerSig ? now : null,
            }
          : {}),
        ...(data.ownerSignatoryName !== undefined
          ? { ownerSignatoryName: data.ownerSignatoryName || null }
          : {}),
        ...(data.ownerSignatoryTitle !== undefined
          ? { ownerSignatoryTitle: data.ownerSignatoryTitle || null }
          : {}),
        ...(data.ownerSignatureInkColor !== undefined
          ? { ownerSignatureInkColor: data.ownerSignatureInkColor || "#1d4ed8" }
          : {}),
        ...(shouldStampBlueprint
          ? { blueprintRef: generateBlueprintRef(data.docNumber ?? existing.docNumber) }
          : {}),
        ...(nextStatus === "ACCEPTED" && !existing.acceptedAt ? { acceptedAt: now } : {}),
        ...(nextStatus === "PAID" && !existing.paidAt ? { paidAt: now } : {}),
      },
    });

    if (
      updated.leadId &&
      nextStatus === "PAID" &&
      existing.status !== "PAID"
    ) {
      await prisma.lead
        .updateMany({
          where: { id: updated.leadId, userId: user.id },
          data: { stage: "WON", estimatedValueCents: updated.totalCents },
        })
        .catch(() => undefined);
    }

    if (
      nextStatus === "PAID" &&
      existing.status !== "PAID" &&
      updated.docType === "INVOICE" &&
      updated.clientPhone &&
      updated.totalCents > 0
    ) {
      awardPointsForCompletedOrder({
        userId: user.id,
        orderRef: `invoice:${updated.id}`,
        customerPhone: updated.clientPhone,
        customerName: updated.clientName,
        orderAmount: updated.totalCents / 100,
        orderType: "INVOICE",
        loyaltyDiscountAmount: updated.loyaltyDiscountAmount || 0,
        loyaltyPointsRedeemed: updated.loyaltyPointsRedeemed || 0,
      }).catch((err) => {
        console.error("[LOYALTY_INVOICE_AWARD_FAILED]", err);
      });
    }

    return apiOk({ document: updated });
  });
}

export async function DELETE(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const res = await prisma.billingDocument.deleteMany({
      where: { id, userId: user.id },
    });
    if (res.count === 0) return apiError("Document not found.", 404);
    return apiOk({ ok: true });
  });
}
