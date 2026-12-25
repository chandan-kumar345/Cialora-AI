"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Coins,
  CreditCard,
  Edit3,
  Loader2,
  RefreshCw,
  Trash2,
  TrendingUp,
  Users,
} from "lucide-react";
import { useWorkspace } from "@/components/WorkspaceProvider";
import {
  LOYALTY_DATE_RANGES,
  formatMajorMoney,
  formatOrderTypeLabel,
  type LoyaltyDateRange,
  type LoyaltyProgramView,
  type LoyaltyTransactionView,
} from "@/lib/loyalty-shared";

interface DetailResponse {
  branding: {
    businessName: string;
    currency: string;
    locale: string;
    whatsappCloudConnected: boolean;
    whatsappQrConnected: boolean;
  };
  program: LoyaltyProgramView;
  range: LoyaltyDateRange;
  kpis: {
    members: number;
    totalCashbackEarned: number;
    totalCashbackRedeemed: number;
    redemptionsCount: number;
    revenueInfluenced: number;
  };
  chartSeries: Array<{
    date: string;
    earned: number;
    redeemed: number;
    revenue: number;
    count: number;
  }>;
  customers: Array<{
    id: string;
    customerPhone: string;
    customerName: string;
    cashbackBalance: number;
    totalCashbackEarned: number;
    totalCashbackRedeemed: number;
    totalVisits: number;
    totalOrderValue: number;
    lastOrderAt: string | null;
  }>;
  transactions: LoyaltyTransactionView[];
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

export function LoyaltyProgramDetailClient({ programId }: { programId: string }) {
  const router = useRouter();
  const { user } = useWorkspace();
  const [range, setRange] = useState<LoyaltyDateRange>("30D");
  const [data, setData] = useState<DetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"TRANSACTIONS" | "CUSTOMERS">("TRANSACTIONS");
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const currency = data?.branding.currency || user.currency || "INR";
  const locale = data?.branding.locale || user.locale || "en-IN";

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/loyalty/${programId}?range=${range}`, {
        cache: "no-store",
      });
      if (res.status === 404) {
        router.push("/loyalty");
        return;
      }
      if (res.ok) {
        setData((await res.json()) as DetailResponse);
      }
    } finally {
      setLoading(false);
    }
  }, [programId, range, router]);

  useEffect(() => {
    load();
  }, [load]);

  const handleToggle = async () => {
    if (!data) return;
    const res = await fetch(`/api/loyalty/${programId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !data.program.isActive }),
    });
    if (res.ok) load();
  };

  const handleDelete = async () => {
    if (!window.confirm("Delete this loyalty program? Existing customer balances stay intact.")) {
      return;
    }
    setDeleting(true);
    try {
      const res = await fetch(`/api/loyalty/${programId}`, { method: "DELETE" });
      if (res.ok) router.push("/loyalty");
    } finally {
      setDeleting(false);
    }
  };

  const handleRetry = async (txId: string) => {
    setRetryingId(txId);
    try {
      await fetch(`/api/loyalty/transactions/${txId}/retry`, { method: "POST" });
      await load();
    } finally {
      setRetryingId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-400">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-purple-600" />
        Loading program analytics...
      </div>
    );
  }
  if (!data) return null;

  const maxBar = Math.max(
    1,
    ...data.chartSeries.map((d) => Math.max(d.earned, d.redeemed))
  );
  const maxRev = Math.max(1, ...data.chartSeries.map((d) => d.revenue));

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/loyalty"
            className="mb-1 inline-flex items-center gap-1.5 text-xs font-semibold text-purple-600 hover:text-purple-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Loyalty
          </Link>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-black tracking-tight text-slate-900">
              {data.program.name}
            </h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                data.program.isActive
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              {data.program.isActive ? "Active" : "Paused"}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {data.program.rewardType === "PERCENT"
              ? `${data.program.cashbackValue}% cashback`
              : `${formatMajorMoney(data.program.cashbackValue, currency, locale)} fixed cashback`}
            {" · "}Min order {formatMajorMoney(data.program.minOrderAmount, currency, locale)}
            {data.program.maxCashbackCap
              ? ` · Cap ${formatMajorMoney(data.program.maxCashbackCap, currency, locale)}`
              : ""}
            {" · "}Orders: {data.program.orderTypes.map(formatOrderTypeLabel).join(", ")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggle}
            className={`rounded-2xl border px-4 py-2 text-xs font-bold ${
              data.program.isActive
                ? "border-amber-200 bg-amber-50 text-amber-800"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            {data.program.isActive ? "Pause Program" : "Activate"}
          </button>
          <Link
            href={`/loyalty/${programId}/edit`}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Edit3 className="h-3.5 w-3.5" /> Edit
          </Link>
          <button
            type="button"
            disabled={deleting}
            onClick={handleDelete}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </button>
        </div>
      </div>

      {/* Date Range Selector */}
      <div className="flex flex-wrap items-center gap-2">
        {LOYALTY_DATE_RANGES.map((r) => (
          <button
            key={r.value}
            type="button"
            onClick={() => setRange(r.value)}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
              range === r.value
                ? "bg-purple-600 text-white shadow-sm"
                : "border border-purple-100 bg-white text-slate-600 hover:bg-purple-50"
            }`}
          >
            {r.label}
          </button>
        ))}
        <button
          type="button"
          onClick={load}
          className="ml-auto inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Sync
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-3xl border border-purple-100 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Members</span>
            <Users className="h-4 w-4 text-purple-600" />
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900">{data.kpis.members}</p>
        </div>
        <div className="rounded-3xl border border-purple-100 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Cashback Earned</span>
            <Coins className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-black text-emerald-700">
            {formatMajorMoney(data.kpis.totalCashbackEarned, currency, locale)}
          </p>
        </div>
        <div className="rounded-3xl border border-purple-100 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Redeemed ({data.kpis.redemptionsCount})</span>
            <CreditCard className="h-4 w-4 text-fuchsia-600" />
          </div>
          <p className="mt-2 text-2xl font-black text-fuchsia-700">
            {formatMajorMoney(data.kpis.totalCashbackRedeemed, currency, locale)}
          </p>
        </div>
        <div className="rounded-3xl border border-purple-100 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Revenue</span>
            <TrendingUp className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900">
            {formatMajorMoney(data.kpis.revenueInfluenced, currency, locale)}
          </p>
        </div>
      </div>

      {/* Daily Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-3xl border border-purple-100 bg-white p-5 shadow-sm">
          <h3 className="text-xs font-black uppercase tracking-wide text-slate-500">
            Daily Cashback Issued vs Redeemed
          </h3>
          {data.chartSeries.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-400">
              No transactions in this date range.
            </p>
          ) : (
            <div className="mt-4 flex h-44 items-end gap-2 overflow-x-auto pb-2">
              {data.chartSeries.map((pt) => (
                <div key={pt.date} className="flex min-w-[38px] flex-1 flex-col items-center gap-1">
                  <div className="flex h-32 w-full items-end justify-center gap-1">
                    <div
                      title={`Earned: ${formatMajorMoney(pt.earned, currency, locale)}`}
                      className="w-3 rounded-t-md bg-emerald-500"
                      style={{ height: `${Math.max(4, (pt.earned / maxBar) * 100)}%` }}
                    />
                    <div
                      title={`Redeemed: ${formatMajorMoney(pt.redeemed, currency, locale)}`}
                      className="w-3 rounded-t-md bg-purple-500"
                      style={{ height: `${Math.max(4, (pt.redeemed / maxBar) * 100)}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-slate-400">{pt.date.slice(5)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-3xl border border-purple-100 bg-white p-5 shadow-sm">
          <h3 className="text-xs font-black uppercase tracking-wide text-slate-500">
            Daily Revenue Influenced
          </h3>
          {data.chartSeries.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-400">
              No revenue recorded in this date range.
            </p>
          ) : (
            <div className="mt-4 flex h-44 items-end gap-2 overflow-x-auto pb-2">
              {data.chartSeries.map((pt) => (
                <div key={pt.date} className="flex min-w-[38px] flex-1 flex-col items-center gap-1">
                  <div className="flex h-32 w-full items-end justify-center">
                    <div
                      title={`Revenue: ${formatMajorMoney(pt.revenue, currency, locale)}`}
                      className="w-6 rounded-t-md bg-gradient-to-t from-violet-600 to-fuchsia-400"
                      style={{ height: `${Math.max(4, (pt.revenue / maxRev) * 100)}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-slate-400">{pt.date.slice(5)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Tabs: Transactions vs Customer Directory */}
      <div className="rounded-3xl border border-purple-100 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
          {(["TRANSACTIONS", "CUSTOMERS"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-xl px-4 py-1.5 text-xs font-bold ${
                tab === t
                  ? "bg-purple-600 text-white"
                  : "bg-slate-50 text-slate-600 hover:bg-purple-50"
              }`}
            >
              {t === "TRANSACTIONS"
                ? `Transactions (${data.transactions.length})`
                : `Customer Directory (${data.customers.length})`}
            </button>
          ))}
        </div>

        {tab === "TRANSACTIONS" ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] uppercase text-slate-400">
                  <th className="pb-2">Customer</th>
                  <th className="pb-2">Order</th>
                  <th className="pb-2">Type</th>
                  <th className="pb-2 text-right">Amount</th>
                  <th className="pb-2">WhatsApp</th>
                  <th className="pb-2 text-right">Retry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {data.transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5">
                      <p className="font-bold text-slate-800">{tx.customerName || "Customer"}</p>
                      <p className="text-[11px] text-slate-500">{tx.customerPhone || tx.normalizedPhone}</p>
                    </td>
                    <td className="py-2.5 text-slate-600">
                      {tx.orderRef || "-"} ({formatOrderTypeLabel(tx.orderType)})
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
                    <td className="py-2.5 text-right font-bold">
                      {tx.type === "EARN" ? "+" : "-"}
                      {formatMajorMoney(tx.amount, currency, locale)}
                    </td>
                    <td className="py-2.5">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          WA_BADGE[tx.whatsappStatus] || WA_BADGE.NOT_CONFIGURED
                        }`}
                        title={tx.whatsappError || undefined}
                      >
                        {tx.whatsappStatus}
                      </span>
                    </td>
                    <td className="py-2.5 text-right">
                      {(tx.whatsappStatus === "FAILED" || tx.whatsappStatus === "NOT_CONFIGURED") && (
                        <button
                          type="button"
                          disabled={retryingId === tx.id}
                          onClick={() => handleRetry(tx.id)}
                          className="rounded-lg bg-purple-50 px-2.5 py-1 text-[10px] font-bold text-purple-700 hover:bg-purple-100"
                        >
                          {retryingId === tx.id ? "Sending..." : "Retry"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {data.transactions.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      No transactions yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] uppercase text-slate-400">
                  <th className="pb-2">Customer</th>
                  <th className="pb-2 text-right">Visits</th>
                  <th className="pb-2 text-right">Total Spend</th>
                  <th className="pb-2 text-right">Earned</th>
                  <th className="pb-2 text-right">Redeemed</th>
                  <th className="pb-2 text-right">Current Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {data.customers.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5">
                      <p className="font-bold text-slate-800">{c.customerName}</p>
                      <p className="text-[11px] text-slate-500">{c.customerPhone}</p>
                    </td>
                    <td className="py-2.5 text-right text-slate-600">{c.totalVisits}</td>
                    <td className="py-2.5 text-right text-slate-700">
                      {formatMajorMoney(c.totalOrderValue, currency, locale)}
                    </td>
                    <td className="py-2.5 text-right font-semibold text-emerald-600">
                      {formatMajorMoney(c.totalCashbackEarned, currency, locale)}
                    </td>
                    <td className="py-2.5 text-right font-semibold text-rose-600">
                      {formatMajorMoney(c.totalCashbackRedeemed, currency, locale)}
                    </td>
                    <td className="py-2.5 text-right font-black text-purple-700">
                      {formatMajorMoney(c.cashbackBalance, currency, locale)}
                    </td>
                  </tr>
                ))}
                {data.customers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      No customers enrolled yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
