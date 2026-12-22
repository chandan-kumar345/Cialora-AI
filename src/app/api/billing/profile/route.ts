import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { businessProfileSchema } from "@/lib/billing";
import { prisma } from "@/lib/db";
import { apiOk } from "@/lib/security";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const profile = await prisma.businessBillingProfile.findUnique({
      where: { userId: user.id },
    });
    return apiOk({
      profile: profile ?? {
        businessName: user.workspaceName || user.fullName,
        email: user.email,
        phone: "",
        address: "",
        taxId: "",
        website: "",
        bankDetails: "",
        defaultTerms:
          "1. Prices valid for 15 days from quotation date.\n2. 50% advance to initiate work; balance on delivery.\n3. Goods/services once delivered are subject to agreed warranty terms.",
        defaultTaxMode: user.country === "IN" ? "GST_SPLIT" : "SINGLE",
        defaultTaxPercent: user.country === "IN" ? 18 : 0,
        logoUrl: "",
        signatureDataUrl: "",
        signatoryName: user.fullName || "",
        signatoryTitle: "Authorized Signatory",
        signatureInkColor: "#1d4ed8",
        signatureUpdatedAt: null,
        sealEnabled: false,
        sealText: "",
      },
    });
  });
}

export async function PUT(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const body = await request.json();
    const data = businessProfileSchema.parse(body);

    const existing = await prisma.businessBillingProfile.findUnique({
      where: { userId: user.id },
      select: { signatureDataUrl: true, signatureUpdatedAt: true },
    });
    const nextSig = data.signatureDataUrl ? data.signatureDataUrl : null;
    const sigChanged = (existing?.signatureDataUrl ?? null) !== nextSig;
    const nextSigUpdatedAt = nextSig
      ? sigChanged
        ? new Date()
        : existing?.signatureUpdatedAt ?? new Date()
      : null;

    const profile = await prisma.businessBillingProfile.upsert({
      where: { userId: user.id },
      update: {
        businessName: data.businessName,
        email: data.email || null,
        phone: data.phone || null,
        address: data.address || null,
        taxId: data.taxId || null,
        website: data.website || null,
        bankDetails: data.bankDetails || null,
        defaultTerms: data.defaultTerms || null,
        defaultTaxMode: data.defaultTaxMode,
        defaultTaxPercent: data.defaultTaxPercent,
        logoUrl: data.logoUrl || null,
        signatureDataUrl: nextSig,
        signatoryName: data.signatoryName || null,
        signatoryTitle: data.signatoryTitle || null,
        signatureInkColor: data.signatureInkColor || "#1d4ed8",
        signatureUpdatedAt: nextSigUpdatedAt,
        sealEnabled: Boolean(data.sealEnabled),
        sealText: data.sealText || null,
      },
      create: {
        userId: user.id,
        businessName: data.businessName,
        email: data.email || null,
        phone: data.phone || null,
        address: data.address || null,
        taxId: data.taxId || null,
        website: data.website || null,
        bankDetails: data.bankDetails || null,
        defaultTerms: data.defaultTerms || null,
        defaultTaxMode: data.defaultTaxMode,
        defaultTaxPercent: data.defaultTaxPercent,
        logoUrl: data.logoUrl || null,
        signatureDataUrl: nextSig,
        signatoryName: data.signatoryName || null,
        signatoryTitle: data.signatoryTitle || null,
        signatureInkColor: data.signatureInkColor || "#1d4ed8",
        signatureUpdatedAt: nextSigUpdatedAt,
        sealEnabled: Boolean(data.sealEnabled),
        sealText: data.sealText || null,
      },
    });

    return apiOk({ profile });
  });
}
