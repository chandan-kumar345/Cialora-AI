"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CreditCard,
  Crown,
  Download,
  FileText,
  Printer,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Tag,
  Wallet,
  X,
} from "lucide-react";
import { PlanBadge } from "@/components/subscription/PlanBadge";
import {
  UsageQuotaCard,
  type QuotaMetricItem,
} from "@/components/subscription/UsageQuotaCard";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  FEATURE_MATRIX,
  YEARLY_DISCOUNT_PERCENT,
  type BillingCycle,
  type PlanDefinition,
  type PlanTier,
  type SubscriptionCurrency,
  type SubscriptionQuote,
} from "@/lib/subscription-plans";

interface PaymentRow {
  id: string;
  invoiceNumber: string;
  planTier: string;
  billingCycle: string;
  currency: string;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  promoCode: string | null;
  status: string;
  provider: string;
  externalOrderId: string | null;
  externalPaymentId: string | null;
  paidAt: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  failureReason: string | null;
  createdAt: string;
}

interface SubscriptionOverview {
  subscription: {
    id: string;
    planTier: PlanTier;
    status: string;
    billingCycle: BillingCycle;
    currency: SubscriptionCurrency;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    trialEndsAt: string | null;
    trialDaysLeft: number;
    trialEligible: boolean;
    cancelAtPeriodEnd: boolean;
    canceledAt: string | null;
    provider: string;
  };
  effectivePlan: PlanDefinition;
  plans: PlanDefinition[];
  quotas: QuotaMetricItem[];
  payments: PaymentRow[];
  capabilities: {
    razorpayConfigured: boolean;
    razorpayKeyId: string | null;
    razorpayWebhookConfigured: boolean;
    stripeConfigured: boolean;
  };
}

interface InvoiceModalData {
  invoice: PaymentRow;
  customer: {
    fullName: string;
    workspaceName: string;
    email: string;
    country: string;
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

function statusPillClass(status: string): string {
  const s = status.toUpperCase();
  if (s === "ACTIVE" || s === "PAID") return "bg-emerald-100 text-emerald-800";
  if (s === "TRIALING") return "bg-sky-100 text-sky-800";
  if (s === "PENDING") return "bg-amber-100 text-amber-800";
  if (s === "FAILED" || s === "PAST_DUE" || s === "CANCELED") {
    return "bg-rose-100 text-rose-700";
  }
  return "bg-slate-200 text-slate-700";
}

export function SubscriptionClient() {
  const { user, setUser } = useWorkspace();
  const [data, setData] = useState<SubscriptionOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [cycle, setCycle] = useState<BillingCycle>("MONTHLY");
  const [currency, setCurrency] = useState<SubscriptionCurrency>(
    user.currency === "USD" ? "USD" : "INR"
  );
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState("");
  const [quotes, setQuotes] = useState<Partial<Record<PlanTier, SubscriptionQuote>>>({});
  const [promoStatus, setPromoStatus] = useState<string | null>(null);

  const [busyTier, setBusyTier] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [invoiceModal, setInvoiceModal] = useState<InvoiceModalData | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const heroRef = useRef<HTMLDivElement | null>(null);
  const sheenRafRef = useRef(0);

  const showToast = useCallback((type: "ok" | "err", text: string) => {
    setToast({ type, text });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (sheenRafRef.current) window.cancelAnimationFrame(sheenRafRef.current);
    };
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/subscriptions", { cache: "no-store" });
      if (res.ok) {
        const d = (await res.json()) as SubscriptionOverview;
        setData(d);
        if (d.subscription?.planTier) {
          setUser((prev) =>
            prev.planTier === d.subscription.planTier
              ? prev
              : { ...prev, planTier: d.subscription.planTier }
          );
        }
      } else {
        showToast("err", "Could not load subscription status.");
      }
    } catch {
      showToast("err", "Network error loading subscription.");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  // Fetch authoritative server quotes whenever cycle, currency, or appliedPromo changes
  const loadQuotes = useCallback(async (promo: string) => {
    const tiers: PlanTier[] = ["PRO", "ENTERPRISE"];
    const next: Partial<Record<PlanTier, SubscriptionQuote>> = {};
    let anyPromoApplied = false;
    await Promise.all(
      tiers.map(async (planTier) => {
        const res = await fetch("/api/subscriptions/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            planTier,
            billingCycle: cycle,
            currency,
            promoCode: promo || null,
          }),
        });
        if (res.ok) {
          const body = await res.json();
          if (body.quote) {
            next[planTier] = body.quote as SubscriptionQuote;
            if (body.quote.promoApplied) anyPromoApplied = true;
          }
        }
      })
    );
    setQuotes(next);
    if (promo) {
      setPromoStatus(
        anyPromoApplied
          ? `Promo "${promo.toUpperCase()}" applied!`
          : `Promo "${promo.toUpperCase()}" is invalid or expired.`
      );
    } else {
      setPromoStatus(null);
    }
  }, [cycle, currency]);

