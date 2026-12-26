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
      tone: "from-violet-500 to-purple-600",
    },
    {
      label: "Total Cashback",
      value: formatMajorMoney(data?.metrics.totalCashback ?? 0, currency, locale),
      icon: Coins,
      tone: "from-fuchsia-500 to-pink-500",
    },
    {
      label: "Redemptions",
      value: String(data?.metrics.redemptions ?? 0),
      icon: CreditCard,
      tone: "from-emerald-500 to-teal-500",
    },
    {
      label: "Revenue Tracked",
      value: formatMajorMoney(data?.metrics.revenue ?? 0, currency, locale),
      icon: TrendingUp,
      tone: "from-amber-500 to-orange-500",
    },
  ];

  const orderTotalNum = Math.max(0, Number(posOrderAmount || 0));
  const netPayable = Math.max(0, orderTotalNum - posDiscount);

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-purple-50 px-3 py-1 text-[11px] font-bold text-purple-700">
            <Sparkles className="h-3.5 w-3.5" /> Real-time Cashback Engine
          </div>
          <h1 className="mt-2 text-2xl font-black tracking-tight text-slate-900">
            Loyalty & Cashback
          </h1>
          <p className="text-sm text-slate-500">
            Turn repeat buyers into regulars with WhatsApp cashback alerts and OTP-protected redemptions.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadOverview}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-purple-100 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-sm hover:bg-purple-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
          <Link
            href="/loyalty/new"
            className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-500 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-purple-200 transition hover:opacity-95"
          >
            <Plus className="h-4 w-4" /> Create Cashback Program
          </Link>
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs font-semibold ${
            notice.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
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
              className="rounded-3xl border border-purple-100 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-500">{k.label}</p>
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-to-br ${k.tone} text-white shadow-sm`}
                >
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-black tracking-tight text-slate-900">{k.value}</p>
            </div>
          );
        })}
      </div>

      {/* Quick POS Cashier / Order Settlement Desk */}
      <div className="rounded-3xl border border-purple-200 bg-gradient-to-br from-white via-purple-50/40 to-fuchsia-50/40 p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-purple-600 text-white">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-black text-slate-900">
                Cashier Checkout & Redemption Desk
              </h2>
              <p className="text-xs text-slate-500">
                Look up customer phone, redeem with 4-digit OTP, and settle orders with live cashback updates.
              </p>
            </div>
          </div>
          {posCustomer && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-purple-200 bg-white px-3.5 py-1.5 text-xs font-bold text-purple-800 shadow-sm">
                <Coins className="h-3.5 w-3.5 text-purple-600" />
                {posCustomer.customerName}:{" "}
                {formatMajorMoney(posCustomer.cashbackBalance, currency, locale)}
              </div>
              {posCouponsCount > 0 && (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-700 shadow-sm">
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
            className="rounded-2xl border border-purple-100 bg-white px-3.5 py-2.5 text-xs outline-none focus:border-purple-500"
          />
          <input
            value={posName}
            onChange={(e) => setPosName(e.target.value)}
            placeholder="Customer name"
            className="rounded-2xl border border-purple-100 bg-white px-3.5 py-2.5 text-xs outline-none focus:border-purple-500"
          />
          <input
            type="number"
            min={1}
            step="any"
            value={posOrderAmount}
            onChange={(e) => setPosOrderAmount(e.target.value)}
            placeholder={`Order total (${currency})`}
            className="rounded-2xl border border-purple-100 bg-white px-3.5 py-2.5 text-xs outline-none focus:border-purple-500"
          />
          <select
            value={posOrderType}
            onChange={(e) => setPosOrderType(e.target.value as LoyaltyOrderType)}
            className="rounded-2xl border border-purple-100 bg-white px-3.5 py-2.5 text-xs outline-none focus:border-purple-500"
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
              className="flex-1 rounded-2xl border border-purple-300 bg-purple-50 px-3 py-2.5 text-xs font-bold text-purple-700 hover:bg-purple-100 disabled:opacity-45"
            >
              {posDiscount > 0
                ? `−${formatMajorMoney(posDiscount, currency, locale)}`
                : "Redeem"}
            </button>
            <button
              type="button"
              disabled={posSettling}
              onClick={handleSettleOrder}
              className="flex-1 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-500 px-3 py-2.5 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-45"
            >
              {posSettling ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "Settle"}
            </button>
          </div>
        </div>
        {posDiscount > 0 && (
          <p className="mt-2 text-xs font-semibold text-emerald-700">
            OTP-verified discount applied:{" "}
            {formatMajorMoney(posDiscount, currency, locale)} · Net payable:{" "}
            {formatMajorMoney(netPayable, currency, locale)}
          </p>
        )}
      </div>

      {/* Programs Grid */}
      <div className="space-y-3">
        <h2 className="text-sm font-black text-slate-900">Cashback Programs</h2>
        {loading && !data ? (
          <div className="rounded-3xl border border-purple-100 bg-white p-10 text-center text-sm text-slate-400">
            Loading loyalty programs...
          </div>
        ) : (data?.programs.length ?? 0) === 0 ? (
          <div className="rounded-3xl border border-dashed border-purple-200 bg-white p-12 text-center">
            <Coins className="mx-auto h-10 w-10 text-purple-300" />
            <h3 className="mt-3 text-base font-black text-slate-800">
              No cashback programs yet
            </h3>
            <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
              Launch your first percentage or fixed cashback rule to reward customers automatically on every order.
            </p>
            <Link
              href="/loyalty/new"
              className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-500 px-5 py-2.5 text-xs font-bold text-white shadow-md"
            >
              <Plus className="h-4 w-4" /> Create Cashback Program
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {data!.programs.map((prog) => (
              <div
                key={prog.id}
                className="flex flex-col justify-between rounded-3xl border border-purple-100 bg-white p-5 shadow-sm transition hover:border-purple-200"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          prog.isActive
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {prog.isActive ? "Active" : "Paused"}
                      </span>
                      <h3 className="mt-1.5 text-base font-black text-slate-900">
                        {prog.name}
                      </h3>
                      <p className="text-xs text-slate-500">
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
                      className={`h-6 w-11 shrink-0 rounded-full transition ${
                        prog.isActive ? "bg-emerald-500" : "bg-slate-300"
                      }`}
                      aria-label={`Toggle ${prog.name}`}
                    >
                      <span
                        className={`block h-5 w-5 rounded-full bg-white shadow transition ${
                          prog.isActive ? "translate-x-5" : "translate-x-0.5"
                        }`}
                      />
                    </button>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {prog.orderTypes.map((ot) => (
                      <span
                        key={ot}
                        className="rounded-lg bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700"
                      >
                        {formatOrderTypeLabel(ot)}
                      </span>
                    ))}
                    <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      WhatsApp: {prog.whatsappEnabled ? "On" : "Off"}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 p-3 text-center">
                    <div>
                      <p className="text-[10px] text-slate-500">Members</p>
                      <p className="text-sm font-black text-slate-900">
                        {prog.stats?.members ?? 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Issued</p>
                      <p className="text-sm font-black text-emerald-700">
                        {formatMajorMoney(prog.stats?.totalCashbackEarned ?? 0, currency, locale)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Redeemed</p>
                      <p className="text-sm font-black text-purple-700">
                        {formatMajorMoney(prog.stats?.totalCashbackRedeemed ?? 0, currency, locale)}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3">
                  <Link
                    href={`/loyalty/${prog.id}`}
                    className="flex-1 rounded-xl bg-purple-50 py-2 text-center text-xs font-bold text-purple-700 hover:bg-purple-100"
                  >
                    View Analytics
                  </Link>
                  <Link
                    href={`/loyalty/${prog.id}/edit`}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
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
        <div className="rounded-3xl border border-purple-100 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-black text-slate-900">Recent Cashback Activity</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] uppercase text-slate-400">
                  <th className="pb-2">Customer</th>
                  <th className="pb-2">Order</th>
                  <th className="pb-2">Type</th>
                  <th className="pb-2 text-right">Amount</th>
                  <th className="pb-2 text-right">Balance After</th>
                  <th className="pb-2">WhatsApp</th>
                  <th className="pb-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {data!.recentTransactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5">
                      <p className="font-bold text-slate-800">{tx.customerName || "Customer"}</p>
                      <p className="text-[11px] text-slate-500">{tx.customerPhone || tx.normalizedPhone}</p>
                    </td>
                    <td className="py-2.5 text-slate-600">
                      {tx.orderRef || "-"} · {formatOrderTypeLabel(tx.orderType)}
                    </td>
                    <td className="py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          tx.type === "EARN"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {tx.type}
                      </span>
                    </td>
                    <td
                      className={`py-2.5 text-right font-bold ${
                        tx.type === "EARN" ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {tx.type === "EARN" ? "+" : "-"}
                      {formatMajorMoney(tx.amount, currency, locale)}
                    </td>
                    <td className="py-2.5 text-right font-semibold text-slate-700">
                      {formatMajorMoney(tx.balanceAfter, currency, locale)}
                    </td>
                    <td className="py-2.5">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${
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
                          className="rounded-lg bg-rose-50 px-2.5 py-1 text-[10px] font-bold text-rose-700 hover:bg-rose-100"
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
