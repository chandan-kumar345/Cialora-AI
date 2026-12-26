"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Coins,
  CreditCard,
  Loader2,
  Plus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Users,
  XCircle,
} from "lucide-react";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { LoyaltyRedemptionDialog } from "@/components/loyalty/LoyaltyRedemptionDialog";
import {
  applyRealtimeCustomerLoyaltyUpdate,
  cacheLoyaltyBranding,
  getCustomerLoyaltyFast,
  peekCachedCustomerLoyalty,
  peekLoyaltyBranding,
  subscribeLoyaltyStream,
} from "@/lib/loyalty-client";
import {
  formatMajorMoney,
  formatOrderTypeLabel,
  normalizeLoyaltyPhone,
  type CustomerLoyaltyView,
  type LoyaltyBrandingSummary,
  type LoyaltyOrderType,
  type LoyaltyProgramView,
  type LoyaltyTransactionView,
} from "@/lib/loyalty-shared";

interface OverviewResponse {
  branding: LoyaltyBrandingSummary;
  metrics: {
    members: number;
    totalCashback: number;
    totalCashbackRedeemed: number;
    redemptions: number;
    revenue: number;
  };
  programs: LoyaltyProgramView[];
  recentTransactions: LoyaltyTransactionView[];
}

const WA_BADGE: Record<string, string> = {
  SENT: "bg-sky-50 text-sky-700 border-sky-200",
  DELIVERED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  READ: "bg-purple-50 text-purple-700 border-purple-200",
  FAILED: "bg-rose-50 text-rose-700 border-rose-200",
  PENDING: "bg-amber-50 text-amber-700 border-amber-200",
  SKIPPED: "bg-slate-50 text-slate-500 border-slate-200",
  NOT_CONFIGURED: "bg-slate-50 text-slate-500 border-slate-200",
};

