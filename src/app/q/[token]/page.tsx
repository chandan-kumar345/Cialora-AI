"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, PenTool, Printer, ShieldCheck } from "lucide-react";
import {
  DocumentPreview,
  type PreviewDocProps,
} from "@/components/billing/DocumentPreview";
import {
  SignaturePadModal,
  type SignaturePayload,
} from "@/components/billing/SignaturePadModal";
import type {
  BillingDiscountType,
  BillingLineItem,
  BillingTaxMode,
  BusinessProfileData,
} from "@/lib/billing";

interface PublicApiDoc {
  docType: string;
  docNumber: string;
  status: string;
  currency: string;
  issueDate: string;
  dueDate: string | null;
  clientName: string;
  clientPhone: string | null;
  clientEmail: string | null;
  clientCompany: string | null;
  clientAddress: string | null;
  clientTaxId: string | null;
  business: BusinessProfileData;
  items: BillingLineItem[];
  taxMode: BillingTaxMode;
  discountType: BillingDiscountType;
  discountValue: number;
  shippingFeeCents: number;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
  amountPaidCents: number;
  notes: string | null;
  terms: string | null;
  bankDetails: string | null;
  acceptedAt?: string | null;
  ownerSignatureDataUrl?: string | null;
  ownerSignatoryName?: string | null;
  ownerSignatoryTitle?: string | null;
  ownerSignatureInkColor?: string | null;
  ownerSignedAt?: string | null;
  clientSignatureDataUrl?: string | null;
  clientSignedName?: string | null;
  clientSignedAt?: string | null;
  blueprintRef?: string | null;
}

