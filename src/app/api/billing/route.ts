import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import {
  billingDocCreateSchema,
  buildDocNumber,
  calculateBillingTotals,
  generateBlueprintRef,
  type BusinessProfileData,
} from "@/lib/billing";
import { prisma } from "@/lib/db";
import { toMinorUnits } from "@/lib/format";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const docType = request.nextUrl.searchParams.get("docType")?.trim();
    const status = request.nextUrl.searchParams.get("status")?.trim();
    const leadId = request.nextUrl.searchParams.get("leadId")?.trim();
    const search = request.nextUrl.searchParams.get("search")?.trim().toLowerCase() ?? "";

    const allDocs = await prisma.billingDocument.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    });

    const summary = {
      quotations: 0,
      quotesValueCents: 0,
      acceptedQuotes: 0,
      invoices: 0,
      invoicedCents: 0,
      paidCents: 0,
      outstandingCents: 0,
    };

    for (const d of allDocs) {
      if (d.docType === "QUOTATION") {
        summary.quotations += 1;
        summary.quotesValueCents += d.totalCents;
        if (d.status === "ACCEPTED" || d.status === "CONVERTED") {
          summary.acceptedQuotes += 1;
        }
      } else {
        summary.invoices += 1;
        summary.invoicedCents += d.totalCents;
        const paid = d.status === "PAID" ? d.totalCents : d.amountPaidCents;
        summary.paidCents += paid;
        summary.outstandingCents += Math.max(0, d.totalCents - paid);
      }
    }

    const documents = allDocs.filter((d) => {
      if (docType && docType !== "ALL" && d.docType !== docType) return false;
      if (status && status !== "ALL" && d.status !== status) return false;
      if (leadId && d.leadId !== leadId) return false;
      if (!search) return true;
      return (
        d.docNumber.toLowerCase().includes(search) ||
        d.clientName.toLowerCase().includes(search) ||
        (d.clientPhone ?? "").toLowerCase().includes(search) ||
        (d.clientCompany ?? "").toLowerCase().includes(search)
      );
    });

    return apiOk({ documents, summary });
  });
}

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const body = await request.json();
    const data = billingDocCreateSchema.parse(body);

    if (data.leadId) {
      const lead = await prisma.lead.findFirst({
        where: { id: data.leadId, userId: user.id },
        select: { id: true },
      });
      if (!lead) return apiError("Linked lead not found.", 404);
    }

    const existingProfile = await prisma.businessBillingProfile.findUnique({
      where: { userId: user.id },
    });

    const snapshot: BusinessProfileData = data.businessProfile ?? {
      businessName: existingProfile?.businessName || user.workspaceName || user.fullName,
      email: existingProfile?.email || user.email,
      phone: existingProfile?.phone || "",
      address: existingProfile?.address || "",
      taxId: existingProfile?.taxId || "",
      website: existingProfile?.website || "",
      bankDetails: existingProfile?.bankDetails || "",
      defaultTerms: existingProfile?.defaultTerms || "",
      defaultTaxMode:
        (existingProfile?.defaultTaxMode as BusinessProfileData["defaultTaxMode"]) ||
        data.taxMode,
      defaultTaxPercent: existingProfile?.defaultTaxPercent ?? 18,
      logoUrl: existingProfile?.logoUrl || "",
      signatureDataUrl: existingProfile?.signatureDataUrl || "",
      signatoryName: existingProfile?.signatoryName || "",
      signatoryTitle: existingProfile?.signatoryTitle || "Authorized Signatory",
      signatureInkColor: existingProfile?.signatureInkColor || "#1d4ed8",
      signatureUpdatedAt: existingProfile?.signatureUpdatedAt
        ? existingProfile.signatureUpdatedAt.toISOString()
        : null,
      sealEnabled: Boolean(existingProfile?.sealEnabled),
      sealText: existingProfile?.sealText || "",
    };

    const ownerSigDataUrl =
      data.ownerSignatureDataUrl !== undefined
        ? data.ownerSignatureDataUrl || null
        : snapshot.signatureDataUrl || existingProfile?.signatureDataUrl || null;
    const ownerSignatoryName =
      data.ownerSignatoryName || snapshot.signatoryName || existingProfile?.signatoryName || null;
    const ownerSignatoryTitle =
      data.ownerSignatoryTitle ||
      snapshot.signatoryTitle ||
      existingProfile?.signatoryTitle ||
      "Authorized Signatory";
    const ownerSigInkColor =
      data.ownerSignatureInkColor ||
      snapshot.signatureInkColor ||
      existingProfile?.signatureInkColor ||
      "#1d4ed8";
    const ownerSignedAt = ownerSigDataUrl
      ? data.ownerSignedAt
        ? new Date(data.ownerSignedAt)
        : existingProfile?.signatureUpdatedAt ?? new Date()
      : null;

    const existingCount = await prisma.billingDocument.count({
      where: { userId: user.id, docType: data.docType },
    });
    const issueDate = data.issueDate ? new Date(data.issueDate) : new Date();
    const safeIssueDate = Number.isNaN(issueDate.getTime()) ? new Date() : issueDate;
    const dueDate = data.dueDate ? new Date(data.dueDate) : null;
    const safeDueDate = dueDate && !Number.isNaN(dueDate.getTime()) ? dueDate : null;

    let docNumber = data.docNumber?.trim();
    if (!docNumber) {
      let seq = existingCount + 1;
      for (let i = 0; i < 10; i++) {
        const candidate = buildDocNumber(data.docType, seq, safeIssueDate);
        const clash = await prisma.billingDocument.findFirst({
          where: { userId: user.id, docNumber: candidate },
          select: { id: true },
        });
        if (!clash) {
          docNumber = candidate;
          break;
        }
        seq += 1;
      }
      if (!docNumber) {
        docNumber = buildDocNumber(
          data.docType,
          Math.floor(Date.now() % 100000),
          safeIssueDate
        );
      }
    }

    const totals = calculateBillingTotals({
      items: data.items,
      taxMode: data.taxMode,
      discountType: data.discountType,
      discountValue: data.discountValue,
      shippingFee: data.shippingFee,
      currency: data.currency,
    });
    const amountPaidCents = Math.min(
      totals.totalCents,
      Math.max(0, toMinorUnits(data.amountPaid || 0, data.currency))
    );
    const initialStatus =
      data.status ??
      (data.docType === "INVOICE" &&
      totals.totalCents > 0 &&
      amountPaidCents >= totals.totalCents
        ? "PAID"
        : amountPaidCents > 0
          ? "PARTIAL"
          : "DRAFT");

    const shareToken = crypto.randomBytes(18).toString("base64url");

    const doc = await prisma.billingDocument.create({
      data: {
        userId: user.id,
        leadId: data.leadId ?? null,
        docType: data.docType,
        docNumber,
        shareToken,
        status: initialStatus,
        currency: data.currency.toUpperCase(),
        issueDate: safeIssueDate,
        dueDate: safeDueDate,
        clientName: data.clientName,
        clientPhone: data.clientPhone || null,
        clientEmail: data.clientEmail || null,
        clientCompany: data.clientCompany || null,
        clientAddress: data.clientAddress || null,
        clientTaxId: data.clientTaxId || null,
        businessSnapshotJson: JSON.stringify(snapshot),
        itemsJson: JSON.stringify(data.items),
        taxMode: data.taxMode,
        discountType: data.discountType,
        discountValue: data.discountValue,
        shippingFeeCents: totals.shippingFeeCents,
        subtotalCents: totals.subtotalCents,
        discountCents: totals.discountCents,
        taxCents: totals.taxCents,
        totalCents: totals.totalCents,
        amountPaidCents,
        notes: data.notes || null,
        terms: data.terms || snapshot.defaultTerms || null,
        bankDetails: data.bankDetails || snapshot.bankDetails || null,
        paidAt: initialStatus === "PAID" ? new Date() : null,
        ownerSignatureDataUrl: ownerSigDataUrl,
        ownerSignatoryName,
        ownerSignatoryTitle,
        ownerSignatureInkColor: ownerSigInkColor,
        ownerSignedAt,
        blueprintRef: ownerSigDataUrl ? generateBlueprintRef(docNumber) : null,
      },
    });

    if (data.leadId && data.docType === "QUOTATION") {
      await prisma.lead
        .updateMany({
          where: { id: data.leadId, userId: user.id, estimatedValueCents: 0 },
          data: { estimatedValueCents: totals.totalCents },
        })
        .catch(() => undefined);
    }

    return apiOk({ document: doc }, 201);
  });
}
