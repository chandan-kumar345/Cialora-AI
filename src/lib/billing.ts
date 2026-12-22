import { z } from "zod";
import { formatCurrency, getCurrencyMeta, toMinorUnits } from "@/lib/format";

export const DOC_TYPES = ["QUOTATION", "INVOICE"] as const;
export type BillingDocType = (typeof DOC_TYPES)[number];

export const TAX_MODES = ["GST_SPLIT", "IGST", "SINGLE", "NONE"] as const;
export type BillingTaxMode = (typeof TAX_MODES)[number];

export const DISCOUNT_TYPES = ["PERCENT", "FIXED"] as const;
export type BillingDiscountType = (typeof DISCOUNT_TYPES)[number];

export const DOC_STATUSES = [
  "DRAFT",
  "SENT",
  "ACCEPTED",
  "REJECTED",
  "CONVERTED",
  "PARTIAL",
  "PAID",
  "OVERDUE",
] as const;
export type BillingDocStatus = (typeof DOC_STATUSES)[number];

export const billingLineItemSchema = z.object({
  description: z.string().trim().min(1, "Item description is required.").max(240),
  hsnSac: z.string().trim().max(32).optional().default(""),
  qty: z.number().finite().positive("Qty must be > 0.").max(1_000_000),
  unit: z.string().trim().max(24).optional().default("pcs"),
  unitPrice: z.number().finite().min(0, "Price cannot be negative.").max(1_000_000_000),
  discountPct: z.number().finite().min(0).max(100).optional().default(0),
  taxPct: z.number().finite().min(0).max(100).optional().default(0),
});

export type BillingLineItem = z.infer<typeof billingLineItemSchema>;

const DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export const signatureDataUrlSchema = z
  .string()
  .trim()
  .max(350_000, "Signature image is too large (max ~250KB).")
  .refine((v) => v === "" || DATA_IMAGE_RE.test(v), {
    message: "Signature must be a valid PNG, JPEG, or WebP image.",
  })
  .optional()
  .nullable();

export const signatureInkColorSchema = z
  .string()
  .trim()
  .refine((v) => v === "" || HEX_COLOR_RE.test(v), {
    message: "Invalid ink color.",
  })
  .optional()
  .nullable()
  .default("#1d4ed8");

export const businessProfileSchema = z.object({
  businessName: z.string().trim().min(1, "Business name is required.").max(140),
  email: z.string().trim().max(200).optional().nullable().default(""),
  phone: z.string().trim().max(40).optional().nullable().default(""),
  address: z.string().trim().max(500).optional().nullable().default(""),
  taxId: z.string().trim().max(64).optional().nullable().default(""),
  website: z.string().trim().max(200).optional().nullable().default(""),
  bankDetails: z.string().trim().max(800).optional().nullable().default(""),
  defaultTerms: z.string().trim().max(1500).optional().nullable().default(""),
  defaultTaxMode: z.enum(TAX_MODES).optional().default("GST_SPLIT"),
  defaultTaxPercent: z.number().finite().min(0).max(100).optional().default(18),
  logoUrl: z.string().trim().max(500).optional().nullable().default(""),
  signatureDataUrl: signatureDataUrlSchema.default(""),
  signatoryName: z.string().trim().max(120).optional().nullable().default(""),
  signatoryTitle: z.string().trim().max(120).optional().nullable().default(""),
  signatureInkColor: signatureInkColorSchema,
  signatureUpdatedAt: z.string().optional().nullable(),
  sealEnabled: z.boolean().optional().default(false),
  sealText: z.string().trim().max(80).optional().nullable().default(""),
});

export type BusinessProfileData = z.infer<typeof businessProfileSchema>;

export const ownerSignDocSchema = z.object({
  signatureDataUrl: signatureDataUrlSchema,
  signatoryName: z.string().trim().max(120).optional().nullable(),
  signatoryTitle: z.string().trim().max(120).optional().nullable(),
  signatureInkColor: signatureInkColorSchema,
  sealEnabled: z.boolean().optional(),
  sealText: z.string().trim().max(80).optional().nullable(),
  saveAsDefault: z.boolean().optional().default(true),
});

export const publicAcceptSchema = z.object({
  signerName: z.string().trim().max(120).optional().nullable(),
  signatureDataUrl: signatureDataUrlSchema,
});

