"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, Printer } from "lucide-react";
import {
  DocumentPreview,
  type PreviewDocProps,
} from "@/components/billing/DocumentPreview";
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
}

export default function PublicQuoteInvoicePage() {
  const params = useParams<{ token: string }>();
  const token = params?.token;
  const [doc, setDoc] = useState<PublicApiDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);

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

  const handleAccept = async () => {
    if (!token || !doc) return;
    setAccepting(true);
    try {
      const res = await fetch(`/api/billing/public/${encodeURIComponent(token)}`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setDoc((prev) => (prev ? { ...prev, status: data.status || "ACCEPTED" } : prev));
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
  };

  const canAccept =
    doc.docType === "QUOTATION" &&
    doc.status !== "ACCEPTED" &&
    doc.status !== "CONVERTED" &&
    doc.status !== "REJECTED";

  return (
    <div className="min-h-screen bg-[#faf8ff] px-3 py-6 sm:px-6 sm:py-10">
      <style>{`@media print { .no-print { display: none !important; } body { background: white !important; } .billing-print-sheet { box-shadow: none !important; border: none !important; border-radius: 0 !important; } }`}</style>
      <div className="mx-auto max-w-4xl space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold text-violet-800">
            {doc.docType === "INVOICE" ? "Official Tax Invoice" : "Official Quotation"} ·{" "}
            <strong className="text-[#240B52]">{doc.docNumber}</strong>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canAccept && (
              <button
                type="button"
                disabled={accepting}
                onClick={() => void handleAccept()}
                className="jelly-pill-mint inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2 text-xs disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{accepting ? "Accepting..." : "Accept Quotation"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="jelly-pill-active inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2 text-xs"
            >
              <Printer className="h-4 w-4" />
              <span>Print / Save PDF</span>
            </button>
          </div>
        </div>

        {(doc.status === "ACCEPTED" || doc.status === "CONVERTED") && (
          <div className="no-print rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900">
            This quotation has been accepted. Thank you!
          </div>
        )}

        <DocumentPreview doc={previewDoc} />
      </div>
    </div>
  );
}
