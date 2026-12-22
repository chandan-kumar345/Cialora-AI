"use client";

import React from "react";
import {
  Building2,
  Calendar,
  CreditCard,
  Globe,
  Hash,
  Mail,
  Phone,
  ShieldCheck,
  User,
} from "lucide-react";
import {
  calculateBillingTotals,
  type BillingDiscountType,
  type BillingLineItem,
  type BillingTaxMode,
  type BusinessProfileData,
} from "@/lib/billing";
import { formatCurrency, getCurrencyMeta } from "@/lib/format";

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

const STATUS_STYLE: Record<string, { bg: string; text: string; dot: string; ring: string }> = {
  DRAFT: {
    bg: "bg-slate-100",
    text: "text-slate-700",
    dot: "bg-slate-400",
    ring: "border-slate-200",
  },
  EDITED: {
    bg: "bg-violet-50",
    text: "text-violet-700",
    dot: "bg-violet-500",
    ring: "border-violet-200",
  },
  SENT: {
    bg: "bg-sky-50",
    text: "text-sky-700",
    dot: "bg-sky-500",
    ring: "border-sky-200",
  },
  ACCEPTED: {
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    dot: "bg-emerald-500",
    ring: "border-emerald-200",
  },
  CONVERTED: {
    bg: "bg-purple-50",
    text: "text-purple-700",
    dot: "bg-purple-500",
    ring: "border-purple-200",
  },
  PAID: {
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    dot: "bg-emerald-500",
    ring: "border-emerald-200",
  },
  PARTIAL: {
    bg: "bg-amber-50",
    text: "text-amber-700",
    dot: "bg-amber-500",
    ring: "border-amber-200",
  },
  OVERDUE: {
    bg: "bg-rose-50",
    text: "text-rose-700",
    dot: "bg-rose-500",
    ring: "border-rose-200",
  },
  REJECTED: {
    bg: "bg-rose-50",
    text: "text-rose-700",
    dot: "bg-rose-500",
    ring: "border-rose-200",
  },
};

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