export const billingDocCreateSchema = z.object({
  leadId: z.string().trim().max(64).optional().nullable(),
  docType: z.enum(DOC_TYPES).default("QUOTATION"),
  docNumber: z.string().trim().max(48).optional(),
  status: z.enum(DOC_STATUSES).optional(),
  currency: z.string().trim().min(3).max(5).default("INR"),
  issueDate: z.string().optional(),
  dueDate: z.string().optional().nullable(),
  clientName: z.string().trim().min(1, "Client name is required.").max(140),
  clientPhone: z.string().trim().max(40).optional().nullable(),
  clientEmail: z.string().trim().max(200).optional().nullable(),
  clientCompany: z.string().trim().max(140).optional().nullable(),
  clientAddress: z.string().trim().max(500).optional().nullable(),
  clientTaxId: z.string().trim().max(64).optional().nullable(),
  items: z.array(billingLineItemSchema).min(1, "Add at least one line item.").max(100),
  taxMode: z.enum(TAX_MODES).default("GST_SPLIT"),
  discountType: z.enum(DISCOUNT_TYPES).default("PERCENT"),
  discountValue: z.number().finite().min(0).max(1_000_000_000).default(0),
  shippingFee: z.number().finite().min(0).max(1_000_000_000).default(0),
  amountPaid: z.number().finite().min(0).max(1_000_000_000).optional().default(0),
  notes: z.string().trim().max(2000).optional().nullable(),
  terms: z.string().trim().max(2000).optional().nullable(),
  bankDetails: z.string().trim().max(1000).optional().nullable(),
  ownerSignatureDataUrl: signatureDataUrlSchema,
  ownerSignatoryName: z.string().trim().max(120).optional().nullable(),
  ownerSignatoryTitle: z.string().trim().max(120).optional().nullable(),
  ownerSignatureInkColor: signatureInkColorSchema,
  ownerSignedAt: z.string().optional().nullable(),
  businessProfile: businessProfileSchema.optional(),
});

export const billingDocUpdateSchema = billingDocCreateSchema.partial();

export interface BillingTotals {
  subtotalCents: number;
  lineDiscountCents: number;
  docDiscountCents: number;
  discountCents: number;
  taxableCents: number;
  taxCents: number;
  cgstCents: number;
  sgstCents: number;
  shippingFeeCents: number;
  totalCents: number;
  lineTotals: Array<{
    grossCents: number;
    discountCents: number;
    netCents: number;
    taxCents: number;
    totalCents: number;
  }>;
}

export function calculateBillingTotals(input: {
  items: BillingLineItem[];
  taxMode: BillingTaxMode;
  discountType: BillingDiscountType;
  discountValue: number;
  shippingFee: number;
  currency: string;
}): BillingTotals {
  const { currency, taxMode, discountType, discountValue, shippingFee } = input;
  const factor = Math.pow(10, getCurrencyMeta(currency).decimals);

  let subtotalCents = 0;
  let lineDiscountCents = 0;
  const preTaxNets: number[] = [];

  const lineGrosses = input.items.map((item) => {
    const gross = Math.round(item.qty * item.unitPrice * factor);
    const lDisc = Math.round(gross * (Math.min(100, Math.max(0, item.discountPct ?? 0)) / 100));
    const net = Math.max(0, gross - lDisc);
    subtotalCents += gross;
    lineDiscountCents += lDisc;
    preTaxNets.push(net);
    return { gross, lDisc, net, taxPct: taxMode === "NONE" ? 0 : Math.min(100, Math.max(0, item.taxPct ?? 0)) };
  });

  const netBeforeDocDisc = Math.max(0, subtotalCents - lineDiscountCents);
  const rawDocDisc =
    discountType === "PERCENT"
      ? Math.round(netBeforeDocDisc * (Math.min(100, Math.max(0, discountValue)) / 100))
      : toMinorUnits(Math.max(0, discountValue), currency);
  const docDiscountCents = Math.min(netBeforeDocDisc, rawDocDisc);

  let taxCents = 0;
  const lineTotals = lineGrosses.map((lg) => {
    const shareOfDisc =
      netBeforeDocDisc > 0 ? Math.round((lg.net / netBeforeDocDisc) * docDiscountCents) : 0;
    const taxableLine = Math.max(0, lg.net - shareOfDisc);
    const lineTax = Math.round(taxableLine * (lg.taxPct / 100));
    taxCents += lineTax;
    return {
      grossCents: lg.gross,
      discountCents: lg.lDisc + shareOfDisc,
      netCents: taxableLine,
      taxCents: lineTax,
      totalCents: taxableLine + lineTax,
    };
  });

  const taxableCents = Math.max(0, netBeforeDocDisc - docDiscountCents);
  const shippingFeeCents = Math.max(0, toMinorUnits(shippingFee || 0, currency));
  const totalCents = taxableCents + taxCents + shippingFeeCents;
  const cgstCents = taxMode === "GST_SPLIT" ? Math.floor(taxCents / 2) : 0;
  const sgstCents = taxMode === "GST_SPLIT" ? taxCents - cgstCents : 0;

  return {
    subtotalCents,
    lineDiscountCents,
    docDiscountCents,
    discountCents: lineDiscountCents + docDiscountCents,
    taxableCents,
    taxCents,
    cgstCents,
    sgstCents,
    shippingFeeCents,
    totalCents,
    lineTotals,
  };
}

export function buildDocNumber(docType: BillingDocType, sequence: number, date = new Date()): string {
  const prefix = docType === "INVOICE" ? "INV" : "QT";
  const year = date.getUTCFullYear();
  return `${prefix}-${year}-${String(Math.max(1, sequence)).padStart(4, "0")}`;
}

