"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Coins,
  History,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  applyRealtimeCustomerLoyaltyUpdate,
  getCustomerLoyaltyFast,
  peekCachedCustomerLoyalty,
  subscribeLoyaltyStream,
} from "@/lib/loyalty-client";
import {
  computeDynamicPresets,
  formatMajorMoney,
  normalizeLoyaltyPhone,
  roundCashback,
  type CustomerLoyaltyView,
  type LoyaltyOrderType,
} from "@/lib/loyalty-shared";

interface LoyaltyRedemptionDialogProps {
  open: boolean;
  onClose: () => void;
  phone: string;
  customerName?: string;
  currentOrderTotal: number;
  orderType?: LoyaltyOrderType;
  orderRef?: string;
  programId?: string | null;
  currency: string;
  locale: string;
  onDiscountApplied: (
    discountAmount: number,
    stageId: string,
    pointsToRedeem: number
  ) => void;
}

export function LoyaltyRedemptionDialog({
  open,
  onClose,
  phone,
  customerName,
  currentOrderTotal,
  orderType = "DINE_IN",
  orderRef,
  programId,
  currency,
  locale,
  onDiscountApplied,
}: LoyaltyRedemptionDialogProps) {
  const [customer, setCustomer] = useState<CustomerLoyaltyView | null>(null);
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<"AMOUNT" | "OTP" | "HISTORY">("AMOUNT");
  const [amount, setAmount] = useState(0);
  const [customOpen, setCustomOpen] = useState(false);
  const [customText, setCustomText] = useState("");
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [stageId, setStageId] = useState<string | null>(null);
  const [otpDigits, setOtpDigits] = useState(["", "", "", ""]);
  const [cooldown, setCooldown] = useState(0);
  const [devOtpPreview, setDevOtpPreview] = useState<string | null>(null);
  const [waNote, setWaNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  const normPhone = normalizeLoyaltyPhone(phone);
  const balance = customer?.cashbackBalance ?? 0;
  const maxRedeemable = useMemo(
    () => roundCashback(Math.max(0, Math.min(balance, currentOrderTotal))),
    [balance, currentOrderTotal]
  );
  const presets = useMemo(() => computeDynamicPresets(maxRedeemable), [maxRedeemable]);

  useEffect(() => {
    if (!open) return;
    setStep("AMOUNT");
    setError(null);
    setWaNote(null);
    setDevOtpPreview(null);
    setOtpDigits(["", "", "", ""]);
    setStageId(null);
    setCustomOpen(false);

    // Zero-delay cache open
    const cached = peekCachedCustomerLoyalty(phone);
    if (cached) {
      setCustomer(cached);
      const maxC = roundCashback(Math.max(0, Math.min(cached.cashbackBalance, currentOrderTotal)));
      setAmount(Math.min(maxC, cached.cashbackBalance > 0 ? Math.max(0, maxC) : 0));
    } else {
      setLoading(true);
    }

    getCustomerLoyaltyFast(phone, { orderType, force: true })
      .then((fresh) => {
        if (fresh) {
          setCustomer(fresh);
          const maxF = roundCashback(Math.max(0, Math.min(fresh.cashbackBalance, currentOrderTotal)));
          setAmount((prev) => (prev > 0 ? Math.min(prev, maxF) : maxF));
        }
      })
      .finally(() => setLoading(false));
  }, [open, phone, orderType, currentOrderTotal]);

  // Listen to live 'loyalty:updated' events
  useEffect(() => {
    if (!open) return;
    return subscribeLoyaltyStream((payload) => {
      if (normalizeLoyaltyPhone(payload.customerPhone) !== normPhone) return;
      setCustomer((prev) =>
        prev
          ? {
              ...prev,
              cashbackBalance: payload.cashbackBalance,
              totalCashbackEarned: payload.totalCashbackEarned,
              totalCashbackRedeemed: payload.totalCashbackRedeemed,
              totalVisits: payload.totalVisits,
              timestamp: payload.timestamp,
            }
          : prev
      );
    });
  }, [open, normPhone]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setInterval(() => {
      setCooldown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldown]);

  useEffect(() => {
    if (step === "OTP") {
      const t = window.setTimeout(() => otpRefs.current[0]?.focus(), 80);
      return () => window.clearTimeout(t);
    }
  }, [step]);

  if (!open) return null;

  const adjustAmount = (delta: number) => {
    setError(null);
    setAmount((prev) => roundCashback(Math.max(0, Math.min(maxRedeemable, prev + delta))));
  };

  const applyCustomAmount = () => {
    const parsed = Number(customText);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError("Enter a valid positive amount.");
      return;
    }
    setAmount(roundCashback(Math.min(maxRedeemable, parsed)));
    setCustomOpen(false);
    setCustomText("");
    setError(null);
  };

  const handleSendOtp = async () => {
    if (amount <= 0 || amount > maxRedeemable) {
      setError("Choose a valid redemption amount.");
      return;
    }
    setSendingOtp(true);
    setError(null);
    setWaNote(null);
    try {
      const res = await fetch("/api/loyalty/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone,
          amount,
          programId: programId ?? null,
          orderRef: orderRef ?? null,
          customerName: customerName || customer?.customerName || null,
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
        setWaNote("OTP sent to customer on WhatsApp.");
      } else if (json.whatsappStatus === "NOT_CONFIGURED") {
        setWaNote("WhatsApp not connected — use the local test OTP below.");
      } else {
        setWaNote(json.whatsappError || "WhatsApp delivery failed. You can retry after cooldown.");
      }
      setOtpDigits(["", "", "", ""]);
      setStep("OTP");
    } finally {
      setSendingOtp(false);
    }
  };

  const verifyCode = async (code: string) => {
    if (!stageId || code.length !== 4) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await fetch("/api/loyalty/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, stageId, otp: code }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Invalid OTP code.");
        return;
      }
      // Optimistically reflect deducted balance locally until authoritative SSE arrives
      if (customer) {
        applyRealtimeCustomerLoyaltyUpdate({
          customerPhone: customer.customerPhone,
          customerName: customer.customerName,
          cashbackBalance: roundCashback(Math.max(0, customer.cashbackBalance - json.discountAmount)),
          totalCashbackEarned: customer.totalCashbackEarned,
          totalCashbackRedeemed: customer.totalCashbackRedeemed + json.discountAmount,
          totalVisits: customer.totalVisits,
          programName: customer.programName,
          isProgramActive: customer.isProgramActive,
          hasActiveCashback: customer.hasActiveCashback,
          orderTypes: customer.orderTypes,
          timestamp: new Date().toISOString(),
        });
      }
      onDiscountApplied(json.discountAmount, json.stageId, json.pointsToRedeem);
      onClose();
    } finally {
      setVerifying(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    const clean = value.replace(/\D/g, "").slice(-1);
    const next = [...otpDigits];
    next[index] = clean;
    setOtpDigits(next);
    if (clean && index < 3) {
      otpRefs.current[index + 1]?.focus();
    }
    const joined = next.join("");
    if (joined.length === 4) {
      verifyCode(joined);
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-purple-100 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-500 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-white/20">
              <Coins className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold leading-tight">
                {step === "OTP"
                  ? "Verify Redemption OTP"
                  : step === "HISTORY"
                    ? "Customer Cashback History"
                    : "Redeem Loyalty Cashback"}
              </h3>
              <p className="text-xs text-purple-100">
                {customer?.customerName || customerName || "Customer"} · {customer?.customerPhone || phone}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-white/80 transition hover:bg-white/15 hover:text-white"
            aria-label="Close loyalty dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          {loading && !customer ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-purple-600" />
              Checking balance...
            </div>
          ) : step === "HISTORY" ? (
            <div>
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Recent Transactions
                </span>
                <button
                  type="button"
                  onClick={() => setStep("AMOUNT")}
                  className="text-xs font-semibold text-purple-600 hover:text-purple-800"
                >
                  Back to Redeem
                </button>
              </div>
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {customer?.transactions && customer.transactions.length > 0 ? (
                  customer.transactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between rounded-2xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5"
                    >
                      <div>
                        <p className="text-xs font-semibold text-slate-800">
                          {tx.type === "EARN" ? "Cashback Earned" : "Cashback Redeemed"}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {tx.orderRef || "Order"} · {new Date(tx.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <span
                        className={`text-sm font-bold ${
                          tx.type === "EARN" ? "text-emerald-600" : "text-rose-600"
                        }`}
                      >
                        {tx.type === "EARN" ? "+" : "-"}
                        {formatMajorMoney(tx.amount, currency, locale)}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="py-8 text-center text-xs text-slate-400">
                    No cashback history yet for this customer.
                  </p>
                )}
              </div>
            </div>
          ) : step === "OTP" ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-50 text-purple-600">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  Enter 4-digit code to apply{" "}
                  <span className="text-purple-700">
                    {formatMajorMoney(amount, currency, locale)}
                  </span>{" "}
                  discount
                </p>
                {waNote && <p className="mt-1 text-xs text-slate-500">{waNote}</p>}
              </div>

              {devOtpPreview && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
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
                    onChange={(e) => handleOtpChange(idx, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                    className="h-14 w-12 rounded-2xl border-2 border-purple-200 bg-purple-50/40 text-center text-2xl font-bold text-slate-900 outline-none transition focus:border-purple-600 focus:bg-white"
                  />
                ))}
              </div>

              {error && (
                <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-between pt-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setStep("AMOUNT");
                    setError(null);
                  }}
                  className="font-semibold text-slate-500 hover:text-slate-800"
                >
                  Change amount
                </button>
                <button
                  type="button"
                  disabled={cooldown > 0 || sendingOtp}
                  onClick={handleSendOtp}
                  className="inline-flex items-center gap-1 font-semibold text-purple-600 hover:text-purple-800 disabled:text-slate-400"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${sendingOtp ? "animate-spin" : ""}`} />
                  {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend OTP"}
                </button>
              </div>

              <button
                type="button"
                disabled={verifying || otpDigits.join("").length !== 4}
                onClick={() => verifyCode(otpDigits.join(""))}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-500 py-3 text-sm font-bold text-white shadow-lg shadow-purple-200 transition hover:opacity-95 disabled:opacity-50"
              >
                {verifying ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Verify & Apply Discount
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Balance summary */}
              <div className="flex items-center justify-between rounded-2xl border border-purple-100 bg-gradient-to-br from-purple-50 to-fuchsia-50 p-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-purple-600">
                    Available Cashback
                  </p>
                  <p className="text-2xl font-black text-slate-900">
                    {formatMajorMoney(balance, currency, locale)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Max redeemable on this order:{" "}
                    <strong>{formatMajorMoney(maxRedeemable, currency, locale)}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStep("HISTORY")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-purple-700 shadow-sm transition hover:bg-purple-50"
                >
                  <History className="h-3.5 w-3.5" />
                  History
                </button>
              </div>

              {maxRedeemable <= 0 ? (
                <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4 text-center text-xs text-slate-500">
                  No redeemable cashback available for this order yet. Complete the order to earn cashback!
                </div>
              ) : (
                <>
                  {/* Stepper */}
                  <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-2">
                    <button
                      type="button"
                      onClick={() => adjustAmount(-10)}
                      className="flex h-11 w-14 items-center justify-center rounded-xl bg-slate-100 font-bold text-slate-700 transition hover:bg-slate-200"
                    >
                      <Minus className="h-4 w-4" />
                      <span className="ml-0.5 text-xs">10</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomOpen((o) => !o);
                        setCustomText(String(amount));
                      }}
                      className="text-center"
                      title="Click to enter custom amount"
                    >
                      <div className="text-2xl font-black text-purple-700">
                        {formatMajorMoney(amount, currency, locale)}
                      </div>
                      <div className="text-[10px] font-medium text-slate-400">
                        Tap to enter custom
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustAmount(10)}
                      className="flex h-11 w-14 items-center justify-center rounded-xl bg-purple-100 font-bold text-purple-700 transition hover:bg-purple-200"
                    >
                      <Plus className="h-4 w-4" />
                      <span className="ml-0.5 text-xs">10</span>
                    </button>
                  </div>

                  {customOpen && (
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={1}
                        max={maxRedeemable}
                        step="any"
                        value={customText}
                        onChange={(e) => setCustomText(e.target.value)}
                        placeholder={`Up to ${maxRedeemable}`}
                        className="flex-1 rounded-xl border border-purple-200 px-3 py-2 text-sm outline-none focus:border-purple-600"
                      />
                      <button
                        type="button"
                        onClick={applyCustomAmount}
                        className="rounded-xl bg-purple-600 px-4 py-2 text-xs font-bold text-white"
                      >
                        Set
                      </button>
                    </div>
                  )}

                  {/* Quick presets */}
                  <div className="flex flex-wrap gap-2">
                    {presets.map((val) => {
                      const isMax = Math.abs(val - maxRedeemable) < 0.01;
                      const active = Math.abs(amount - val) < 0.01;
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setAmount(val)}
                          className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                            active
                              ? "bg-purple-600 text-white shadow-sm"
                              : "border border-purple-100 bg-purple-50 text-purple-700 hover:bg-purple-100"
                          }`}
                        >
                          {isMax ? `Max (${formatMajorMoney(val, currency, locale)})` : formatMajorMoney(val, currency, locale)}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {error && (
                <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">
                  {error}
                </p>
              )}

              <button
                type="button"
                disabled={sendingOtp || maxRedeemable <= 0 || amount <= 0}
                onClick={handleSendOtp}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-500 py-3 text-sm font-bold text-white shadow-lg shadow-purple-200 transition hover:opacity-95 disabled:opacity-45"
              >
                {sendingOtp ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                Apply {formatMajorMoney(amount, currency, locale)} & Send OTP
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
