"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  MessageCircle,
  Pencil,
  PenTool,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { BusinessSeal } from "@/components/billing/BusinessSeal";
import { DocumentPreview } from "@/components/billing/DocumentPreview";
import {
  SignaturePadModal,
  type SignaturePayload,
} from "@/components/billing/SignaturePadModal";
import { useWorkspace } from "@/components/WorkspaceProvider";
import {
  calculateBillingTotals,
  parseBusinessSnapshot,
  parseItemsJson,
  type BillingDiscountType,
  type BillingDocType,
  type BillingLineItem,
  type BillingTaxMode,
  type BusinessProfileData,
} from "@/lib/billing";
import { formatCurrency, formatDate, GLOBAL_CURRENCIES } from "@/lib/format";

interface BillingDocRecord {
  id: string;
  leadId: string | null;
  docType: string;
  docNumber: string;
  shareToken: string;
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
  businessSnapshotJson: string;
  itemsJson: string;
  taxMode: string;
  discountType: string;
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
  sentViaWhatsAppAt: string | null;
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
  createdAt: string;
}

interface LeadBrief {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  company: string | null;
}

interface BillingSummary {
  quotations: number;
  quotesValueCents: number;
  acceptedQuotes: number;
  invoices: number;
  invoicedCents: number;
  paidCents: number;
  outstandingCents: number;
}

const STATUS_BADGE: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-700 border-slate-200",
  SENT: "bg-sky-100 text-sky-800 border-sky-200",
  ACCEPTED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  CONVERTED: "bg-violet-100 text-violet-800 border-violet-200",
  REJECTED: "bg-rose-100 text-rose-800 border-rose-200",
  PARTIAL: "bg-amber-100 text-amber-800 border-amber-200",
  PAID: "bg-emerald-100 text-emerald-800 border-emerald-200",
  OVERDUE: "bg-rose-100 text-rose-800 border-rose-200",
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

