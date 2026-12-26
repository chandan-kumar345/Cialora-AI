"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Building2,
  Check,
  ExternalLink,
  Image as ImageIcon,
  PenTool,
  RefreshCw,
  RotateCcw,
  Stamp,
} from "lucide-react";
import {
  INK_COLOR_SWATCHES,
  TAX_MODE_OPTIONS,
  type BusinessProfileFormState,
} from "@/components/settings/types";

export function BusinessProfileTab({
  profile,
  setProfile,
  savedProfile,
  loading,
  onSave,
}: {
  profile: BusinessProfileFormState;
  setProfile: React.Dispatch<React.SetStateAction<BusinessProfileFormState>>;
  savedProfile: BusinessProfileFormState | null;
  loading: boolean;
  onSave: (next: BusinessProfileFormState) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);

  const isDirty = savedProfile
    ? JSON.stringify(profile) !== JSON.stringify(savedProfile)
    : false;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(profile);
    } finally {
      setSaving(false);
    }
  };

  const hasSafeLogoPreview = /^https?:\/\/.+/i.test(profile.logoUrl.trim());

  if (loading && !savedProfile) {
    return (
      <div className="jelly-surface flex min-h-[220px] items-center justify-center p-8">
        <div className="jelly-pill jelly-pill-sans inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold text-[#240B52]">
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-violet-600" />
          Loading business &amp; tax profile...
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Core Business Identity */}
      <div className="jelly-surface space-y-4 p-5 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl border border-white bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-xs">
              <Building2 className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="jelly-text-display text-[20px] text-[#240B52]">
                Business &amp; Tax Identity
              </h2>
              <p className="text-[11.5px] text-slate-500">
                Used automatically on Quotations, Invoices, and public billing links.
              </p>
            </div>
          </div>
          {isDirty && (
            <span className="rounded-full bg-amber-100 px-3 py-1 text-[10.5px] font-extrabold text-amber-800">
              Unsaved changes
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
              Business / Legal Name *
            </label>
            <input
              type="text"
              required
              value={profile.businessName}
              onChange={(e) =>
                setProfile((p) => ({ ...p, businessName: e.target.value }))
              }
              className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
              Business Email
            </label>
            <input
              type="email"
              value={profile.email}
              onChange={(e) => setProfile((p) => ({ ...p, email: e.target.value }))}
              placeholder="billing@yourbrand.com"
              className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
              Business Phone
            </label>
            <input
              type="text"
              value={profile.phone}
              onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))}
              placeholder="+91 98765 43210"
              className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
              Tax ID / GSTIN / VAT
            </label>
            <input
              type="text"
              value={profile.taxId}
              onChange={(e) => setProfile((p) => ({ ...p, taxId: e.target.value }))}
              placeholder="22AAAAA0000A1Z5"
              className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
              Website URL
            </label>
            <input
              type="text"
              value={profile.website}
              onChange={(e) => setProfile((p) => ({ ...p, website: e.target.value }))}
              placeholder="https://yourbrand.com"
              className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
              Brand Logo URL
            </label>
            <input
              type="text"
              value={profile.logoUrl}
              onChange={(e) => setProfile((p) => ({ ...p, logoUrl: e.target.value }))}
              placeholder="https://.../logo.png"
              className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
              Registered Business Address
            </label>
            <textarea
              rows={2}
              value={profile.address}
              onChange={(e) => setProfile((p) => ({ ...p, address: e.target.value }))}
              placeholder="Street, City, State / Province, Postal Code, Country"
              className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
              Default Tax Mode
            </label>
            <select
              value={profile.defaultTaxMode}
              onChange={(e) =>
                setProfile((p) => ({
                  ...p,
                  defaultTaxMode: e.target.value as BusinessProfileFormState["defaultTaxMode"],
                }))
              }
              className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
            >
              {TAX_MODE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
              Default Tax %
            </label>
            <input
              type="number"
              min={0}
              max={100}
              step={0.5}
              value={profile.defaultTaxPercent}
              onChange={(e) =>
                setProfile((p) => ({
                  ...p,
                  defaultTaxPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                }))
              }
              className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs tabular-nums"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
              Bank / Payment Instructions
            </label>
            <textarea
              rows={2}
              value={profile.bankDetails}
              onChange={(e) =>
                setProfile((p) => ({ ...p, bankDetails: e.target.value }))
              }
              placeholder="Account Name, Bank, Account No, IFSC / SWIFT, UPI ID"
              className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
              Default Quotation / Invoice Terms
            </label>
            <textarea
              rows={3}
              value={profile.defaultTerms}
              onChange={(e) =>
                setProfile((p) => ({ ...p, defaultTerms: e.target.value }))
              }
              className="jelly-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="jelly-pill-mint jelly-pill-sans jelly-cta-pill jelly-btn-shimmer relative inline-flex cursor-pointer items-center gap-1.5 overflow-hidden rounded-full px-5 py-2.5 text-xs font-black text-white disabled:opacity-60"
          >
            <Check className="h-4 w-4" />
            {saving ? "Saving..." : "Save Business Profile"}
          </button>
          {savedProfile && isDirty && (
            <button
              type="button"
              onClick={() => setProfile(savedProfile)}
              className="jelly-pill jelly-pill-sans inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-[#240B52]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Revert
            </button>
          )}
        </div>
      </div>

      {/* Branding, Signatory & Seal Preview */}
      <div className="space-y-5 lg:col-span-5">
        <div className="jelly-card-violet space-y-3 rounded-[30px] p-5">
          <div className="flex items-center gap-2 text-sm font-black text-[#240B52]">
            <ImageIcon className="h-4 w-4 text-violet-600" />
            <span>Logo &amp; Invoice Header Preview</span>
          </div>
          <div className="flex items-center gap-3.5 rounded-2xl border-2 border-white bg-white/80 p-4 shadow-xs">
            {hasSafeLogoPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.logoUrl.trim()}
                alt={profile.businessName || "Brand logo"}
                className="h-12 w-12 rounded-xl border border-violet-100 bg-white object-contain p-1"
              />
            ) : (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-pink-500 text-sm font-black text-white">
                {(profile.businessName || "CI").slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-black text-[#240B52]">
                {profile.businessName || "Your Business Name"}
              </p>
              <p className="truncate text-[11px] font-medium text-slate-500">
                {profile.taxId ? `Tax ID: ${profile.taxId}` : "No Tax ID configured"}
              </p>
              <p className="truncate text-[10.5px] text-slate-400">
                {profile.email || profile.phone || "Add email or phone"}
              </p>
            </div>
          </div>
        </div>

        <div className="jelly-surface space-y-4 p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PenTool className="h-4 w-4 text-pink-500" />
              <h3 className="jelly-text-display text-[18px] text-[#240B52]">
                Signatory &amp; Official Seal
              </h3>
            </div>
            <Link
              href="/quotes"
              className="inline-flex items-center gap-1 text-[11px] font-extrabold text-violet-700 hover:underline"
            >
              Draw Pad <ExternalLink className="h-3 w-3" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
                Signatory Name
              </label>
              <input
                type="text"
                value={profile.signatoryName}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, signatoryName: e.target.value }))
                }
                className="jelly-input w-full rounded-2xl px-3.5 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-extrabold text-[#240B52]">
                Signatory Title
              </label>
              <input
                type="text"
                value={profile.signatoryTitle}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, signatoryTitle: e.target.value }))
                }
                className="jelly-input w-full rounded-2xl px-3.5 py-2 text-xs"
              />
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-[11px] font-extrabold text-[#240B52]">
              Signature Ink Color
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {INK_COLOR_SWATCHES.map((swatch) => {
                const active =
                  (profile.signatureInkColor || "#1d4ed8").toLowerCase() ===
                  swatch.hex.toLowerCase();
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    aria-label={swatch.label}
                    onClick={() =>
                      setProfile((p) => ({ ...p, signatureInkColor: swatch.hex }))
                    }
                    className={`h-8 w-8 cursor-pointer rounded-full border-2 transition ${
                      active
                        ? "scale-110 border-[#240B52] ring-2 ring-violet-300"
                        : "border-white shadow-xs"
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  />
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border-2 border-white bg-violet-50/60 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Stamp className="h-4 w-4 text-violet-600" />
                <span className="text-xs font-extrabold text-[#240B52]">
                  Enable Official Company Seal
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={profile.sealEnabled}
                onClick={() =>
                  setProfile((p) => ({ ...p, sealEnabled: !p.sealEnabled }))
                }
                className={`relative h-7 w-12 cursor-pointer rounded-full border-2 border-white transition ${
                  profile.sealEnabled ? "bg-emerald-500" : "bg-slate-300"
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    profile.sealEnabled ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
            {profile.sealEnabled && (
              <input
                type="text"
                value={profile.sealText}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, sealText: e.target.value }))
                }
                placeholder="Authorized Seal Text (e.g. CIELORA AI VERIFIED)"
                className="jelly-input mt-2.5 w-full rounded-xl px-3 py-2 text-xs"
              />
            )}
          </div>

          <div className="rounded-2xl border border-dashed border-violet-200 bg-white/75 p-3.5 text-center">
            {profile.signatureDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.signatureDataUrl}
                alt="Saved signature"
                className="mx-auto max-h-14 object-contain"
              />
            ) : (
              <p className="text-[11px] font-medium text-slate-500">
                No hand-drawn signature saved yet. Open Quotes &amp; Invoices to draw one.
              </p>
            )}
            <p className="mt-1 text-[10.5px] font-bold text-[#240B52]">
              {profile.signatoryName || "Signatory"} · {profile.signatoryTitle || "Authorized Signatory"}
            </p>
          </div>
        </div>
      </div>
    </form>
  );
}
