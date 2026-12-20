"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BarChart2,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Link2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { ChannelBadge, StatusBadge } from "@/components/ChannelBadge";
import { useWorkspace } from "@/components/WorkspaceProvider";
import {
  formatCurrency,
  formatDate,
  formatNumber,
  getCurrencyMeta,
  toMinorUnits,
} from "@/lib/format";

interface AdCampaignItem {
  id: string;
  name: string;
  platform: string;
  objective: string;
  billingMode: string;
  syncStatus: string;
  status: string;
  adAccountId: string | null;
  metaCampaignId: string | null;
  dailyBudgetCents: number;
  lifetimeCapCents: number;
  reservedCents: number;
  billedSpendCents: number;
  spendCents: number;
  impressionsCount: number;
  clicksCount: number;
  conversionsCount: number;
  revenueCents: number;
  lastError: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
}

interface WalletAccountView {
  id: string;
  currency: string;
  balanceCents: number;
  reservedCents: number;
  totalToppedUpCents: number;
  totalSpentCents: number;
}

interface WalletTransactionItem {
  id: string;
  type: string;
  status: string;
  amountCents: number;
  currency: string;
  balanceAfterCents: number;
  provider: string;
  externalRef: string | null;
  description: string;
  createdAt: string;
}

interface AdsCapabilities {
  ownAccountConfigured: boolean;
  ownAccountId: string | null;
  ownAccountPageReady: boolean;
  facebookConnected: boolean;
  facebookName: string | null;
  instagramConnected: boolean;
  instagramName: string | null;
  prepaidMasterReady: boolean;
  prepaidMasterAccountId: string | null;
  razorpayConfigured: boolean;
  stripeConfigured: boolean;
  platformFeePercent: number;
  safetyBufferCents: number;
}

interface WalletCapabilities {
  razorpayConfigured: boolean;
  razorpayKeyId: string | null;
  stripeConfigured: boolean;
  platformFeePercent: number;
  safetyBufferCents: number;
}

type RazorpayHandlerResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type RazorpayInstance = {
  open: () => void;
  on: (event: string, cb: () => void) => void;
};

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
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

function billingModeLabel(mode: string) {
  if (mode === "PREPAID_WALLET") return "Prepaid Wallet";
  if (mode === "OWN_ACCOUNT") return "My Ad Account";
  return "Track Only";
}

function billingModeBadgeClass(mode: string) {
  if (mode === "PREPAID_WALLET") {
    return "bg-violet-50 text-violet-700 border-violet-200";
  }
  if (mode === "OWN_ACCOUNT") {
    return "bg-sky-50 text-sky-700 border-sky-200";
  }
  return "bg-slate-50 text-slate-600 border-slate-200";
}