  useEffect(() => {
    void loadQuotes(appliedPromo);
  }, [loadQuotes, appliedPromo]);

  const handleHeroPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = heroRef.current;
    if (!el || e.pointerType === "touch") return;
    const cx = e.clientX;
    const cy = e.clientY;
    if (sheenRafRef.current) return;
    sheenRafRef.current = window.requestAnimationFrame(() => {
      sheenRafRef.current = 0;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--jm-mx", `${(cx - r.left).toFixed(1)}px`);
      el.style.setProperty("--jm-my", `${(cy - r.top).toFixed(1)}px`);
      el.style.setProperty("--jm-sheen-o", "1");
    });
  };

  const handleHeroPointerLeave = () => {
    heroRef.current?.style.setProperty("--jm-sheen-o", "0");
  };

  const handleStartTrial = async () => {
    setBusyTier("TRIAL");
    try {
      const res = await fetch("/api/subscriptions/trial", { method: "POST" });
      const d = await res.json();
      if (!res.ok) {
        showToast("err", d.error || "Could not start trial.");
        return;
      }
      if (d.user) setUser(d.user);
      if (d.overview) setData(d.overview);
      showToast("ok", "14-day Pro trial activated! Enjoy full AI & Cloud API features.");
    } finally {
      setBusyTier(null);
    }
  };

  const handleCheckout = async (
    tier: "PRO" | "ENTERPRISE",
    provider: "RAZORPAY" | "STRIPE" = "RAZORPAY"
  ) => {
    setBusyTier(`${provider}:${tier}`);
    try {
      if (provider === "RAZORPAY") {
        const scriptOk = await loadRazorpayScript();
        if (!scriptOk || !window.Razorpay) {
          showToast("err", "Could not load Razorpay checkout SDK.");
          return;
        }
      }

      const res = await fetch("/api/subscriptions/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planTier: tier,
          billingCycle: cycle,
          currency,
          provider,
          promoCode: appliedPromo || null,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        showToast("err", body.error || "Could not start checkout.");
        return;
      }

      if (provider === "STRIPE" && body.url) {
        window.location.href = String(body.url);
        return;
      }

      const rzp = new window.Razorpay!({
        key: String(body.keyId),
        amount: Number(body.amount),
        currency: String(body.currency),
        order_id: String(body.orderId),
        name: "Cielora AI",
        description: `${tier} Plan (${cycle === "YEARLY" ? "Annual" : "Monthly"})`,
        prefill: {
          name: user.fullName,
          email: user.email,
        },
        theme: { color: "#7C3AED" },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          const verifyRes = await fetch("/api/subscriptions/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            }),
          });
          const vData = await verifyRes.json();
          if (!verifyRes.ok) {
            showToast("err", vData.error || "Payment verification failed.");
            return;
          }
          if (vData.user) setUser(vData.user);
          if (vData.overview) setData(vData.overview);
          showToast("ok", `${tier} plan activated! Invoice ready in Billing History.`);
        },
      });
      rzp.open();
    } catch {
      showToast("err", "Unable to start checkout. Please try again.");
    } finally {
      setBusyTier(null);
    }
  };

  const handleCancel = async (immediate = false) => {
    setBusyTier("CANCEL");
    try {
      const res = await fetch("/api/subscriptions/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ immediate }),
      });
      const d = await res.json();
      if (!res.ok) {
        showToast("err", d.error || "Could not cancel plan.");
        return;
      }
      setConfirmCancel(false);
      if (d.user) setUser(d.user);
      if (d.overview) setData(d.overview);
      showToast(
        "ok",
        d.downgradedNow
          ? "Moved to free Starter plan."
          : "Subscription set to cancel at end of current billing period."
      );
    } finally {
      setBusyTier(null);
    }
  };

  const handleResume = async () => {
    setBusyTier("RESUME");
    try {
      const res = await fetch("/api/subscriptions/resume", { method: "POST" });
      const d = await res.json();
      if (!res.ok) {
        showToast("err", d.error || "Could not resume plan.");
        return;
      }
      if (d.overview) setData(d.overview);
      showToast("ok", "Cancellation cleared — your subscription stays active.");
    } finally {
      setBusyTier(null);
    }
  };

  const openInvoice = async (id: string) => {
    const res = await fetch(`/api/subscriptions/invoices/${id}`, { cache: "no-store" });
    if (res.ok) {
      setInvoiceModal((await res.json()) as InvoiceModalData);
    } else {
      showToast("err", "Could not load invoice receipt.");
    }
  };

  const sub = data?.subscription;
  const plans = data?.plans ?? [];

  return (
    <div className="jelly-studio-canvas space-y-6 pb-12">
      {/* Toast */}
      {toast && (
        <div
          role="status"
          className={`jelly-toast-pop fixed bottom-6 left-1/2 z-50 flex max-w-[92vw] items-center gap-2 rounded-full border-2 border-white px-5 py-2.5 text-xs font-extrabold text-white shadow-xl ${
            toast.type === "ok"
              ? "bg-gradient-to-r from-emerald-500 to-teal-500"
              : "bg-gradient-to-r from-rose-500 to-pink-600"
          }`}
        >
          {toast.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span className="truncate">{toast.text}</span>
        </div>
      )}

      {/* Hero Header */}
      <div
        ref={heroRef}
        onPointerMove={handleHeroPointerMove}
        onPointerLeave={handleHeroPointerLeave}
        className="jelly-surface relative overflow-hidden p-5 sm:p-6"
      >
        <div aria-hidden="true" className="jelly-hero-stage-sheen" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span className="animate-jelly-float flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border-2 border-white bg-gradient-to-br from-amber-400 via-pink-500 to-violet-600 text-white shadow-[0_14px_26px_-8px_rgba(236,72,153,0.45)]">
              <Crown className="h-6 w-6" strokeWidth={2.2} />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <PlanBadge tier={sub?.planTier ?? user.planTier} />
                {sub && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${statusPillClass(
                      sub.status
                    )}`}
                  >
                    {sub.status === "TRIALING"
                      ? `Trial · ${sub.trialDaysLeft}d left`
                      : sub.cancelAtPeriodEnd
                        ? "Cancels at Period End"
                        : sub.status}
                  </span>
                )}
              </div>
              <h1 className="jelly-text-display mt-1 text-[26px] leading-tight text-[#240B52]">
                Subscription &amp; Plans
              </h1>
              <p className="text-xs font-medium text-violet-950/70">
                {sub?.currentPeriodEnd
                  ? `${sub.cancelAtPeriodEnd ? "Active until" : "Renews / ends on"} ${formatDate(
                      sub.currentPeriodEnd,
                      user.timezone,
                      user.locale
                    )} · ${sub.billingCycle}`
                  : "Manage your plan tier, live quotas, promo codes, and payment invoices."}
              </p>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <Link
              href="/wallet"
              className="jelly-pill jelly-pill-sans inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold text-[#240B52]"
            >
              <Wallet className="h-3.5 w-3.5 text-emerald-600" />
              Ads Wallet
            </Link>
            <button
              type="button"
              onClick={() => void loadOverview()}
              aria-label="Refresh subscription"
              className="jelly-btn-icon flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-violet-700"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            {sub && sub.planTier !== "STARTER" && sub.cancelAtPeriodEnd && (
              <button
                type="button"
                disabled={busyTier === "RESUME"}
                onClick={() => void handleResume()}
                className="jelly-pill-mint jelly-pill-sans cursor-pointer rounded-full px-4 py-2 text-xs font-black text-white"
              >
                {busyTier === "RESUME" ? "Resuming..." : "Resume Plan"}
              </button>
            )}
            {sub && sub.planTier !== "STARTER" && !sub.cancelAtPeriodEnd && (
              confirmCancel ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyTier === "CANCEL"}
                    onClick={() => void handleCancel(false)}
                    className="jelly-btn-rose jelly-pill-sans cursor-pointer rounded-full px-4 py-2 text-xs font-black"
                  >
                    {busyTier === "CANCEL" ? "Canceling..." : "Confirm Cancel"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(false)}
                    className="jelly-pill jelly-pill-sans cursor-pointer rounded-full px-3 py-2 text-xs font-bold text-[#240B52]"
                  >
                    Keep
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmCancel(true)}
                  className="jelly-btn-rose jelly-pill-sans cursor-pointer rounded-full px-4 py-2 text-xs font-extrabold"
                >
                  Cancel Plan
                </button>
              )
            )}
          </div>
        </div>
      </div>

      {/* Payment Gateway Notice when unconfigured */}
      {data && !data.capabilities.razorpayConfigured && !data.capabilities.stripeConfigured && (
        <div className="jelly-card-amber flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs font-semibold text-amber-950">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Add <code className="rounded bg-white/80 px-1">RAZORPAY_KEY_ID</code> &amp;{" "}
              <code className="rounded bg-white/80 px-1">RAZORPAY_KEY_SECRET</code> (or{" "}
              <code className="rounded bg-white/80 px-1">STRIPE_SECRET_KEY</code>) to accept live paid upgrades. You can still start a one-time <strong>14-day Pro Trial</strong> below.
            </span>
          </div>
        </div>
      )}

      {/* Billing Cycle, Currency & Promo Code Bar */}
      <div className="jelly-surface flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="jelly-segmented inline-flex items-center p-1">
            {(["MONTHLY", "YEARLY"] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCycle(c)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-extrabold transition ${
                  cycle === c ? "bg-[#240B52] text-white shadow-sm" : "text-violet-900"
                }`}
              >
                <span>{c === "MONTHLY" ? "Monthly" : "Yearly"}</span>
                {c === "YEARLY" && (
                  <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[9.5px] font-black text-white">
                    Save {YEARLY_DISCOUNT_PERCENT}%
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="jelly-segmented inline-flex p-1">
            {(["INR", "USD"] as const).map((cur) => (
              <button
                key={cur}
                type="button"
                onClick={() => setCurrency(cur)}
                className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-extrabold transition ${
                  currency === cur ? "bg-[#240B52] text-white" : "text-violet-900"
                }`}
              >
                {cur === "INR" ? "₹ INR" : "$ USD"}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedPromo(promoInput.trim().toUpperCase());
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <div className="relative">
            <Tag className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-violet-500" />
            <input
              type="text"
              value={promoInput}
              onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
              placeholder="Promo (e.g. LAUNCH20)"
              className="jelly-input w-44 rounded-full py-1.5 pr-3 pl-8 text-xs font-bold uppercase"
            />
          </div>
          <button
            type="submit"
            className="jelly-pill jelly-pill-sans cursor-pointer rounded-full px-4 py-1.5 text-xs font-extrabold text-[#240B52]"
          >
            Apply
          </button>
          {appliedPromo && (
            <button
              type="button"
              onClick={() => {
                setPromoInput("");
                setAppliedPromo("");
              }}
              className="cursor-pointer text-[11px] font-bold text-rose-600 hover:underline"
            >
              Clear
            </button>
          )}
          {promoStatus && (
            <span className="text-[11px] font-bold text-violet-800">{promoStatus}</span>
          )}
        </form>
      </div>

      {/* 3 Tier Cards */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {plans.map((plan, idx) => {
          const isCurrent = sub?.planTier === plan.tier;
          const quote = quotes[plan.tier];
          const baseMinor = plan.pricingMinor[currency][cycle];
          const toneClass =
            plan.jellyTone === "rose"
              ? "jelly-card-rose"
              : plan.jellyTone === "mint"
                ? "jelly-card-mint"
                : "jelly-card-violet";
          const displayMinor = quote ? quote.subtotalMinor : baseMinor;
          const monthlyEquivMinor =
            cycle === "YEARLY" ? Math.round(displayMinor / 12) : displayMinor;
          const paidTier = plan.tier !== "STARTER";

          return (
            <div
              key={plan.tier}
              style={{ "--je-delay": `${idx * 55}ms` } as React.CSSProperties}
              className={`${toneClass} jelly-card-enter jelly-hover-lift flex flex-col justify-between rounded-[30px] p-5 sm:p-6 ${
                plan.tier === "PRO" ? "ring-2 ring-pink-300" : ""
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-white/85 px-3 py-0.5 text-[10px] font-black text-[#240B52]">
                    {plan.badge}
                  </span>
                  {isCurrent && (
                    <span className="rounded-full bg-[#240B52] px-2.5 py-0.5 text-[10px] font-black text-white">
                      Current Plan
                    </span>
                  )}
                </div>

                <div>
                  <h2 className="jelly-text-display text-[26px] text-[#240B52]">
                    {plan.name}
                  </h2>
                  <p className="mt-1 text-xs font-medium text-slate-600">
                    {plan.tagline}
                  </p>
                </div>

                <div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="jelly-text-display text-[32px] text-[#240B52] tabular-nums">
                      {formatCurrency(monthlyEquivMinor, currency, user.locale)}
                    </span>
                    <span className="text-xs font-bold text-slate-500">/ mo</span>
                  </div>
                  {paidTier && (
                    <div className="mt-1 space-y-0.5 text-[11px] font-semibold text-slate-600">
                      <p>
                        Billed {cycle === "YEARLY" ? "annually" : "monthly"}:{" "}
                        {formatCurrency(quote?.totalMinor ?? baseMinor, currency, user.locale)}
                        {quote && quote.taxPercent > 0 ? ` (incl. ${quote.taxPercent}% GST)` : ""}
                      </p>
                      {quote?.promoApplied && (
                        <p className="font-extrabold text-emerald-700">
                          Promo {quote.promoCode}: −
                          {formatCurrency(quote.discountMinor, currency, user.locale)}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <ul className="space-y-2 text-xs font-medium text-slate-700">
                  {plan.highlights.map((h) => (
                    <li key={h} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 space-y-2">
                {plan.tier === "STARTER" ? (
                  <button
                    type="button"
                    disabled={isCurrent || busyTier !== null}
                    onClick={() => void handleCancel(true)}
                    className={`w-full rounded-full py-2.5 text-xs font-black transition ${
                      isCurrent
                        ? "bg-white/75 text-slate-500"
                        : "jelly-pill jelly-pill-sans cursor-pointer text-[#240B52]"
                    }`}
                  >
                    {isCurrent ? "Active Free Plan" : "Downgrade to Starter"}
                  </button>
                ) : (
                  <>
                    {plan.tier === "PRO" && sub?.trialEligible && (
                      <button
                        type="button"
                        disabled={busyTier !== null}
                        onClick={() => void handleStartTrial()}
                        className="jelly-pill-mint jelly-pill-sans jelly-cta-pill jelly-btn-shimmer relative w-full cursor-pointer overflow-hidden rounded-full py-2.5 text-xs font-black text-white disabled:opacity-60"
                      >
                        {busyTier === "TRIAL"
                          ? "Activating Trial..."
                          : `Start ${plan.trialDays}-Day Free Trial`}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busyTier !== null}
                      onClick={() => void handleCheckout(plan.tier as "PRO" | "ENTERPRISE", "RAZORPAY")}
                      className="jelly-pill-active jelly-pill-sans jelly-cta-pill w-full cursor-pointer rounded-full py-2.5 text-xs font-black text-white disabled:opacity-60"
                    >
                      {busyTier === `RAZORPAY:${plan.tier}`
                        ? "Opening Razorpay..."
                        : isCurrent
                          ? `Renew ${plan.name}`
                          : `Upgrade to ${plan.name} (Razorpay)`}
                    </button>

                    {data?.capabilities.stripeConfigured && (
                      <button
                        type="button"
                        disabled={busyTier !== null}
                        onClick={() => void handleCheckout(plan.tier as "PRO" | "ENTERPRISE", "STRIPE")}
                        className="jelly-pill jelly-pill-sans flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full py-2 text-[11px] font-extrabold text-[#240B52]"
                      >
                        <CreditCard className="h-3.5 w-3.5 text-violet-600" />
                        Pay with Stripe Card
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Usage & Quotas */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4.5 w-4.5 text-pink-500" />
          <h2 className="jelly-text-display text-[22px] text-[#240B52]">
            Live Plan Usage &amp; Quotas
          </h2>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(data?.quotas ?? []).map((q, idx) => (
            <UsageQuotaCard key={q.key} item={q} delayMs={idx * 40} />
          ))}
        </div>
      </div>

      {/* Feature Comparison Matrix */}
      <div className="jelly-surface p-5">
        <h2 className="jelly-text-display mb-3 text-[20px] text-[#240B52]">
          Feature Comparison Matrix
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-xs">
            <thead>
              <tr className="border-b border-violet-100 text-[10.5px] font-extrabold uppercase text-violet-800/70">
                <th className="py-2.5">Capability</th>
                <th className="py-2.5 text-center">Starter</th>
                <th className="py-2.5 text-center">Pro</th>
                <th className="py-2.5 text-center">Enterprise</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-violet-50">
              {FEATURE_MATRIX.map((row) => (
                <tr key={row.key} className="hover:bg-violet-50/40">
                  <td className="py-3 pr-3">
                    <p className="font-extrabold text-[#240B52]">{row.label}</p>
                    <p className="text-[10.5px] text-slate-500">{row.description}</p>
                  </td>
                  {plans.map((p) => (
                    <td key={p.tier} className="py-3 text-center">
                      {p.features[row.key] ? (
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                          <Check className="h-3.5 w-3.5" />
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="hover:bg-violet-50/40">
                <td className="py-3 pr-3">
                  <p className="font-extrabold text-[#240B52]">Audit Log Retention</p>
                </td>
                {plans.map((p) => (
                  <td key={p.tier} className="py-3 text-center font-black text-[#240B52]">
                    {p.auditRetentionDays} days
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Payment & Invoice History */}
      <div className="jelly-surface p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="h-4.5 w-4.5 text-violet-600" />
            <h2 className="jelly-text-display text-[20px] text-[#240B52]">
              Billing History &amp; Invoices
            </h2>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-[10.5px] font-bold text-emerald-800">
            <ShieldCheck className="h-3.5 w-3.5" /> HMAC-SHA256 Verified Payments
          </span>
        </div>

        {!data || data.payments.length === 0 ? (
          <p className="py-8 text-center text-xs font-medium text-slate-500">
            No subscription invoices yet. Paid upgrades and renewals appear here automatically.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-violet-100 text-[10.5px] font-extrabold uppercase text-violet-800/70">
                  <th className="py-2.5">Invoice #</th>
                  <th className="py-2.5">Plan / Cycle</th>
                  <th className="py-2.5">Provider</th>
                  <th className="py-2.5">Status</th>
                  <th className="py-2.5 text-right">Total</th>
                  <th className="py-2.5 text-right">Date</th>
                  <th className="py-2.5 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-violet-50">
                {data.payments.map((p) => (
                  <tr key={p.id} className="hover:bg-violet-50/40">
                    <td className="py-2.5 font-mono font-bold text-[#240B52]">
                      {p.invoiceNumber}
                    </td>
                    <td className="py-2.5 font-bold">
                      {p.planTier} · {p.billingCycle}
                    </td>
                    <td className="py-2.5">{p.provider}</td>
                    <td className="py-2.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${statusPillClass(
                          p.status
                        )}`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-right font-black text-[#240B52] tabular-nums">
                      {formatCurrency(p.totalMinor, p.currency, user.locale)}
                    </td>
                    <td className="py-2.5 text-right text-slate-500">
                      {formatDate(p.paidAt || p.createdAt, user.timezone, user.locale)}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => void openInvoice(p.id)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-violet-100 px-3 py-1 text-[10.5px] font-bold text-violet-800 hover:bg-violet-200"
                      >
                        <Download className="h-3 w-3" />
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Receipt Modal */}
      {invoiceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="no-print fixed inset-0 bg-[#1a0d3d]/45 backdrop-blur-xs"
            onClick={() => setInvoiceModal(null)}
          />
          <div className="jelly-modal-sheet relative z-10 w-full max-w-lg rounded-[30px] border-2 border-white bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-xs font-bold text-violet-700">
                  {invoiceModal.invoice.invoiceNumber}
                </p>
                <h3 className="jelly-text-display text-2xl text-[#240B52]">
                  Subscription Receipt
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInvoiceModal(null)}
                className="no-print cursor-pointer rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2 rounded-2xl bg-violet-50/70 p-4 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Billed To</span>
                <span className="font-bold text-[#240B52]">
                  {invoiceModal.customer.workspaceName} ({invoiceModal.customer.email})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Plan</span>
                <span className="font-bold">
                  {invoiceModal.invoice.planTier} ({invoiceModal.invoice.billingCycle})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Subtotal</span>
                <span className="tabular-nums">
                  {formatCurrency(
                    invoiceModal.invoice.subtotalMinor,
                    invoiceModal.invoice.currency,
                    user.locale
                  )}
                </span>
              </div>
              {invoiceModal.invoice.discountMinor > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Promo ({invoiceModal.invoice.promoCode})</span>
                  <span className="tabular-nums">
                    −
                    {formatCurrency(
                      invoiceModal.invoice.discountMinor,
                      invoiceModal.invoice.currency,
                      user.locale
                    )}
                  </span>
                </div>
              )}
              {invoiceModal.invoice.taxMinor > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-500">GST (18%)</span>
                  <span className="tabular-nums">
                    {formatCurrency(
                      invoiceModal.invoice.taxMinor,
                      invoiceModal.invoice.currency,
                      user.locale
                    )}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-violet-200 pt-2 text-sm font-black text-[#240B52]">
                <span>Total</span>
                <span className="tabular-nums">
                  {formatCurrency(
                    invoiceModal.invoice.totalMinor,
                    invoiceModal.invoice.currency,
                    user.locale
                  )}
                </span>
              </div>
            </div>

            <div className="no-print mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="jelly-pill-active jelly-pill-sans inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2 text-xs font-extrabold text-white"
              >
                <Printer className="h-3.5 w-3.5" />
                Print / Save PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
