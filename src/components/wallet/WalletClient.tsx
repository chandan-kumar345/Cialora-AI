"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  Loader2,
  Megaphone,
  MessageCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import { useWorkspace } from "@/components/WorkspaceProvider";
import {
  formatCurrency,
  formatDate,
  getCurrencyMeta,
  toMinorUnits,
} from "@/lib/format";

interface WalletAccountView {
  id: string;
  currency: string;
  balanceCents: number;
  reservedCents: number;
  totalToppedUpCents: number;
  totalSpentCents: number;
}

interface WalletTx {
  id: string;
  type: string;
  status: string;
  amountCents: number;
  currency: string;
  balanceAfterCents: number;
  provider: string | null;
  description: string;
  createdAt: string;
}

interface WalletCaps {
  razorpayConfigured: boolean;
  razorpayKeyId: string | null;
  stripeConfigured: boolean;
  messagingPricing?: {
    currency: string;
    marketingRateCents: number;
    utilityRateCents: number;
    qrDeviceRateCents: number;
  };
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(true), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

const TX_TYPE_LABEL: Record<string, string> = {
  TOP_UP: "Top-Up",
  CAMPAIGN_MESSAGE_CHARGE: "Campaign Messages",
  AD_SPEND: "Paid Ad Spend",
  PLATFORM_FEE: "Platform Fee",
  RESERVE: "Ad Reserve",
  RELEASE: "Reserve Released",
};

export function WalletClient() {
  const { user } = useWorkspace();
  const [wallet, setWallet] = useState<WalletAccountView | null>(null);
  const [transactions, setTransactions] = useState<WalletTx[]>([]);
  const [caps, setCaps] = useState<WalletCaps | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"ALL" | "TOP_UP" | "CAMPAIGN" | "ADS">("ALL");

  const [topUpOpen, setTopUpOpen] = useState(false);
  const [amountMajor, setAmountMajor] = useState(
    user.currency === "INR" ? "500" : "25"
  );
  const [busyProvider, setBusyProvider] = useState<"razorpay" | "stripe" | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const currency = wallet?.currency || user.currency;
  const currencyMeta = getCurrencyMeta(currency);

  const loadWallet = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/wallet", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setWallet(data.wallet ?? null);
        setTransactions((data.transactions ?? []) as WalletTx[]);
        setCaps(data.capabilities ?? null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWallet();
  }, [loadWallet]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("topup") === "success") {
      setNotice({ type: "ok", text: "Payment received! Your wallet balance has been updated." });
    } else if (params.get("topup") === "cancelled") {
      setNotice({ type: "err", text: "Top-up was cancelled. No funds were charged." });
    }
  }, []);

  const filteredTx = useMemo(() => {
    return transactions.filter((tx) => {
      if (filter === "ALL") return true;
      if (filter === "TOP_UP") return tx.type === "TOP_UP";
      if (filter === "CAMPAIGN") return tx.type === "CAMPAIGN_MESSAGE_CHARGE";
      return tx.type === "AD_SPEND" || tx.type === "RESERVE" || tx.type === "RELEASE" || tx.type === "PLATFORM_FEE";
    });
  }, [transactions, filter]);

  const handleRazorpayTopUp = async () => {
    const val = Number(amountMajor || "0");
    const amountCents = Number.isFinite(val) ? toMinorUnits(val, currency) : 0;
    if (amountCents < 100) {
      setNotice({ type: "err", text: "Enter a valid top-up amount." });
      return;
    }
    setBusyProvider("razorpay");
    setNotice(null);
    try {
      const okScript = await loadRazorpayScript();
      if (!okScript || !window.Razorpay) {
        setNotice({ type: "err", text: "Could not load Razorpay checkout." });
        return;
      }
      const orderRes = await fetch("/api/wallet/topup/razorpay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountCents }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok) {
        setNotice({ type: "err", text: orderData.error ?? "Failed to create Razorpay order." });
        return;
      }
      const rzp = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency,
        name: "Cielora AI Wallet",
        description: "Campaign & Ads Prepaid Balance",
        order_id: orderData.orderId,
        prefill: { name: user.fullName, email: user.email },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          const verifyRes = await fetch("/api/wallet/topup/razorpay/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            }),
          });
          if (verifyRes.ok) {
            setNotice({ type: "ok", text: "Wallet topped up successfully!" });
            setTopUpOpen(false);
            await loadWallet();
          } else {
            const vData = await verifyRes.json().catch(() => ({}));
            setNotice({ type: "err", text: vData.error ?? "Payment verification failed." });
          }
        },
      });
      rzp.open();
    } catch {
      setNotice({ type: "err", text: "Network error starting Razorpay checkout." });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleStripeTopUp = async () => {
    const val = Number(amountMajor || "0");
    const amountCents = Number.isFinite(val) ? toMinorUnits(val, currency) : 0;
    if (amountCents < 100) {
      setNotice({ type: "err", text: "Enter a valid top-up amount." });
      return;
    }
    setBusyProvider("stripe");
    setNotice(null);
    try {
      const res = await fetch("/api/wallet/topup/stripe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountCents, returnPath: "/wallet" }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) {
        setNotice({ type: "err", text: data.error ?? "Failed to start Stripe checkout." });
        return;
      }
      window.location.href = data.url;
    } catch {
      setNotice({ type: "err", text: "Network error starting Stripe checkout." });
    } finally {
      setBusyProvider(null);
    }
  };

  const pricing = caps?.messagingPricing;
  const presets =
    currency === "INR" ? ["500", "1000", "2500", "5000"] : ["25", "50", "100", "250"];

  return (
    <div className="space-y-5 pb-12">
      {/* Candy Jelly Wallet Hero */}
      <div className="jelly-studio-canvas space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span className="flex h-13 w-13 items-center justify-center rounded-[20px] border-2 border-white bg-gradient-to-br from-emerald-400 via-teal-500 to-violet-600 text-white shadow-lg shadow-emerald-500/25">
              <Wallet className="h-6 w-6" strokeWidth={2.2} />
            </span>
            <div>
              <h1 className="jelly-text-display text-[26px] leading-tight text-[#1E103D] sm:text-[32px]">
                Wallet &amp; Billing
              </h1>
              <p className="text-xs font-semibold text-slate-600 sm:text-sm">
                Prepaid balance automatically debited per delivered WhatsApp Cloud API message.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadWallet}
              className="jelly-btn-icon cursor-pointer rounded-full p-2.5 text-violet-700"
              aria-label="Refresh wallet"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setTopUpOpen(true)}
              className="jelly-pill-mint inline-flex cursor-pointer items-center gap-2 rounded-full px-6 py-3 text-sm"
            >
              <Plus className="h-4 w-4" strokeWidth={2.8} />
              <span>Add Funds</span>
              <Sparkles className="h-4 w-4 text-amber-100" />
            </button>
          </div>
        </div>

        {/* Balance KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="jelly-card-mint rounded-[26px] p-4">
            <span className="text-[11px] font-extrabold uppercase tracking-wide text-emerald-800">
              Available Balance
            </span>
            <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums sm:text-3xl">
              {loading ? "—" : formatCurrency(wallet?.balanceCents ?? 0, currency, user.locale)}
            </div>
            <span className="mt-1 block text-[10.5px] font-semibold text-emerald-700">
              Ready for campaign sends &amp; ads
            </span>
          </div>

          <div className="jelly-card-amber rounded-[26px] p-4">
            <span className="text-[11px] font-extrabold uppercase tracking-wide text-amber-800">
              Reserved (Ads)
            </span>
            <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums sm:text-3xl">
              {loading ? "—" : formatCurrency(wallet?.reservedCents ?? 0, currency, user.locale)}
            </div>
            <span className="mt-1 block text-[10.5px] font-semibold text-amber-700">
              Held for active Meta ad budgets
            </span>
          </div>

          <div className="jelly-card-violet rounded-[26px] p-4">
            <span className="text-[11px] font-extrabold uppercase tracking-wide text-violet-700">
              Total Topped Up
            </span>
            <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums sm:text-3xl">
              {loading ? "—" : formatCurrency(wallet?.totalToppedUpCents ?? 0, currency, user.locale)}
            </div>
            <span className="mt-1 block text-[10.5px] font-semibold text-violet-600">
              Verified Razorpay &amp; Stripe deposits
            </span>
          </div>

          <div className="jelly-card-rose rounded-[26px] p-4">
            <span className="text-[11px] font-extrabold uppercase tracking-wide text-rose-700">
              Total Spent
            </span>
            <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums sm:text-3xl">
              {loading ? "—" : formatCurrency(wallet?.totalSpentCents ?? 0, currency, user.locale)}
            </div>
            <span className="mt-1 block text-[10.5px] font-semibold text-rose-600">
              Delivered messages &amp; settled ad spend
            </span>
          </div>
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-center justify-between rounded-2xl border-2 px-4 py-3 text-xs font-bold ${
            notice.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            {notice.text}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Per-Delivered-Message Pricing Row */}
      <div className="jelly-surface space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="jelly-text-display text-xl text-slate-900">
              Campaign Delivery Rates
            </h2>
            <p className="text-xs text-slate-600">
              Charged only for <strong>delivered</strong> messages — failed sends are never deducted.
            </p>
          </div>
          <Link
            href="/campaigns"
            className="jelly-pill inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs"
          >
            <Megaphone className="h-3.5 w-3.5 text-violet-600" />
            <span>Back to Campaigns</span>
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="jelly-card-rose rounded-[24px] p-4">
            <div className="flex items-center gap-2 text-xs font-extrabold text-rose-900">
              <MessageCircle className="h-4 w-4 text-rose-600" />
              <span>WhatsApp Marketing (Cloud API)</span>
            </div>
            <div className="mt-2 text-2xl font-black text-slate-900 tabular-nums">
              {formatCurrency(pricing?.marketingRateCents ?? (currency === "INR" ? 90 : 2), currency, user.locale)}
              <span className="text-xs font-bold text-slate-500"> / delivered</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-600">
              Promotional offers, launches &amp; approved Meta templates.
            </p>
          </div>

          <div className="jelly-card-sky rounded-[24px] p-4">
            <div className="flex items-center gap-2 text-xs font-extrabold text-sky-900">
              <ShieldCheck className="h-4 w-4 text-sky-600" />
              <span>WhatsApp Utility (Cloud API)</span>
            </div>
            <div className="mt-2 text-2xl font-black text-slate-900 tabular-nums">
              {formatCurrency(pricing?.utilityRateCents ?? (currency === "INR" ? 25 : 1), currency, user.locale)}
              <span className="text-xs font-bold text-slate-500"> / delivered</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-600">
              Order updates, booking alerts &amp; utility templates.
            </p>
          </div>

          <div className="jelly-card-mint rounded-[24px] p-4">
            <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-900">
              <Smartphone className="h-4 w-4 text-emerald-600" />
              <span>Linked QR Phone</span>
            </div>
            <div className="mt-2 text-2xl font-black text-emerald-700">
              {formatCurrency(0, currency, user.locale)}
              <span className="text-xs font-bold text-emerald-600"> / message</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-600">
              Uses your paired WhatsApp phone with zero wallet deduction.
            </p>
          </div>
        </div>
      </div>

      {/* Transaction Ledger */}
      <div className="jelly-surface space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="jelly-text-display text-xl text-slate-900">
              Wallet Ledger
            </h2>
            <p className="text-xs text-slate-500">
              Immutable audit trail of every top-up and delivered campaign charge.
            </p>
          </div>

          <div className="jelly-segmented inline-flex flex-wrap p-1">
            {(
              [
                { id: "ALL", label: "All" },
                { id: "TOP_UP", label: "Top-Ups" },
                { id: "CAMPAIGN", label: "Campaigns" },
                { id: "ADS", label: "Paid Ads" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-bold transition ${
                  filter === tab.id ? "jelly-pill-active text-white" : "text-slate-600"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-violet-600" />
          </div>
        ) : filteredTx.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-violet-200 bg-violet-50/40 px-6 py-12 text-center text-xs font-semibold text-slate-500">
            No wallet transactions yet. Top up to start sending approved WhatsApp Cloud API campaigns.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-violet-100 text-slate-500">
                  <th className="py-2.5 pr-3 font-extrabold">Type</th>
                  <th className="px-3 py-2.5 font-extrabold">Description</th>
                  <th className="px-3 py-2.5 font-extrabold">Date</th>
                  <th className="px-3 py-2.5 text-right font-extrabold">Amount</th>
                  <th className="py-2.5 pl-3 text-right font-extrabold">Balance After</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-violet-50">
                {filteredTx.map((tx) => {
                  const isCredit = tx.amountCents >= 0;
                  return (
                    <tr key={tx.id} className="hover:bg-violet-50/40">
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-bold ${
                            isCredit
                              ? "bg-emerald-100 text-emerald-800"
                              : tx.type === "CAMPAIGN_MESSAGE_CHARGE"
                                ? "bg-violet-100 text-violet-800"
                                : "bg-rose-100 text-rose-700"
                          }`}
                        >
                          {isCredit ? (
                            <ArrowDownLeft className="h-3 w-3" />
                          ) : (
                            <ArrowUpRight className="h-3 w-3" />
                          )}
                          <span>{TX_TYPE_LABEL[tx.type] ?? tx.type}</span>
                        </span>
                      </td>
                      <td className="px-3 py-3 font-bold text-slate-800">
                        {tx.description}
                        {tx.status !== "COMPLETED" && (
                          <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] text-amber-800">
                            {tx.status}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-slate-500 whitespace-nowrap">
                        {formatDate(tx.createdAt, user.timezone, user.locale)}
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-black tabular-nums whitespace-nowrap ${
                          isCredit ? "text-emerald-700" : "text-rose-600"
                        }`}
                      >
                        {isCredit ? "+" : ""}
                        {formatCurrency(tx.amountCents, tx.currency, user.locale)}
                      </td>
                      <td className="py-3 pl-3 text-right font-bold text-slate-700 tabular-nums whitespace-nowrap">
                        {formatCurrency(tx.balanceAfterCents, tx.currency, user.locale)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Funds Modal */}
      {topUpOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-xs"
            onClick={() => setTopUpOpen(false)}
          />
          <div className="jelly-surface relative z-10 w-full max-w-md space-y-4 rounded-[30px] p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="jelly-text-display text-2xl text-slate-900">
                  Add Wallet Funds
                </h2>
                <p className="text-xs text-slate-600">
                  Verified checkout in {currencyMeta.code} ({currencyMeta.symbol}).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTopUpOpen(false)}
                className="jelly-btn-icon rounded-full p-2 text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {presets.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setAmountMajor(p)}
                  className={`cursor-pointer rounded-full px-4 py-1.5 text-xs font-bold transition ${
                    amountMajor === p ? "jelly-pill-active text-white" : "jelly-pill text-slate-800"
                  }`}
                >
                  {currencyMeta.symbol}
                  {p}
                </button>
              ))}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-extrabold text-slate-800">
                Custom Amount ({currencyMeta.code})
              </label>
              <input
                type="number"
                min="1"
                step={currencyMeta.decimals === 0 ? "1" : "0.01"}
                value={amountMajor}
                onChange={(e) => setAmountMajor(e.target.value)}
                className="jelly-input w-full rounded-2xl px-4 py-3 text-base"
              />
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={busyProvider !== null || !caps?.razorpayConfigured}
                onClick={handleRazorpayTopUp}
                className="jelly-btn-violet flex w-full cursor-pointer items-center justify-center gap-2 rounded-full py-3 text-xs sm:text-sm disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busyProvider === "razorpay" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CreditCard className="h-4 w-4" />
                )}
                <span>
                  {caps?.razorpayConfigured
                    ? "Pay with Razorpay (UPI / Card)"
                    : "Razorpay not configured"}
                </span>
              </button>

              <button
                type="button"
                disabled={busyProvider !== null || !caps?.stripeConfigured}
                onClick={handleStripeTopUp}
                className="jelly-pill flex w-full cursor-pointer items-center justify-center gap-2 rounded-full py-3 text-xs sm:text-sm disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busyProvider === "stripe" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Wallet className="h-4 w-4 text-violet-600" />
                )}
                <span>
                  {caps?.stripeConfigured
                    ? "Pay with Stripe Checkout"
                    : "Stripe not configured"}
                </span>
              </button>

              {!caps?.razorpayConfigured && !caps?.stripeConfigured && (
                <p className="rounded-xl bg-amber-50 p-3 text-[11px] font-semibold text-amber-800">
                  Add <code>RAZORPAY_KEY_ID</code>/<code>RAZORPAY_KEY_SECRET</code> or{" "}
                  <code>STRIPE_SECRET_KEY</code> in Vercel environment variables to enable live payments.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
