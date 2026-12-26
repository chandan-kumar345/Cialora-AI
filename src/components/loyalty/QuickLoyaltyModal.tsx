"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Coins,
  CreditCard,
  Gift,
  Heart,
  History,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Ticket,
  User,
  Wallet,
  X,
} from "lucide-react";
import { ConfettiBurst } from "@/components/gamification/SpinWheelVisual";
import { COUNTRY_DIAL_CODES } from "@/lib/gamification-shared";
import {
  formatMajorMoney,
  roundCashback,
  type CustomerLoyaltyView,
  type LoyaltyOrderType,
} from "@/lib/loyalty-shared";

export interface CustomerCouponItem {
  entryId: string;
  campaignId: string;
  campaignName: string;
  slug: string;
  rewardLabel: string;
  rewardDescription: string;
  couponCode: string;
  sliceColor: string;
  isNoPrize: boolean;
  expiresDays: number;
  expiresAt: string | null;
  redemptionStatus: "ACTIVE" | "REDEEMED" | "EXPIRED" | "NO_PRIZE";
  redeemed: boolean;
  redeemedAt: string | null;
  spunAt: string;
  gameType: "SPIN_WHEEL" | "JELLY_POP";
}

interface QuickLoyaltyReceipt {
  redeemedCoupons: Array<{ couponCode: string; rewardLabel: string; campaignName: string }>;
  cashbackRedeemed: number;
  cashbackEarned: number;
  netPayable: number;
  whatsappStatus: string;
}