function QuotesStudioInner() {
  const { user } = useWorkspace();
  const searchParams = useSearchParams();
  const initialLeadId = searchParams.get("leadId") || "";

  const [tab, setTab] = useState<"ALL" | "QUOTATION" | "INVOICE" | "CREATE" | "PROFILE">(
    initialLeadId ? "CREATE" : "ALL"
  );
  const [docs, setDocs] = useState<BillingDocRecord[]>([]);
  const [summary, setSummary] = useState<BillingSummary>({
    quotations: 0,
    quotesValueCents: 0,
    acceptedQuotes: 0,
    invoices: 0,
    invoicedCents: 0,
    paidCents: 0,
    outstandingCents: 0,
  });
  const [leads, setLeads] = useState<LeadBrief[]>([]);
  const [profile, setProfile] = useState<BusinessProfileData>({
    businessName: user.workspaceName || user.fullName,
    email: user.email,
    phone: "",
    address: "",
    taxId: "",
    website: "",
    bankDetails: "",
    defaultTerms:
      "1. Prices valid for 15 days from quotation date.\n2. 50% advance to start; balance upon completion.",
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
  });

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingSig, setSavingSig] = useState(false);
  const [sigModalOpen, setSigModalOpen] = useState(false);
  const [sigTargetDoc, setSigTargetDoc] = useState<BillingDocRecord | null>(null);
  const [blueprintModalDoc, setBlueprintModalDoc] = useState<BillingDocRecord | null>(
    null
  );
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(
    null
  );

  // Composer state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [docType, setDocType] = useState<BillingDocType>("QUOTATION");
  const [docNumber, setDocNumber] = useState("");
  const [currency, setCurrency] = useState(user.currency || "INR");
  const [issueDate, setIssueDate] = useState(todayIso);
  const [dueDate, setDueDate] = useState(() => addDaysIso(15));
  const [leadId, setLeadId] = useState<string>("");
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientCompany, setClientCompany] = useState("");
  const [clientAddress, setClientAddress] = useState("");
  const [clientTaxId, setClientTaxId] = useState("");
  const [taxMode, setTaxMode] = useState<BillingTaxMode>(
    user.country === "IN" ? "GST_SPLIT" : "SINGLE"
  );
  const [discountType, setDiscountType] = useState<BillingDiscountType>("PERCENT");
  const [discountValue, setDiscountValue] = useState(0);
  const [shippingFee, setShippingFee] = useState(0);
  const [amountPaid, setAmountPaid] = useState(0);
  const [notes, setNotes] = useState("");
  const [terms, setTerms] = useState("");
  const [bankDetails, setBankDetails] = useState("");
  const [items, setItems] = useState<BillingLineItem[]>([
    {
      description: "",
      hsnSac: "",
      qty: 1,
      unit: "project",
      unitPrice: 0,
      discountPct: 0,
      taxPct: user.country === "IN" ? 18 : 0,
    },
  ]);
  const [appliedLeadParam, setAppliedLeadParam] = useState(false);

  const showToast = (tone: "ok" | "err", text: string) => {
    setNotice({ tone, text });
    window.setTimeout(() => {
      setNotice((p) => (p?.text === text ? null : p));
    }, 5500);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [docsRes, leadsRes, profRes] = await Promise.all([
        fetch("/api/billing", { cache: "no-store" }),
        fetch("/api/leads", { cache: "no-store" }),
        fetch("/api/billing/profile", { cache: "no-store" }),
      ]);
      if (docsRes.ok) {
        const d = await docsRes.json();
        setDocs(d.documents ?? []);
        if (d.summary) setSummary(d.summary);
      }
      if (leadsRes.ok) {
        const l = await leadsRes.json();
        setLeads(l.leads ?? []);
      }
      if (profRes.ok) {
        const p = await profRes.json();
        if (p.profile) {
          setProfile((prev) => ({
            ...prev,
            ...p.profile,
            email: p.profile.email ?? "",
            phone: p.profile.phone ?? "",
            address: p.profile.address ?? "",
            taxId: p.profile.taxId ?? "",
            website: p.profile.website ?? "",
            bankDetails: p.profile.bankDetails ?? "",
            defaultTerms: p.profile.defaultTerms ?? "",
            logoUrl: p.profile.logoUrl ?? "",
            signatureDataUrl: p.profile.signatureDataUrl ?? "",
            signatoryName: p.profile.signatoryName ?? "",
            signatoryTitle: p.profile.signatoryTitle ?? "Authorized Signatory",
            signatureInkColor: p.profile.signatureInkColor ?? "#1d4ed8",
            signatureUpdatedAt: p.profile.signatureUpdatedAt ?? null,
            sealEnabled: Boolean(p.profile.sealEnabled),
            sealText: p.profile.sealText ?? "",
          }));
          if (!editingId) {
            setTerms((t) => t || p.profile.defaultTerms || "");
            setBankDetails((b) => b || p.profile.bankDetails || "");
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, [editingId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const applyLead = useCallback((l: LeadBrief) => {
    setLeadId(l.id);
    setClientName(l.fullName || "");
    setClientPhone(l.phone || "");
    setClientEmail(l.email || "");
    setClientCompany(l.company || "");
  }, []);

  useEffect(() => {
    if (appliedLeadParam || !initialLeadId || leads.length === 0) return;
    const found = leads.find((l) => l.id === initialLeadId);
    if (found) {
      applyLead(found);
      setTab("CREATE");
      setAppliedLeadParam(true);
    }
  }, [appliedLeadParam, initialLeadId, leads, applyLead]);

  const resetComposer = (nextType: BillingDocType = "QUOTATION") => {
    setEditingId(null);
    setDocType(nextType);
    setDocNumber("");
    setCurrency(user.currency || "INR");
    setIssueDate(todayIso());
    setDueDate(addDaysIso(15));
    setLeadId("");
    setClientName("");
    setClientPhone("");
    setClientEmail("");
    setClientCompany("");
    setClientAddress("");
    setClientTaxId("");
    setTaxMode(profile.defaultTaxMode || "GST_SPLIT");
    setDiscountType("PERCENT");
    setDiscountValue(0);
    setShippingFee(0);
    setAmountPaid(0);
    setNotes("");
    setTerms(profile.defaultTerms || "");
    setBankDetails(profile.bankDetails || "");
    setItems([
      {
        description: "",
        hsnSac: "",
        qty: 1,
        unit: "project",
        unitPrice: 0,
        discountPct: 0,
        taxPct: profile.defaultTaxPercent ?? 18,
      },
    ]);
  };

  const hydrateForEdit = (d: BillingDocRecord) => {
    setEditingId(d.id);
    setDocType(d.docType === "INVOICE" ? "INVOICE" : "QUOTATION");
    setDocNumber(d.docNumber);
    setCurrency(d.currency || user.currency || "INR");
    setIssueDate(new Date(d.issueDate).toISOString().slice(0, 10));
    setDueDate(d.dueDate ? new Date(d.dueDate).toISOString().slice(0, 10) : "");
    setLeadId(d.leadId || "");
    setClientName(d.clientName);
    setClientPhone(d.clientPhone || "");
    setClientEmail(d.clientEmail || "");
    setClientCompany(d.clientCompany || "");
    setClientAddress(d.clientAddress || "");
    setClientTaxId(d.clientTaxId || "");
    setTaxMode((d.taxMode as BillingTaxMode) || "GST_SPLIT");
    setDiscountType((d.discountType as BillingDiscountType) || "PERCENT");
    setDiscountValue(d.discountValue || 0);
    setShippingFee((d.shippingFeeCents || 0) / 100);
    setAmountPaid((d.amountPaidCents || 0) / 100);
    setNotes(d.notes || "");
    setTerms(d.terms || "");
    setBankDetails(d.bankDetails || "");
    const parsed = parseItemsJson(d.itemsJson);
    setItems(
      parsed.length > 0
        ? parsed
        : [{ description: "", hsnSac: "", qty: 1, unit: "pcs", unitPrice: 0, discountPct: 0, taxPct: 18 }]
    );
    setTab("CREATE");
  };

  const totals = useMemo(
    () =>
      calculateBillingTotals({
        items,
        taxMode,
        discountType,
        discountValue,
        shippingFee,
        currency,
      }),
    [items, taxMode, discountType, discountValue, shippingFee, currency]
  );

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return docs.filter((d) => {
      if (tab === "QUOTATION" && d.docType !== "QUOTATION") return false;
      if (tab === "INVOICE" && d.docType !== "INVOICE") return false;
      if (!q) return true;
      return (
        d.docNumber.toLowerCase().includes(q) ||
        d.clientName.toLowerCase().includes(q) ||
        (d.clientPhone ?? "").toLowerCase().includes(q) ||
        (d.clientCompany ?? "").toLowerCase().includes(q)
      );
    });
  }, [docs, tab, search]);

  const handleSaveDoc = async (sendOnWhatsApp: boolean) => {
    if (!clientName.trim()) {
      showToast("err", "Please pick a lead or enter the client name.");
      return;
    }
    const cleanItems = items.filter((it) => it.description.trim().length > 0);
    if (cleanItems.length === 0) {
      showToast("err", "Add at least one line item with a description.");
      return;
    }
    if (sendOnWhatsApp && !clientPhone.trim()) {
      showToast("err", "Add a client phone number to send on WhatsApp.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        leadId: leadId || null,
        docType,
        ...(docNumber.trim() ? { docNumber: docNumber.trim() } : {}),
        currency,
        issueDate,
        dueDate: dueDate || null,
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim() || null,
        clientEmail: clientEmail.trim() || null,
        clientCompany: clientCompany.trim() || null,
        clientAddress: clientAddress.trim() || null,
        clientTaxId: clientTaxId.trim() || null,
        items: cleanItems.map((it) => ({
          ...it,
          description: it.description.trim(),
          qty: Number(it.qty) || 1,
          unitPrice: Number(it.unitPrice) || 0,
          discountPct: Number(it.discountPct) || 0,
          taxPct: Number(it.taxPct) || 0,
        })),
        taxMode,
        discountType,
        discountValue: Number(discountValue) || 0,
        shippingFee: Number(shippingFee) || 0,
        amountPaid: Number(amountPaid) || 0,
        notes: notes.trim() || null,
        terms: terms.trim() || null,
        bankDetails: bankDetails.trim() || null,
        ownerSignatureDataUrl: profile.signatureDataUrl || null,
        ownerSignatoryName: profile.signatoryName || null,
        ownerSignatoryTitle: profile.signatoryTitle || "Authorized Signatory",
        ownerSignatureInkColor: profile.signatureInkColor || "#1d4ed8",
        ownerSignedAt: profile.signatureUpdatedAt || null,
        businessProfile: profile,
      };

      const res = await fetch(editingId ? `/api/billing/${editingId}` : "/api/billing", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.document) {
        showToast("err", data.error ?? "Failed to save document.");
        return;
      }

      const savedDoc: BillingDocRecord = data.document;
      if (sendOnWhatsApp) {
        await handleSendWhatsApp(savedDoc.id);
      } else {
        showToast(
          "ok",
          `${savedDoc.docNumber} saved (${savedDoc.docType === "INVOICE" ? "Invoice" : "Quotation"}).`
        );
      }

      resetComposer(docType);
      setTab(savedDoc.docType === "INVOICE" ? "INVOICE" : "QUOTATION");
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleSendWhatsApp = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/billing/${id}/send-whatsapp`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast("err", data.error ?? "Failed to send on WhatsApp.");
        return;
      }
      if (data.sentViaDaemon) {
        showToast("ok", data.message || "Sent via connected WhatsApp!");
      } else {
        showToast("ok", data.message || "Opening WhatsApp share link...");
        if (data.waUrl) {
          window.open(data.waUrl, "_blank", "noopener,noreferrer");
        }
      }
      await loadAll();
    } finally {
      setBusyId(null);
    }
  };

  const handleConvert = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/billing/${id}/convert`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast("err", data.error ?? "Could not convert quotation.");
        return;
      }
      showToast(
        "ok",
        `Converted to Tax Invoice ${data.invoice?.docNumber ?? ""}!`
      );
      setTab("INVOICE");
      await loadAll();
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusChange = async (id: string, nextStatus: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/billing/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        showToast(
          "ok",
          nextStatus === "PAID"
            ? "Marked PAID (linked lead moved to Won)."
            : `Updated status to ${nextStatus}.`
        );
        await loadAll();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (d: BillingDocRecord) => {
    if (!window.confirm(`Delete ${d.docNumber}?`)) return;
    setBusyId(d.id);
    try {
      const res = await fetch(`/api/billing/${d.id}`, { method: "DELETE" });
      if (res.ok) {
        showToast("ok", `Deleted ${d.docNumber}.`);
        await loadAll();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyShareLink = async (token: string) => {
    const url = `${window.location.origin}/q/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast("ok", "Share link copied!");
    } catch {
      showToast("err", "Could not copy link.");
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch("/api/billing/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast("err", data.error ?? "Failed to save business profile.");
        return;
      }
      showToast("ok", "Business billing profile saved!");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveSignatureBlueprint = async (payload: SignaturePayload) => {
    setSavingSig(true);
    try {
      const targetDoc = sigTargetDoc;
      if (targetDoc) {
        const res = await fetch(`/api/billing/${targetDoc.id}/sign`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            signatureDataUrl: payload.signatureDataUrl,
            signatoryName: payload.signatoryName,
            signatoryTitle: payload.signatoryTitle,
            signatureInkColor: payload.inkColor,
            sealEnabled: payload.sealEnabled,
            sealText: payload.sealText,
            saveAsDefault: payload.saveAsDefault,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast("err", data.error ?? "Could not save signature blueprint.");
          return;
        }
        if (payload.saveAsDefault) {
          setProfile((p) => ({
            ...p,
            signatureDataUrl: payload.signatureDataUrl,
            signatoryName: payload.signatoryName,
            signatoryTitle: payload.signatoryTitle,
            signatureInkColor: payload.inkColor,
            signatureUpdatedAt: new Date().toISOString(),
            sealEnabled: payload.sealEnabled,
            sealText: payload.sealText,
          }));
        }
        showToast(
          "ok",
          `Signed ${targetDoc.docNumber}! Blueprint ${data.blueprintRef || ""} saved from owner side.`
        );
        setSigModalOpen(false);
        setSigTargetDoc(null);
        await loadAll();
        return;
      }

      // Builder / Profile mode — update profile blueprint immediately!
      const nextProfile: BusinessProfileData = {
        ...profile,
        signatureDataUrl: payload.signatureDataUrl,
        signatoryName: payload.signatoryName,
        signatoryTitle: payload.signatoryTitle,
        signatureInkColor: payload.inkColor,
        signatureUpdatedAt: new Date().toISOString(),
        sealEnabled: payload.sealEnabled,
        sealText: payload.sealText,
      };
      setProfile(nextProfile);

      if (payload.saveAsDefault) {
        const res = await fetch("/api/billing/profile", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(nextProfile),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          showToast("err", data.error ?? "Failed to save signature blueprint.");
          return;
        }
        showToast(
          "ok",
          "Digital signature blueprint saved on your owner profile!"
        );
      } else {
        showToast("ok", "Signature applied to current draft preview.");
      }

      setSigModalOpen(false);
    } finally {
      setSavingSig(false);
    }
  };

  const handleClearOwnerSignature = async () => {
    const nextProfile: BusinessProfileData = {
      ...profile,
      signatureDataUrl: "",
      signatureUpdatedAt: null,
    };
    setProfile(nextProfile);
    setSavingProfile(true);
    try {
      const res = await fetch("/api/billing/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextProfile),
      });
      if (res.ok) {
        showToast("ok", "Saved owner signature blueprint removed.");
      }
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="space-y-5">
      <style>{`@media print { .no-print { display: none !important; } body { background: white !important; } .billing-print-sheet { box-shadow: none !important; border: none !important; } }`}</style>

      {/* Header */}
      <div className="no-print jelly-surface flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[18px] border-2 border-white bg-[radial-gradient(ellipse_70%_42%_at_26%_14%,rgba(255,255,255,0.65)_0%,transparent_70%),linear-gradient(135deg,#ec4899,#7c3aed)] text-white shadow-[inset_0_2px_2px_rgba(255,255,255,0.6),0_8px_18px_-6px_rgba(124,58,237,0.45)]">
            <FileText className="h-5 w-5" strokeWidth={2.4} />
          </span>
          <div>
            <h1 className="jelly-text-display text-[22px] text-[#240B52] sm:text-[26px]">
              Quotations &amp; Invoices
            </h1>
            <p className="text-xs font-semibold text-[#4C2C82]">
              Create GST/Tax quotations, send straight to leads on WhatsApp, and convert to invoices in 1 click.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              resetComposer("QUOTATION");
              setTab("CREATE");
            }}
            className="jelly-pill-active inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Quotation</span>
          </button>
          <button
            type="button"
            onClick={() => {
              resetComposer("INVOICE");
              setTab("CREATE");
            }}
            className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs text-violet-800"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Invoice</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="no-print grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: "Quotations",
            value: String(summary.quotations),
            sub: formatCurrency(summary.quotesValueCents, user.currency, user.locale),
            cls: "jelly-card-violet",
          },
          {
            label: "Accepted / Converted",
            value: String(summary.acceptedQuotes),
            sub: "Ready or billed",
            cls: "jelly-card-sky",
          },
          {
            label: "Total Collected",
            value: formatCurrency(summary.paidCents, user.currency, user.locale),
            sub: `${summary.invoices} invoices`,
            cls: "jelly-card-mint",
          },
          {
            label: "Outstanding",
            value: formatCurrency(summary.outstandingCents, user.currency, user.locale),
            sub: "Pending balance",
            cls: "jelly-card-amber",
          },
        ].map((kpi) => (
          <div key={kpi.label} className={`${kpi.cls} rounded-[22px] p-4`}>
            <p className="text-[11px] font-bold text-[#4C2C82]">{kpi.label}</p>
            <p className="font-display mt-1 text-xl text-[#240B52]">{kpi.value}</p>
            <p className="mt-0.5 text-[10.5px] font-semibold text-violet-800/80">
              {kpi.sub}
            </p>
          </div>
        ))}
      </div>

      {notice && (
        <div
          role="status"
          className={`no-print flex items-center justify-between gap-2 rounded-full border-2 border-white px-4 py-2 text-xs font-bold shadow-sm ${
            notice.tone === "ok"
              ? "bg-emerald-100/95 text-emerald-900"
              : "bg-rose-100/95 text-rose-900"
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice.text}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="cursor-pointer rounded-full p-0.5 hover:bg-white/60"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="no-print flex flex-wrap items-center gap-2">
        {(
          [
            { id: "ALL", label: `All (${docs.length})` },
            { id: "QUOTATION", label: `Quotations (${summary.quotations})` },
            { id: "INVOICE", label: `Invoices (${summary.invoices})` },
            { id: "CREATE", label: editingId ? "Edit Document" : "Builder" },
            { id: "PROFILE", label: "Business Profile" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`cursor-pointer rounded-full px-4 py-2 text-xs transition ${
              tab === t.id ? "jelly-pill-active" : "jelly-pill text-[#240B52]"
            }`}
          >
            {t.id === "PROFILE" && <Building2 className="mr-1 inline h-3.5 w-3.5" />}
            {t.label}
          </button>
        ))}
      </div>

      {/* PROFILE TAB */}
      {tab === "PROFILE" && (
        <form
          onSubmit={handleSaveProfile}
          className="no-print jelly-surface max-w-3xl space-y-4 p-5 text-xs"
        >
          <h2 className="jelly-text-display text-lg text-[#240B52]">
            Sender Business Details (Appears on All Quotes &amp; Invoices)
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="font-bold text-[#4C1D95]">Business Name *</span>
              <input
                type="text"
                required
                value={profile.businessName}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, businessName: e.target.value }))
                }
                className="jelly-input w-full rounded-full px-4 py-2"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-[#4C1D95]">Phone / WhatsApp</span>
              <input
                type="text"
                value={profile.phone || ""}
                onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))}
                className="jelly-input w-full rounded-full px-4 py-2"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-[#4C1D95]">Email</span>
              <input
                type="email"
                value={profile.email || ""}
                onChange={(e) => setProfile((p) => ({ ...p, email: e.target.value }))}
                className="jelly-input w-full rounded-full px-4 py-2"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-[#4C1D95]">Tax ID / GSTIN / VAT</span>
              <input
                type="text"
                value={profile.taxId || ""}
                onChange={(e) => setProfile((p) => ({ ...p, taxId: e.target.value }))}
                className="jelly-input w-full rounded-full px-4 py-2"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-[#4C1D95]">Default Tax Mode</span>
              <select
                value={profile.defaultTaxMode}
                onChange={(e) =>
                  setProfile((p) => ({
                    ...p,
                    defaultTaxMode: e.target.value as BillingTaxMode,
                  }))
                }
                className="jelly-input w-full rounded-full px-4 py-2"
              >
                <option value="GST_SPLIT">GST Split (CGST + SGST)</option>
                <option value="IGST">IGST</option>
                <option value="SINGLE">Single Tax / VAT</option>
                <option value="NONE">No Tax</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-bold text-[#4C1D95]">Default Tax %</span>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={profile.defaultTaxPercent}
                onChange={(e) =>
                  setProfile((p) => ({
                    ...p,
                    defaultTaxPercent: Number(e.target.value) || 0,
                  }))
                }
                className="jelly-input w-full rounded-full px-4 py-2"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-bold text-[#4C1D95]">Business Address</span>
            <textarea
              rows={2}
              value={profile.address || ""}
              onChange={(e) => setProfile((p) => ({ ...p, address: e.target.value }))}
              className="jelly-input w-full rounded-[20px] px-4 py-2"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-bold text-[#4C1D95]">
              Bank Account / IFSC / UPI Details
            </span>
            <textarea
              rows={3}
              value={profile.bankDetails || ""}
              onChange={(e) =>
                setProfile((p) => ({ ...p, bankDetails: e.target.value }))
              }
              placeholder="UPI: yourname@upi | Bank: HDFC | A/C: ... | IFSC: ..."
              className="jelly-input w-full rounded-[20px] px-4 py-2"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-bold text-[#4C1D95]">Default Terms &amp; Conditions</span>
            <textarea
              rows={3}
              value={profile.defaultTerms || ""}
              onChange={(e) =>
                setProfile((p) => ({ ...p, defaultTerms: e.target.value }))
              }
              className="jelly-input w-full rounded-[20px] px-4 py-2"
            />
          </label>

          {/* Saved Owner Digital Signature Blueprint Card */}
          <div className="space-y-3 rounded-[22px] border border-blue-200/80 bg-[#f6faff] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-100 text-[#1d4ed8]">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-extrabold text-[#1e3a8a]">
                    Owner Digital Signature Blueprint
                  </p>
                  <p className="text-[10.5px] font-medium text-slate-600">
                    Automatically stamped on all your quotations &amp; tax invoices.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSigTargetDoc(null);
                    setSigModalOpen(true);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#1d4ed8] to-[#4c1d95] px-4 py-1.5 text-[11px] font-bold text-white shadow-xs transition hover:brightness-110"
                >
                  <PenTool className="h-3.5 w-3.5" />
                  <span>
                    {profile.signatureDataUrl
                      ? "Change Signature"
                      : "Add Digital Signature"}
                  </span>
                </button>
                {profile.signatureDataUrl && (
                  <button
                    type="button"
                    disabled={savingProfile}
                    onClick={() => void handleClearOwnerSignature()}
                    className="cursor-pointer rounded-full border border-rose-200 bg-white px-3 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-50"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            <div
              className="relative flex min-h-[86px] items-center justify-center rounded-2xl border border-dashed border-blue-200 bg-white px-4 py-3"
              style={{
                backgroundImage:
                  "radial-gradient(circle, rgba(29,78,216,0.12) 1px, transparent 1px)",
                backgroundSize: "12px 12px",
              }}
            >
              {profile.sealEnabled && profile.signatureDataUrl && (
                <BusinessSeal
                  label={profile.sealText || profile.businessName}
                  color={profile.signatureInkColor || "#1d4ed8"}
                  size={74}
                  className="absolute right-4 top-1/2 -translate-y-1/2 -rotate-8 opacity-65"
                />
              )}
              {profile.signatureDataUrl ? (
                <div className="relative z-10 text-center">
                  <img
                    src={profile.signatureDataUrl}
                    alt="Owner signature blueprint"
                    className="mx-auto max-h-16 w-auto object-contain"
                  />
                  <p className="mt-1 text-[10.5px] font-bold text-[#1a0d3d]">
                    {profile.signatoryName || profile.businessName}
                    {profile.signatoryTitle ? ` · ${profile.signatoryTitle}` : ""}
                  </p>
                </div>
              ) : (
                <span className="text-[11px] font-semibold text-blue-500">
                  No signature blueprint saved yet — click &ldquo;Add Digital Signature&rdquo; above.
                </span>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="jelly-pill-active cursor-pointer rounded-full px-6 py-2.5 text-xs disabled:opacity-60"
          >
            {savingProfile ? "Saving..." : "Save Business Profile"}
          </button>
        </form>
      )}

      {/* CREATE / EDIT BUILDER + LIVE PREVIEW */}
      {tab === "CREATE" && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="no-print jelly-surface space-y-4 p-4 sm:p-5 text-xs xl:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="jelly-segmented inline-flex gap-1 p-1">
                {(["QUOTATION", "INVOICE"] as const).map((dt) => (
                  <button
                    key={dt}
                    type="button"
                    onClick={() => setDocType(dt)}
                    className={`cursor-pointer rounded-full px-4 py-1.5 font-extrabold transition ${
                      docType === dt ? "jelly-pill-active" : "text-violet-800/80"
                    }`}
                  >
                    {dt === "QUOTATION" ? "Quotation" : "Tax Invoice"}
                  </button>
                ))}
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={() => resetComposer("QUOTATION")}
                  className="jelly-pill cursor-pointer rounded-full px-3 py-1 text-[11px]"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            {/* Pick Lead from CRM */}
            <div className="jelly-card-violet rounded-[22px] p-3 space-y-2">
              <span className="font-bold text-[#4C1D95]">
                Select Lead from CRM (auto-fills client details)
              </span>
              <select
                value={leadId}
                onChange={(e) => {
                  const id = e.target.value;
                  setLeadId(id);
                  const found = leads.find((l) => l.id === id);
                  if (found) applyLead(found);
                }}
                className="jelly-input w-full rounded-full px-4 py-2"
              >
                <option value="">— Manual client or choose a CRM lead —</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.fullName}
                    {l.phone ? ` · ${l.phone}` : ""}
                    {l.company ? ` (${l.company})` : ""}
                  </option>
                ))}
              </select>
            </div>

            {/* Client & Meta */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Client Name *"
                className="jelly-input rounded-full px-4 py-2"
              />
              <input
                type="tel"
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                placeholder="Client WhatsApp / Phone"
                className="jelly-input rounded-full px-4 py-2"
              />
              <input
                type="email"
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                placeholder="Client Email"
                className="jelly-input rounded-full px-4 py-2"
              />
              <input
                type="text"
                value={clientCompany}
                onChange={(e) => setClientCompany(e.target.value)}
                placeholder="Client Company"
                className="jelly-input rounded-full px-4 py-2"
              />
              <input
                type="text"
                value={clientTaxId}
                onChange={(e) => setClientTaxId(e.target.value)}
                placeholder="Client GSTIN / Tax ID"
                className="jelly-input rounded-full px-4 py-2"
              />
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="jelly-input rounded-full px-4 py-2"
              >
                {GLOBAL_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
              <label className="space-y-1">
                <span className="pl-2 text-[10.5px] font-bold text-[#4C1D95]">
                  Issue Date
                </span>
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="jelly-input w-full rounded-full px-4 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="pl-2 text-[10.5px] font-bold text-[#4C1D95]">
                  {docType === "INVOICE" ? "Due Date" : "Valid Until"}
                </span>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="jelly-input w-full rounded-full px-4 py-2"
                />
              </label>
              <input
                type="text"
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                placeholder="Number (auto if blank)"
                className="jelly-input rounded-full px-4 py-2"
              />
              <select
                value={taxMode}
                onChange={(e) => setTaxMode(e.target.value as BillingTaxMode)}
                className="jelly-input rounded-full px-4 py-2"
              >
                <option value="GST_SPLIT">GST Split (CGST + SGST)</option>
                <option value="IGST">IGST</option>
                <option value="SINGLE">Single Tax / VAT</option>
                <option value="NONE">No Tax</option>
              </select>
            </div>

            <textarea
              rows={2}
              value={clientAddress}
              onChange={(e) => setClientAddress(e.target.value)}
              placeholder="Client billing address (optional)"
              className="jelly-input w-full rounded-[18px] px-4 py-2"
            />

            {/* Line Items */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="jelly-text-display text-[15px] text-[#240B52]">
                  Line Items
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setItems((prev) => [
                      ...prev,
                      {
                        description: "",
                        hsnSac: "",
                        qty: 1,
                        unit: "pcs",
                        unitPrice: 0,
                        discountPct: 0,
                        taxPct: profile.defaultTaxPercent ?? 18,
                      },
                    ])
                  }
                  className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[11px] text-violet-800"
                >
                  <Plus className="h-3 w-3" /> Add Item
                </button>
              </div>

              {items.map((item, idx) => (
                <div
                  key={idx}
                  className="jelly-card-rose space-y-2 rounded-[20px] p-3"
                >
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, description: e.target.value } : row
                          )
                        )
                      }
                      placeholder="Item / service description *"
                      className="jelly-input flex-1 rounded-full px-3.5 py-2"
                    />
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setItems((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="jelly-btn-rose cursor-pointer rounded-full p-2"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
                    <input
                      type="text"
                      value={item.hsnSac || ""}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, hsnSac: e.target.value } : row
                          )
                        )
                      }
                      placeholder="HSN/SAC"
                      className="jelly-input rounded-full px-3 py-1.5"
                    />
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={item.qty}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, qty: Number(e.target.value) || 0 } : row
                          )
                        )
                      }
                      placeholder="Qty"
                      className="jelly-input rounded-full px-3 py-1.5"
                    />
                    <input
                      type="text"
                      value={item.unit || "pcs"}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, unit: e.target.value } : row
                          )
                        )
                      }
                      placeholder="Unit"
                      className="jelly-input rounded-full px-3 py-1.5"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={item.unitPrice}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, unitPrice: Number(e.target.value) || 0 }
                              : row
                          )
                        )
                      }
                      placeholder="Price"
                      className="jelly-input rounded-full px-3 py-1.5"
                    />
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={item.discountPct ?? 0}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, discountPct: Number(e.target.value) || 0 }
                              : row
                          )
                        )
                      }
                      placeholder="Disc%"
                      className="jelly-input rounded-full px-3 py-1.5"
                    />
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      disabled={taxMode === "NONE"}
                      value={item.taxPct ?? 0}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, taxPct: Number(e.target.value) || 0 }
                              : row
                          )
                        )
                      }
                      placeholder="Tax%"
                      className="jelly-input rounded-full px-3 py-1.5 disabled:opacity-50"
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Discount / Shipping / Amount Paid */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <label className="space-y-1">
                <span className="pl-2 text-[10.5px] font-bold text-[#4C1D95]">
                  Discount Type
                </span>
                <select
                  value={discountType}
                  onChange={(e) =>
                    setDiscountType(e.target.value as BillingDiscountType)
                  }
                  className="jelly-input w-full rounded-full px-3 py-1.5"
                >
                  <option value="PERCENT">Percent (%)</option>
                  <option value="FIXED">Fixed Amount</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="pl-2 text-[10.5px] font-bold text-[#4C1D95]">
                  Overall Disc
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(Number(e.target.value) || 0)}
                  className="jelly-input w-full rounded-full px-3 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="pl-2 text-[10.5px] font-bold text-[#4C1D95]">
                  Shipping / Fee
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={shippingFee}
                  onChange={(e) => setShippingFee(Number(e.target.value) || 0)}
                  className="jelly-input w-full rounded-full px-3 py-1.5"
                />
              </label>
              {docType === "INVOICE" && (
                <label className="space-y-1">
                  <span className="pl-2 text-[10.5px] font-bold text-[#4C1D95]">
                    Paid Already
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={amountPaid}
                    onChange={(e) => setAmountPaid(Number(e.target.value) || 0)}
                    className="jelly-input w-full rounded-full px-3 py-1.5"
                  />
                </label>
              )}
            </div>

            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notes for client..."
              className="jelly-input w-full rounded-[18px] px-4 py-2"
            />
            <textarea
              rows={2}
              value={bankDetails}
              onChange={(e) => setBankDetails(e.target.value)}
              placeholder="Bank / UPI / Payment instructions..."
              className="jelly-input w-full rounded-[18px] px-4 py-2"
            />
            <textarea
              rows={2}
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              placeholder="Terms & conditions..."
              className="jelly-input w-full rounded-[18px] px-4 py-2"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-violet-100 pt-3">
              <div className="font-display text-base text-[#240B52]">
                Total: {formatCurrency(totals.totalCents, currency, user.locale)}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSigTargetDoc(null);
                    setSigModalOpen(true);
                  }}
                  className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs text-blue-800"
                >
                  <PenTool className="h-3.5 w-3.5" />
                  <span>{profile.signatureDataUrl ? "Edit Sign" : "Sign"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs text-violet-800"
                >
                  <Printer className="h-3.5 w-3.5" /> PDF
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveDoc(false)}
                  className="jelly-pill cursor-pointer rounded-full px-4 py-2 text-xs text-[#240B52] disabled:opacity-50"
                >
                  {saving ? "Saving..." : editingId ? "Save Changes" : "Save Draft"}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveDoc(true)}
                  className="jelly-pill-mint inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Save &amp; Send WhatsApp</span>
                </button>
              </div>
            </div>
          </div>

          {/* Live A4 Preview */}
          <div className="self-start xl:sticky xl:top-24 xl:col-span-6">
            <DocumentPreview
              showHints
              onEditOwnerSignature={() => {
                setSigTargetDoc(null);
                setSigModalOpen(true);
              }}
              doc={{
                docType,
                docNumber: docNumber || (docType === "INVOICE" ? "INV-NEW" : "QT-NEW"),
                status: editingId ? "EDITED" : "DRAFT",
                currency,
                locale: user.locale,
                issueDate,
                dueDate: dueDate || null,
                clientName,
                clientPhone,
                clientEmail,
                clientCompany,
                clientAddress,
                clientTaxId,
                business: profile,
                items,
                taxMode,
                discountType,
                discountValue,
                shippingFeeMajor: shippingFee,
                amountPaidCents: Math.round((amountPaid || 0) * 100),
                notes,
                terms,
                bankDetails,
                ownerSignatureDataUrl: profile.signatureDataUrl || null,
                ownerSignatoryName: profile.signatoryName || null,
                ownerSignatoryTitle: profile.signatoryTitle || "Authorized Signatory",
                ownerSignatureInkColor: profile.signatureInkColor || "#1d4ed8",
                ownerSignedAt: profile.signatureUpdatedAt || null,
              }}
            />
          </div>
        </div>
      )}

      {/* LIST TABS */}
      {(tab === "ALL" || tab === "QUOTATION" || tab === "INVOICE") && (
        <div className="no-print jelly-surface space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-violet-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by doc #, client name, phone, company..."
                className="jelly-input w-full rounded-full py-2 pl-10 pr-4 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="jelly-btn-icon inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-2 text-xs font-bold text-violet-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>

          {loading ? (
            <p className="py-10 text-center text-xs font-semibold text-violet-700">
              Loading documents...
            </p>
          ) : filteredDocs.length === 0 ? (
            <div className="jelly-card-violet rounded-[24px] px-6 py-10 text-center">
              <p className="jelly-text-display text-base text-[#240B52]">
                No quotations or invoices yet
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs font-medium text-[#4C2C82]">
                Click <strong>New Quotation</strong> above — or open any lead in{" "}
                <strong>Leads CRM</strong> and click the Quotation icon to send a
                branded PDF link right on WhatsApp.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredDocs.map((d) => {
                const isBusy = busyId === d.id;
                const badgeCls = STATUS_BADGE[d.status] ?? STATUS_BADGE.DRAFT;
                return (
                  <article
                    key={d.id}
                    className={`${
                      d.docType === "INVOICE" ? "jelly-card-mint" : "jelly-card-violet"
                    } flex flex-col justify-between gap-3 rounded-[24px] p-4`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-display text-sm text-[#240B52]">
                            {d.docNumber}
                          </span>
                          <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                            {d.docType === "INVOICE" ? "Invoice" : "Quotation"}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${badgeCls}`}
                          >
                            {d.status}
                          </span>
                          {(d.ownerSignatureDataUrl ||
                            d.clientSignatureDataUrl ||
                            d.blueprintRef) && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[9.5px] font-extrabold text-[#1e3a8a]">
                              <ShieldCheck className="h-2.5 w-2.5 text-[#1d4ed8]" />
                              {d.clientSignatureDataUrl
                                ? "Dual-Signed Blueprint"
                                : "Signed Blueprint"}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs font-extrabold text-[#240B52]">
                          {d.clientName}
                          {d.clientCompany ? ` · ${d.clientCompany}` : ""}
                        </p>
                        <p className="text-[11px] font-medium text-violet-800/80">
                          {d.clientPhone || d.clientEmail || "No phone"} · Issued{" "}
                          {formatDate(d.issueDate, user.timezone, user.locale)}
                          {d.sentViaWhatsAppAt ? " · Sent on WA" : ""}
                          {d.blueprintRef ? ` · ${d.blueprintRef}` : ""}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="font-display text-base text-[#240B52]">
                          {formatCurrency(d.totalCents, d.currency, user.locale)}
                        </p>
                        {d.docType === "INVOICE" && d.status !== "PAID" && (
                          <p className="text-[10px] font-bold text-rose-700">
                            Due:{" "}
                            {formatCurrency(
                              Math.max(0, d.totalCents - d.amountPaidCents),
                              d.currency,
                              user.locale
                            )}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-white/75 pt-2.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSendWhatsApp(d.id)}
                        className="jelly-pill-mint inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[10.5px] disabled:opacity-50"
                      >
                        <MessageCircle className="h-3 w-3" />
                        <span>Send WA</span>
                      </button>

                      {d.docType === "QUOTATION" && d.status !== "CONVERTED" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleConvert(d.id)}
                          className="jelly-btn-violet inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[10.5px] disabled:opacity-50"
                        >
                          <ArrowRightLeft className="h-3 w-3" />
                          <span>Convert to Invoice</span>
                        </button>
                      )}

                      {d.docType === "INVOICE" && d.status !== "PAID" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleStatusChange(d.id, "PAID")}
                          className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[10.5px] text-emerald-800"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          <span>Mark Paid</span>
                        </button>
                      )}

                      <button
                        type="button"
                        title="Digital Signature / Blueprint"
                        onClick={() => {
                          setSigTargetDoc(d);
                          setSigModalOpen(true);
                        }}
                        className="jelly-btn-icon cursor-pointer rounded-full p-2 text-blue-700"
                      >
                        <PenTool className="h-3.5 w-3.5" />
                      </button>
                      {(d.ownerSignatureDataUrl ||
                        d.clientSignatureDataUrl ||
                        d.blueprintRef ||
                        d.status === "ACCEPTED") && (
                        <button
                          type="button"
                          title="View Signed Blueprint"
                          onClick={() => setBlueprintModalDoc(d)}
                          className="jelly-btn-icon cursor-pointer rounded-full p-2 text-[#1e3a8a]"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <a
                        href={`/q/${d.shareToken}`}
                        target="_blank"
                        rel="noreferrer"
                        title="View / Print PDF"
                        className="jelly-btn-icon rounded-full p-2 text-violet-700"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      <button
                        type="button"
                        title="Copy Share Link"
                        onClick={() => void handleCopyShareLink(d.shareToken)}
                        className="jelly-btn-icon cursor-pointer rounded-full p-2 text-violet-700"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Edit"
                        onClick={() => hydrateForEdit(d)}
                        className="jelly-btn-icon cursor-pointer rounded-full p-2 text-violet-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Delete"
                        disabled={isBusy}
                        onClick={() => void handleDelete(d)}
                        className="jelly-btn-rose cursor-pointer rounded-full p-2"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Owner Digital Signature Pad Modal */}
      <SignaturePadModal
        open={sigModalOpen}
        mode="owner"
        businessName={profile.businessName || user.workspaceName || "Business"}
        initialSignatureDataUrl={
          sigTargetDoc
            ? sigTargetDoc.ownerSignatureDataUrl || profile.signatureDataUrl || ""
            : profile.signatureDataUrl || ""
        }
        initialName={
          sigTargetDoc
            ? sigTargetDoc.ownerSignatoryName ||
              profile.signatoryName ||
              user.fullName ||
              ""
            : profile.signatoryName || user.fullName || ""
        }
        initialTitle={
          sigTargetDoc
            ? sigTargetDoc.ownerSignatoryTitle ||
              profile.signatoryTitle ||
              "Authorized Signatory"
            : profile.signatoryTitle || "Authorized Signatory"
        }
        initialInkColor={
          sigTargetDoc
            ? sigTargetDoc.ownerSignatureInkColor ||
              profile.signatureInkColor ||
              "#1d4ed8"
            : profile.signatureInkColor || "#1d4ed8"
        }
        initialSealEnabled={Boolean(profile.sealEnabled)}
        initialSealText={profile.sealText || profile.businessName || ""}
        saving={savingSig}
        onClose={() => {
          setSigModalOpen(false);
          setSigTargetDoc(null);
        }}
        onSave={handleSaveSignatureBlueprint}
      />

      {/* Owner Saved Blueprint Viewer Modal */}
      {blueprintModalDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-xs sm:p-6 print:static print:block print:bg-white print:p-0 print:backdrop-blur-none"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBlueprintModalDoc(null);
          }}
        >
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-[26px] bg-white shadow-2xl print:max-h-none print:max-w-none print:overflow-visible print:rounded-none print:shadow-none">
            <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-gradient-to-r from-[#172554] via-[#1e3a8a] to-[#4c1d95] px-5 py-3.5 text-white">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-sky-200" />
                <span className="text-xs font-extrabold tracking-tight sm:text-sm">
                  Signed Blueprint · {blueprintModalDoc.docNumber}
                </span>
                {blueprintModalDoc.blueprintRef && (
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-mono text-[10px] font-bold">
                    {blueprintModalDoc.blueprintRef}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-[11px] font-bold hover:bg-white/25"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print / PDF</span>
                </button>
                <a
                  href={`/q/${blueprintModalDoc.shareToken}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[11px] font-bold text-[#1e3a8a]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Open Link</span>
                </a>
                <button
                  type="button"
                  onClick={() => setBlueprintModalDoc(null)}
                  className="cursor-pointer rounded-full bg-white/15 p-1.5 hover:bg-white/25"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto bg-slate-50 p-3 sm:p-5 print:overflow-visible print:bg-white print:p-0">
              <DocumentPreview
                onEditOwnerSignature={() => {
                  const target = blueprintModalDoc;
                  setBlueprintModalDoc(null);
                  setSigTargetDoc(target);
                  setSigModalOpen(true);
                }}
                doc={{
                  docType: blueprintModalDoc.docType,
                  docNumber: blueprintModalDoc.docNumber,
                  status: blueprintModalDoc.status,
                  currency: blueprintModalDoc.currency,
                  locale: user.locale,
                  issueDate: blueprintModalDoc.issueDate,
                  dueDate: blueprintModalDoc.dueDate,
                  clientName: blueprintModalDoc.clientName,
                  clientPhone: blueprintModalDoc.clientPhone,
                  clientEmail: blueprintModalDoc.clientEmail,
                  clientCompany: blueprintModalDoc.clientCompany,
                  clientAddress: blueprintModalDoc.clientAddress,
                  clientTaxId: blueprintModalDoc.clientTaxId,
                  business: {
                    ...parseBusinessSnapshot(blueprintModalDoc.businessSnapshotJson),
                    signatureDataUrl:
                      blueprintModalDoc.ownerSignatureDataUrl ||
                      profile.signatureDataUrl ||
                      "",
                    signatoryName:
                      blueprintModalDoc.ownerSignatoryName ||
                      profile.signatoryName ||
                      "",
                    signatoryTitle:
                      blueprintModalDoc.ownerSignatoryTitle ||
                      profile.signatoryTitle ||
                      "Authorized Signatory",
                    signatureInkColor:
                      blueprintModalDoc.ownerSignatureInkColor ||
                      profile.signatureInkColor ||
                      "#1d4ed8",
                    sealEnabled: Boolean(
                      parseBusinessSnapshot(blueprintModalDoc.businessSnapshotJson)
                        .sealEnabled || profile.sealEnabled
                    ),
                    sealText:
                      parseBusinessSnapshot(blueprintModalDoc.businessSnapshotJson)
                        .sealText ||
                      profile.sealText ||
                      profile.businessName,
                  },
                  items: parseItemsJson(blueprintModalDoc.itemsJson),
                  taxMode: blueprintModalDoc.taxMode as BillingTaxMode,
                  discountType:
                    blueprintModalDoc.discountType as BillingDiscountType,
                  discountValue: blueprintModalDoc.discountValue,
                  shippingFeeMajor: (blueprintModalDoc.shippingFeeCents || 0) / 100,
                  amountPaidCents: blueprintModalDoc.amountPaidCents,
                  notes: blueprintModalDoc.notes,
                  terms: blueprintModalDoc.terms,
                  bankDetails: blueprintModalDoc.bankDetails,
                  ownerSignatureDataUrl: blueprintModalDoc.ownerSignatureDataUrl,
                  ownerSignatoryName: blueprintModalDoc.ownerSignatoryName,
                  ownerSignatoryTitle: blueprintModalDoc.ownerSignatoryTitle,
                  ownerSignatureInkColor: blueprintModalDoc.ownerSignatureInkColor,
                  ownerSignedAt: blueprintModalDoc.ownerSignedAt,
                  clientSignatureDataUrl: blueprintModalDoc.clientSignatureDataUrl,
                  clientSignedName: blueprintModalDoc.clientSignedName,
                  clientSignedAt: blueprintModalDoc.clientSignedAt,
                  blueprintRef: blueprintModalDoc.blueprintRef,
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function QuotesAndInvoicesPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-xs font-semibold text-violet-700">
          Loading Quotations &amp; Invoices...
        </div>
      }
    >
      <QuotesStudioInner />
    </Suspense>
  );
}
