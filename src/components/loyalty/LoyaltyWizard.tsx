"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Coins,
  Loader2,
  MessageSquare,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { useWorkspace } from "@/components/WorkspaceProvider";
import {
  LOYALTY_ORDER_TYPES,
  defaultEarnMessageTemplate,
  formatMajorMoney,
  renderLoyaltyMessage,
  type LoyaltyMetaHeaderSource,
  type LoyaltyOrderType,
  type LoyaltyProgramView,
  type LoyaltyRewardType,
} from "@/lib/loyalty-shared";

interface LoyaltyWizardProps {
  initialProgram?: LoyaltyProgramView;
}

const STEPS = [
  { id: 1, label: "Reward", icon: Coins },
  { id: 2, label: "Rules", icon: SlidersHorizontal },
  { id: 3, label: "Message & Meta Header", icon: MessageSquare },
  { id: 4, label: "Review", icon: CheckCircle2 },
] as const;

export function LoyaltyWizard({ initialProgram }: LoyaltyWizardProps) {
  const router = useRouter();
  const { user } = useWorkspace();
  const isEdit = Boolean(initialProgram);
  const currency = user.currency || "INR";
  const locale = user.locale || "en-IN";

  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1: Reward
  const [name, setName] = useState(initialProgram?.name ?? "");
  const [description, setDescription] = useState(initialProgram?.description ?? "");
  const [rewardType, setRewardType] = useState<LoyaltyRewardType>(
    initialProgram?.rewardType ?? "PERCENT"
  );
  const [cashbackValue, setCashbackValue] = useState(
    String(initialProgram?.cashbackValue ?? 5)
  );
  const [minOrderAmount, setMinOrderAmount] = useState(
    String(initialProgram?.minOrderAmount ?? 200)
  );
  const [maxCashbackCap, setMaxCashbackCap] = useState(
    initialProgram?.maxCashbackCap ? String(initialProgram.maxCashbackCap) : ""
  );

  // Step 2: Rules
  const [validFrom, setValidFrom] = useState(
    initialProgram?.validFrom ? initialProgram.validFrom.slice(0, 10) : ""
  );
  const [validUntil, setValidUntil] = useState(
    initialProgram?.validUntil ? initialProgram.validUntil.slice(0, 10) : ""
  );
  const [orderTypes, setOrderTypes] = useState<LoyaltyOrderType[]>(
    initialProgram?.orderTypes?.length
      ? initialProgram.orderTypes.filter((t): t is LoyaltyOrderType => t !== "INVOICE")
      : ["DINE_IN", "TAKEAWAY", "DELIVERY"]
  );
  const [isActive, setIsActive] = useState(initialProgram?.isActive ?? true);
  const [termsText, setTermsText] = useState(
    initialProgram?.termsText ?? "Cashback is redeemable on your next order with OTP verification."
  );

  // Step 3: Message & Meta Header
  const [whatsappEnabled, setWhatsappEnabled] = useState(
    initialProgram?.whatsappEnabled ?? true
  );
  const [metaHeaderSource, setMetaHeaderSource] = useState<LoyaltyMetaHeaderSource>(
    initialProgram?.metaHeaderSource ?? "BUSINESS_WHATSAPP"
  );
  const [earnTemplateName, setEarnTemplateName] = useState(
    initialProgram?.earnTemplateName ?? ""
  );
  const [redeemTemplateName, setRedeemTemplateName] = useState(
    initialProgram?.redeemTemplateName ?? ""
  );
  const [otpTemplateName, setOtpTemplateName] = useState(
    initialProgram?.otpTemplateName ?? ""
  );
  const [templateLanguage, setTemplateLanguage] = useState(
    initialProgram?.templateLanguage ?? "en"
  );
  const [messageTemplate, setMessageTemplate] = useState(
    initialProgram?.messageTemplate ?? defaultEarnMessageTemplate()
  );

  const sampleOrder = 1000;
  const sampleCashback = useMemo(() => {
    const val = Number(cashbackValue || 0);
    const min = Number(minOrderAmount || 0);
    const cap = maxCashbackCap ? Number(maxCashbackCap) : null;
    if (!Number.isFinite(val) || val <= 0 || sampleOrder < min) return 0;
    const raw = rewardType === "FIXED" ? val : (sampleOrder * val) / 100;
    return cap && cap > 0 ? Math.min(raw, cap) : raw;
  }, [rewardType, cashbackValue, minOrderAmount, maxCashbackCap]);

  const previewText = useMemo(
    () =>
      renderLoyaltyMessage(messageTemplate || defaultEarnMessageTemplate(), {
        name: "Aarav",
        businessName: user.workspaceName || "Your Store",
        cashback: formatMajorMoney(sampleCashback || 50, currency, locale),
        orderAmount: formatMajorMoney(sampleOrder, currency, locale),
        balance: formatMajorMoney((sampleCashback || 50) + 120, currency, locale),
      }),
    [messageTemplate, user.workspaceName, sampleCashback, currency, locale]
  );

  const toggleOrderType = (type: LoyaltyOrderType) => {
    setOrderTypes((prev) =>
      prev.includes(type)
        ? prev.length > 1
          ? prev.filter((t) => t !== type)
          : prev
        : [...prev, type]
    );
  };

  const insertMergeTag = (tag: string) => {
    setMessageTemplate((prev) => `${prev}${prev.endsWith(" ") || !prev ? "" : " "}${tag}`);
  };

  const nextStep = () => {
    setError(null);
    if (step === 1) {
      if (name.trim().length < 2) {
        setError("Enter a program name (at least 2 characters).");
        return;
      }
      const val = Number(cashbackValue);
      if (!Number.isFinite(val) || val <= 0) {
        setError("Cashback value must be greater than 0.");
        return;
      }
      if (rewardType === "PERCENT" && val > 100) {
        setError("Percentage cashback cannot exceed 100%.");
        return;
      }
    }
    if (step === 2) {
      if (validFrom && validUntil && validFrom > validUntil) {
        setError("Start date cannot be after end date.");
        return;
      }
    }
    setStep((s) => Math.min(4, s + 1));
  };

  const handleSubmit = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim() || null,
        isActive,
        rewardType,
        cashbackValue: Number(cashbackValue),
        minOrderAmount: Math.max(0, Number(minOrderAmount || 0)),
        maxCashbackCap: maxCashbackCap.trim() ? Number(maxCashbackCap) : null,
        validFrom: validFrom ? new Date(`${validFrom}T00:00:00.000Z`).toISOString() : null,
        validUntil: validUntil ? new Date(`${validUntil}T23:59:59.999Z`).toISOString() : null,
        orderTypes,
        whatsappEnabled,
        metaHeaderSource,
        earnTemplateName: earnTemplateName.trim() || null,
        redeemTemplateName: redeemTemplateName.trim() || null,
        otpTemplateName: otpTemplateName.trim() || null,
        templateLanguage: templateLanguage.trim() || "en",
        messageTemplate: messageTemplate.trim() || null,
        termsText: termsText.trim() || null,
      };
      const url = isEdit ? `/api/loyalty/${initialProgram!.id}` : "/api/loyalty";
      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Could not save loyalty program.");
        return;
      }
      const targetId = json.program?.id || initialProgram?.id;
      router.push(targetId ? `/loyalty/${targetId}` : "/loyalty");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-10">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <button
            type="button"
            onClick={() => router.push("/loyalty")}
            className="mb-1 inline-flex items-center gap-1.5 text-xs font-semibold text-purple-600 hover:text-purple-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Loyalty
          </button>
          <h1 className="text-2xl font-black tracking-tight text-slate-900">
            {isEdit ? "Edit Cashback Program" : "Create Cashback Loyalty Program"}
          </h1>
          <p className="text-sm text-slate-500">
            Configure rewards, eligible order rules, Meta WhatsApp templates, and OTP redemption.
          </p>
        </div>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {STEPS.map((s) => {
          const Icon = s.icon;
          const active = step === s.id;
          const done = step > s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => s.id < step && setStep(s.id)}
              className={`flex items-center gap-2.5 rounded-2xl border px-3.5 py-3 text-left transition ${
                active
                  ? "border-purple-400 bg-gradient-to-r from-violet-600 to-fuchsia-500 text-white shadow-lg shadow-purple-200"
                  : done
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-purple-100 bg-white text-slate-500"
              }`}
            >
              <div
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${
                  active ? "bg-white/20" : done ? "bg-emerald-200/70" : "bg-slate-100"
                }`}
              >
                {done ? <Check className="h-4 w-4" /> : <Icon className="h-3.5 w-3.5" />}
              </div>
              <div className="min-w-0">
                <p className={`text-[10px] font-semibold uppercase ${active ? "text-purple-100" : "opacity-70"}`}>
                  Step {s.id}
                </p>
                <p className="truncate text-xs font-bold">{s.label}</p>
              </div>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {/* Card */}
      <div className="rounded-3xl border border-purple-100 bg-white p-6 shadow-sm">
        {step === 1 && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Program Name
                </label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Festive Cashback Club"
                  className="w-full rounded-2xl border border-purple-100 bg-slate-50/60 px-4 py-2.5 text-sm outline-none focus:border-purple-500 focus:bg-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Short Description (optional)
                </label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Reward repeat customers on every completed order"
                  className="w-full rounded-2xl border border-purple-100 bg-slate-50/60 px-4 py-2.5 text-sm outline-none focus:border-purple-500 focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold text-slate-700">Reward Type</label>
              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    { id: "PERCENT", title: "Percentage (%)", desc: "e.g., 5% cashback of net bill" },
                    { id: "FIXED", title: `Fixed Amount (${currency})`, desc: "e.g., Flat ₹50 per order" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRewardType(opt.id)}
                    className={`rounded-2xl border p-4 text-left transition ${
                      rewardType === opt.id
                        ? "border-purple-500 bg-purple-50 shadow-sm"
                        : "border-slate-200 hover:border-purple-200"
                    }`}
                  >
                    <p className="text-sm font-bold text-slate-900">{opt.title}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{opt.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  {rewardType === "PERCENT" ? "Cashback (%)" : `Cashback (${currency})`}
                </label>
                <input
                  type="number"
                  min={0.1}
                  step="any"
                  value={cashbackValue}
                  onChange={(e) => setCashbackValue(e.target.value)}
                  className="w-full rounded-2xl border border-purple-100 bg-slate-50/60 px-4 py-2.5 text-sm outline-none focus:border-purple-500 focus:bg-white"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Min Order ({currency})
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={minOrderAmount}
                  onChange={(e) => setMinOrderAmount(e.target.value)}
                  className="w-full rounded-2xl border border-purple-100 bg-slate-50/60 px-4 py-2.5 text-sm outline-none focus:border-purple-500 focus:bg-white"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Max Cashback Cap ({currency})
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={maxCashbackCap}
                  onChange={(e) => setMaxCashbackCap(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-2xl border border-purple-100 bg-slate-50/60 px-4 py-2.5 text-sm outline-none focus:border-purple-500 focus:bg-white"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-purple-100 bg-gradient-to-r from-purple-50 to-fuchsia-50 px-4 py-3 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-purple-800">
                <Sparkles className="h-4 w-4 text-purple-600" /> Example on a{" "}
                {formatMajorMoney(sampleOrder, currency, locale)} order
              </span>
              <span className="text-sm font-black text-purple-700">
                Customer earns {formatMajorMoney(sampleCashback, currency, locale)}
              </span>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Valid From (optional)
                </label>
                <input
                  type="date"
                  value={validFrom}
                  onChange={(e) => setValidFrom(e.target.value)}
                  className="w-full rounded-2xl border border-purple-100 bg-slate-50/60 px-4 py-2.5 text-sm outline-none focus:border-purple-500 focus:bg-white"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Valid Until (optional)
                </label>
                <input
                  type="date"
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                  className="w-full rounded-2xl border border-purple-100 bg-slate-50/60 px-4 py-2.5 text-sm outline-none focus:border-purple-500 focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold text-slate-700">
                Eligible Order Types
              </label>
              <div className="flex flex-wrap gap-2.5">
                {LOYALTY_ORDER_TYPES.map((ot) => {
                  const selected = orderTypes.includes(ot.value);
                  return (
                    <button
                      key={ot.value}
                      type="button"
                      onClick={() => toggleOrderType(ot.value)}
                      className={`inline-flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-bold transition ${
                        selected
                          ? "border-purple-500 bg-purple-600 text-white shadow-sm"
                          : "border-slate-200 bg-white text-slate-600 hover:border-purple-200"
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5" />}
                      {ot.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3">
              <div>
                <p className="text-xs font-bold text-slate-800">Activate Program Immediately</p>
                <p className="text-[11px] text-slate-500">
                  Customers start earning cashback as soon as orders settle.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsActive((v) => !v)}
                className={`h-6 w-11 rounded-full transition ${
                  isActive ? "bg-emerald-500" : "bg-slate-300"
                }`}
              >
                <span
                  className={`block h-5 w-5 rounded-full bg-white shadow transition ${
                    isActive ? "translate-x-5" : "translate-x-0.5"
                  }`}
                />
              </button>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700">
                Terms & Conditions (optional)
              </label>
              <textarea
                rows={2}
                value={termsText}
                onChange={(e) => setTermsText(e.target.value)}
                className="w-full rounded-2xl border border-purple-100 bg-slate-50/60 px-4 py-2.5 text-sm outline-none focus:border-purple-500 focus:bg-white"
              />
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3">
                <div>
                  <p className="text-xs font-bold text-slate-800">WhatsApp Notifications</p>
                  <p className="text-[11px] text-slate-500">
                    Send consolidated earn/redeem alerts & 4-digit OTPs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setWhatsappEnabled((v) => !v)}
                  className={`h-6 w-11 rounded-full transition ${
                    whatsappEnabled ? "bg-emerald-500" : "bg-slate-300"
                  }`}
                >
                  <span
                    className={`block h-5 w-5 rounded-full bg-white shadow transition ${
                      whatsappEnabled ? "translate-x-5" : "translate-x-0.5"
                    }`}
                  />
                </button>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Meta Message Header Source
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { id: "BUSINESS_WHATSAPP", label: "Business WhatsApp" },
                      { id: "CIELORA_BRAND", label: "Cielora AI Header" },
                    ] as const
                  ).map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setMetaHeaderSource(h.id)}
                      className={`rounded-2xl border px-3 py-2.5 text-xs font-bold transition ${
                        metaHeaderSource === h.id
                          ? "border-purple-500 bg-purple-50 text-purple-800"
                          : "border-slate-200 text-slate-600"
                      }`}
                    >
                      {h.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  WhatsApp Earn Message Copy
                </label>
                <textarea
                  rows={3}
                  value={messageTemplate}
                  onChange={(e) => setMessageTemplate(e.target.value)}
                  className="w-full rounded-2xl border border-purple-100 bg-slate-50/60 px-3.5 py-2.5 text-xs outline-none focus:border-purple-500 focus:bg-white"
                />
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {["{{name}}", "{{cashback}}", "{{order_amount}}", "{{balance}}", "{{business_name}}"].map(
                    (tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => insertMergeTag(tag)}
                        className="rounded-lg bg-purple-50 px-2 py-1 text-[10px] font-bold text-purple-700 hover:bg-purple-100"
                      >
                        + {tag}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">
                    Earn Template Name (Meta)
                  </label>
                  <input
                    value={earnTemplateName}
                    onChange={(e) => setEarnTemplateName(e.target.value)}
                    placeholder="loyalty_earn_v1"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">
                    Redeem Template Name (Meta)
                  </label>
                  <input
                    value={redeemTemplateName}
                    onChange={(e) => setRedeemTemplateName(e.target.value)}
                    placeholder="loyalty_redeem_v1"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">
                    OTP Template Name (AUTH)
                  </label>
                  <input
                    value={otpTemplateName}
                    onChange={(e) => setOtpTemplateName(e.target.value)}
                    placeholder="loyalty_otp_auth"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">
                    Template Language
                  </label>
                  <input
                    value={templateLanguage}
                    onChange={(e) => setTemplateLanguage(e.target.value)}
                    placeholder="en"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-purple-500"
                  />
                </div>
              </div>
            </div>

            {/* Live WhatsApp Preview */}
            <div className="flex flex-col justify-center rounded-3xl bg-[#efeae2] p-5">
              <div className="mx-auto w-full max-w-xs rounded-2xl bg-white p-3.5 shadow-sm">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                  {metaHeaderSource === "BUSINESS_WHATSAPP"
                    ? user.workspaceName || "Business WhatsApp"
                    : "Cielora AI Rewards"}
                </p>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-800">
                  {previewText}
                </p>
                <p className="mt-1.5 text-right text-[10px] text-slate-400">Just now ✓✓</p>
              </div>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-purple-100 bg-purple-50/50 p-4">
                <p className="text-[11px] font-semibold uppercase text-purple-600">Program</p>
                <p className="mt-1 text-base font-black text-slate-900">{name}</p>
                <p className="text-xs text-slate-500">
                  Status: {isActive ? "Active on launch" : "Saved as paused"}
                </p>
              </div>
              <div className="rounded-2xl border border-purple-100 bg-purple-50/50 p-4">
                <p className="text-[11px] font-semibold uppercase text-purple-600">Reward Rule</p>
                <p className="mt-1 text-base font-black text-slate-900">
                  {rewardType === "PERCENT"
                    ? `${cashbackValue}% cashback`
                    : `${formatMajorMoney(Number(cashbackValue || 0), currency, locale)} fixed cashback`}
                </p>
                <p className="text-xs text-slate-500">
                  Min order: {formatMajorMoney(Number(minOrderAmount || 0), currency, locale)}
                  {maxCashbackCap
                    ? ` · Cap: ${formatMajorMoney(Number(maxCashbackCap), currency, locale)}`
                    : ""}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                <p className="text-[11px] font-semibold uppercase text-slate-500">Eligible Orders</p>
                <p className="mt-1 text-sm font-bold text-slate-800">{orderTypes.join(", ")}</p>
                <p className="text-xs text-slate-500">
                  {validFrom || validUntil
                    ? `${validFrom || "Now"} → ${validUntil || "No expiry"}`
                    : "Always valid"}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                <p className="text-[11px] font-semibold uppercase text-slate-500">WhatsApp & Meta</p>
                <p className="mt-1 text-sm font-bold text-slate-800">
                  {whatsappEnabled ? "Enabled" : "Disabled"} ·{" "}
                  {metaHeaderSource === "BUSINESS_WHATSAPP" ? "Business WhatsApp" : "Cielora Header"}
                </p>
                <p className="text-xs text-slate-500">
                  Language: {templateLanguage} · Templates optional (text/QR fallback supported)
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Footer controls */}
        <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-5">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Previous
          </button>

          {step < 4 ? (
            <button
              type="button"
              onClick={nextStep}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-500 px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-purple-200 hover:opacity-95"
            >
              Continue <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={handleSubmit}
              className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-500 px-6 py-2.5 text-xs font-bold text-white shadow-lg shadow-purple-200 hover:opacity-95 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {isEdit ? "Save Changes" : "Launch Cashback Program"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