export function QuickLoyaltyModal({
  open,
  onClose,
  businessName,
  currency = "INR",
  locale = "en-IN",
}: {
  open: boolean;
  onClose: () => void;
  businessName: string;
  currency?: string;
  locale?: string;
}) {
  const [mounted, setMounted] = useState(false);
  const [step, setStep] = useState<"LOOKUP" | "REDEEM" | "OTP" | "SUCCESS">("LOOKUP");

  const [dialCode, setDialCode] = useState("+91");
  const [phoneInput, setPhoneInput] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [billInput, setBillInput] = useState("500");
  const [orderType, setOrderType] = useState<LoyaltyOrderType>("DINE_IN");

  const [loadingLookup, setLoadingLookup] = useState(false);
  const [autoFetching, setAutoFetching] = useState(false);
  const [lookupStatus, setLookupStatus] = useState<{
    found: boolean;
    name: string;
    activeCoupons: number;
    totalCoupons: number;
    cashbackBalance: number;
  } | null>(null);
  const nameEditedRef = useRef(false);
  const lastAutoPhoneRef = useRef("");
  const [customer, setCustomer] = useState<CustomerLoyaltyView | null>(null);
  const [coupons, setCoupons] = useState<CustomerCouponItem[]>([]);
  const [resolvedCurrency, setResolvedCurrency] = useState(currency);
  const [resolvedLocale, setResolvedLocale] = useState(locale);
  const [resolvedBusiness, setResolvedBusiness] = useState(businessName);

  const [showHistory, setShowHistory] = useState(false);
  const [couponFilter, setCouponFilter] = useState<"ACTIVE" | "ALL">("ACTIVE");
  const [manualCouponCode, setManualCouponCode] = useState("");
  const [selectedCouponIds, setSelectedCouponIds] = useState<string[]>([]);
  const [cashbackToRedeem, setCashbackToRedeem] = useState(0);
  const [customCashbackText, setCustomCashbackText] = useState("0");

  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [settlingOnly, setSettlingOnly] = useState(false);
  const [stageId, setStageId] = useState<string | null>(null);
  const [otpDigits, setOtpDigits] = useState(["", "", "", ""]);
  const [devOtpPreview, setDevOtpPreview] = useState<string | null>(null);
  const [waNote, setWaNote] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [receipt, setReceipt] = useState<QuickLoyaltyReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);

  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    setResolvedBusiness(businessName);
    setResolvedCurrency(currency);
    setResolvedLocale(locale);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !verifying && !sendingOtp) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, businessName, currency, locale, onClose, verifying, sendingOtp]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  useEffect(() => {
    if (step === "OTP") {
      const t = window.setTimeout(() => otpRefs.current[0]?.focus(), 80);
      return () => window.clearTimeout(t);
    }
  }, [step]);

  const billAmount = useMemo(() => {
    const num = Number(billInput);
    return Number.isFinite(num) && num >= 0 ? roundCashback(num) : 0;
  }, [billInput]);

  const fullPhone = useMemo(() => {
    const raw = phoneInput.trim();
    if (raw.startsWith("+")) return raw;
    const digits = raw.replace(/\D/g, "");
    const dialDigits = dialCode.replace(/\D/g, "");
    if (digits.startsWith(dialDigits) && digits.length > 10) return `+${digits}`;
    return `${dialCode}${digits}`;
  }, [phoneInput, dialCode]);

  const maxCashbackRedeemable = useMemo(() => {
    const bal = customer?.cashbackBalance ?? 0;
    return roundCashback(Math.max(0, billAmount > 0 ? Math.min(bal, billAmount) : 0));
  }, [customer, billAmount]);

  const activeCoupons = useMemo(
    () => coupons.filter((c) => c.redemptionStatus === "ACTIVE"),
    [coupons]
  );

  const visibleCoupons = useMemo(
    () => (couponFilter === "ACTIVE" ? activeCoupons : coupons),
    [couponFilter, activeCoupons, coupons]
  );

  const selectedCoupons = useMemo(
    () => coupons.filter((c) => selectedCouponIds.includes(c.entryId)),
    [coupons, selectedCouponIds]
  );

  const netPayable = useMemo(
    () => roundCashback(Math.max(0, billAmount - cashbackToRedeem)),
    [billAmount, cashbackToRedeem]
  );

  const hasSelection = selectedCouponIds.length > 0 || cashbackToRedeem > 0;

  const resetAll = () => {
    setStep("LOOKUP");
    setPhoneInput("");
    setCustomerName("");
    nameEditedRef.current = false;
    lastAutoPhoneRef.current = "";
    setLookupStatus(null);
    setBillInput("500");
    setCustomer(null);
    setCoupons([]);
    setSelectedCouponIds([]);
    setCashbackToRedeem(0);
    setCustomCashbackText("0");
    setManualCouponCode("");
    setShowHistory(false);
    setStageId(null);
    setOtpDigits(["", "", "", ""]);
    setDevOtpPreview(null);
    setWaNote(null);
    setReceipt(null);
    setError(null);
    setCooldown(0);
  };

  const fetchLookupData = async (targetPhone: string, silent = false) => {
    if (!silent) setLoadingLookup(true);
    else setAutoFetching(true);
    try {
      const res = await fetch(
        `/api/loyalty/customer/lookup?phone=${encodeURIComponent(targetPhone)}&orderType=${encodeURIComponent(orderType)}`,
        { cache: "no-store" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.customer) {
        if (!silent) setError(data.error || "Could not look up customer loyalty details.");
        return null;
      }
      const fetchedCoupons = Array.isArray(data.coupons)
        ? (data.coupons as CustomerCouponItem[])
        : [];
      setCustomer(data.customer as CustomerLoyaltyView);
      setCoupons(fetchedCoupons);
      if (data.branding) {
        setResolvedBusiness(data.branding.businessName || businessName);
        setResolvedCurrency(data.branding.currency || currency);
        setResolvedLocale(data.branding.locale || locale);
      }
      const resolvedName =
        typeof data.customerName === "string" && data.customerName.trim()
          ? data.customerName.trim()
          : data.customer.customerName &&
              data.customer.customerName !== "New Customer" &&
              data.customer.customerName !== "Valued Customer"
            ? String(data.customer.customerName).trim()
            : "";
      if (resolvedName && (!nameEditedRef.current || !customerName.trim())) {
        setCustomerName(resolvedName);
      }
      setLookupStatus({
        found: Boolean(data.found),
        name: resolvedName,
        activeCoupons: fetchedCoupons.filter((c) => c.redemptionStatus === "ACTIVE").length,
        totalCoupons: fetchedCoupons.length,
        cashbackBalance: Number(data.customer.cashbackBalance || 0),
      });
      return { data, fetchedCoupons };
    } catch {
      if (!silent) setError("Network error while looking up customer.");
      return null;
    } finally {
      if (!silent) setLoadingLookup(false);
      else setAutoFetching(false);
    }
  };

  // Auto-fetch customer name, cashback balance & ALL gamification coupons as user types phone
  useEffect(() => {
    if (!open || step !== "LOOKUP") return;
    const digits = phoneInput.replace(/\D/g, "");
    if (digits.length < 10) {
      if (digits.length < 7) {
        setLookupStatus(null);
        lastAutoPhoneRef.current = "";
      }
      return;
    }
    if (lastAutoPhoneRef.current === fullPhone) return;
    const timer = window.setTimeout(() => {
      lastAutoPhoneRef.current = fullPhone;
      void fetchLookupData(fullPhone, true);
    }, 280);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step, phoneInput, dialCode, fullPhone, orderType]);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (fullPhone.replace(/\D/g, "").length < 7) {
      setError("Please enter a valid mobile number.");
      return;
    }
    const result = await fetchLookupData(fullPhone, false);
    if (!result) return;
    setSelectedCouponIds([]);
    setCashbackToRedeem(0);
    setCustomCashbackText("0");
    // Always show all coupons so merchant immediately sees won/redeemed/expired coupons
    setCouponFilter(
      result.fetchedCoupons.some((c) => c.redemptionStatus === "ACTIVE") ? "ACTIVE" : "ALL"
    );
    setShowHistory(false);
    setStep("REDEEM");
  };

  const toggleCoupon = (entryId: string) => {
    setError(null);
    setSelectedCouponIds((prev) =>
      prev.includes(entryId) ? prev.filter((id) => id !== entryId) : [...prev, entryId]
    );
  };

  const handleApplyManualCoupon = () => {
    const code = manualCouponCode.trim().toUpperCase();
    if (!code) return;
    setError(null);
    const match = coupons.find((c) => c.couponCode.toUpperCase() === code);
    if (!match) {
      setError(`Coupon "${code}" was not found for this phone number.`);
      return;
    }
    if (match.redemptionStatus !== "ACTIVE") {
      setError(`Coupon "${code}" is ${match.redemptionStatus.toLowerCase()} and cannot be redeemed.`);
      return;
    }
    if (!selectedCouponIds.includes(match.entryId)) {
      setSelectedCouponIds((prev) => [...prev, match.entryId]);
    }
    setManualCouponCode("");
  };

  const setCashbackValue = (val: number) => {
    const clamped = roundCashback(Math.max(0, Math.min(maxCashbackRedeemable, val)));
    setCashbackToRedeem(clamped);
    setCustomCashbackText(String(clamped));
  };

  const handleSendOtp = async () => {
    if (!hasSelection) {
      setError("Select at least one coupon or enter cashback to redeem.");
      return;
    }
    setSendingOtp(true);
    setError(null);
    setWaNote(null);
    try {
      const res = await fetch("/api/loyalty/quick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_otp",
          phone: fullPhone,
          customerName: customerName.trim() || null,
          billAmount,
          cashbackAmount: cashbackToRedeem,
          couponEntryIds: selectedCouponIds,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Could not send redemption OTP.");
        return;
      }
      setStageId(json.stageId);
      setCooldown(json.resendCooldownSec ?? 60);
      setDevOtpPreview(json.devOtpPreview ?? null);
      if (json.whatsappStatus === "SENT") {
        setWaNote("4-digit OTP sent to customer on WhatsApp.");
      } else if (json.whatsappStatus === "NOT_CONFIGURED") {
        setWaNote("WhatsApp is not connected — use the local dev OTP below.");
      } else {
        setWaNote(json.whatsappError || "WhatsApp delivery failed; retry after cooldown.");
      }
      setOtpDigits(["", "", "", ""]);
      setStep("OTP");
    } catch {
      setError("Network error while sending OTP.");
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtp = async (code: string) => {
    if (!stageId || code.length !== 4) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await fetch("/api/loyalty/quick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify_and_redeem",
          phone: fullPhone,
          stageId,
          otp: code,
          customerName: customerName.trim() || null,
          billAmount,
          cashbackAmount: cashbackToRedeem,
          couponEntryIds: selectedCouponIds,
          orderType,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Invalid OTP code.");
        return;
      }
      setReceipt({
        redeemedCoupons: json.redeemedCoupons ?? [],
        cashbackRedeemed: json.cashbackRedeemed ?? 0,
        cashbackEarned: json.cashbackEarned ?? 0,
        netPayable: json.netPayable ?? netPayable,
        whatsappStatus: json.whatsappStatus ?? "NOT_CONFIGURED",
      });
      setStep("SUCCESS");
    } catch {
      setError("Network error while verifying OTP.");
    } finally {
      setVerifying(false);
    }
  };

  const handleSettleWithoutRedeeming = async () => {
    if (billAmount <= 0) {
      onClose();
      return;
    }
    setSettlingOnly(true);
    setError(null);
    try {
      const res = await fetch("/api/loyalty/quick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "settle_only",
          phone: fullPhone,
          customerName: customerName.trim() || null,
          billAmount,
          orderType,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Could not settle bill.");
        return;
      }
      setReceipt({
        redeemedCoupons: [],
        cashbackRedeemed: 0,
        cashbackEarned: json.cashbackEarned ?? 0,
        netPayable: billAmount,
        whatsappStatus: json.whatsappStatus ?? "NOT_CONFIGURED",
      });
      setStep("SUCCESS");
    } catch {
      setError("Network error while settling bill.");
    } finally {
      setSettlingOnly(false);
    }
  };

  const handleOtpDigit = (index: number, value: string) => {
    const clean = value.replace(/\D/g, "").slice(-1);
    const next = [...otpDigits];
    next[index] = clean;
    setOtpDigits(next);
    if (clean && index < 3) otpRefs.current[index + 1]?.focus();
    const joined = next.join("");
    if (joined.length === 4) void handleVerifyOtp(joined);
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  if (!open || !mounted) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-loyalty-title"
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[#1A0B3E]/55 p-3 backdrop-blur-[5px] sm:p-4"
      onClick={() => !verifying && !sendingOtp && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="jelly-surface jelly-modal-sheet flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden"
      >
        {/* Glossy Candy Modal Header */}
        <div
          className="relative flex items-center justify-between gap-3 px-5 py-4"
          style={{
            background:
              step === "REDEEM" || step === "OTP"
                ? "radial-gradient(ellipse 75% 48% at 15% 0%, rgba(255,255,255,0.42) 0%, transparent 65%), linear-gradient(128deg, #10b981 0%, #0d9488 46%, #7c3aed 100%)"
                : step === "SUCCESS"
                  ? "radial-gradient(ellipse 75% 48% at 15% 0%, rgba(255,255,255,0.5) 0%, transparent 65%), linear-gradient(128deg, #34d399 0%, #10b981 55%, #059669 100%)"
                  : "radial-gradient(ellipse 80% 48% at 18% 0%, rgba(255,255,255,0.98) 0%, transparent 68%), linear-gradient(135deg, #f3e8ff 0%, #fce7f3 50%, #ecfdf5 100%)",
          }}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {step === "REDEEM" && (
              <button
                type="button"
                aria-label="Back to lookup"
                onClick={() => {
                  setStep("LOOKUP");
                  setError(null);
                }}
                className="jelly-cta-pill flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/60 bg-white/25 text-white backdrop-blur-sm"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div className="min-w-0">
              <h2
                id="quick-loyalty-title"
                className={`jelly-text-display text-[22px] leading-tight ${
                  step === "REDEEM" || step === "OTP" || step === "SUCCESS"
                    ? "text-white drop-shadow-[0_2px_6px_rgba(36,11,82,0.28)]"
                    : "text-[#240B52]"
                }`}
              >
                {step === "LOOKUP"
                  ? "Quick Loyalty"
                  : step === "REDEEM"
                    ? "Redeem Loyalty"
                    : step === "OTP"
                      ? "Verify Redemption OTP"
                      : "Settlement Complete!"}
              </h2>
              {(step === "REDEEM" || step === "OTP") && (
                <p className="truncate text-[11.5px] font-semibold text-white/90">
                  {customerName.trim() || customer?.customerName || "Customer"} · {fullPhone}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {step === "LOOKUP" && (
              <span className="jelly-pill jelly-pill-sans inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-extrabold text-emerald-700">
                <Heart className="h-3 w-3 fill-pink-500 text-pink-500" />
                Loyalty
              </span>
            )}
            <button
              type="button"
              aria-label="Close Quick Loyalty"
              disabled={verifying || sendingOtp}
              onClick={onClose}
              className={`jelly-cta-pill flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition ${
                step === "REDEEM" || step === "OTP" || step === "SUCCESS"
                  ? "border border-white/50 bg-white/25 text-white backdrop-blur-sm"
                  : "jelly-btn-icon text-slate-600"
              }`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {error && (
            <div
              role="alert"
              className="jelly-card-rose flex items-start gap-2 rounded-2xl px-3.5 py-2.5 text-[11.5px] font-semibold text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: LOOKUP (Image 1) */}
          {step === "LOOKUP" && (
            <form id="quick-loyalty-lookup-form" onSubmit={handleLookup} className="space-y-4">
              <div className="jelly-card-mint jelly-card-enter rounded-3xl p-4" style={{ "--je-delay": "0ms" } as React.CSSProperties}>
                <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700">
                  Running At
                </p>
                <div className="mt-1.5 flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-emerald-400 to-teal-500 text-white shadow-sm">
                    <User className="h-4 w-4" />
                  </span>
                  <p className="text-sm font-extrabold text-[#240B52]">{resolvedBusiness}</p>
                </div>
                <p className="mt-1.5 text-[11px] font-medium text-emerald-950/75">
                  Rewards, Spin &amp; Win coupons, and cashback are available at this business.
                </p>
              </div>

              <div>
                <label className="mb-1 block font-bold text-[#240B52]">
                  Mobile Number <span className="text-rose-500">*</span>
                </label>
                <div className="flex gap-2">
                  <select
                    aria-label="Country code"
                    value={dialCode}
                    onChange={(e) => setDialCode(e.target.value)}
                    className="jelly-input w-[110px] shrink-0 rounded-2xl px-2.5 py-3 text-xs"
                  >
                    {COUNTRY_DIAL_CODES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="tel"
                    required
                    autoFocus
                    value={phoneInput}
                    onChange={(e) => {
                      setPhoneInput(e.target.value);
                      nameEditedRef.current = false;
                    }}
                    onBlur={() => {
                      if (phoneInput.replace(/\D/g, "").length >= 7 && lastAutoPhoneRef.current !== fullPhone) {
                        lastAutoPhoneRef.current = fullPhone;
                        void fetchLookupData(fullPhone, true);
                      }
                    }}
                    placeholder="Enter mobile number"
                    className="jelly-input min-w-0 flex-1 rounded-2xl px-3.5 py-3 text-sm"
                  />
                </div>
                {autoFetching && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-violet-600">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Fetching customer name &amp; coupons...
                  </p>
                )}
                {!autoFetching && lookupStatus && (
                  <div
                    className={`mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-xl px-3 py-1.5 text-[11px] font-bold ${
                      lookupStatus.found
                        ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                        : "bg-slate-50 text-slate-500 ring-1 ring-slate-200"
                    }`}
                  >
                    {lookupStatus.found ? (
                      <>
                        <span>✓ {lookupStatus.name || "Customer found"}</span>
                        <span>·</span>
                        <span>
                          {lookupStatus.activeCoupons} active coupon{lookupStatus.activeCoupons === 1 ? "" : "s"}
                          {lookupStatus.totalCoupons > lookupStatus.activeCoupons
                            ? ` (${lookupStatus.totalCoupons} total)`
                            : ""}
                        </span>
                        <span>·</span>
                        <span>
                          {formatMajorMoney(lookupStatus.cashbackBalance, resolvedCurrency, resolvedLocale)} cashback
                        </span>
                      </>
                    ) : (
                      <span>New customer — no saved name or coupons yet.</span>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block font-bold text-[#240B52]">
                  Customer Name <span className="font-normal text-slate-400">(auto-fetched)</span>
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => {
                      nameEditedRef.current = true;
                      setCustomerName(e.target.value);
                    }}
                    placeholder="Customer name"
                    className="jelly-input w-full rounded-2xl py-3 pr-3.5 pl-10 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-bold text-[#240B52]">
                    Total Bill Amount (Rs.)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={billInput}
                    onChange={(e) => setBillInput(e.target.value)}
                    placeholder="Enter total bill amount"
                    className="jelly-input w-full rounded-2xl px-3.5 py-3 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-[#240B52]">Order Type</label>
                  <select
                    value={orderType}
                    onChange={(e) => setOrderType(e.target.value as LoyaltyOrderType)}
                    className="jelly-input w-full rounded-2xl px-2.5 py-3 text-xs"
                  >
                    <option value="DINE_IN">Dine-In</option>
                    <option value="TAKEAWAY">Takeaway</option>
                    <option value="DELIVERY">Delivery</option>
                  </select>
                </div>
              </div>
            </form>
          )}

          {/* STEP 2: REDEEM LOYALTY + ALL COUPONS (Image 3) */}
          {step === "REDEEM" && customer && (
            <>
              {/* Cashback Summary Card */}
              <div className="jelly-card-mint jelly-card-enter space-y-3 rounded-3xl p-4" style={{ "--je-delay": "0ms" } as React.CSSProperties}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700">
                      Customer Loyalty
                    </p>
                    <h3 className="text-base font-extrabold text-[#240B52]">
                      Cashback Summary
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowHistory((h) => !h)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                    >
                      <History className="h-3.5 w-3.5" />
                      {showHistory ? "Hide History" : "History"}
                    </button>
                    <Wallet className="h-5 w-5 text-emerald-600" />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-2.5">
                    <p className="text-[10px] font-bold text-emerald-800">Available</p>
                    <p className="mt-0.5 text-sm font-black text-emerald-700 tabular-nums">
                      {formatMajorMoney(customer.cashbackBalance, resolvedCurrency, resolvedLocale)}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-2.5">
                    <p className="text-[10px] font-bold text-slate-500">Total earned</p>
                    <p className="mt-0.5 text-sm font-black text-[#240B52] tabular-nums">
                      {formatMajorMoney(customer.totalCashbackEarned, resolvedCurrency, resolvedLocale)}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-2.5">
                    <p className="text-[10px] font-bold text-slate-500">Total redeemed</p>
                    <p className="mt-0.5 text-sm font-black text-[#240B52] tabular-nums">
                      {formatMajorMoney(customer.totalCashbackRedeemed, resolvedCurrency, resolvedLocale)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 divide-x divide-slate-200 rounded-xl bg-slate-50 px-2 py-2.5 text-center">
                  <div>
                    <p className="text-[10px] text-slate-500">Total bill</p>
                    <p className="text-xs font-extrabold text-[#240B52] tabular-nums">
                      {formatMajorMoney(billAmount, resolvedCurrency, resolvedLocale)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">Redeeming</p>
                    <p className="text-xs font-extrabold text-pink-600 tabular-nums">
                      {formatMajorMoney(cashbackToRedeem, resolvedCurrency, resolvedLocale)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">Customer pays</p>
                    <p className="text-xs font-extrabold text-emerald-700 tabular-nums">
                      {formatMajorMoney(netPayable, resolvedCurrency, resolvedLocale)}
                    </p>
                  </div>
                </div>

                {maxCashbackRedeemable > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-[10.5px] font-bold text-slate-600">Redeem cashback:</span>
                    <input
                      type="number"
                      min={0}
                      max={maxCashbackRedeemable}
                      step="any"
                      value={customCashbackText}
                      onChange={(e) => {
                        setCustomCashbackText(e.target.value);
                        const num = Number(e.target.value);
                        if (Number.isFinite(num)) {
                          setCashbackToRedeem(
                            roundCashback(Math.max(0, Math.min(maxCashbackRedeemable, num)))
                          );
                        }
                      }}
                      className="w-24 rounded-xl border border-emerald-200 bg-white px-2.5 py-1 text-xs font-bold tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => setCashbackValue(maxCashbackRedeemable)}
                      className="cursor-pointer rounded-full bg-emerald-100 px-2.5 py-1 text-[10.5px] font-extrabold text-emerald-800 hover:bg-emerald-200"
                    >
                      Use Max ({formatMajorMoney(maxCashbackRedeemable, resolvedCurrency, resolvedLocale)})
                    </button>
                    {cashbackToRedeem > 0 && (
                      <button
                        type="button"
                        onClick={() => setCashbackValue(0)}
                        className="cursor-pointer text-[10.5px] font-bold text-slate-500 underline"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                )}

                {showHistory && (
                  <div className="max-h-40 space-y-1.5 overflow-y-auto border-t border-slate-100 pt-2.5">
                    {customer.transactions && customer.transactions.length > 0 ? (
                      customer.transactions.slice(0, 8).map((tx) => (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-1.5 text-[11px]"
                        >
                          <span className="text-slate-600">
                            {tx.type === "EARN" ? "Earned" : "Redeemed"} ·{" "}
                            {new Date(tx.createdAt).toLocaleDateString()}
                          </span>
                          <span
                            className={`font-extrabold ${
                              tx.type === "EARN" ? "text-emerald-600" : "text-rose-600"
                            }`}
                          >
                            {tx.type === "EARN" ? "+" : "-"}
                            {formatMajorMoney(tx.amount, resolvedCurrency, resolvedLocale)}
                          </span>
                        </div>
                      ))
                    ) : (
                      <p className="py-2 text-center text-[11px] text-slate-400">
                        No cashback history yet.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Coupons & Offers Card — ALL customer coupons */}
              <div className="jelly-card-violet jelly-card-enter space-y-3 rounded-3xl p-4" style={{ "--je-delay": "60ms" } as React.CSSProperties}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-extrabold text-[#240B52]">
                      Coupons &amp; offers{" "}
                      <span className="text-xs font-bold text-emerald-600">
                        {activeCoupons.length} active
                      </span>
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      All Spin &amp; Win / Jelly Pop coupons linked to this number.
                    </p>
                  </div>
                  <Ticket className="h-5 w-5 text-emerald-600" />
                </div>

                {/* Manual Coupon Code Input */}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualCouponCode}
                    onChange={(e) => setManualCouponCode(e.target.value)}
                    placeholder="Enter coupon code"
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs uppercase outline-none focus:border-emerald-500 focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={handleApplyManualCoupon}
                    className="cursor-pointer rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700"
                  >
                    Apply
                  </button>
                </div>

                {/* Toggle Active vs All Coupons */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCouponFilter("ACTIVE")}
                      className={`cursor-pointer rounded-full px-3 py-1 text-[10.5px] font-extrabold ${
                        couponFilter === "ACTIVE"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      Eligible ({activeCoupons.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCouponFilter("ALL")}
                      className={`cursor-pointer rounded-full px-3 py-1 text-[10.5px] font-extrabold ${
                        couponFilter === "ALL"
                          ? "bg-violet-100 text-violet-800"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      All Coupons ({coupons.length})
                    </button>
                  </div>
                  {selectedCouponIds.length > 0 && (
                    <span className="text-[10.5px] font-extrabold text-pink-600">
                      {selectedCouponIds.length} selected
                    </span>
                  )}
                </div>

                {visibleCoupons.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/80 px-4 py-6 text-center text-[11.5px] text-slate-500">
                    {coupons.length === 0
                      ? "No gamification coupons found for this phone number yet."
                      : "No active coupons right now. Switch to All Coupons to view past rewards."}
                  </div>
                ) : (
                  <div className="max-h-56 space-y-2 overflow-y-auto pr-0.5">
                    {visibleCoupons.map((c) => {
                      const isSelected = selectedCouponIds.includes(c.entryId);
                      const isActive = c.redemptionStatus === "ACTIVE";
                      return (
                        <div
                          key={c.entryId}
                          className={`flex items-center justify-between gap-2.5 rounded-2xl border-2 p-3 transition ${
                            isSelected
                              ? "border-emerald-500 bg-emerald-50/70"
                              : "border-slate-100 bg-slate-50/60"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                              style={{ backgroundColor: c.sliceColor }}
                            >
                              <Gift className="h-4 w-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-extrabold text-[#240B52]">
                                {c.rewardLabel}
                              </p>
                              <p className="truncate text-[10px] text-slate-500">
                                <span className="font-mono font-bold text-violet-700">
                                  {c.couponCode}
                                </span>{" "}
                                · {c.campaignName}
                              </p>
                              <p className="text-[10px] text-slate-400">
                                {c.expiresAt
                                  ? `Valid till ${new Date(c.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`
                                  : `Won ${new Date(c.spunAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`}
                              </p>
                            </div>
                          </div>

                          {isActive ? (
                            <button
                              type="button"
                              onClick={() => toggleCoupon(c.entryId)}
                              className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-[11px] font-extrabold transition ${
                                isSelected
                                  ? "bg-emerald-600 text-white"
                                  : "bg-white text-emerald-700 ring-1 ring-emerald-300 hover:bg-emerald-50"
                              }`}
                            >
                              {isSelected ? (
                                <>
                                  <Check className="h-3.5 w-3.5" />
                                  Applied
                                </>
                              ) : (
                                "Select"
                              )}
                            </button>
                          ) : (
                            <span
                              className={`shrink-0 rounded-full px-2.5 py-1 text-[9.5px] font-black uppercase ${
                                c.redemptionStatus === "REDEEMED"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {c.redemptionStatus}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {/* STEP 3: 4-DIGIT OTP VERIFICATION */}
          {step === "OTP" && (
            <div className="space-y-4 py-2 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                <ShieldCheck className="h-7 w-7" />
              </div>
              <div>
                <p className="text-sm font-extrabold text-[#240B52]">
                  Enter 4-digit OTP sent to {fullPhone}
                </p>
                <p className="mt-1 text-[11.5px] text-slate-500">
                  Redeeming{" "}
                  {selectedCoupons.length > 0
                    ? `${selectedCoupons.map((c) => c.couponCode).join(", ")}`
                    : ""}
                  {selectedCoupons.length > 0 && cashbackToRedeem > 0 ? " + " : ""}
                  {cashbackToRedeem > 0
                    ? `${formatMajorMoney(cashbackToRedeem, resolvedCurrency, resolvedLocale)} cashback`
                    : ""}
                </p>
                {waNote && <p className="mt-1 text-[11px] font-semibold text-emerald-700">{waNote}</p>}
              </div>

              {devOtpPreview && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Local Dev Test OTP: <strong className="tracking-widest">{devOtpPreview}</strong>
                </div>
              )}

              <div className="flex justify-center gap-3">
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      otpRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={digit}
                    onChange={(e) => handleOtpDigit(idx, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                    className="jelly-otp-box h-14 w-12 rounded-2xl text-center text-2xl font-black"
                  />
                ))}
              </div>

              <div className="flex items-center justify-between px-2 pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setStep("REDEEM");
                    setError(null);
                  }}
                  className="cursor-pointer font-bold text-slate-500 hover:text-slate-800"
                >
                  Change selection
                </button>
                <button
                  type="button"
                  disabled={cooldown > 0 || sendingOtp}
                  onClick={() => void handleSendOtp()}
                  className="inline-flex cursor-pointer items-center gap-1 font-bold text-emerald-700 disabled:text-slate-400"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${sendingOtp ? "animate-spin" : ""}`} />
                  {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend OTP"}
                </button>
              </div>
            </div>
          )}

          {/* STEP 4: SUCCESS RECEIPT */}
          {step === "SUCCESS" && receipt && (
            <div className="jelly-reward-pop relative space-y-4 py-3 text-center">
              <ConfettiBurst active />
              <div className="relative mx-auto flex h-18 w-18 items-center justify-center">
                <span
                  aria-hidden="true"
                  className="jelly-win-halo absolute inset-0 rounded-full"
                  style={{
                    background:
                      "radial-gradient(circle, rgba(52,211,153,0.5) 0%, rgba(16,185,129,0) 72%)",
                  }}
                />
                <div className="relative flex h-16 w-16 items-center justify-center rounded-full border-4 border-white bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-lg">
                  <CheckCircle2 className="h-9 w-9" />
                </div>
              </div>
              <div>
                <h3 className="jelly-text-display text-2xl text-[#240B52]">All Done!</h3>
                <p className="mt-1 text-xs text-slate-600">
                  Loyalty updated for <strong>{customerName || fullPhone}</strong>.
                </p>
              </div>
              <div className="space-y-2 rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4 text-left text-xs">
                {receipt.redeemedCoupons.length > 0 && (
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-slate-600">Coupons Redeemed</span>
                    <span className="text-right font-mono font-extrabold text-emerald-800">
                      {receipt.redeemedCoupons.map((c) => c.couponCode).join(", ")}
                    </span>
                  </div>
                )}
                {receipt.cashbackRedeemed > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Cashback Redeemed</span>
                    <span className="font-extrabold text-pink-600">
                      -{formatMajorMoney(receipt.cashbackRedeemed, resolvedCurrency, resolvedLocale)}
                    </span>
                  </div>
                )}
                {receipt.cashbackEarned > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Cashback Earned</span>
                    <span className="font-extrabold text-emerald-700">
                      +{formatMajorMoney(receipt.cashbackEarned, resolvedCurrency, resolvedLocale)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-emerald-200/70 pt-2">
                  <span className="font-bold text-[#240B52]">Customer Pays</span>
                  <span className="text-sm font-black text-[#240B52]">
                    {formatMajorMoney(receipt.netPayable, resolvedCurrency, resolvedLocale)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Actions */}
        <div className="border-t border-violet-100/80 bg-white/85 px-5 py-4 backdrop-blur-sm">
          {step === "LOOKUP" && (
            <button
              type="submit"
              form="quick-loyalty-lookup-form"
              disabled={loadingLookup}
              className="jelly-pill-mint jelly-pill-sans jelly-cta-pill jelly-btn-shimmer relative flex w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-full py-3.5 text-sm font-black text-white disabled:opacity-60"
            >
              {loadingLookup ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CreditCard className="h-4 w-4" />
              )}
              <span>{loadingLookup ? "Checking Loyalty..." : "Proceed to Payments"}</span>
            </button>
          )}

          {step === "REDEEM" && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={settlingOnly || sendingOtp}
                onClick={() => void handleSettleWithoutRedeeming()}
                className="jelly-pill jelly-pill-sans flex cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 py-3 text-xs font-extrabold text-emerald-800 disabled:opacity-55"
              >
                {settlingOnly ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Wallet className="h-4 w-4 text-emerald-600" />
                )}
                <span>
                  {billAmount > 0
                    ? `Continue · ${formatMajorMoney(billAmount, resolvedCurrency, resolvedLocale)}`
                    : "Close"}
                </span>
              </button>
              <button
                type="button"
                disabled={!hasSelection || sendingOtp || settlingOnly}
                onClick={() => void handleSendOtp()}
                className="cielora-gradient-btn jelly-cta-pill jelly-btn-shimmer relative flex cursor-pointer items-center justify-center gap-1.5 overflow-hidden rounded-full px-3 py-3 text-xs font-extrabold text-white disabled:opacity-45"
              >
                {sendingOtp ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                <span>
                  {hasSelection
                    ? `Send OTP & Redeem`
                    : "Select reward to redeem"}
                </span>
              </button>
            </div>
          )}

          {step === "OTP" && (
            <button
              type="button"
              disabled={verifying || otpDigits.join("").length !== 4}
              onClick={() => void handleVerifyOtp(otpDigits.join(""))}
              className="jelly-pill-mint jelly-pill-sans jelly-cta-pill jelly-btn-shimmer relative flex w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-full py-3.5 text-sm font-black text-white disabled:opacity-50"
            >
              {verifying ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>{verifying ? "Verifying..." : "Verify OTP & Redeem"}</span>
            </button>
          )}

          {step === "SUCCESS" && (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={resetAll}
                className="jelly-pill jelly-pill-sans flex cursor-pointer items-center justify-center gap-1.5 rounded-full py-3 text-xs font-extrabold text-[#240B52]"
              >
                <Coins className="h-4 w-4 text-violet-600" />
                New Customer
              </button>
              <button
                type="button"
                onClick={() => {
                  resetAll();
                  onClose();
                }}
                className="jelly-pill-mint jelly-pill-sans jelly-cta-pill cursor-pointer rounded-full py-3 text-xs font-black text-white"
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
