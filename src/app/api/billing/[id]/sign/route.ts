import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import {
  generateBlueprintRef,
  ownerSignDocSchema,
  parseBusinessSnapshot,
} from "@/lib/billing";
import { prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";
type RouteParams = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteParams) {
  return withProtectedRoute(request, async ({ user }) => {
    const { id } = await context.params;
    const existing = await prisma.billingDocument.findFirst({
      where: { id, userId: user.id },
    });
    if (!existing) return apiError("Document not found.", 404);

    const body = await request.json();
    const data = ownerSignDocSchema.parse(body);
    const sig = data.signatureDataUrl ? data.signatureDataUrl : null;
    const now = new Date();
    const inkColor = data.signatureInkColor || "#1d4ed8";
    const snapshot = parseBusinessSnapshot(existing.businessSnapshotJson);

    const nextSnapshot = {
      ...snapshot,
      signatureDataUrl: sig || "",
      signatoryName: data.signatoryName ?? snapshot.signatoryName ?? "",
      signatoryTitle:
        data.signatoryTitle ?? snapshot.signatoryTitle ?? "Authorized Signatory",
      signatureInkColor: inkColor,
      signatureUpdatedAt: sig ? now.toISOString() : null,
      sealEnabled:
        data.sealEnabled !== undefined ? data.sealEnabled : Boolean(snapshot.sealEnabled),
      sealText:
        data.sealText !== undefined ? data.sealText || "" : snapshot.sealText || "",
    };

    const blueprintRef =
      existing.blueprintRef || (sig ? generateBlueprintRef(existing.docNumber) : null);

    const [updatedDoc, updatedProfile] = await prisma.$transaction(async (tx) => {
      const doc = await tx.billingDocument.update({
        where: { id: existing.id },
        data: {
          ownerSignatureDataUrl: sig,
          ownerSignatoryName: data.signatoryName || null,
          ownerSignatoryTitle: data.signatoryTitle || "Authorized Signatory",
          ownerSignatureInkColor: inkColor,
          ownerSignedAt: sig ? now : null,
          blueprintRef,
          businessSnapshotJson: JSON.stringify(nextSnapshot),
        },
      });

      let prof = null;
      if (data.saveAsDefault) {
        prof = await tx.businessBillingProfile.upsert({
          where: { userId: user.id },
          update: {
            signatureDataUrl: sig,
            signatoryName: data.signatoryName || null,
            signatoryTitle: data.signatoryTitle || "Authorized Signatory",
            signatureInkColor: inkColor,
            signatureUpdatedAt: sig ? now : null,
            ...(data.sealEnabled !== undefined ? { sealEnabled: data.sealEnabled } : {}),
            ...(data.sealText !== undefined ? { sealText: data.sealText || null } : {}),
          },
          create: {
            userId: user.id,
            businessName: snapshot.businessName || user.workspaceName || user.fullName,
            email: snapshot.email || user.email,
            phone: snapshot.phone || null,
            address: snapshot.address || null,
            taxId: snapshot.taxId || null,
            website: snapshot.website || null,
            bankDetails: snapshot.bankDetails || null,
            defaultTerms: snapshot.defaultTerms || null,
            defaultTaxMode: snapshot.defaultTaxMode || "GST_SPLIT",
            defaultTaxPercent: snapshot.defaultTaxPercent ?? 18,
            logoUrl: snapshot.logoUrl || null,
            signatureDataUrl: sig,
            signatoryName: data.signatoryName || null,
            signatoryTitle: data.signatoryTitle || "Authorized Signatory",
            signatureInkColor: inkColor,
            signatureUpdatedAt: sig ? now : null,
            sealEnabled: Boolean(data.sealEnabled),
            sealText: data.sealText || null,
          },
        });
      }

      return [doc, prof] as const;
    });

    return apiOk({
      document: updatedDoc,
      profile: updatedProfile,
      blueprintRef,
    });
  });
}