function syncStatusBadgeClass(status: string) {
  if (status === "LIVE") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (status === "PAUSED_LOW_BALANCE") {
    return "bg-amber-50 text-amber-700 border-amber-200";
  }
  if (status === "ERROR") {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  if (status === "COMPLETED") {
    return "bg-slate-100 text-slate-700 border-slate-200";
  }
  return "bg-slate-50 text-slate-500 border-slate-200";
}

export default function AdsManagerPage() {
  const { user } = useWorkspace();
  const [ads, setAds] = useState<AdCampaignItem[]>([]);
  const [wallet, setWallet] = useState<WalletAccountView | null>(null);
  const [transactions, setTransactions] = useState<WalletTransactionItem[]>([]);
  const [capabilities, setCapabilities] = useState<AdsCapabilities | null>(null);
  const [walletCaps, setWalletCaps] = useState<WalletCapabilities | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [activeTab, setActiveTab] = useState<"campaigns" | "ledger">("campaigns");
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Add Funds modal state
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [topUpAmountMajor, setTopUpAmountMajor] = useState(
    user.currency === "INR" ? "1000" : "50"
  );
  const [topUpBusy, setTopUpBusy] = useState<"razorpay" | "stripe" | null>(null);
  const [topUpError, setTopUpError] = useState<string | null>(null);

  // Create ad form state
  const [billingMode, setBillingMode] = useState<
    "PREPAID_WALLET" | "OWN_ACCOUNT" | "TRACK_ONLY"
  >("TRACK_ONLY");
  const [name, setName] = useState("");
  const [platform, setPlatform] = useState("META_ADS");
  const [objective, setObjective] = useState("TRAFFIC");
  const [launchStatus, setLaunchStatus] = useState<"ACTIVE" | "PAUSED">("ACTIVE");
  const [budgetMajor, setBudgetMajor] = useState(
    user.currency === "INR" ? "300" : "20"
  );
  const [lifetimeCapMajor, setLifetimeCapMajor] = useState(
    user.currency === "INR" ? "1000" : "50"
  );
  const [placements, setPlacements] = useState<Array<"INSTAGRAM" | "FACEBOOK">>([
    "INSTAGRAM",
    "FACEBOOK",
  ]);
  const [headline, setHeadline] = useState("");
  const [primaryText, setPrimaryText] = useState("");
  const [destinationUrl, setDestinationUrl] = useState("");
  const [callToAction, setCallToAction] = useState("LEARN_MORE");
  const [mediaUrl, setMediaUrl] = useState("");
  const [countriesInput, setCountriesInput] = useState(user.country || "US");
  const [ageMin, setAgeMin] = useState("18");
  const [ageMax, setAgeMax] = useState("65");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const currencyMeta = getCurrencyMeta(user.currency);
  const walletCurrency = wallet?.currency || user.currency;

  const showNotice = useCallback((type: "success" | "error", text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((cur) => (cur?.text === text ? null : cur));
    }, 6000);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [adsRes, walletRes] = await Promise.all([
        fetch("/api/ads", { cache: "no-store" }),
        fetch("/api/wallet", { cache: "no-store" }),
      ]);
      if (adsRes.ok) {
        const data = await adsRes.json();
        setAds(data.ads ?? []);
        if (data.wallet) setWallet(data.wallet);
        if (data.capabilities) setCapabilities(data.capabilities);
      }
      if (walletRes.ok) {
        const wData = await walletRes.json();
        if (wData.wallet) setWallet(wData.wallet);
        setTransactions(wData.transactions ?? []);
        if (wData.capabilities) setWalletCaps(wData.capabilities);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const topup = params.get("topup");
    if (topup === "success") {
      showNotice(
        "success",
        "Payment completed! Your wallet balance updates automatically once the gateway confirms the webhook."
      );
      window.history.replaceState({}, "", "/ads");
    } else if (topup === "cancelled") {
      showNotice("error", "Wallet top-up checkout was cancelled.");
      window.history.replaceState({}, "", "/ads");
    }
  }, [showNotice]);

  const togglePlacement = (p: "INSTAGRAM" | "FACEBOOK") => {
    setPlacements((prev) => {
      if (prev.includes(p)) {
        return prev.length > 1 ? prev.filter((item) => item !== p) : prev;
      }
      return [...prev, p];
    });
  };

  const handleSyncLive = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/ads/sync", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showNotice("error", data.error ?? "Failed to sync live Meta insights.");
        return;
      }
      await loadData();
      showNotice(
        "success",
        `Synced ${data.synced ?? 0} live ad(s)${
          data.pausedLowBalance
            ? ` · ${data.pausedLowBalance} auto-paused for low balance`
            : ""
        }${data.failed ? ` · ${data.failed} failed` : ""}.`
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleRazorpayTopUp = async () => {
    setTopUpError(null);
    const amountCents = toMinorUnits(Number(topUpAmountMajor || "0"), walletCurrency);
    if (amountCents < 100) {
      setTopUpError("Please enter a valid top-up amount.");
      return;
    }

    setTopUpBusy("razorpay");
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setTopUpError("Could not load Razorpay Checkout script. Please check your connection.");
        return;
      }
      const orderRes = await fetch("/api/wallet/topup/razorpay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountCents }),
      });
      const orderData = await orderRes.json().catch(() => ({}));
      if (!orderRes.ok) {
        setTopUpError(orderData.error ?? "Unable to create Razorpay order.");
        return;
      }

      const rzp = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency,
        name: "Cielora AI",
        description: "Prepaid Ads Wallet Top-Up",
        order_id: orderData.orderId,
        prefill: {
          name: user.fullName,
          email: user.email,
        },
        theme: { color: "#7C3AED" },
        handler: async (resp: RazorpayHandlerResponse) => {
          const verifyRes = await fetch("/api/wallet/topup/razorpay/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              razorpayOrderId: resp.razorpay_order_id,
              razorpayPaymentId: resp.razorpay_payment_id,
              razorpaySignature: resp.razorpay_signature,
            }),
          });
          const verifyData = await verifyRes.json().catch(() => ({}));
          if (!verifyRes.ok) {
            setTopUpError(
              verifyData.error ?? "Payment succeeded but verification failed. It will reconcile via webhook."
            );
            return;
          }
          setTopUpOpen(false);
          await loadData();
          showNotice("success", "Wallet credited via Razorpay!");
        },
      });
      rzp.on("payment.failed", () => {
        setTopUpError("Payment failed or was cancelled.");
      });
      rzp.open();
    } finally {
      setTopUpBusy(null);
    }
  };

  const handleStripeTopUp = async () => {
    setTopUpError(null);
    const amountCents = toMinorUnits(Number(topUpAmountMajor || "0"), walletCurrency);
    if (amountCents < 100) {
      setTopUpError("Please enter a valid top-up amount.");
      return;
    }

    setTopUpBusy("stripe");
    try {
      const res = await fetch("/api/wallet/topup/stripe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountCents }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        setTopUpError(data.error ?? "Unable to initialize Stripe Checkout.");
        return;
      }
      window.location.href = data.url;
    } finally {
      setTopUpBusy(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const dailyBudgetCents = toMinorUnits(
        Number(budgetMajor || "0"),
        user.currency
      );
      const lifetimeCapCents = toMinorUnits(
        Number(lifetimeCapMajor || "0"),
        user.currency
      );

      const isLiveMeta = billingMode !== "TRACK_ONLY";
      const countries = countriesInput
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter((s) => /^[A-Z]{2}$/.test(s));

      const payload: Record<string, unknown> = {
        name,
        platform: isLiveMeta ? "META_ADS" : platform,
        objective,
        billingMode,
        status: launchStatus,
        dailyBudgetCents,
      };

      if (billingMode === "PREPAID_WALLET") {
        payload.lifetimeCapCents = lifetimeCapCents;
      }

      if (isLiveMeta) {
        payload.placements = placements;
        payload.headline = headline;
        payload.primaryText = primaryText;
        payload.destinationUrl = destinationUrl;
        payload.callToAction = callToAction;
        if (mediaUrl.trim()) payload.mediaUrl = mediaUrl.trim();
        payload.targeting = {
          countries: countries.length > 0 ? countries : ["US"],
          ageMin: Math.max(18, Math.min(65, Number(ageMin || "18"))),
          ageMax: Math.max(18, Math.min(65, Number(ageMax || "65"))),
        };
      }

      const res = await fetch("/api/ads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error ?? "Unable to create ad campaign.");
        return;
      }

      setName("");
      setHeadline("");
      setPrimaryText("");
      setDestinationUrl("");
      setMediaUrl("");
      await loadData();
      showNotice(
        "success",
        isLiveMeta
          ? "Live Meta ad created and synced!"
          : "Ad campaign saved for tracking."
      );
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (ad: AdCampaignItem) => {
    const nextStatus = ad.status === "ACTIVE" ? "PAUSED" : "ACTIVE";
    const res = await fetch(`/api/ads/${ad.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice("error", data.error ?? "Unable to update ad status.");
      return;
    }
    await loadData();
    showNotice(
      "success",
      nextStatus === "ACTIVE" ? "Campaign resumed." : "Campaign paused."
    );
  };

  const handleComplete = async (ad: AdCampaignItem) => {
    const res = await fetch(`/api/ads/${ad.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "COMPLETED" }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice("error", data.error ?? "Unable to complete campaign.");
      return;
    }
    await loadData();
    showNotice(
      "success",
      ad.billingMode === "PREPAID_WALLET"
        ? "Campaign completed and any unspent reserve was returned to your wallet."
        : "Campaign marked completed."
    );
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/ads/${id}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice("error", data.error ?? "Unable to delete campaign.");
      return;
    }
    await loadData();
    showNotice("success", "Campaign deleted.");
  };

  const totalSpend = ads.reduce((s, a) => s + a.spendCents, 0);
  const totalRevenue = ads.reduce((s, a) => s + a.revenueCents, 0);
  const totalImpressions = ads.reduce((s, a) => s + a.impressionsCount, 0);
  const totalClicks = ads.reduce((s, a) => s + a.clicksCount, 0);
  const overallRoas =
    totalSpend > 0 ? Math.round((totalRevenue / totalSpend) * 100) / 100 : 0;

  const feePercent = capabilities?.platformFeePercent ?? 0;
  const safetyBufferCents = capabilities?.safetyBufferCents ?? 200;
  const previewCapCents = toMinorUnits(
    Number(lifetimeCapMajor || "0"),
    walletCurrency
  );
  const previewFeeCents =
    feePercent > 0 && previewCapCents > 0
      ? Math.round((previewCapCents * feePercent) / 100)
      : 0;
  const previewReserveCents = previewCapCents + previewFeeCents;
  const isLiveMode = billingMode !== "TRACK_ONLY";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600">
            <BarChart2 className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Ads Manager</h1>
            <p className="text-xs text-slate-500">
              Run Instagram &amp; Facebook ads via your{" "}
              <span className="font-semibold text-slate-700">Prepaid Wallet</span>{" "}
              or your{" "}
              <span className="font-semibold text-slate-700">
                own Meta Ad Account
              </span>{" "}
              in {user.currency}.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSyncLive}
          disabled={syncing}
          className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-white px-4 py-2 text-xs font-bold text-violet-700 shadow-2xs transition hover:bg-violet-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
          <span>{syncing ? "Syncing Insights..." : "Sync Live Insights"}</span>
        </button>
      </div>

      {notice && (
        <div
          role="status"
          className={`flex items-center justify-between rounded-2xl border px-4 py-2.5 text-xs font-semibold ${
            notice.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          <span className="flex items-center gap-2">
            {notice.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="rounded-lg p-1 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Dual Billing Options Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Option 1: Prepaid Ads Wallet */}
        <div className="flex flex-col justify-between rounded-3xl border border-violet-100 bg-gradient-to-br from-white via-[#FAF8FF] to-[#F4EEFF] p-5 shadow-[0_8px_28px_rgba(91,33,182,0.06)]">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
                  <Wallet className="h-4.5 w-4.5" />
                </span>
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">
                    Option 1 · Prepaid Ads Wallet
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Add funds and launch ads on the platform&apos;s master Meta Ad Account
                  </p>
                </div>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                  capabilities?.prepaidMasterReady
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-amber-200 bg-amber-50 text-amber-700"
                }`}
              >
                {capabilities?.prepaidMasterReady ? "Ready" : "Setup Pending"}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-2xl border border-violet-100/90 bg-white p-3">
                <div className="text-[10.5px] font-medium text-slate-500">
                  Available
                </div>
                <div className="mt-0.5 text-sm font-extrabold text-slate-900 tabular-nums">
                  {formatCurrency(
                    wallet?.balanceCents ?? 0,
                    walletCurrency,
                    user.locale
                  )}
                </div>
              </div>
              <div className="rounded-2xl border border-violet-100/90 bg-white p-3">
                <div className="text-[10.5px] font-medium text-slate-500">
                  Reserved
                </div>
                <div className="mt-0.5 text-sm font-extrabold text-violet-700 tabular-nums">
                  {formatCurrency(
                    wallet?.reservedCents ?? 0,
                    walletCurrency,
                    user.locale
                  )}
                </div>
              </div>
              <div className="rounded-2xl border border-violet-100/90 bg-white p-3">
                <div className="text-[10.5px] font-medium text-slate-500">
                  Total Spent
                </div>
                <div className="mt-0.5 text-sm font-extrabold text-slate-700 tabular-nums">
                  {formatCurrency(
                    wallet?.totalSpentCents ?? 0,
                    walletCurrency,
                    user.locale
                  )}
                </div>
              </div>
            </div>

            <p className="mt-3 text-[11px] text-slate-500">
              Safety buffer:{" "}
              <span className="font-semibold text-slate-700">
                {formatCurrency(safetyBufferCents, walletCurrency, user.locale)}
              </span>
              {feePercent > 0 ? ` · Platform fee: ${feePercent}%` : " · 0% platform fee"}
              {" · Auto-pauses ads before overdraft."}
            </p>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setTopUpError(null);
                setTopUpOpen(true);
              }}
              className="cielora-gradient-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white"
            >
              <CreditCard className="h-3.5 w-3.5" />
              <span>Add Funds</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("ledger")}
              className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-white px-4 py-2 text-xs font-semibold text-violet-700 hover:bg-violet-50"
            >
              <span>View Ledger</span>
            </button>
          </div>
        </div>

        {/* Option 2: Customer's Own Meta Ad Account */}
        <div className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_8px_28px_rgba(15,23,42,0.04)]">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                  <Link2 className="h-4.5 w-4.5" />
                </span>
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">
                    Option 2 · Your Own Meta Ad Account
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Meta bills your card directly — zero wallet top-up needed
                  </p>
                </div>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                  capabilities?.ownAccountConfigured
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-slate-200 bg-slate-50 text-slate-600"
                }`}
              >
                {capabilities?.ownAccountConfigured ? "Connected" : "Not Connected"}
              </span>
            </div>

            <div className="mt-4 space-y-2 rounded-2xl border border-slate-100 bg-slate-50/80 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Ad Account ID</span>
                <span className="font-mono font-bold text-slate-900">
                  {capabilities?.ownAccountId ?? "—"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Facebook Page</span>
                <span className="font-semibold text-slate-800">
                  {capabilities?.facebookConnected
                    ? capabilities.facebookName || "Connected"
                    : "Not connected"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Instagram Business</span>
                <span className="font-semibold text-slate-800">
                  {capabilities?.instagramConnected
                    ? capabilities.instagramName || "Connected"
                    : "Not connected"}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <a
              href="/api/integrations/meta/oauth/start?include_ads=1"
              className="inline-flex items-center gap-1.5 rounded-full bg-sky-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-sky-700"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>
                {capabilities?.ownAccountConfigured
                  ? "Reconnect Ad Account"
                  : "Connect Ad Account"}
              </span>
            </a>
            <Link
              href="/integrations"
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <span>Manage Integrations</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-medium text-slate-500">Total Spend</div>
          <div className="mt-1 text-lg font-extrabold text-slate-900">
            {formatCurrency(totalSpend, user.currency, user.locale)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-medium text-slate-500">Impressions</div>
          <div className="mt-1 text-lg font-extrabold text-slate-900">
            {formatNumber(totalImpressions, user.locale)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-medium text-slate-500">Ad Clicks</div>
          <div className="mt-1 text-lg font-extrabold text-slate-900">
            {formatNumber(totalClicks, user.locale)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-medium text-slate-500">Blended ROAS</div>
          <div className="mt-1 text-lg font-extrabold text-emerald-600">
            {overallRoas}x
          </div>
        </div>
        <div className="rounded-2xl border border-violet-200 bg-violet-50/50 p-4">
          <div className="text-[11px] font-medium text-violet-700">Wallet Available</div>
          <div className="mt-1 text-lg font-extrabold text-violet-900">
            {formatCurrency(
              wallet?.balanceCents ?? 0,
              walletCurrency,
              user.locale
            )}
          </div>
        </div>
      </div>

      {/* Create / Launch Ad Form */}
      <form
        onSubmit={handleCreate}
        className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              Launch Campaign
            </h2>
            <p className="text-[11px] text-slate-500">
              Choose how this ad is billed and executed.
            </p>
          </div>
          <div className="inline-flex flex-wrap items-center gap-1 rounded-full border border-slate-200 bg-slate-50 p-1">
            {(
              [
                { key: "PREPAID_WALLET", label: "Prepaid Wallet" },
                { key: "OWN_ACCOUNT", label: "My Meta Ad Account" },
                { key: "TRACK_ONLY", label: "Track Only" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setBillingMode(opt.key);
                  if (opt.key !== "TRACK_ONLY") setPlatform("META_ADS");
                  setFormError(null);
                }}
                className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                  billingMode === opt.key
                    ? "bg-gradient-to-r from-[#7C3AED] to-[#6D28D9] text-white shadow-xs"
                    : "text-slate-600 hover:bg-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {formError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {formError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <label className="mb-1 block font-semibold text-slate-700">
              Ad Campaign Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Festive Collection IG + FB Push"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Platform
            </label>
            <select
              value={isLiveMode ? "META_ADS" : platform}
              disabled={isLiveMode}
              onChange={(e) => setPlatform(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 disabled:opacity-60"
            >
              <option value="META_ADS">Meta Ads (IG / FB)</option>
              {!isLiveMode && (
                <>
                  <option value="GOOGLE_ADS">Google Ads</option>
                  <option value="LINKEDIN_ADS">LinkedIn Ads</option>
                  <option value="TIKTOK_ADS">TikTok Ads</option>
                </>
              )}
            </select>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Objective
            </label>
            <select
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
            >
              <option value="TRAFFIC">Traffic</option>
              <option value="CONVERSIONS">Conversions</option>
              <option value="LEAD_GENERATION">Lead Generation</option>
              <option value="BRAND_AWARENESS">Brand Awareness</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Daily Budget ({currencyMeta.symbol})
            </label>
            <input
              type="number"
              min={isLiveMode ? "1" : "0"}
              step={currencyMeta.decimals === 0 ? "1" : "0.01"}
              value={budgetMajor}
              onChange={(e) => setBudgetMajor(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
            />
          </div>
        </div>

        {isLiveMode && (
          <div className="space-y-3 rounded-2xl border border-violet-100 bg-[#FAF9FE] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-slate-800">
                Meta Creative, Placements &amp; Audience
              </div>
              <div className="flex items-center gap-3">
                {(["INSTAGRAM", "FACEBOOK"] as const).map((p) => (
                  <label
                    key={p}
                    className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-700"
                  >
                    <input
                      type="checkbox"
                      checked={placements.includes(p)}
                      onChange={() => togglePlacement(p)}
                      className="accent-[#7C3AED]"
                    />
                    <span>{p === "INSTAGRAM" ? "Instagram" : "Facebook"}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Headline
                </label>
                <input
                  type="text"
                  required
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="Short punchy headline"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Destination URL
                </label>
                <input
                  type="url"
                  required
                  value={destinationUrl}
                  onChange={(e) => setDestinationUrl(e.target.value)}
                  placeholder="https://yoursite.com/offer"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Call To Action
                </label>
                <select
                  value={callToAction}
                  onChange={(e) => setCallToAction(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                >
                  <option value="LEARN_MORE">Learn More</option>
                  <option value="SHOP_NOW">Shop Now</option>
                  <option value="SIGN_UP">Sign Up</option>
                  <option value="CONTACT_US">Contact Us</option>
                  <option value="BOOK_NOW">Book Now</option>
                  <option value="WHATSAPP_MESSAGE">WhatsApp Message</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Image URL (optional HTTPS)
                </label>
                <input
                  type="url"
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  placeholder="https://.../creative.jpg"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Primary Ad Copy
              </label>
              <textarea
                rows={2}
                required
                value={primaryText}
                onChange={(e) => setPrimaryText(e.target.value)}
                placeholder="Write the message shown above your ad image..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Target Countries (ISO-2)
                </label>
                <input
                  type="text"
                  value={countriesInput}
                  onChange={(e) => setCountriesInput(e.target.value)}
                  placeholder="IN, US"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Age Min
                </label>
                <input
                  type="number"
                  min="18"
                  max="65"
                  value={ageMin}
                  onChange={(e) => setAgeMin(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Age Max
                </label>
                <input
                  type="number"
                  min="18"
                  max="65"
                  value={ageMax}
                  onChange={(e) => setAgeMax(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Initial Status
                </label>
                <select
                  value={launchStatus}
                  onChange={(e) =>
                    setLaunchStatus(e.target.value === "PAUSED" ? "PAUSED" : "ACTIVE")
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                >
                  <option value="ACTIVE">Active (Start Immediately)</option>
                  <option value="PAUSED">Paused (Review in Meta first)</option>
                </select>
              </div>
              {billingMode === "PREPAID_WALLET" && (
                <div>
                  <label className="mb-1 block font-semibold text-violet-700">
                    Lifetime Spend Cap ({currencyMeta.symbol})
                  </label>
                  <input
                    type="number"
                    min="1"
                    step={currencyMeta.decimals === 0 ? "1" : "0.01"}
                    value={lifetimeCapMajor}
                    onChange={(e) => setLifetimeCapMajor(e.target.value)}
                    className="w-full rounded-xl border border-violet-300 bg-white px-3 py-2"
                  />
                </div>
              )}
            </div>

            {billingMode === "PREPAID_WALLET" && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200 bg-white px-3 py-2 text-[11px] text-slate-700">
                <span>
                  Reserve required:{" "}
                  <strong className="text-violet-800">
                    {formatCurrency(
                      previewReserveCents,
                      walletCurrency,
                      user.locale
                    )}
                  </strong>
                  {feePercent > 0 && (
                    <span className="text-slate-500">
                      {" "}
                      ({formatCurrency(previewCapCents, walletCurrency, user.locale)} cap +{" "}
                      {formatCurrency(previewFeeCents, walletCurrency, user.locale)} fee)
                    </span>
                  )}
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Hard Meta spend_cap enforced</span>
                </span>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="cielora-gradient-btn inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 font-bold text-white disabled:opacity-60"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>
              {saving
                ? "Launching..."
                : billingMode === "PREPAID_WALLET"
                  ? "Reserve Funds & Launch Ad"
                  : billingMode === "OWN_ACCOUNT"
                    ? "Launch on My Meta Account"
                    : "Save Tracked Ad"}
            </span>
          </button>
        </div>
      </form>

      {/* Tabs: Campaigns / Wallet Ledger */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 p-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab("campaigns")}
              className={`rounded-full px-4 py-1.5 font-bold transition ${
                activeTab === "campaigns"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Ad Campaigns ({ads.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("ledger")}
              className={`rounded-full px-4 py-1.5 font-bold transition ${
                activeTab === "ledger"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Wallet Ledger ({transactions.length})
            </button>
          </div>
        </div>

        {loading ? (
          <p className="py-8 text-center text-xs text-slate-400">Loading...</p>
        ) : activeTab === "campaigns" ? (
          ads.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              No paid ad campaigns created yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500">
                    <th className="py-3">Campaign</th>
                    <th className="py-3">Billing</th>
                    <th className="py-3">Sync</th>
                    <th className="py-3">Platform</th>
                    <th className="py-3 text-right">Daily Budget</th>
                    <th className="py-3 text-right">Spend / Cap</th>
                    <th className="py-3 text-right">Clicks</th>
                    <th className="py-3">Status</th>
                    <th className="py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ads.map((ad) => {
                    const capRatio =
                      ad.lifetimeCapCents > 0
                        ? Math.min(
                            100,
                            Math.round((ad.spendCents / ad.lifetimeCapCents) * 100)
                          )
                        : 0;
                    return (
                      <tr key={ad.id}>
                        <td className="py-3">
                          <div className="font-bold text-slate-900">{ad.name}</div>
                          {ad.metaCampaignId && (
                            <div className="font-mono text-[10px] text-slate-400">
                              Meta ID: {ad.metaCampaignId}
                            </div>
                          )}
                          {ad.lastError && (
                            <div className="mt-0.5 max-w-[260px] text-[10.5px] text-rose-600">
                              {ad.lastError}
                            </div>
                          )}
                        </td>
                        <td className="py-3">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${billingModeBadgeClass(
                              ad.billingMode
                            )}`}
                          >
                            {billingModeLabel(ad.billingMode)}
                          </span>
                        </td>
                        <td className="py-3">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${syncStatusBadgeClass(
                              ad.syncStatus
                            )}`}
                          >
                            {ad.syncStatus.replaceAll("_", " ")}
                          </span>
                        </td>
                        <td className="py-3">
                          <ChannelBadge channel={ad.platform} />
                        </td>
                        <td className="py-3 text-right tabular-nums">
                          {formatCurrency(
                            ad.dailyBudgetCents,
                            user.currency,
                            user.locale
                          )}
                        </td>
                        <td className="py-3 text-right tabular-nums">
                          <div>
                            {formatCurrency(ad.spendCents, user.currency, user.locale)}
                            {ad.lifetimeCapCents > 0 && (
                              <span className="text-slate-400">
                                {" "}
                                /{" "}
                                {formatCurrency(
                                  ad.lifetimeCapCents,
                                  user.currency,
                                  user.locale
                                )}
                              </span>
                            )}
                          </div>
                          {ad.lifetimeCapCents > 0 && (
                            <div className="mt-1 ml-auto h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-violet-600"
                                style={{ width: `${capRatio}%` }}
                              />
                            </div>
                          )}
                        </td>
                        <td className="py-3 text-right tabular-nums">
                          {formatNumber(ad.clicksCount, user.locale)}
                        </td>
                        <td className="py-3">
                          <StatusBadge status={ad.status} />
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            {ad.status !== "COMPLETED" && (
                              <button
                                type="button"
                                onClick={() => toggleStatus(ad)}
                                title={
                                  ad.status === "ACTIVE" ? "Pause ad" : "Resume ad"
                                }
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                              >
                                {ad.status === "ACTIVE" ? (
                                  <Pause className="h-3.5 w-3.5" />
                                ) : (
                                  <Play className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}
                            {ad.status !== "COMPLETED" &&
                              ad.billingMode === "PREPAID_WALLET" && (
                                <button
                                  type="button"
                                  onClick={() => handleComplete(ad)}
                                  title="Complete campaign & release unspent reserve"
                                  className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            <button
                              type="button"
                              onClick={() => handleDelete(ad.id)}
                              title="Delete campaign"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : transactions.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            No wallet transactions recorded yet. Add funds to start running prepaid ads.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500">
                  <th className="py-3">Date</th>
                  <th className="py-3">Type</th>
                  <th className="py-3">Status</th>
                  <th className="py-3">Provider</th>
                  <th className="py-3">Description</th>
                  <th className="py-3 text-right">Amount</th>
                  <th className="py-3 text-right">Balance After</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-3 text-slate-500">
                      {formatDate(tx.createdAt, user.timezone, user.locale)}
                    </td>
                    <td className="py-3 font-bold text-slate-800">
                      {tx.type.replaceAll("_", " ")}
                    </td>
                    <td className="py-3">
                      <StatusBadge status={tx.status} />
                    </td>
                    <td className="py-3 text-slate-600">{tx.provider}</td>
                    <td className="py-3 text-slate-700">{tx.description}</td>
                    <td
                      className={`py-3 text-right font-bold tabular-nums ${
                        tx.amountCents >= 0 ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {tx.amountCents >= 0 ? "+" : ""}
                      {formatCurrency(tx.amountCents, tx.currency, user.locale)}
                    </td>
                    <td className="py-3 text-right tabular-nums text-slate-700">
                      {formatCurrency(
                        tx.balanceAfterCents,
                        tx.currency,
                        user.locale
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Funds Modal */}
      {topUpOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setTopUpOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="h-5 w-5 text-violet-600" />
                <h2 className="text-base font-extrabold text-slate-900">
                  Add Funds to Ads Wallet
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setTopUpOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-1 text-xs text-slate-500">
              Funds are credited only after verified gateway signature/webhook confirmation.
            </p>

            {topUpError && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {topUpError}
              </div>
            )}

            <div className="mt-4">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Amount ({walletCurrency})
              </label>
              <input
                type="number"
                min="1"
                step={currencyMeta.decimals === 0 ? "1" : "0.01"}
                value={topUpAmountMajor}
                onChange={(e) => setTopUpAmountMajor(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-bold text-slate-900"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(walletCurrency === "INR"
                  ? ["500", "1000", "2500", "5000"]
                  : ["25", "50", "100", "250"]
                ).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTopUpAmountMajor(preset)}
                    className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-slate-700 hover:border-violet-300 hover:text-violet-700"
                  >
                    {currencyMeta.symbol}
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {!walletCaps?.razorpayConfigured && !walletCaps?.stripeConfigured ? (
              <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                No payment gateway keys are configured on this server yet. Add{" "}
                <span className="font-mono font-bold">RAZORPAY_KEY_ID</span> /{" "}
                <span className="font-mono font-bold">RAZORPAY_KEY_SECRET</span> or{" "}
                <span className="font-mono font-bold">STRIPE_SECRET_KEY</span> in
                your environment settings to enable real wallet top-ups.
              </div>
            ) : (
              <div className="mt-5 space-y-2.5">
                {walletCaps?.razorpayConfigured && (
                  <button
                    type="button"
                    disabled={topUpBusy !== null}
                    onClick={handleRazorpayTopUp}
                    className="cielora-gradient-btn inline-flex w-full items-center justify-center gap-2 rounded-full py-2.5 text-xs font-bold text-white disabled:opacity-60"
                  >
                    <CreditCard className="h-4 w-4" />
                    <span>
                      {topUpBusy === "razorpay"
                        ? "Opening Razorpay..."
                        : "Pay with Razorpay (UPI / Card / Netbanking)"}
                    </span>
                  </button>
                )}
                {walletCaps?.stripeConfigured && (
                  <button
                    type="button"
                    disabled={topUpBusy !== null}
                    onClick={handleStripeTopUp}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-slate-200 bg-slate-900 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-60"
                  >
                    <CreditCard className="h-4 w-4" />
                    <span>
                      {topUpBusy === "stripe"
                        ? "Redirecting to Stripe..."
                        : "Pay with Stripe Checkout"}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
