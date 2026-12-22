"use client";

import React, { useState } from "react";
import {
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Globe,
  Hash,
  Mail,
  PenTool,
  Phone,
  ShieldCheck,
  Smartphone,
  User,
} from "lucide-react";
import { BusinessSeal } from "@/components/billing/BusinessSeal";
import {
  calculateBillingTotals,
  extractUpiId,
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

const STATUS_STYLE: Record<string, { bg: string; text: string; dot: string; ring: string }> = {
  DRAFT: {
    bg: "bg-white/15",
    text: "text-white",
    dot: "bg-slate-300",
    ring: "border-white/25",
  },
  EDITED: {
    bg: "bg-violet-400/25",
    text: "text-violet-50",
    dot: "bg-violet-200",
    ring: "border-violet-200/40",
  },
  SENT: {
    bg: "bg-sky-400/25",
    text: "text-sky-50",
    dot: "bg-sky-300",
    ring: "border-sky-200/40",
  },
  ACCEPTED: {
    bg: "bg-emerald-400/30",
    text: "text-emerald-50",
    dot: "bg-emerald-300",
    ring: "border-emerald-200/50",
  },
  CONVERTED: {
    bg: "bg-fuchsia-400/25",
    text: "text-fuchsia-50",
    dot: "bg-fuchsia-200",
    ring: "border-fuchsia-200/45",
  },
  PAID: {
    bg: "bg-emerald-400/30",
    text: "text-emerald-50",
    dot: "bg-emerald-300",
    ring: "border-emerald-200/50",
  },
  PARTIAL: {
    bg: "bg-amber-400/25",
    text: "text-amber-50",
    dot: "bg-amber-300",
    ring: "border-amber-200/45",
  },
  OVERDUE: {
    bg: "bg-rose-400/30",
    text: "text-rose-50",
    dot: "bg-rose-300",
    ring: "border-rose-200/45",
  },
  REJECTED: {
    bg: "bg-rose-400/30",
    text: "text-rose-50",
    dot: "bg-rose-300",
    ring: "border-rose-200/45",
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

function fmtSignTimestamp(val: string | null | undefined, locale: string): string {
  if (!val) return "";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return "";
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
  onEditOwnerSignature,
  onRequestClientSign,
}: {
  doc: PreviewDocProps;
  showHints?: boolean;
  onEditOwnerSignature?: () => void;
  onRequestClientSign?: () => void;
}) {
  const [copiedUpi, setCopiedUpi] = useState(false);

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

  // Owner signature (prefer per-document frozen snapshot, fall back to business profile blueprint)
  const ownerSigUrl =
    doc.ownerSignatureDataUrl || doc.business.signatureDataUrl || "";
  const ownerSigName =
    doc.ownerSignatoryName || doc.business.signatoryName || "";
  const ownerSigTitle =
    doc.ownerSignatoryTitle ||
    doc.business.signatoryTitle ||
    "Authorized Signatory";
  const ownerInkColor =
    doc.ownerSignatureInkColor || doc.business.signatureInkColor || "#1d4ed8";
  const ownerSignedAt =
    doc.ownerSignedAt || doc.business.signatureUpdatedAt || null;
  const sealEnabled = Boolean(doc.business.sealEnabled);
  const sealText = doc.business.sealText || businessName;

  // Client acceptance signature
  const hasClientBlock = Boolean(
    doc.clientSignatureDataUrl ||
      doc.clientSignedAt ||
      doc.status === "ACCEPTED" ||
      doc.status === "CONVERTED" ||
      onRequestClientSign
  );

  // Detect UPI handle for quick pay / copy pill
  const upiId = extractUpiId(doc.bankDetails);
  const upiPayAmount =
    totals.totalCents > 0
      ? ((isInvoice && doc.amountPaidCents > 0 ? balanceDue : totals.totalCents) /
          Math.pow(10, currencyMeta.decimals)
        ).toFixed(currencyMeta.decimals === 0 ? 0 : 2)
      : "";
  const upiHref = upiId
    ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
        businessName
      )}${upiPayAmount ? `&am=${encodeURIComponent(upiPayAmount)}` : ""}&cu=INR&tn=${encodeURIComponent(
        `${doc.docNumber}`
      )}`
    : null;

  const watermarkText =
    doc.status === "PAID"
      ? "PAID"
      : doc.status === "ACCEPTED"
        ? "ACCEPTED"
        : doc.status === "CONVERTED"
          ? "INVOICED"
          : null;

  const handleCopyUpi = async () => {
    if (!upiId) return;
    try {
      await navigator.clipboard.writeText(upiId);
      setCopiedUpi(true);
      window.setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      // Ignore clipboard failure silently
    }
  };

  return (
    <div
      className="billing-print-sheet relative overflow-hidden rounded-[22px] border border-slate-200/90 bg-white text-slate-800 shadow-[0_26px_70px_-28px_rgba(46,16,101,0.32),0_6px_18px_-8px_rgba(15,23,42,0.1)] sm:rounded-[28px] sm:border-white"
      style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
    >
      {/* Subtle watermark for accepted / paid / converted docs */}
      {watermarkText && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-6 top-56 z-0 -rotate-12 select-none rounded-2xl border-4 border-emerald-500/10 px-6 py-2 text-[52px] font-black tracking-[0.22em] text-emerald-600/[0.06] sm:text-[68px]"
        >
          {watermarkText}
        </div>
      )}

      {/* 1. Rich Editorial Masthead Banner */}
      <div className="relative overflow-hidden bg-gradient-to-br from-[#17093b] via-[#4c1d95] to-[#a21caf] px-4 py-4 text-white sm:px-7 sm:py-6">
        {/* Decorative blueprint micro-grid */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.08]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.6) 1px, transparent 1px)",
            backgroundSize: "26px 26px",
          }}
        />
        {/* Decorative architectural arcs */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full border border-white/15 bg-white/[0.04]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-6 -top-6 h-36 w-36 rounded-full border border-pink-200/20"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-20 left-1/4 h-44 w-44 rounded-full bg-fuchsia-400/20 blur-2xl"
        />

        <div className="relative flex flex-col justify-between gap-3 sm:flex-row sm:items-start sm:gap-5">
          {/* Left: Emblem + Business Identity */}
          <div className="flex items-start justify-between gap-3 sm:justify-start sm:gap-3.5">
            <div className="flex min-w-0 items-start gap-3 sm:gap-4">
              {doc.business.logoUrl && /^https?:\/\//i.test(doc.business.logoUrl) ? (
                <img
                  src={doc.business.logoUrl}
                  alt={businessName}
                  className="h-11 w-11 shrink-0 rounded-xl border border-white/30 bg-white object-contain p-1 shadow-md sm:h-13 sm:w-13 sm:rounded-2xl"
                />
              ) : (
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/35 bg-white/15 text-sm font-black tracking-tight text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.45),0_10px_24px_-8px_rgba(0,0,0,0.4)] backdrop-blur-xs sm:h-13 sm:w-13 sm:rounded-2xl sm:text-base">
                  {getInitials(businessName)}
                </div>
              )}

              <div className="min-w-0 space-y-0.5 sm:space-y-1">
                <h2 className="truncate text-[17px] font-extrabold tracking-tight text-white sm:text-[21px]">
                  {businessName}
                </h2>
                {doc.business.address && (
                  <p className="max-w-xs whitespace-pre-line text-[10.5px] leading-relaxed text-violet-100/85 sm:text-[11px]">
                    {doc.business.address}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-0.5 text-[10.5px] font-medium text-violet-100/90">
                  {doc.business.email && (
                    <span className="inline-flex min-w-0 items-center gap-1 break-all">
                      <Mail className="h-3 w-3 shrink-0 text-pink-200" />
                      <span className="truncate sm:whitespace-normal">{doc.business.email}</span>
                    </span>
                  )}
                  {doc.business.phone && (
                    <span className="inline-flex items-center gap-1">
                      <Phone className="h-3 w-3 shrink-0 text-pink-200" />
                      {doc.business.phone}
                    </span>
                  )}
                  {doc.business.website && (
                    <span className="inline-flex items-center gap-1">
                      <Globe className="h-3 w-3 shrink-0 text-pink-200" />
                      {doc.business.website}
                    </span>
                  )}
                </div>
                {doc.business.taxId && (
                  <div className="pt-1">
                    <span className="inline-flex items-center gap-1 rounded-md border border-white/25 bg-white/12 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                      <ShieldCheck className="h-3 w-3 text-emerald-300" />
                      GST / Tax ID: {doc.business.taxId}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Mobile compact status pill */}
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider backdrop-blur-xs sm:hidden ${statusMeta.bg} ${statusMeta.text} ${statusMeta.ring}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
              {doc.status}
            </span>
          </div>

          {/* Right: Document Type + Number + Status */}
          <div className="flex items-center justify-between border-t border-white/15 pt-2.5 sm:flex-col sm:items-end sm:gap-1.5 sm:border-t-0 sm:pt-0 sm:text-right">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/15 px-3 py-0.5 text-[9.5px] font-extrabold uppercase tracking-[0.2em] text-pink-100 backdrop-blur-xs sm:py-1 sm:text-[10px]">
              {isInvoice ? "Tax Invoice" : "Quotation"}
            </span>
            <p className="text-[20px] font-black tracking-tight text-white tabular-nums drop-shadow-xs sm:text-[24px]">
              {doc.docNumber}
            </p>
            <div className="hidden items-center gap-1.5 sm:flex">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider backdrop-blur-xs ${statusMeta.bg} ${statusMeta.text} ${statusMeta.ring}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
                {doc.status}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Crisp jewel bottom lip under masthead */}
      <div className="h-1 w-full bg-gradient-to-r from-[#38bdf8] via-[#8b5cf6] to-[#ec4899]" />

      {/* Main Content */}
      <div className="relative z-10 space-y-4 p-4 sm:space-y-5 sm:p-7">
        {/* 2. Executive 4-Tile Meta Strip */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          {[
            {
              label: "Issue Date",
              value: fmtShortDate(doc.issueDate, doc.locale),
              icon: Calendar,
              chipCls: "bg-violet-100 text-violet-700",
            },
            {
              label: isInvoice ? "Due Date" : "Valid Until",
              value: fmtShortDate(doc.dueDate, doc.locale),
              icon: Calendar,
              chipCls: "bg-fuchsia-100 text-fuchsia-700",
            },
            {
              label: "Currency",
              value: `${doc.currency} (${currencyMeta.symbol})`,
              icon: Hash,
              chipCls: "bg-sky-100 text-sky-700",
            },
            {
              label: "Tax Mode",
              value: formatTaxModeLabel(doc.taxMode),
              icon: ShieldCheck,
              chipCls: "bg-emerald-100 text-emerald-700",
            },
          ].map(({ label, value, icon: Icon, chipCls }) => (
            <div
              key={label}
              className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-gradient-to-b from-white to-slate-50/70 px-3 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${chipCls}`}
              >
                <Icon className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-400">
                  {label}
                </p>
                <p className="truncate text-[11px] font-extrabold text-[#1a0d3d]">
                  {value}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* 3. Parties: From & Prepared For / Bill To */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3.5">
          <div className="relative overflow-hidden rounded-2xl border border-slate-200/85 bg-gradient-to-br from-white via-white to-violet-50/40 p-3.5 pl-4.5 shadow-[0_2px_10px_-6px_rgba(76,29,149,0.12)]">
            <span
              aria-hidden="true"
              className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-[#4c1d95] to-[#7c3aed]"
            />
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-md bg-violet-100 text-violet-700">
                <Building2 className="h-3 w-3" />
              </span>
              <p className="text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-violet-700">
                From
              </p>
            </div>
            <p className="mt-2 text-[13.5px] font-extrabold text-[#1a0d3d]">
              {businessName}
            </p>
            <div className="mt-1 space-y-0.5 text-[11px] text-slate-600">
              {doc.business.phone && (
                <div className="font-medium text-slate-700">{doc.business.phone}</div>
              )}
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

          <div className="relative overflow-hidden rounded-2xl border border-slate-200/85 bg-gradient-to-br from-white via-white to-pink-50/45 p-3.5 pl-4.5 shadow-[0_2px_10px_-6px_rgba(190,24,93,0.12)]">
            <span
              aria-hidden="true"
              className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-[#c026d3] to-[#ec4899]"
            />
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-md bg-fuchsia-100 text-fuchsia-700">
                <User className="h-3 w-3" />
              </span>
              <p className="text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-fuchsia-700">
                {isInvoice ? "Bill To" : "Prepared For"}
              </p>
            </div>
            <p className="mt-2 text-[13.5px] font-extrabold text-[#1a0d3d]">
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
              {doc.clientPhone && (
                <div className="font-medium text-slate-700">{doc.clientPhone}</div>
              )}
              {doc.clientEmail && <div className="break-all">{doc.clientEmail}</div>}
              {doc.clientAddress && (
                <div className="whitespace-pre-line text-slate-500">
                  {doc.clientAddress}
                </div>
              )}
              {doc.clientTaxId && (
                <div className="pt-1">
                  <span className="inline-flex items-center gap-1 rounded-md border border-fuchsia-100 bg-fuchsia-50 px-2 py-0.5 text-[10px] font-bold text-fuchsia-900">
                    GST / Tax ID: {doc.clientTaxId}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 4a. Mobile-Native Stacked Line Item Cards (zero horizontal scroll!) */}
        <div className="space-y-2 sm:hidden print:hidden">
          <div className="flex items-center justify-between px-1 text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-[#4c1d95]">
            <span>Line Items ({safeItems.length})</span>
            <span>Amount</span>
          </div>
          {safeItems.map((item, idx) => {
            const lt = totals.lineTotals[idx];
            const isPlaceholder = !item.description?.trim();
            return (
              <div
                key={idx}
                className="rounded-2xl border border-slate-200/85 bg-gradient-to-br from-white to-slate-50/70 p-3 text-[11.5px] shadow-[0_2px_8px_-4px_rgba(15,23,42,0.06)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#4c1d95]/10 text-[9.5px] font-black text-[#4c1d95]">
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
                  <span className="shrink-0 font-black text-[#1a0d3d] tabular-nums">
                    {formatCurrency(lt.totalCents, doc.currency, doc.locale)}
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pl-7 text-[10px] font-semibold text-slate-600">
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

        {/* 4b. Desktop & PDF Print Designer Line Items Table */}
        <div className="hidden overflow-hidden rounded-2xl border border-slate-200/90 shadow-[0_4px_16px_-8px_rgba(30,27,75,0.1)] sm:block print:block">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-left text-[11px]">
              <thead>
                <tr className="bg-gradient-to-r from-[#2e1065] via-[#4c1d95] to-[#6d28d9] text-[9.5px] font-extrabold uppercase tracking-[0.12em] text-violet-100">
                  <th className="w-10 py-3 pl-4 pr-1.5">#</th>
                  <th className="py-3 pr-2">Item &amp; Description</th>
                  <th className="px-1.5 py-3">HSN/SAC</th>
                  <th className="px-1.5 py-3 text-right">Qty</th>
                  <th className="px-1.5 py-3 text-right">Rate</th>
                  {hasAnyDisc && <th className="px-1.5 py-3 text-right">Disc</th>}
                  {showTaxCols && <th className="px-1.5 py-3 text-right">Tax</th>}
                  <th className="py-3 pl-2 pr-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {safeItems.map((item, idx) => {
                  const lt = totals.lineTotals[idx];
                  const isPlaceholder = !item.description?.trim();
                  return (
                    <tr
                      key={idx}
                      className={idx % 2 === 1 ? "bg-violet-50/25" : "bg-white"}
                    >
                      <td className="py-3.5 pl-4 pr-1.5 align-top">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-violet-100/80 text-[9.5px] font-extrabold text-violet-800">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                      </td>
                      <td className="py-3.5 pr-2 align-top">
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
                      <td className="px-1.5 py-3.5 align-top text-slate-500">
                        {item.hsnSac || "—"}
                      </td>
                      <td className="px-1.5 py-3.5 text-right align-top tabular-nums">
                        <span className="font-bold text-slate-800">{item.qty}</span>
                        {item.unit && (
                          <span className="ml-1 text-[10px] text-slate-400">
                            {item.unit}
                          </span>
                        )}
                      </td>
                      <td className="px-1.5 py-3.5 text-right align-top font-medium text-slate-700 tabular-nums">
                        {currencyMeta.symbol}
                        {item.unitPrice.toLocaleString(doc.locale || "en-IN", {
                          minimumFractionDigits: currencyMeta.decimals === 0 ? 0 : 2,
                          maximumFractionDigits: currencyMeta.decimals === 0 ? 0 : 2,
                        })}
                      </td>
                      {hasAnyDisc && (
                        <td className="px-1.5 py-3.5 text-right align-top font-semibold text-emerald-700 tabular-nums">
                          {item.discountPct ? `-${item.discountPct}%` : "—"}
                        </td>
                      )}
                      {showTaxCols && (
                        <td className="px-1.5 py-3.5 text-right align-top">
                          <span className="inline-block rounded-full border border-violet-200/70 bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-800 tabular-nums">
                            {item.taxPct ?? 0}%
                          </span>
                        </td>
                      )}
                      <td className="py-3.5 pl-2 pr-4 text-right align-top font-extrabold text-[#1a0d3d] tabular-nums">
                        {formatCurrency(lt.totalCents, doc.currency, doc.locale)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/75 px-4 py-2 text-[10px] font-semibold text-slate-500">
            <span>
              {safeItems.length} item{safeItems.length === 1 ? "" : "s"}
            </span>
            <span className="tabular-nums">
              Taxable Value:{" "}
              <strong className="text-[#1a0d3d]">
                {formatCurrency(totals.taxableCents, doc.currency, doc.locale)}
              </strong>
            </span>
          </div>
        </div>

        {/* 5. Amount in Words + Payment/UPI Card + Executive Totals */}
        <div className="break-inside-avoid grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="space-y-3 sm:col-span-7">
            <div className="relative overflow-hidden rounded-2xl border border-violet-100 bg-gradient-to-r from-[#f7f3ff] to-[#fdf6fb] px-4 py-3 pl-5">
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-violet-500 to-fuchsia-500"
              />
              <p className="text-[9px] font-extrabold uppercase tracking-[0.14em] text-violet-600">
                Amount in Words
              </p>
              <p className="mt-0.5 text-[11.5px] font-bold italic text-[#1a0d3d]">
                {amountInWords(totals.totalCents, doc.currency)}
              </p>
            </div>

            {doc.bankDetails && (
              <div className="rounded-2xl border border-slate-200/90 bg-gradient-to-br from-slate-50 to-white px-4 py-3 shadow-[0_2px_10px_-6px_rgba(15,23,42,0.08)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.14em] text-slate-600">
                    <span className="flex h-5 w-5 items-center justify-center rounded-md bg-violet-100 text-violet-700">
                      <CreditCard className="h-3 w-3" />
                    </span>
                    Bank / UPI / Payment Details
                  </p>
                  {upiId && (
                    <div className="no-print flex items-center gap-1.5 print:hidden">
                      <button
                        type="button"
                        onClick={() => void handleCopyUpi()}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-violet-200 bg-white px-2.5 py-0.5 text-[10px] font-bold text-violet-700 transition hover:bg-violet-50"
                      >
                        {copiedUpi ? (
                          <Check className="h-2.5 w-2.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-2.5 w-2.5" />
                        )}
                        <span>{copiedUpi ? "Copied" : "Copy UPI"}</span>
                      </button>
                      {upiHref && (
                        <a
                          href={upiHref}
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white transition hover:bg-emerald-700 sm:hidden"
                        >
                          <Smartphone className="h-2.5 w-2.5" />
                          <span>Pay UPI</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
                <p className="mt-1.5 whitespace-pre-line font-mono text-[11px] font-semibold leading-relaxed text-slate-800">
                  {doc.bankDetails}
                </p>
              </div>
            )}

            {doc.notes && (
              <div className="rounded-2xl border border-amber-100/90 bg-amber-50/45 px-4 py-2.5">
                <p className="text-[9px] font-extrabold uppercase tracking-[0.14em] text-amber-700">
                  Notes
                </p>
                <p className="mt-0.5 whitespace-pre-line text-[11px] leading-relaxed text-slate-700">
                  {doc.notes}
                </p>
              </div>
            )}
          </div>

          <div className="sm:col-span-5">
            <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_10px_28px_-14px_rgba(76,29,149,0.22)]">
              <div className="space-y-2 p-4 text-[11.5px]">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-500">Subtotal</span>
                  <span className="font-bold text-slate-800 tabular-nums">
                    {formatCurrency(totals.subtotalCents, doc.currency, doc.locale)}
                  </span>
                </div>

                {totals.discountCents > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                      Discount
                      <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-700">
                        SAVED
                      </span>
                    </span>
                    <span className="font-bold text-emerald-700 tabular-nums">
                      -{formatCurrency(totals.discountCents, doc.currency, doc.locale)}
                    </span>
                  </div>
                )}

                {showTaxCols && totals.discountCents > 0 && (
                  <div className="flex items-center justify-between border-t border-dashed border-slate-200 pt-2">
                    <span className="font-medium text-slate-500">Taxable Value</span>
                    <span className="font-bold text-slate-800 tabular-nums">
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

              <div className="relative overflow-hidden bg-gradient-to-r from-[#1e0b47] via-[#5b21b6] to-[#be185d] px-4 py-3.5 text-white">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-6 -top-8 h-24 w-24 rounded-full bg-white/10"
                />
                <div className="relative flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-pink-100">
                    Grand Total
                  </span>
                  <span className="text-[21px] font-black tracking-tight tabular-nums">
                    {formatCurrency(totals.totalCents, doc.currency, doc.locale)}
                  </span>
                </div>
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

        {/* 6. Terms + Centerpiece Digital Signature & Seal Blueprint Zone */}
        <div className="break-inside-avoid border-t border-dashed border-slate-200 pt-4 text-[10.5px]">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-end">
            {/* Terms */}
            <div className={`space-y-1.5 text-slate-500 ${hasClientBlock ? "sm:col-span-12" : "sm:col-span-6"}`}>
              <p className="text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-slate-400">
                Terms &amp; Conditions
              </p>
              <p className="whitespace-pre-line leading-relaxed">
                {doc.terms ||
                  "Thank you for your business. Please reach out for any clarifications."}
              </p>
            </div>

            {/* Signature Blocks */}
            <div
              className={`grid gap-3 ${
                hasClientBlock
                  ? "grid-cols-1 sm:col-span-12 sm:grid-cols-2"
                  : "grid-cols-1 sm:col-span-6"
              }`}
            >
              {/* Client Acceptance Signature Block */}
              {hasClientBlock && (
                <div
                  className={`relative overflow-hidden rounded-2xl border p-3.5 ${
                    doc.clientSignedAt || doc.status === "ACCEPTED" || doc.status === "CONVERTED"
                      ? "border-emerald-200/90 bg-emerald-50/35"
                      : "border-dashed border-slate-300 bg-slate-50/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9px] font-extrabold uppercase tracking-[0.15em] text-emerald-700">
                      Client Acceptance
                    </span>
                    {(doc.clientSignedAt ||
                      doc.status === "ACCEPTED" ||
                      doc.status === "CONVERTED") && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-extrabold text-emerald-800">
                        <CheckCircle2 className="h-2.5 w-2.5" />
                        Accepted
                      </span>
                    )}
                  </div>

                  {doc.clientSignedAt || doc.status === "ACCEPTED" || doc.status === "CONVERTED" ? (
                    <>
                      <div className="mt-2 flex h-16 items-center justify-center rounded-xl border border-emerald-100 bg-white/85 px-3">
                        {doc.clientSignatureDataUrl ? (
                          <img
                            src={doc.clientSignatureDataUrl}
                            alt={`${doc.clientSignedName || doc.clientName} signature`}
                            className="max-h-14 w-auto object-contain mix-blend-multiply"
                          />
                        ) : (
                          <span className="text-[11px] font-bold italic text-emerald-700">
                            Electronically Accepted
                          </span>
                        )}
                      </div>
                      <div className="mt-2 border-t border-emerald-200/70 pt-1.5">
                        <p className="font-extrabold text-[#1a0d3d]">
                          {doc.clientSignedName || doc.clientName}
                        </p>
                        <p className="text-[9.5px] font-medium text-slate-500">
                          {doc.clientSignedAt
                            ? `Signed ${fmtSignTimestamp(doc.clientSignedAt, doc.locale)}`
                            : "Accepted online"}
                        </p>
                      </div>
                    </>
                  ) : (
                    <div className="mt-2 flex h-[92px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-emerald-200 bg-white/70 text-center">
                      <span className="text-[10.5px] font-semibold text-slate-500">
                        Ready for your confirmation
                      </span>
                      {onRequestClientSign && (
                        <button
                          type="button"
                          onClick={onRequestClientSign}
                          className="no-print inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 text-[10.5px] font-bold text-white shadow-xs transition hover:bg-emerald-700 print:hidden"
                        >
                          <PenTool className="h-3 w-3" />
                          <span>Sign &amp; Accept</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Owner / Authorized Signatory Blueprint Block */}
              <div
                onClick={onEditOwnerSignature ? onEditOwnerSignature : undefined}
                role={onEditOwnerSignature ? "button" : undefined}
                tabIndex={onEditOwnerSignature ? 0 : undefined}
                onKeyDown={
                  onEditOwnerSignature
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onEditOwnerSignature();
                        }
                      }
                    : undefined
                }
                className={`group relative overflow-hidden rounded-2xl border p-3.5 transition ${
                  ownerSigUrl
                    ? "border-blue-200/95 bg-[#f7faff] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.85)]"
                    : "border-dashed border-slate-300 bg-slate-50/70"
                } ${
                  onEditOwnerSignature
                    ? "cursor-pointer hover:border-blue-400 hover:shadow-md"
                    : ""
                } ${!hasClientBlock ? "sm:ml-auto sm:w-full sm:max-w-[300px]" : ""}`}
                style={
                  ownerSigUrl
                    ? {
                        backgroundImage:
                          "radial-gradient(circle, rgba(29,78,216,0.12) 1px, transparent 1px)",
                        backgroundSize: "12px 12px",
                      }
                    : undefined
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[9px] font-extrabold uppercase tracking-[0.15em] text-[#1e3a8a]">
                    <ShieldCheck className="h-3 w-3 text-[#1d4ed8]" />
                    {ownerSigUrl ? "Signed Blueprint" : "Sign / Seal"}
                  </span>
                  {onEditOwnerSignature && (
                    <span className="no-print inline-flex items-center gap-1 rounded-full border border-blue-200 bg-white px-2 py-0.5 text-[9.5px] font-bold text-[#1d4ed8] shadow-xs transition group-hover:bg-[#1d4ed8] group-hover:text-white print:hidden">
                      <PenTool className="h-2.5 w-2.5" />
                      {ownerSigUrl ? "Change" : "Sign"}
                    </span>
                  )}
                </div>

                {/* Signature Canvas Display */}
                <div className="relative mt-2 flex h-16 items-center justify-center rounded-xl border border-blue-100/80 bg-white/80 px-3">
                  {sealEnabled && ownerSigUrl && (
                    <BusinessSeal
                      label={sealText}
                      color={ownerInkColor}
                      size={74}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 -rotate-8 opacity-65 mix-blend-multiply"
                    />
                  )}

                  {ownerSigUrl ? (
                    <img
                      src={ownerSigUrl}
                      alt={`${ownerSigName || businessName} digital signature`}
                      className="relative z-10 max-h-14 max-w-[82%] object-contain mix-blend-multiply"
                    />
                  ) : onEditOwnerSignature ? (
                    <div className="flex flex-col items-center justify-center gap-1 text-center text-blue-600">
                      <PenTool className="h-4 w-4" />
                      <span className="text-[10px] font-bold">
                        Click to add digital signature
                      </span>
                    </div>
                  ) : (
                    <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-slate-300">
                      Sign / Seal
                    </span>
                  )}
                </div>

                {/* Signatory Footer */}
                <div className="mt-2 flex items-end justify-between gap-2 border-t border-blue-200/70 pt-1.5">
                  <div className="min-w-0">
                    <p className="truncate font-extrabold text-[#1a0d3d]">
                      {ownerSigName || ownerSigTitle}
                    </p>
                    <p className="truncate text-[9.5px] font-semibold text-slate-500">
                      {ownerSigName ? `${ownerSigTitle} · ${businessName}` : businessName}
                    </p>
                  </div>
                  {ownerSigUrl && (
                    <span className="shrink-0 rounded-md bg-blue-100/90 px-1.5 py-0.5 text-[8.5px] font-extrabold uppercase tracking-wider text-[#1e3a8a]">
                      {ownerSignedAt ? fmtSignTimestamp(ownerSignedAt, doc.locale) : "Verified"}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 7. Executive Footer Band */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[9.5px] font-medium text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-500">
              Thank you for your business!
            </span>
            {doc.blueprintRef && (
              <span className="inline-flex items-center gap-1 rounded-full border border-blue-100 bg-blue-50 px-2 py-0.5 font-mono text-[9px] font-bold text-[#1e3a8a]">
                <ShieldCheck className="h-2.5 w-2.5 text-[#1d4ed8]" />
                {doc.blueprintRef}
              </span>
            )}
          </div>
          <span>
            Computer-generated {isInvoice ? "invoice" : "quotation"} · Cielora AI
          </span>
        </div>
      </div>
    </div>
  );
}