export function parseItemsJson(raw: string | null | undefined): BillingLineItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BillingLineItem[]) : [];
  } catch {
    return [];
  }
}

export function parseBusinessSnapshot(raw: string | null | undefined): BusinessProfileData {
  const fallback: BusinessProfileData = {
    businessName: "Cielora AI Workspace",
    email: "",
    phone: "",
    address: "",
    taxId: "",
    website: "",
    bankDetails: "",
    defaultTerms: "",
    defaultTaxMode: "GST_SPLIT",
    defaultTaxPercent: 18,
    logoUrl: "",
    signatureDataUrl: "",
    signatoryName: "",
    signatoryTitle: "",
    signatureInkColor: "#1d4ed8",
    signatureUpdatedAt: null,
    sealEnabled: false,
    sealText: "",
  };
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<BusinessProfileData>;
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}

export function generateBlueprintRef(docNumber: string): string {
  const cleanDoc =
    String(docNumber || "DOC")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 12) || "DOC";
  const rand = Math.random().toString(16).slice(2, 6).toUpperCase().padEnd(4, "0");
  return `BP-${cleanDoc}-${rand}`;
}

export function extractUpiId(bankDetails?: string | null): string | null {
  if (!bankDetails) return null;
  const match = bankDetails.match(
    /\b([a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9]{1,32})\b/
  );
  if (!match) return null;
  const candidate = match[1];
  // Avoid matching ordinary email addresses like foo@gmail.com
  const lower = candidate.toLowerCase();
  if (
    /\.(com|in|org|net|co|io|ai|biz|info)$/.test(lower) ||
    lower.endsWith("@gmail") ||
    lower.endsWith("@yahoo") ||
    lower.endsWith("@outlook") ||
    lower.endsWith("@hotmail")
  ) {
    return null;
  }
  return candidate;
}

export function buildWhatsAppDocumentMessage(input: {
  docType: string;
  docNumber: string;
  businessName: string;
  clientName: string;
  currency: string;
  locale: string;
  items: BillingLineItem[];
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  shippingFeeCents: number;
  totalCents: number;
  amountPaidCents: number;
  dueDate: Date | string | null;
  shareUrl: string;
  bankDetails?: string | null;
}): string {
  const label = input.docType === "INVOICE" ? "TAX INVOICE" : "QUOTATION";
  const lines: string[] = [];
  lines.push(`*${label} — ${input.docNumber}*`);
  lines.push(`From: ${input.businessName}`);
  lines.push(`To: ${input.clientName}`);
  lines.push("");
  lines.push("*Items:*");
  const shown = input.items.slice(0, 8);
  for (const item of shown) {
    const rowTotal = Math.round(
      item.qty *
        item.unitPrice *
        (1 - Math.min(100, Math.max(0, item.discountPct ?? 0)) / 100) *
        Math.pow(10, getCurrencyMeta(input.currency).decimals)
    );
    lines.push(
      `• ${item.description} (${item.qty} ${item.unit || "pcs"}) — ${formatCurrency(
        rowTotal,
        input.currency,
        input.locale
      )}`
    );
  }
  if (input.items.length > 8) {
    lines.push(`• + ${input.items.length - 8} more item(s)`);
  }
  lines.push("");
  if (input.discountCents > 0) {
    lines.push(
      `Discount: -${formatCurrency(input.discountCents, input.currency, input.locale)}`
    );
  }
  if (input.taxCents > 0) {
    lines.push(`Tax: ${formatCurrency(input.taxCents, input.currency, input.locale)}`);
  }
  if (input.shippingFeeCents > 0) {
    lines.push(
      `Shipping/Fees: ${formatCurrency(input.shippingFeeCents, input.currency, input.locale)}`
    );
  }
  lines.push(
    `*Total: ${formatCurrency(input.totalCents, input.currency, input.locale)}*`
  );
  if (input.docType === "INVOICE" && input.amountPaidCents > 0) {
    const due = Math.max(0, input.totalCents - input.amountPaidCents);
    lines.push(
      `Balance Due: ${formatCurrency(due, input.currency, input.locale)}`
    );
  }
  if (input.dueDate) {
    const d = new Date(input.dueDate);
    if (!Number.isNaN(d.getTime())) {
      const dateStr = d.toLocaleDateString(input.locale || "en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
      lines.push(
        `${input.docType === "INVOICE" ? "Due Date" : "Valid Until"}: ${dateStr}`
      );
    }
  }
  if (input.docType === "INVOICE" && input.bankDetails?.trim()) {
    lines.push("");
    lines.push(`Payment Details: ${input.bankDetails.trim().slice(0, 220)}`);
  }
  lines.push("");
  lines.push(`View, Print PDF${input.docType === "QUOTATION" ? " & Accept" : ""}:`);
  lines.push(input.shareUrl);
  return lines.join("\n");
}