export function LoyaltyLandingClient() {
  const { user } = useWorkspace();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  // Cashier / Order Settlement quick desk
  const [posPhone, setPosPhone] = useState("");
  const [posName, setPosName] = useState("");
  const [posOrderAmount, setPosOrderAmount] = useState("500");
  const [posOrderType, setPosOrderType] = useState<LoyaltyOrderType>("DINE_IN");
  const [posCustomer, setPosCustomer] = useState<CustomerLoyaltyView | null>(null);
  const [posCouponsCount, setPosCouponsCount] = useState(0);
  const [posDiscount, setPosDiscount] = useState(0);
  const [posStageId, setPosStageId] = useState<string | null>(null);
  const [posSettling, setPosSettling] = useState(false);
  const [redeemOpen, setRedeemOpen] = useState(false);

  const currency = data?.branding.currency || user.currency || "INR";
  const locale = data?.branding.locale || user.locale || "en-IN";

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch("/api/loyalty", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as OverviewResponse;
      setData(json);
      if (json.branding) {
        cacheLoyaltyBranding(user.id, json.branding);
      }
    } finally {
      setLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    const cached = peekLoyaltyBranding(user.id);
    if (cached) {
      setData((prev) =>
        prev ?? {
          branding: cached,
          metrics: {
            members: 0,
            totalCashback: 0,
            totalCashbackRedeemed: 0,
            redemptions: 0,
            revenue: 0,
          },
          programs: cached.programs,
          recentTransactions: [],
        }
      );
    }
    loadOverview();
  }, [user.id, loadOverview]);

  // Realtime 'loyalty:updated' subscription
  useEffect(() => {
    return subscribeLoyaltyStream((payload) => {
      setNotice({
        type: "ok",
        text: `Live update: ${payload.customerName} balance is now ${formatMajorMoney(
          payload.cashbackBalance,
          currency,
          locale
        )}`,
      });
      if (
        posPhone &&
        normalizeLoyaltyPhone(posPhone) === normalizeLoyaltyPhone(payload.customerPhone)
      ) {
        setPosCustomer((prev) =>
          prev
            ? {
                ...prev,
                cashbackBalance: payload.cashbackBalance,
                totalCashbackEarned: payload.totalCashbackEarned,
                totalCashbackRedeemed: payload.totalCashbackRedeemed,
                totalVisits: payload.totalVisits,
              }
            : prev
        );
      }
      loadOverview();
    });
  }, [currency, locale, posPhone, loadOverview]);

  // Instant cached customer balance + name & gamification coupon lookup as cashier types phone
  useEffect(() => {
    const digits = posPhone.replace(/\D/g, "");
    if (digits.length < 7) {
      setPosCustomer(null);
      setPosCouponsCount(0);
      setPosDiscount(0);
      setPosStageId(null);
      return;
    }
    const cached = peekCachedCustomerLoyalty(posPhone);
    if (cached) setPosCustomer(cached);

    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/loyalty/customer/lookup?phone=${encodeURIComponent(posPhone)}&orderType=${encodeURIComponent(posOrderType)}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const json = await res.json();
          if (json.customer) {
            setPosCustomer(json.customer as CustomerLoyaltyView);
          }
          setPosCouponsCount(Number(json.activeCouponCount || 0));
          const resolvedName =
            typeof json.customerName === "string" && json.customerName.trim()
              ? json.customerName.trim()
              : "";
          if (resolvedName && !posName.trim()) {
            setPosName(resolvedName);
          }
          return;
        }
      } catch {
        // Fallback to fast cached lookup helper
      }
      getCustomerLoyaltyFast(posPhone, { orderType: posOrderType }).then((fresh) => {
        if (fresh) {
          setPosCustomer(fresh);
          if (!posName && fresh.customerName && fresh.customerName !== "New Customer") {
            setPosName(fresh.customerName);
          }
        }
      });
    }, 280);
    return () => window.clearTimeout(timer);
  }, [posPhone, posOrderType]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleToggleProgram = async (prog: LoyaltyProgramView) => {
    const res = await fetch(`/api/loyalty/${prog.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !prog.isActive }),
    });
    if (res.ok) {
      setNotice({
        type: "ok",
        text: `"${prog.name}" is now ${!prog.isActive ? "Active" : "Paused"}.`,
      });
      loadOverview();
    }
  };

  const handleRetryTx = async (txId: string) => {
    setRetryingId(txId);
    try {
      const res = await fetch(`/api/loyalty/transactions/${txId}/retry`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setNotice({
          type: json.dispatch?.status === "SENT" ? "ok" : "err",
          text:
            json.dispatch?.status === "SENT"
              ? "WhatsApp notification resent!"
              : json.dispatch?.error || "Retry did not deliver message.",
        });
        loadOverview();
      }
    } finally {
      setRetryingId(null);
    }
  };

  const handleSettleOrder = async () => {
    const amountNum = Number(posOrderAmount || "0");
    if (posPhone.replace(/\D/g, "").length < 7) {
      setNotice({ type: "err", text: "Enter a valid customer phone number." });
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setNotice({ type: "err", text: "Enter a valid order total." });
      return;
    }
    setPosSettling(true);
    setNotice(null);
    try {
      const orderRef = `POS-${Date.now().toString(36).toUpperCase()}`;
      const res = await fetch("/api/loyalty/orders/settle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderRef,
          customerPhone: posPhone.trim(),
          customerName: posName.trim() || null,
          orderAmount: amountNum,
          orderType: posOrderType,
          loyaltyDiscountAmount: posDiscount,
          loyaltyPointsRedeemed: posDiscount,
          loyaltyStageId: posStageId,
          requireVerifiedOtp: Boolean(posDiscount > 0),
          sendWhatsApp: true,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ type: "err", text: json.error || "Order settlement failed." });
        return;
      }
      if (json.customer) {
        applyRealtimeCustomerLoyaltyUpdate(json.customer);
      }
      setNotice({
        type: "ok",
        text: `Settled ${orderRef}! Redeemed ${formatMajorMoney(
          json.redeemedAmount || 0,
          currency,
          locale
        )} · Earned ${formatMajorMoney(json.earnedAmount || 0, currency, locale)}.`,
      });
      setPosDiscount(0);
      setPosStageId(null);
      await loadOverview();
    } finally {
      setPosSettling(false);
    }
  };

  const kpis = [
    {
      label: "Members",
      value: String(data?.metrics.members ?? 0),
      icon: Users,
      cardCls: "jelly-card-violet",
      tone: "from-violet-500 to-purple-600",
    },
    {
      label: "Total Cashback",
      value: formatMajorMoney(data?.metrics.totalCashback ?? 0, currency, locale),
      icon: Coins,
      cardCls: "jelly-card-rose",
      tone: "from-fuchsia-500 to-pink-500",
    },
    {
      label: "Redemptions",
      value: String(data?.metrics.redemptions ?? 0),
      icon: CreditCard,
      cardCls: "jelly-card-mint",
      tone: "from-emerald-500 to-teal-500",
    },
    {
      label: "Revenue Tracked",
      value: formatMajorMoney(data?.metrics.revenue ?? 0, currency, locale),
      icon: TrendingUp,
      cardCls: "jelly-card-amber",
      tone: "from-amber-500 to-orange-500",
    },
  ];

  const orderTotalNum = Math.max(0, Number(posOrderAmount || 0));
  const netPayable = Math.max(0, orderTotalNum - posDiscount);

  return (
    <div className="jelly-studio-canvas space-y-6 pb-8">
      {/* Jelly Studio Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="animate-jelly-float flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-white bg-gradient-to-br from-[#10B981] via-[#7C3AED] to-[#EC4899] text-white shadow-[0_12px_26px_-8px_rgba(124,58,237,0.48)]">
            <Coins className="h-6 w-6" strokeWidth={2.2} />
          </span>
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white bg-white/85 px-3 py-0.5 text-[10.5px] font-extrabold text-violet-700 shadow-xs">
              <Sparkles className="h-3 w-3 text-pink-500" /> Real-time Cashback Engine
            </div>
            <h1 className="jelly-text-display mt-1 text-[26px] leading-tight text-[#240B52]">
              Loyalty &amp; Cashback
            </h1>
            <p className="text-xs font-medium text-violet-950/70">
              Turn repeat buyers into regulars with WhatsApp cashback alerts and OTP-protected redemptions.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={loadOverview}
            className="jelly-pill jelly-pill-sans inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-bold text-[#240B52]"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-violet-600 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
          <Link
            href="/loyalty/new"
            className="cielora-gradient-btn jelly-cta-pill jelly-btn-shimmer relative inline-flex items-center gap-2 overflow-hidden rounded-full px-5 py-2.5 font-sans text-xs font-extrabold text-white shadow-lg"
          >
            <Plus className="h-4 w-4" /> Create Cashback Program
          </Link>
        </div>
      </div>

      {notice && (
        <div
          className={`jelly-ticket-reveal flex items-center justify-between rounded-2xl px-4 py-3 text-xs font-bold ${
            notice.type === "ok"
              ? "jelly-card-mint text-emerald-900"
              : "jelly-card-rose text-rose-800"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {notice.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0" />
            )}
            {notice.text}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="text-[11px] opacity-70 hover:opacity-100">
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div
              key={k.label}
              style={{ "--je-delay": `${kpis.indexOf(k) * 55}ms` } as React.CSSProperties}
              className={`${k.cardCls} jelly-card-enter jelly-hover-lift rounded-[26px] p-5`}
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-extrabold text-[#240B52]/75">{k.label}</p>
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-2xl border-2 border-white bg-gradient-to-br ${k.tone} text-white shadow-sm`}
                >
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="jelly-text-display mt-3 text-[26px] tracking-tight text-[#240B52] tabular-nums">
                {k.value}
              </p>
            </div>
          );
        })}
      </div>

      {/* Quick POS Cashier / Order Settlement Desk */}
      <div
        style={{ "--je-delay": "180ms" } as React.CSSProperties}
        className="jelly-surface jelly-card-enter p-5 sm:p-6"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border-2 border-white bg-gradient-to-br from-violet-600 to-pink-500 text-white shadow-md">
              <ShoppingBag className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="jelly-text-display text-[19px] text-[#240B52]">
                Cashier Checkout &amp; Redemption Desk
              </h2>
              <p className="text-xs font-medium text-violet-950/65">
                Look up customer phone, auto-fetch name &amp; coupons, redeem with 4-digit OTP, and settle orders live.
              </p>
            </div>
          </div>
          {posCustomer && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="jelly-pill jelly-pill-sans inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-extrabold text-violet-900">
                <Coins className="h-3.5 w-3.5 text-violet-600" />
                {posCustomer.customerName}:{" "}
                {formatMajorMoney(posCustomer.cashbackBalance, currency, locale)}
              </div>
              {posCouponsCount > 0 && (
                <div className="jelly-wallet-badge-pop inline-flex items-center gap-1.5 rounded-full border-2 border-white bg-gradient-to-r from-emerald-500 to-teal-500 px-3 py-1.5 text-xs font-extrabold text-white shadow-sm">
                  🎁 {posCouponsCount} active coupon{posCouponsCount === 1 ? "" : "s"}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="grid gap-3 md:grid-cols-5">
          <input
            value={posPhone}
            onChange={(e) => setPosPhone(e.target.value)}
            placeholder="Customer phone (+91...)"
            className="jelly-input rounded-2xl px-3.5 py-2.5 text-xs"
          />
          <input
            value={posName}
            onChange={(e) => setPosName(e.target.value)}
            placeholder="Customer name (auto)"
            className="jelly-input rounded-2xl px-3.5 py-2.5 text-xs"
          />
          <input
            type="number"
            min={1}
            step="any"
            value={posOrderAmount}
            onChange={(e) => setPosOrderAmount(e.target.value)}
            placeholder={`Order total (${currency})`}
            className="jelly-input rounded-2xl px-3.5 py-2.5 text-xs tabular-nums"
          />
          <select
            value={posOrderType}
            onChange={(e) => setPosOrderType(e.target.value as LoyaltyOrderType)}
            className="jelly-input rounded-2xl px-3.5 py-2.5 text-xs"
          >
            <option value="DINE_IN">Dine-In</option>
            <option value="TAKEAWAY">Takeaway</option>
            <option value="DELIVERY">Delivery</option>
          </select>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={posPhone.replace(/\D/g, "").length < 7}
              onClick={() => setRedeemOpen(true)}
              className="jelly-pill jelly-pill-sans flex-1 cursor-pointer rounded-full px-3 py-2.5 text-xs font-extrabold text-violet-800 disabled:opacity-45"
            >
              {posDiscount > 0
                ? `−${formatMajorMoney(posDiscount, currency, locale)}`
                : "Redeem"}
            </button>
            <button
              type="button"
              disabled={posSettling}
              onClick={handleSettleOrder}
              className="cielora-gradient-btn jelly-cta-pill jelly-btn-shimmer relative flex-1 cursor-pointer overflow-hidden rounded-full px-3 py-2.5 text-xs font-extrabold text-white disabled:opacity-45"
            >
              {posSettling ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "Settle"}
            </button>
          </div>
        </div>
        {posDiscount > 0 && (
          <p className="mt-2.5 text-xs font-bold text-emerald-700">
            OTP-verified discount applied:{" "}
            {formatMajorMoney(posDiscount, currency, locale)} · Net payable:{" "}
            {formatMajorMoney(netPayable, currency, locale)}
          </p>
        )}
      </div>

      {/* Programs Grid */}
      <div className="space-y-3">
        <h2 className="jelly-text-display text-[20px] text-[#240B52]">Cashback Programs</h2>
        {loading && !data ? (
          <div className="jelly-surface p-10 text-center text-sm font-semibold text-violet-700">
            Loading loyalty programs...
          </div>
        ) : (data?.programs.length ?? 0) === 0 ? (
          <div className="jelly-surface border-2 border-dashed border-violet-200 p-12 text-center">
            <Coins className="mx-auto h-10 w-10 text-violet-300" />
            <h3 className="jelly-text-display mt-3 text-xl text-[#240B52]">
              No cashback programs yet
            </h3>
            <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
              Launch your first percentage or fixed cashback rule to reward customers automatically on every order.
            </p>
            <Link
              href="/loyalty/new"
              className="cielora-gradient-btn jelly-cta-pill mt-4 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-extrabold text-white shadow-md"
            >
              <Plus className="h-4 w-4" /> Create Cashback Program
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {data!.programs.map((prog, pIdx) => (
              <div
                key={prog.id}
                style={{ "--je-delay": `${Math.min(pIdx * 60, 280)}ms` } as React.CSSProperties}
                className="jelly-surface jelly-card-enter jelly-hover-lift flex flex-col justify-between p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border border-white px-3 py-0.5 text-[10px] font-extrabold shadow-xs ${
                          prog.isActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {prog.isActive ? "Active" : "Paused"}
                      </span>
                      <h3 className="jelly-text-display mt-2 text-[20px] text-[#240B52]">
                        {prog.name}
                      </h3>
                      <p className="text-xs font-medium text-violet-950/70">
                        {prog.rewardType === "PERCENT"
                          ? `${prog.cashbackValue}% cashback`
                          : `${formatMajorMoney(prog.cashbackValue, currency, locale)} fixed cashback`}
                        {prog.minOrderAmount > 0
                          ? ` · Min ${formatMajorMoney(prog.minOrderAmount, currency, locale)}`
                          : ""}
                        {prog.maxCashbackCap
                          ? ` · Cap ${formatMajorMoney(prog.maxCashbackCap, currency, locale)}`
                          : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleProgram(prog)}
                      className={`h-6.5 w-12 shrink-0 cursor-pointer rounded-full border-2 border-white shadow-inner transition ${
                        prog.isActive ? "bg-emerald-500" : "bg-slate-300"
                      }`}
                      aria-label={`Toggle ${prog.name}`}
                    >
                      <span
                        className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                          prog.isActive ? "translate-x-5.5" : "translate-x-0.5"
                        }`}
                      />
                    </button>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {prog.orderTypes.map((ot) => (
                      <span
                        key={ot}
                        className="rounded-full border border-white bg-pink-50 px-2.5 py-0.5 text-[10px] font-extrabold text-pink-700 shadow-xs"
                      >
                        {formatOrderTypeLabel(ot)}
                      </span>
                    ))}
                    <span className="rounded-full border border-white bg-violet-50 px-2.5 py-0.5 text-[10px] font-bold text-violet-700 shadow-xs">
                      WhatsApp: {prog.whatsappEnabled ? "On" : "Off"}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                    <div className="jelly-card-violet rounded-2xl p-2.5">
                      <p className="text-[10px] font-bold text-slate-500">Members</p>
                      <p className="text-sm font-black text-[#240B52] tabular-nums">
                        {prog.stats?.members ?? 0}
                      </p>
                    </div>
                    <div className="jelly-card-mint rounded-2xl p-2.5">
                      <p className="text-[10px] font-bold text-emerald-700">Issued</p>
                      <p className="text-sm font-black text-emerald-700 tabular-nums">
                        {formatMajorMoney(prog.stats?.totalCashbackEarned ?? 0, currency, locale)}
                      </p>
                    </div>
                    <div className="jelly-card-rose rounded-2xl p-2.5">
                      <p className="text-[10px] font-bold text-pink-700">Redeemed</p>
                      <p className="text-sm font-black text-violet-700 tabular-nums">
                        {formatMajorMoney(prog.stats?.totalCashbackRedeemed ?? 0, currency, locale)}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2 border-t border-violet-100/80 pt-3">
                  <Link
                    href={`/loyalty/${prog.id}`}
                    className="jelly-pill jelly-pill-sans flex-1 rounded-full py-2 text-center text-xs font-extrabold text-violet-800"
                  >
                    View Analytics
                  </Link>
                  <Link
                    href={`/loyalty/${prog.id}/edit`}
                    className="jelly-pill jelly-pill-sans rounded-full px-5 py-2 text-xs font-bold text-[#240B52]"
                  >
                    Edit
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recent Transactions */}
      {(data?.recentTransactions.length ?? 0) > 0 && (
        <div className="jelly-surface p-5 sm:p-6">
          <h2 className="jelly-text-display mb-3 text-[20px] text-[#240B52]">
            Recent Cashback Activity
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-violet-100 text-[10.5px] font-extrabold uppercase tracking-wider text-violet-800/70">
                  <th className="pb-2.5">Customer</th>
                  <th className="pb-2.5">Order</th>
                  <th className="pb-2.5">Type</th>
                  <th className="pb-2.5 text-right">Amount</th>
                  <th className="pb-2.5 text-right">Balance After</th>
                  <th className="pb-2.5">WhatsApp</th>
                  <th className="pb-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-violet-50">
                {data!.recentTransactions.map((tx) => (
                  <tr key={tx.id} className="transition hover:bg-violet-50/40">
                    <td className="py-2.5">
                      <p className="font-extrabold text-[#240B52]">{tx.customerName || "Customer"}</p>
                      <p className="text-[11px] text-slate-500">{tx.customerPhone || tx.normalizedPhone}</p>
                    </td>
                    <td className="py-2.5 text-slate-600">
                      {tx.orderRef || "-"} · {formatOrderTypeLabel(tx.orderType)}
                    </td>
                    <td className="py-2.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                          tx.type === "EARN"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {tx.type}
                      </span>
                    </td>
                    <td
                      className={`py-2.5 text-right font-black tabular-nums ${
                        tx.type === "EARN" ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {tx.type === "EARN" ? "+" : "-"}
                      {formatMajorMoney(tx.amount, currency, locale)}
                    </td>
                    <td className="py-2.5 text-right font-bold text-[#240B52] tabular-nums">
                      {formatMajorMoney(tx.balanceAfter, currency, locale)}
                    </td>
                    <td className="py-2.5">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                          WA_BADGE[tx.whatsappStatus] || WA_BADGE.NOT_CONFIGURED
                        }`}
                      >
                        {tx.whatsappStatus}
                      </span>
                    </td>
                    <td className="py-2.5 text-right">
                      {tx.whatsappStatus === "FAILED" && (
                        <button
                          type="button"
                          disabled={retryingId === tx.id}
                          onClick={() => handleRetryTx(tx.id)}
                          className="jelly-btn-rose jelly-pill-sans cursor-pointer rounded-full px-3 py-1 text-[10.5px] font-bold"
                        >
                          {retryingId === tx.id ? "Retrying..." : "Retry"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <LoyaltyRedemptionDialog
        open={redeemOpen}
        onClose={() => setRedeemOpen(false)}
        phone={posPhone}
        customerName={posName}
        currentOrderTotal={orderTotalNum}
        orderType={posOrderType}
        currency={currency}
        locale={locale}
        onDiscountApplied={(discountAmount, stageId) => {
          setPosDiscount(discountAmount);
          setPosStageId(stageId);
          setNotice({
            type: "ok",
            text: `Verified OTP! ${formatMajorMoney(
              discountAmount,
              currency,
              locale
            )} discount ready — click Settle to complete the order.`,
          });
        }}
      />
    </div>
  );
}