function getInitials(name: string): string {
  const parts = String(name || "C")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "C";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigitWords(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`;
}

function threeDigitWords(n: number): string {
  if (n === 0) return "";
  const h = Math.floor(n / 100);
  const rem = n % 100;
  return `${h ? `${ONES[h]} Hundred${rem ? " " : ""}` : ""}${rem ? twoDigitWords(rem) : ""}`;
}

function integerToWords(num: number, indianStyle: boolean): string {
  let n = Math.floor(Math.abs(num));
  if (n === 0) return "Zero";
  if (indianStyle) {
    const parts: string[] = [];
    const crore = Math.floor(n / 10_000_000);
    n %= 10_000_000;
    const lakh = Math.floor(n / 100_000);
    n %= 100_000;
    const thousand = Math.floor(n / 1000);
    n %= 1000;
    if (crore) parts.push(`${integerToWords(crore, true)} Crore`);
    if (lakh) parts.push(`${twoDigitWords(lakh)} Lakh`);
    if (thousand) parts.push(`${twoDigitWords(thousand)} Thousand`);
    if (n) parts.push(threeDigitWords(n));
    return parts.join(" ");
  }
  const scales = ["", "Thousand", "Million", "Billion"];
  const parts: string[] = [];
  let idx = 0;
  while (n > 0 && idx < scales.length) {
    const chunk = n % 1000;
    if (chunk) {
      parts.unshift(`${threeDigitWords(chunk)}${scales[idx] ? ` ${scales[idx]}` : ""}`);
    }
    n = Math.floor(n / 1000);
    idx += 1;
  }
  return parts.join(" ");
}

function amountInWords(totalCents: number, currency: string): string {
  const meta = getCurrencyMeta(currency);
  const divisor = Math.pow(10, meta.decimals);
  const safe = Math.max(0, totalCents);
  const major = Math.floor(safe / divisor);
  const minor = Math.round(safe % divisor);
  const isInr = currency.toUpperCase() === "INR";
  const unitName = isInr
    ? "Rupees"
    : currency.toUpperCase() === "USD"
      ? "Dollars"
      : currency.toUpperCase() === "EUR"
        ? "Euros"
        : currency.toUpperCase() === "GBP"
          ? "Pounds"
          : currency.toUpperCase();
  const subName = isInr ? "Paise" : "Cents";
  const base = `${unitName} ${integerToWords(major, isInr)}`;
  if (minor > 0 && meta.decimals > 0) {
    return `${base} and ${twoDigitWords(minor)} ${subName} Only`;
  }
  return `${base} Only`;
}

function formatTaxModeLabel(taxMode: BillingTaxMode): string {
  switch (taxMode) {
    case "GST_SPLIT":
      return "GST (CGST + SGST)";
    case "IGST":
      return "IGST (Interstate)";
    case "SINGLE":
      return "Tax / VAT";
    case "NONE":
      return "Tax Exempt";
  }
}

export function DocumentPreview({
  doc,
  showHints = false,
}: {
  doc: PreviewDocProps;
  showHints?: boolean;
}) {
  const safeItems: BillingLineItem[] =
    doc.items.length > 0
      ? doc.items
      : [
          {
            description: "",
            hsnSac: "",
            qty: 1,
            unit: "project",
            unitPrice: 0,
            discountPct: 0,
            taxPct: 0,
          },
        ];

  const totals = calculateBillingTotals({
    items: safeItems,
    taxMode: doc.taxMode,
    discountType: doc.discountType,
    discountValue: doc.discountValue,
    shippingFee: doc.shippingFeeMajor,
    currency: doc.currency,
  });

  const isInvoice = doc.docType === "INVOICE";
  const currencyMeta = getCurrencyMeta(doc.currency);
  const balanceDue = Math.max(0, totals.totalCents - (doc.amountPaidCents || 0));
  const statusMeta = STATUS_STYLE[doc.status] ?? STATUS_STYLE.DRAFT;
  const businessName = doc.business.businessName || "Your Business";
  const showTaxCols = doc.taxMode !== "NONE";
  const hasAnyDisc = safeItems.some((it) => (it.discountPct ?? 0) > 0);
  const effectiveTaxPct =
    totals.taxableCents > 0
      ? Math.round((totals.taxCents / totals.taxableCents) * 1000) / 10
      : safeItems[0]?.taxPct ?? 0;

  return (
    <div
      className="billing-print-sheet relative overflow-hidden rounded-[20px] border border-slate-200/80 bg-white text-slate-800 shadow-[0_20px_50px_-24px_rgba(76,29,149,0.24),0_4px_14px_-6px_rgba(15,23,42,0.08)] sm:rounded-[26px] sm:border-2 sm:border-white"
      style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
    >
      {/* Sleek Glossy Brand Accent Bar */}
      <div className="h-1.5 w-full bg-gradient-to-r from-[#4c1d95] via-[#9333ea] to-[#ec4899] sm:h-2" />

      {/* Subtle Ambient Corner Wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(244,114,182,0.12)_0%,rgba(167,139,250,0.07)_45%,transparent_72%)] print:hidden"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-20 top-12 h-52 w-52 rounded-full bg-[radial-gradient(circle,rgba(196,181,253,0.14)_0%,transparent_70%)] print:hidden"
      />

      <div className="relative space-y-4 p-4 sm:space-y-5 sm:p-7">
        {/* 1. Executive Header */}
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start sm:gap-5">
          <div className="flex items-start justify-between gap-3 sm:justify-start sm:gap-3.5">
            <div className="flex min-w-0 items-start gap-3 sm:gap-3.5">
              {doc.business.logoUrl && /^https?:\/\//i.test(doc.business.logoUrl) ? (
                <img
                  src={doc.business.logoUrl}
                  alt={businessName}
                  className="h-10 w-10 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-1 shadow-xs sm:h-12 sm:w-12 sm:rounded-2xl"
                />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white bg-[radial-gradient(ellipse_75%_45%_at_28%_16%,rgba(255,255,255,0.45)_0%,transparent_68%),linear-gradient(135deg,#4c1d95,#7c3aed_55%,#db2777)] text-sm font-black tracking-tight text-white shadow-[0_8px_18px_-6px_rgba(124,58,237,0.42)] sm:h-12 sm:w-12 sm:rounded-2xl sm:text-base">
                  {getInitials(businessName)}
                </div>
              )}

              <div className="min-w-0 space-y-0.5 sm:space-y-1">
                <h2 className="truncate text-[16px] font-extrabold tracking-tight text-[#1a0d3d] sm:text-[19px]">
                  {businessName}
                </h2>
                {doc.business.address && (
                  <p className="max-w-xs whitespace-pre-line text-[10.5px] leading-relaxed text-slate-500 sm:text-[11px]">
                    {doc.business.address}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-0.5 text-[10.5px] font-medium text-slate-600">
                  {doc.business.email && (
                    <span className="inline-flex min-w-0 items-center gap-1 break-all">
                      <Mail className="h-3 w-3 shrink-0 text-violet-500" />
                      <span className="truncate sm:whitespace-normal">{doc.business.email}</span>
                    </span>
                  )}
                  {doc.business.phone && (
                    <span className="inline-flex items-center gap-1">
                      <Phone className="h-3 w-3 shrink-0 text-violet-500" />
                      {doc.business.phone}
                    </span>
                  )}
                  {doc.business.website && (
                    <span className="inline-flex items-center gap-1">
                      <Globe className="h-3 w-3 shrink-0 text-violet-500" />
                      {doc.business.website}
                    </span>
                  )}
                </div>
                {doc.business.taxId && (
                  <div className="pt-0.5">
                    <span className="inline-flex items-center gap-1 rounded-md border border-violet-100 bg-violet-50/70 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                      <ShieldCheck className="h-3 w-3 text-violet-600" />
                      GST / Tax ID: {doc.business.taxId}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Mobile-only compact status pill in top-right */}
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider sm:hidden ${statusMeta.bg} ${statusMeta.text} ${statusMeta.ring}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
              {doc.status}
            </span>
          </div>

          {/* Mobile compact doc title bar; desktop right-aligned stack */}
          <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 sm:flex-col sm:items-end sm:gap-1.5 sm:border-t-0 sm:pt-0 sm:text-right">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-200/80 bg-gradient-to-r from-violet-50 to-fuchsia-50 px-2.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-[0.18em] text-violet-800 sm:px-3 sm:py-1 sm:text-[10px]">
              {isInvoice ? "Tax Invoice" : "Quotation"}
            </span>
            <p className="text-[19px] font-black tracking-tight text-[#1a0d3d] tabular-nums sm:text-[22px]">
              {doc.docNumber}
            </p>
            <span
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider sm:inline-flex ${statusMeta.bg} ${statusMeta.text} ${statusMeta.ring}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
              {doc.status}
            </span>
          </div>
        </div>

        {/* 2. Clean 4-Column Meta Strip */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 rounded-2xl border border-violet-100/90 bg-gradient-to-r from-[#faf7ff] via-white to-[#fdf4f9] px-3.5 py-3 text-[11px] sm:grid-cols-4 sm:gap-3 sm:px-4">
          <div className="space-y-0.5">
            <span className="flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
              <Calendar className="h-3 w-3 text-violet-400" />
              Issue Date
            </span>
            <p className="font-bold text-[#1a0d3d]">
              {fmtShortDate(doc.issueDate, doc.locale)}
            </p>
          </div>
          <div className="space-y-0.5">
            <span className="flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
              <Calendar className="h-3 w-3 text-fuchsia-400" />
              {isInvoice ? "Due Date" : "Valid Until"}
            </span>
            <p className="font-bold text-[#1a0d3d]">
              {fmtShortDate(doc.dueDate, doc.locale)}
            </p>
          </div>
          <div className="space-y-0.5">
            <span className="flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
              <Hash className="h-3 w-3 text-violet-400" />
              Currency
            </span>
            <p className="font-bold text-[#1a0d3d]">
              {doc.currency} ({currencyMeta.symbol})
            </p>
          </div>
          <div className="space-y-0.5">
            <span className="flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
              <ShieldCheck className="h-3 w-3 text-emerald-500" />
              Tax Mode
            </span>
            <p className="font-bold text-[#1a0d3d]">
              {formatTaxModeLabel(doc.taxMode)}
            </p>
          </div>
        </div>

        {/* 3. Parties: From & Prepared For / Bill To */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
          <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-3.5 pl-4 shadow-[0_2px_8px_-4px_rgba(15,23,42,0.06)]">
            <span
              aria-hidden="true"
              className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-violet-500 to-purple-600"
            />
            <p className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.14em] text-violet-600">
              <Building2 className="h-3 w-3" />
              From
            </p>
            <p className="mt-1.5 text-[13px] font-extrabold text-[#1a0d3d]">
              {businessName}
            </p>
            <div className="mt-1 space-y-0.5 text-[11px] text-slate-600">
              {doc.business.phone && <div>{doc.business.phone}</div>}
              {doc.business.email && <div className="break-all">{doc.business.email}</div>}
              {doc.business.address && (
                <div className="whitespace-pre-line text-slate-500">
                  {doc.business.address}
                </div>
              )}
              {showHints && !doc.business.phone && !doc.business.address && (
                <div className="italic text-slate-400">
                  Add address, phone &amp; GSTIN in Business Profile
                </div>
              )}
            </div>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-3.5 pl-4 shadow-[0_2px_8px_-4px_rgba(15,23,42,0.06)]">
            <span
              aria-hidden="true"
              className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-fuchsia-500 to-pink-500"
            />
            <p className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.14em] text-fuchsia-600">
              <User className="h-3 w-3" />
              {isInvoice ? "Bill To" : "Prepared For"}
            </p>
            <p className="mt-1.5 text-[13px] font-extrabold text-[#1a0d3d]">
              {doc.clientName || (
                <span className="italic font-semibold text-slate-400">
                  Client / Lead Name
                </span>
              )}
            </p>
            {doc.clientCompany && (
              <p className="text-[11px] font-bold text-slate-700">
                {doc.clientCompany}
              </p>
            )}
            <div className="mt-1 space-y-0.5 text-[11px] text-slate-600">
              {doc.clientPhone && <div>{doc.clientPhone}</div>}
              {doc.clientEmail && <div className="break-all">{doc.clientEmail}</div>}
              {doc.clientAddress && (
                <div className="whitespace-pre-line text-slate-500">
                  {doc.clientAddress}
                </div>
              )}
              {doc.clientTaxId && (
                <div className="pt-0.5 font-semibold text-slate-700">
                  GST / Tax ID: {doc.clientTaxId}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 4a. Mobile-Native Stacked Line Item Cards (zero horizontal scroll!) */}
        <div className="space-y-2 sm:hidden print:hidden">
          <div className="flex items-center justify-between px-1 text-[9.5px] font-extrabold uppercase tracking-[0.14em] text-[#4c1d95]">
            <span>Items ({safeItems.length})</span>
            <span>Amount</span>
          </div>
          {safeItems.map((item, idx) => {
            const lt = totals.lineTotals[idx];
            const isPlaceholder = !item.description?.trim();
            return (
              <div
                key={idx}
                className="rounded-2xl border border-slate-200/80 bg-slate-50/45 p-3 text-[11.5px]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2">
                    <span className="mt-0.5 shrink-0 text-[10px] font-extrabold text-slate-400">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <p
                      className={
                        isPlaceholder
                          ? "italic text-slate-400"
                          : "font-bold leading-snug text-[#1a0d3d]"
                      }
                    >
                      {isPlaceholder
                        ? "Enter item or service description..."
                        : item.description}
                    </p>
                  </div>
                  <span className="shrink-0 font-extrabold text-[#1a0d3d] tabular-nums">
                    {formatCurrency(lt.totalCents, doc.currency, doc.locale)}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-6 text-[10px] font-semibold text-slate-600">
                  <span className="rounded-md bg-white px-2 py-0.5 ring-1 ring-slate-200/80 tabular-nums">
                    {item.qty} {item.unit || ""} × {currencyMeta.symbol}
                    {item.unitPrice.toLocaleString(doc.locale || "en-IN", {
                      minimumFractionDigits: currencyMeta.decimals === 0 ? 0 : 2,
                      maximumFractionDigits: currencyMeta.decimals === 0 ? 0 : 2,
                    })}
                  </span>
                  {item.hsnSac && (
                    <span className="rounded-md bg-white px-2 py-0.5 ring-1 ring-slate-200/80">
                      HSN {item.hsnSac}
                    </span>
                  )}
                  {(item.discountPct ?? 0) > 0 && (
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-700 ring-1 ring-emerald-200/70">
                      -{item.discountPct}% off
                    </span>
                  )}
                  {showTaxCols && (
                    <span className="rounded-md bg-violet-50 px-2 py-0.5 text-violet-700 ring-1 ring-violet-200/70">
                      Tax {item.taxPct ?? 0}%
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* 4b. Desktop & PDF Print Executive Line Items Table */}
        <div className="hidden overflow-x-auto rounded-2xl border border-slate-200/90 sm:block print:block">
          <table className="w-full min-w-[520px] border-collapse text-left text-[11px]">
            <thead>
              <tr className="bg-gradient-to-r from-[#f5f0ff] to-[#fdf2f8] text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-[#4c1d95]">
                <th className="py-2.5 pl-3.5 pr-1.5 w-8">#</th>
                <th className="py-2.5 pr-2">Item &amp; Description</th>
                <th className="py-2.5 px-1.5">HSN/SAC</th>
                <th className="py-2.5 px-1.5 text-right">Qty</th>
                <th className="py-2.5 px-1.5 text-right">Rate</th>
                {hasAnyDisc && <th className="py-2.5 px-1.5 text-right">Disc</th>}
                {showTaxCols && <th className="py-2.5 px-1.5 text-right">Tax</th>}
                <th className="py-2.5 pl-2 pr-3.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {safeItems.map((item, idx) => {
                const lt = totals.lineTotals[idx];
                const isPlaceholder = !item.description?.trim();
                return (
                  <tr
                    key={idx}
                    className={idx % 2 === 1 ? "bg-slate-50/55" : "bg-white"}
                  >
                    <td className="py-3 pl-3.5 pr-1.5 align-top font-bold text-slate-400">
                      {String(idx + 1).padStart(2, "0")}
                    </td>
                    <td className="py-3 pr-2 align-top">
                      <p
                        className={
                          isPlaceholder
                            ? "italic text-slate-400"
                            : "font-bold text-[#1a0d3d]"
                        }
                      >
                        {isPlaceholder
                          ? "Enter item or service description..."
                          : item.description}
                      </p>
                    </td>
                    <td className="py-3 px-1.5 align-top text-slate-500">
                      {item.hsnSac || "—"}
                    </td>
                    <td className="py-3 px-1.5 align-top text-right tabular-nums">
                      <span className="font-bold text-slate-800">{item.qty}</span>
                      {item.unit && (
                        <span className="ml-1 text-[10px] text-slate-400">
                          {item.unit}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-1.5 align-top text-right font-medium text-slate-700 tabular-nums">
                      {currencyMeta.symbol}
                      {item.unitPrice.toLocaleString(doc.locale || "en-IN", {
                        minimumFractionDigits: currencyMeta.decimals === 0 ? 0 : 2,
                        maximumFractionDigits: currencyMeta.decimals === 0 ? 0 : 2,
                      })}
                    </td>
                    {hasAnyDisc && (
                      <td className="py-3 px-1.5 align-top text-right text-emerald-700 tabular-nums">
                        {item.discountPct ? `-${item.discountPct}%` : "—"}
                      </td>
                    )}
                    {showTaxCols && (
                      <td className="py-3 px-1.5 align-top text-right">
                        <span className="inline-block rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] font-bold text-violet-700 tabular-nums">
                          {item.taxPct ?? 0}%
                        </span>
                      </td>
                    )}
                    <td className="py-3 pl-2 pr-3.5 align-top text-right font-extrabold text-[#1a0d3d] tabular-nums">
                      {formatCurrency(lt.totalCents, doc.currency, doc.locale)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* 5. Amount in Words + Payment/Notes + Executive Totals */}
        <div className="break-inside-avoid grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="space-y-3 sm:col-span-7">
            <div className="rounded-2xl border border-violet-100 bg-violet-50/45 px-3.5 py-2.5">
              <p className="text-[9.5px] font-extrabold uppercase tracking-[0.12em] text-violet-600">
                Amount in Words
              </p>
              <p className="mt-0.5 text-[11px] font-bold text-[#1a0d3d]">
                {amountInWords(totals.totalCents, doc.currency)}
              </p>
            </div>

            {doc.bankDetails && (
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5">
                <p className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.12em] text-slate-500">
                  <CreditCard className="h-3 w-3 text-violet-500" />
                  Bank / UPI / Payment Details
                </p>
                <p className="mt-1 whitespace-pre-line text-[11px] font-medium leading-relaxed text-slate-700">
                  {doc.bankDetails}
                </p>
              </div>
            )}

            {doc.notes && (
              <div className="px-0.5">
                <p className="text-[9.5px] font-extrabold uppercase tracking-[0.12em] text-slate-400">
                  Notes
                </p>
                <p className="mt-0.5 whitespace-pre-line text-[11px] leading-relaxed text-slate-600">
                  {doc.notes}
                </p>
              </div>
            )}
          </div>

          <div className="sm:col-span-5">
            <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
              <div className="space-y-1.5 p-3.5 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Subtotal</span>
                  <span className="font-semibold text-slate-800 tabular-nums">
                    {formatCurrency(totals.subtotalCents, doc.currency, doc.locale)}
                  </span>
                </div>

                {totals.discountCents > 0 && (
                  <div className="flex items-center justify-between text-emerald-700">
                    <span>Discount</span>
                    <span className="font-semibold tabular-nums">
                      -{formatCurrency(totals.discountCents, doc.currency, doc.locale)}
                    </span>
                  </div>
                )}

                {showTaxCols && totals.discountCents > 0 && (
                  <div className="flex items-center justify-between border-t border-dashed border-slate-200 pt-1.5">
                    <span className="text-slate-500">Taxable Value</span>
                    <span className="font-semibold text-slate-800 tabular-nums">
                      {formatCurrency(totals.taxableCents, doc.currency, doc.locale)}
                    </span>
                  </div>
                )}

                {doc.taxMode === "GST_SPLIT" && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">
                        CGST{effectiveTaxPct > 0 ? ` (${effectiveTaxPct / 2}%)` : ""}
                      </span>
                      <span className="font-semibold text-slate-800 tabular-nums">
                        {formatCurrency(totals.cgstCents, doc.currency, doc.locale)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">
                        SGST{effectiveTaxPct > 0 ? ` (${effectiveTaxPct / 2}%)` : ""}
                      </span>
                      <span className="font-semibold text-slate-800 tabular-nums">
                        {formatCurrency(totals.sgstCents, doc.currency, doc.locale)}
                      </span>
                    </div>
                  </>
                )}

                {doc.taxMode === "IGST" && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">
                      IGST{effectiveTaxPct > 0 ? ` (${effectiveTaxPct}%)` : ""}
                    </span>
                    <span className="font-semibold text-slate-800 tabular-nums">
                      {formatCurrency(totals.taxCents, doc.currency, doc.locale)}
                    </span>
                  </div>
                )}

                {doc.taxMode === "SINGLE" && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">
                      Tax / VAT{effectiveTaxPct > 0 ? ` (${effectiveTaxPct}%)` : ""}
                    </span>
                    <span className="font-semibold text-slate-800 tabular-nums">
                      {formatCurrency(totals.taxCents, doc.currency, doc.locale)}
                    </span>
                  </div>
                )}

                {totals.shippingFeeCents > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Shipping / Fee</span>
                    <span className="font-semibold text-slate-800 tabular-nums">
                      {formatCurrency(totals.shippingFeeCents, doc.currency, doc.locale)}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between bg-gradient-to-r from-[#240b52] via-[#5b21b6] to-[#be185d] px-4 py-3 text-white">
                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-pink-100">
                  Grand Total
                </span>
                <span className="text-lg font-black tracking-tight tabular-nums">
                  {formatCurrency(totals.totalCents, doc.currency, doc.locale)}
                </span>
              </div>

              {isInvoice && (doc.amountPaidCents || 0) > 0 && (
                <div className="space-y-1 bg-slate-50 px-4 py-2.5 text-[11px]">
                  <div className="flex justify-between text-emerald-700">
                    <span className="font-semibold">Amount Paid</span>
                    <span className="font-bold tabular-nums">
                      {formatCurrency(doc.amountPaidCents, doc.currency, doc.locale)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-1 text-xs font-black text-rose-700">
                    <span>Balance Due</span>
                    <span className="tabular-nums">
                      {formatCurrency(balanceDue, doc.currency, doc.locale)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 6. Terms & Signatory */}
        <div className="break-inside-avoid flex flex-col justify-between gap-5 border-t border-dashed border-slate-200 pt-4 text-[10.5px] sm:flex-row sm:items-end">
          <div className="max-w-md space-y-1 text-slate-500">
            <p className="text-[9.5px] font-extrabold uppercase tracking-[0.14em] text-slate-400">
              Terms &amp; Conditions
            </p>
            <p className="whitespace-pre-line leading-relaxed">
              {doc.terms ||
                "Thank you for your business. Please reach out for any clarifications."}
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-start sm:items-end">
            <div className="mb-1.5 flex h-11 w-40 items-end justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 pb-1">
              <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-300">
                Sign / Seal
              </span>
            </div>
            <p className="font-extrabold text-[#1a0d3d]">Authorized Signatory</p>
            <p className="text-[10px] font-medium text-slate-500">{businessName}</p>
          </div>
        </div>

        {/* Subtle Brand Footer Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[9.5px] font-medium text-slate-400">
          <span>Thank you for your business!</span>
          <span>Computer-generated {isInvoice ? "invoice" : "quotation"} · Cielora AI</span>
        </div>
      </div>
    </div>
  );
}