export default function PublicQuoteInvoicePage() {
  const params = useParams<{ token: string }>();
  const token = params?.token;
  const [doc, setDoc] = useState<PublicApiDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);
  const [signModalOpen, setSignModalOpen] = useState(false);

  useEffect(() => {
    if (!token) return;
    void (async () => {
      try {
        const res = await fetch(`/api/billing/public/${encodeURIComponent(token)}`, {
          cache: "no-store",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.document) {
          setError(data.error ?? "This quotation or invoice link is invalid.");
          return;
        }
        setDoc(data.document);
      } catch {
        setError("Could not load document. Please try again.");
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  const handleAccept = async (payload?: SignaturePayload) => {
    if (!token || !doc) return;
    setAccepting(true);
    try {
      const res = await fetch(`/api/billing/public/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          signerName: payload?.signatoryName || doc.clientName,
          signatureDataUrl: payload?.signatureDataUrl || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setDoc((prev) =>
          prev
            ? {
                ...prev,
                status: data.status || "ACCEPTED",
                acceptedAt: data.acceptedAt || prev.acceptedAt,
                clientSignedName: data.clientSignedName ?? prev.clientSignedName,
                clientSignatureDataUrl:
                  data.clientSignatureDataUrl ?? prev.clientSignatureDataUrl,
                clientSignedAt: data.clientSignedAt ?? prev.clientSignedAt,
                ownerSignatureDataUrl:
                  data.ownerSignatureDataUrl ?? prev.ownerSignatureDataUrl,
                ownerSignatoryName: data.ownerSignatoryName ?? prev.ownerSignatoryName,
                ownerSignatoryTitle: data.ownerSignatoryTitle ?? prev.ownerSignatoryTitle,
                ownerSignatureInkColor:
                  data.ownerSignatureInkColor ?? prev.ownerSignatureInkColor,
                ownerSignedAt: data.ownerSignedAt ?? prev.ownerSignedAt,
                blueprintRef: data.blueprintRef ?? prev.blueprintRef,
              }
            : prev
        );
        setSignModalOpen(false);
      }
    } finally {
      setAccepting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#faf8ff] p-6 text-sm font-semibold text-violet-700">
        Loading document...
      </div>
    );
  }

  if (error || !doc) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#faf8ff] p-6">
        <div className="jelly-surface max-w-md p-8 text-center">
          <h1 className="jelly-text-display text-xl text-[#240B52]">
            Document Not Found
          </h1>
          <p className="mt-2 text-xs text-slate-600">
            {error || "This link may have expired or been removed."}
          </p>
        </div>
      </div>
    );
  }

  const previewDoc: PreviewDocProps = {
    docType: doc.docType,
    docNumber: doc.docNumber,
    status: doc.status,
    currency: doc.currency,
    locale: doc.currency === "INR" ? "en-IN" : "en-US",
    issueDate: doc.issueDate,
    dueDate: doc.dueDate,
    clientName: doc.clientName,
    clientPhone: doc.clientPhone,
    clientEmail: doc.clientEmail,
    clientCompany: doc.clientCompany,
    clientAddress: doc.clientAddress,
    clientTaxId: doc.clientTaxId,
    business: doc.business,
    items: doc.items,
    taxMode: doc.taxMode,
    discountType: doc.discountType,
    discountValue: doc.discountValue,
    shippingFeeMajor: (doc.shippingFeeCents || 0) / 100,
    amountPaidCents: doc.amountPaidCents,
    notes: doc.notes,
    terms: doc.terms,
    bankDetails: doc.bankDetails,
    ownerSignatureDataUrl: doc.ownerSignatureDataUrl,
    ownerSignatoryName: doc.ownerSignatoryName,
    ownerSignatoryTitle: doc.ownerSignatoryTitle,
    ownerSignatureInkColor: doc.ownerSignatureInkColor,
    ownerSignedAt: doc.ownerSignedAt,
    clientSignatureDataUrl: doc.clientSignatureDataUrl,
    clientSignedName: doc.clientSignedName,
    clientSignedAt: doc.clientSignedAt,
    blueprintRef: doc.blueprintRef,
  };

  const canAccept =
    doc.docType === "QUOTATION" &&
    doc.status !== "ACCEPTED" &&
    doc.status !== "CONVERTED" &&
    doc.status !== "REJECTED";

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#f3effe] via-[#faf8ff] to-[#fdf5f9] px-3 pt-4 pb-24 sm:px-6 sm:py-10">
      <style>{`@media print { .no-print { display: none !important; } body { background: white !important; } .billing-print-sheet { box-shadow: none !important; border: none !important; border-radius: 0 !important; } }`}</style>
      <div className="mx-auto max-w-4xl space-y-3 sm:space-y-4">
        {/* Top bar — sleek compact label on mobile, full action bar on sm+ */}
        <div className="no-print flex items-center justify-between gap-3 px-1">
          <div className="min-w-0 text-[11.5px] font-medium text-slate-600 sm:text-xs">
            <span>
              {doc.docType === "INVOICE" ? "Official Tax Invoice" : "Official Quotation"}
            </span>
            <span className="mx-1.5 text-slate-300">·</span>
            <strong className="font-extrabold text-[#1a0d3d] tabular-nums">
              {doc.docNumber}
            </strong>
          </div>
          <div className="hidden items-center gap-2 sm:flex">
            {canAccept && (
              <button
                type="button"
                disabled={accepting}
                onClick={() => setSignModalOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-bold tracking-tight text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
              >
                <PenTool className="h-3.5 w-3.5" />
                <span>{accepting ? "Accepting..." : "Sign & Accept"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#240b52] px-4 py-2 text-xs font-bold tracking-tight text-white shadow-sm transition hover:bg-[#38147b]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / Save PDF</span>
            </button>
          </div>
        </div>

        {(doc.status === "ACCEPTED" || doc.status === "CONVERTED") && (
          <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                This quotation has been accepted
                {doc.clientSignedName ? ` by ${doc.clientSignedName}` : ""}. Thank you!
              </span>
            </span>
            {doc.blueprintRef && (
              <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-white px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#1e3a8a]">
                <ShieldCheck className="h-3 w-3 text-[#1d4ed8]" />
                {doc.blueprintRef}
              </span>
            )}
          </div>
        )}

        <DocumentPreview
          doc={previewDoc}
          onRequestClientSign={canAccept ? () => setSignModalOpen(true) : undefined}
        />
      </div>

      {/* Sticky Executive Mobile Bottom Action Bar */}
      <div className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/92 px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-10px_30px_-14px_rgba(36,11,82,0.18)] backdrop-blur-xl sm:hidden">
        <div className={`mx-auto grid max-w-md gap-2 ${canAccept ? "grid-cols-2" : "grid-cols-1"}`}>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-[#1a0d3d] shadow-xs active:scale-[0.98]"
          >
            <Printer className="h-4 w-4 text-violet-600" />
            <span>Print / PDF</span>
          </button>
          {canAccept && (
            <button
              type="button"
              disabled={accepting}
              onClick={() => setSignModalOpen(true)}
              className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-bold text-white shadow-sm active:scale-[0.98] disabled:opacity-60"
            >
              <PenTool className="h-4 w-4" />
              <span>{accepting ? "Accepting..." : "Sign & Accept"}</span>
            </button>
          )}
        </div>
      </div>

      <SignaturePadModal
        open={signModalOpen}
        mode="client"
        businessName={doc.business.businessName || "Owner"}
        initialName={doc.clientName}
        saving={accepting}
        onClose={() => setSignModalOpen(false)}
        onSave={handleAccept}
      />
    </div>
  );
}
