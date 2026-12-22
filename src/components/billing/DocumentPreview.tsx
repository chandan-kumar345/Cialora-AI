"use client";

import React from "react";
import {
  calculateBillingTotals,
  type BillingDiscountType,
  type BillingLineItem,
  type BillingTaxMode,
  type BusinessProfileData,
} from "@/lib/billing";
import { formatCurrency } from "@/lib/format";

export interface PreviewDocProps {
  docType: string;
  docNumber: string;
  status: string;
  currency: string;
  locale: string;
  issueDate: string;
  dueDate?: string | null;
  clientName: string;
  clientPhone?: string | null;
  clientEmail?: string | null;
  clientCompany?: string | null;
  clientAddress?: string | null;
  clientTaxId?: string | null;
  business: BusinessProfileData;
  items: BillingLineItem[];
  taxMode: BillingTaxMode;
  discountType: BillingDiscountType;
  discountValue: number;
  shippingFeeMajor: number;
  amountPaidCents: number;
  notes?: string | null;
  terms?: string | null;
  bankDetails?: string | null;
}

function fmtShortDate(val: string | null | undefined, locale: string): string {
  if (!val) return "—";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(locale || "en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function DocumentPreview({ doc }: { doc: PreviewDocProps }) {
  const safeItems: BillingLineItem[] =
    doc.items.length > 0
      ? doc.items
      : [{ description: "Service / Product", hsnSac: "", qty: 1, unit: "pcs", unitPrice: 0, discountPct: 0, taxPct: 0 }];

  const totals = calculateBillingTotals({
    items: safeItems,
    taxMode: doc.taxMode,
    discountType: doc.discountType,
    discountValue: doc.discountValue,
    shippingFee: doc.shippingFeeMajor,
    currency: doc.currency,
  });

  const isInvoice = doc.docType === "INVOICE";
  const balanceDue = Math.max(0, totals.totalCents - (doc.amountPaidCents || 0));

  return (
    <div className="billing-print-sheet overflow-hidden rounded-[22px] border border-slate-200 bg-white text-slate-800 shadow-lg">
      {/* Header Band */}
      <div className="bg-gradient-to-r from-[#240b52] via-[#5b21b6] to-[#be185d] px-6 py-5 text-white">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            {doc.business.logoUrl && /^https?:\/\//i.test(doc.business.logoUrl) && (
              <img
                src={doc.business.logoUrl}
                alt={doc.business.businessName}
                className="mb-2 h-10 w-auto rounded bg-white/95 object-contain p-1"
              />
            )}
            <h2 className="text-lg font-extrabold tracking-tight">
              {doc.business.businessName || "Your Business"}
            </h2>
            {doc.business.address && (
              <p className="max-w-xs whitespace-pre-line text-[11px] text-white/85">
                {doc.business.address}
              </p>
            )}
            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-white/90">
              {doc.business.phone && <span>{doc.business.phone}</span>}
              {doc.business.email && <span>{doc.business.email}</span>}
              {doc.business.taxId && <span>Tax/GST: {doc.business.taxId}</span>}
            </div>
          </div>

          <div className="text-left sm:text-right">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-pink-200">
              {isInvoice ? "Tax Invoice" : "Quotation"}
            </p>
            <p className="mt-0.5 text-xl font-black tracking-tight">
              {doc.docNumber}
            </p>
            <div className="mt-2 space-y-0.5 text-[11px] text-white/90">
              <div>Issued: {fmtShortDate(doc.issueDate, doc.locale)}</div>
              {doc.dueDate && (
                <div>
                  {isInvoice ? "Due" : "Valid Until"}:{" "}
                  {fmtShortDate(doc.dueDate, doc.locale)}
                </div>
              )}
              <div className="pt-1">
                <span className="inline-block rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                  {doc.status}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-5 p-6 text-xs">
        {/* Bill To / Client */}
        <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-100 bg-slate-50/70 p-4 sm:grid-cols-2">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {isInvoice ? "Bill To" : "Prepared For"}
            </p>
            <p className="mt-1 text-sm font-extrabold text-slate-900">
              {doc.clientName || "Client Name"}
            </p>
            {doc.clientCompany && (
              <p className="text-[11px] font-semibold text-slate-600">
                {doc.clientCompany}
              </p>
            )}
            {doc.clientAddress && (
              <p className="mt-0.5 whitespace-pre-line text-[11px] text-slate-600">
                {doc.clientAddress}
              </p>
            )}
          </div>
          <div className="space-y-0.5 text-[11px] text-slate-600 sm:text-right">
            {doc.clientPhone && <div>Phone: {doc.clientPhone}</div>}
            {doc.clientEmail && <div>Email: {doc.clientEmail}</div>}
            {doc.clientTaxId && <div>Tax/GST: {doc.clientTaxId}</div>}
            <div>Currency: {doc.currency}</div>
          </div>
        </div>

        {/* Line Items */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-[11px]">
            <thead>
              <tr className="border-b-2 border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-2 pr-2">#</th>
                <th className="py-2 pr-2">Description</th>
                <th className="py-2 px-1.5">HSN/SAC</th>
                <th className="py-2 px-1.5 text-right">Qty</th>
                <th className="py-2 px-1.5 text-right">Rate</th>
                <th className="py-2 px-1.5 text-right">Disc%</th>
                {doc.taxMode !== "NONE" && (
                  <th className="py-2 px-1.5 text-right">Tax%</th>
                )}
                <th className="py-2 pl-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {safeItems.map((item, idx) => {
                const lt = totals.lineTotals[idx];
                return (
                  <tr key={idx}>
                    <td className="py-2.5 pr-2 text-slate-400">{idx + 1}</td>
                    <td className="py-2.5 pr-2 font-semibold text-slate-900">
                      {item.description}
                    </td>
                    <td className="py-2.5 px-1.5 text-slate-500">
                      {item.hsnSac || "—"}
                    </td>
                    <td className="py-2.5 px-1.5 text-right tabular-nums">
                      {item.qty} {item.unit || ""}
                    </td>
                    <td className="py-2.5 px-1.5 text-right tabular-nums">
                      {item.unitPrice.toLocaleString(doc.locale || "en-IN", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </td>
                    <td className="py-2.5 px-1.5 text-right tabular-nums text-slate-500">
                      {item.discountPct ? `${item.discountPct}%` : "—"}
                    </td>
                    {doc.taxMode !== "NONE" && (
                      <td className="py-2.5 px-1.5 text-right tabular-nums text-slate-500">
                        {item.taxPct ? `${item.taxPct}%` : "0%"}
                      </td>
                    )}
                    <td className="py-2.5 pl-2 text-right font-bold tabular-nums text-slate-900">
                      {formatCurrency(lt.totalCents, doc.currency, doc.locale)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Totals */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row">
          <div className="flex-1 space-y-3 text-[11px]">
            {doc.bankDetails && (
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Bank / UPI / Payment Details
                </p>
                <p className="mt-1 whitespace-pre-line font-medium text-slate-700">
                  {doc.bankDetails}
                </p>
              </div>
            )}
            {doc.notes && (
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Notes
                </p>
                <p className="mt-0.5 whitespace-pre-line text-slate-600">
                  {doc.notes}
                </p>
              </div>
            )}
          </div>

          <div className="w-full space-y-1.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-[11px] sm:w-64">
            <div className="flex justify-between">
              <span className="text-slate-500">Subtotal</span>
              <span className="font-semibold tabular-nums">
                {formatCurrency(totals.subtotalCents, doc.currency, doc.locale)}
              </span>
            </div>
            {totals.discountCents > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Discount</span>
                <span className="font-semibold tabular-nums">
                  -{formatCurrency(totals.discountCents, doc.currency, doc.locale)}
                </span>
              </div>
            )}
            {doc.taxMode === "GST_SPLIT" && totals.taxCents > 0 && (
              <>
                <div className="flex justify-between">
                  <span className="text-slate-500">CGST</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(totals.cgstCents, doc.currency, doc.locale)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">SGST</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(totals.sgstCents, doc.currency, doc.locale)}
                  </span>
                </div>
              </>
            )}
            {doc.taxMode === "IGST" && totals.taxCents > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-500">IGST</span>
                <span className="font-semibold tabular-nums">
                  {formatCurrency(totals.taxCents, doc.currency, doc.locale)}
                </span>
              </div>
            )}
            {doc.taxMode === "SINGLE" && totals.taxCents > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-500">Tax / VAT</span>
                <span className="font-semibold tabular-nums">
                  {formatCurrency(totals.taxCents, doc.currency, doc.locale)}
                </span>
              </div>
            )}
            {totals.shippingFeeCents > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-500">Shipping / Fee</span>
                <span className="font-semibold tabular-nums">
                  {formatCurrency(totals.shippingFeeCents, doc.currency, doc.locale)}
                </span>
              </div>
            )}
            <div className="flex justify-between border-t-2 border-slate-200 pt-2 text-sm font-black text-[#240B52]">
              <span>Grand Total</span>
              <span className="tabular-nums">
                {formatCurrency(totals.totalCents, doc.currency, doc.locale)}
              </span>
            </div>
            {isInvoice && (doc.amountPaidCents || 0) > 0 && (
              <>
                <div className="flex justify-between text-emerald-700">
                  <span>Amount Paid</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(doc.amountPaidCents, doc.currency, doc.locale)}
                  </span>
                </div>
                <div className="flex justify-between font-extrabold text-rose-700">
                  <span>Balance Due</span>
                  <span className="tabular-nums">
                    {formatCurrency(balanceDue, doc.currency, doc.locale)}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Terms & Signature */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-t border-slate-100 pt-4 text-[10.5px] text-slate-500">
          <div className="max-w-md whitespace-pre-line">
            <p className="font-bold uppercase tracking-wider text-slate-400">
              Terms &amp; Conditions
            </p>
            <p className="mt-1">
              {doc.terms ||
                "Thank you for your business. Please reach out for any clarifications."}
            </p>
          </div>
          <div className="text-right">
            <div className="mb-1 h-8 w-36 border-b border-slate-300" />
            <p className="font-semibold text-slate-700">Authorized Signatory</p>
            <p>{doc.business.businessName}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
