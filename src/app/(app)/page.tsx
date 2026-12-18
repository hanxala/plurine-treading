"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  FileText,
  PackagePlus,
  ReceiptText,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { AgingChart, MonthlyCashflowChart, StockCategoryChart } from "@/components/DashboardCharts";
import {
  Badge,
  Card,
  CardHeader,
  InvoiceStatusBadge,
  KpiCard,
  LoadingSpinner,
  PageHeader,
} from "@/components/ui";
import { daysAgoISO, formatDate, formatKES, formatNumber, formatPercent, todayISO } from "@/lib/format";
import type { Customer, Invoice, Product } from "@/lib/types";

interface DashboardData {
  period: { dateFrom: string; dateTo: string };
  kpis: {
    salesExclVat: number;
    vatCollected: number;
    grossSalesInclVat: number;
    cogsTotal: number;
    grossProfit: number;
    marginPercent: number;
    invoiceCount: number;
    cashSalesCount: number;
    cashSalesAmount: number;
    creditSalesCount: number;
    creditSalesAmount: number;
    paymentsReceived: number;
    paymentsCount: number;
    totalOutstandingDebt: number;
    overdueDebt: number;
    overdueCount: number;
    outstandingCount: number;
    unallocatedCredits: number;
    totalStockUnits: number;
    totalStockReceived: number;
    totalStockSold: number;
    sellThroughPercent: number;
    inventoryValue: number;
    productCount: number;
    lowStockCount: number;
  };
  charts: {
    monthlyTrend: { month: string; label: string; sales: number; profit: number; collections: number }[];
    agingBuckets: { bucket: string; amount: number; count: number }[];
    stockByCategory: { category: string; value: number; qty: number }[];
  };
  recentInvoices: Invoice[];
  overdueInvoices: (Invoice & { agingBucket: string; customerTotalOutstanding: number })[];
  lowStockProducts: Product[];
  topCustomersByDebt: Customer[];
}

const PRESETS = [
  { label: "30 Days", days: 30 },
  { label: "60 Days", days: 60 },
  { label: "90 Days", days: 90 },
  { label: "120 Days", days: 120 },
  { label: "All Time", days: 730 },
];

export default function DashboardPage() {
  const { dataVersion } = useAuth();
  const [dateFrom, setDateFrom] = useState(daysAgoISO(120));
  const [dateTo, setDateTo] = useState(todayISO());
  const [activePreset, setActivePreset] = useState(120);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/dashboard?dateFrom=${dateFrom}&dateTo=${dateTo}`, {
        cache: "no-store",
      });
      if (res.ok) {
        setData((await res.json()) as DashboardData);
      }
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  const applyPreset = (days: number) => {
    setActivePreset(days);
    setDateFrom(daysAgoISO(days));
    setDateTo(todayISO());
  };

  return (
    <div>
      <PageHeader
        title="Executive Dashboard"
        subtitle="Real-time overview — Sales, Gross Profit, Cash Collected, and Customer Debt kept strictly separate."
        actions={
          <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-lg p-1">
            {PRESETS.map((p) => (
              <button
                key={p.days}
                onClick={() => applyPreset(p.days)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  activePreset === p.days
                    ? "bg-[#0f2942] text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        }
      />

      {loading && !data ? (
        <LoadingSpinner label="Calculating dashboard metrics..." />
      ) : data ? (
        <div className="space-y-6">
          {/* Primary Separate Financial KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            <KpiCard
              label="Sales (Excl. VAT)"
              value={formatKES(data.kpis.salesExclVat)}
              hint={`+ VAT: ${formatKES(data.kpis.vatCollected)} (Total ${formatKES(data.kpis.grossSalesInclVat)})`}
              icon={ReceiptText}
              tone="navy"
              badge={<Badge tone="navy">{data.kpis.invoiceCount} invoices</Badge>}
            />
            <KpiCard
              label="Gross Profit"
              value={formatKES(data.kpis.grossProfit)}
              hint={`COGS: ${formatKES(data.kpis.cogsTotal)}`}
              icon={TrendingUp}
              tone="emerald"
              badge={<Badge tone="emerald">{formatPercent(data.kpis.marginPercent)} margin</Badge>}
            />
            <KpiCard
              label="Payments Received"
              value={formatKES(data.kpis.paymentsReceived)}
              hint={`${data.kpis.paymentsCount} receipt(s) • Cash collected in period`}
              icon={Wallet}
              tone="blue"
              badge={
                data.kpis.unallocatedCredits > 0 ? (
                  <Badge tone="purple">{formatKES(data.kpis.unallocatedCredits)} unalloc.</Badge>
                ) : undefined
              }
            />
            <KpiCard
              label="Outstanding Customer Debt"
              value={formatKES(data.kpis.totalOutstandingDebt)}
              hint={`${data.kpis.outstandingCount} open invoice(s) across customers`}
              icon={AlertTriangle}
              tone={data.kpis.overdueCount > 0 ? "rose" : "amber"}
              badge={
                data.kpis.overdueCount > 0 ? (
                  <Badge tone="rose">
                    {data.kpis.overdueCount} overdue ({formatKES(data.kpis.overdueDebt)})
                  </Badge>
                ) : (
                  <Badge tone="emerald">None overdue</Badge>
                )
              }
            />
            <KpiCard
              label="Current Stock Value (WAC)"
              value={formatKES(data.kpis.inventoryValue)}
              hint={`${formatNumber(data.kpis.totalStockUnits)} pcs across ${data.kpis.productCount} SKUs`}
              icon={Boxes}
              tone="slate"
              badge={
                <Badge tone={data.kpis.lowStockCount > 0 ? "amber" : "emerald"}>
                  {data.kpis.lowStockCount > 0 ? `${data.kpis.lowStockCount} low stock` : "Stock healthy"}
                </Badge>
              }
            />
            <KpiCard
              label="Cash vs Credit Split"
              value={`${data.kpis.cashSalesCount} Cash / ${data.kpis.creditSalesCount} Credit`}
              hint={`Sell-through pace: ${formatPercent(data.kpis.sellThroughPercent)} of imported units`}
              icon={FileText}
              tone="amber"
              badge={
                <Link href="/sales/new" className="text-[11px] font-semibold text-[#1b5e8a] hover:underline">
                  New Sale →
                </Link>
              }
            />
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            <Card className="xl:col-span-2">
              <CardHeader
                title="Sales vs Collections vs Gross Profit (Last 6 Months)"
                subtitle="Compares invoiced revenue (excl. VAT), actual money collected, and earned gross profit"
              />
              <div className="p-5">
                <MonthlyCashflowChart data={data.charts.monthlyTrend} />
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Receivables Aging"
                subtitle="Unpaid & partial credit invoices by days outstanding"
                action={
                  <Link href="/outstanding" className="text-xs font-semibold text-[#1b5e8a] hover:underline">
                    View all
                  </Link>
                }
              />
              <div className="p-5">
                <AgingChart data={data.charts.agingBuckets} />
              </div>
            </Card>
          </div>

          {/* Stock by Category + Overdue Invoices */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <Card>
              <CardHeader
                title="Inventory Valuation by Category"
                subtitle="Current available units valued at Weighted Average Cost"
                action={
                  <Link href="/inventory" className="text-xs font-semibold text-[#1b5e8a] hover:underline">
                    Open inventory
                  </Link>
                }
              />
              <div className="p-5">
                <StockCategoryChart data={data.charts.stockByCategory} />
                {/* Shipment sell-through progress bar */}
                <div className="mt-4 pt-4 border-t border-slate-100">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-slate-700">Overall Stock Sell-Through Pace</span>
                    <span className="tabular-nums font-bold text-[#0f2942]">
                      {formatNumber(data.kpis.totalStockSold)} / {formatNumber(data.kpis.totalStockReceived)} units ({formatPercent(data.kpis.sellThroughPercent)})
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#0f2942] to-[#1b5e8a]"
                      style={{ width: `${Math.min(100, data.kpis.sellThroughPercent)}%` }}
                    />
                  </div>
                </div>
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Overdue Invoices Requiring Follow-Up"
                subtitle="Invoices past agreed customer credit terms"
                action={
                  <Link href="/outstanding?overdueStatus=overdue" className="text-xs font-semibold text-rose-600 hover:underline">
                    Full list
                  </Link>
                }
              />
              <div className="overflow-x-auto">
                {data.overdueInvoices.length === 0 ? (
                  <div className="py-10 text-center text-sm text-emerald-700 font-medium">
                    No overdue invoices right now.
                  </div>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        <th className="py-2.5 px-5 text-left">Invoice / Customer</th>
                        <th className="py-2.5 px-3 text-right">Due</th>
                        <th className="py-2.5 px-3 text-right">Balance</th>
                        <th className="py-2.5 px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.overdueInvoices.map((inv) => (
                        <tr key={inv.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-5">
                            <Link href={`/sales/${inv.id}`} className="font-semibold text-[#0f2942] hover:underline">
                              {inv.invoiceNumber}
                            </Link>
                            <div className="text-xs text-slate-500 truncate max-w-[180px]">{inv.customerName}</div>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <div className="text-xs font-medium text-rose-600">{inv.daysOverdue}d overdue</div>
                            <div className="text-[11px] text-slate-400">{formatDate(inv.dueDate)}</div>
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums font-semibold text-slate-900">
                            {formatKES(inv.outstandingBalance)}
                          </td>
                          <td className="py-3 px-5 text-right">
                            <Link
                              href={`/payments?customerId=${inv.customerId}&invoiceId=${inv.id}`}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                            >
                              Collect
                              <ArrowRight className="h-3 w-3" />
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </Card>
          </div>

          {/* Recent Invoices + Top Debtors & Low Stock */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            <Card className="xl:col-span-2">
              <CardHeader
                title="Recent Sales Invoices"
                subtitle="Latest wholesale invoices with locked gross profit & status"
                action={
                  <Link href="/sales" className="text-xs font-semibold text-[#1b5e8a] hover:underline">
                    Sales history →
                  </Link>
                }
              />
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="py-2.5 px-5 text-left">Invoice</th>
                      <th className="py-2.5 px-3 text-left">Customer</th>
                      <th className="py-2.5 px-3 text-right">Excl. VAT</th>
                      <th className="py-2.5 px-3 text-right">Profit</th>
                      <th className="py-2.5 px-5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.recentInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-5">
                          <Link href={`/sales/${inv.id}`} className="font-semibold text-[#0f2942] hover:underline">
                            {inv.invoiceNumber}
                          </Link>
                          <div className="text-[11px] text-slate-400">
                            {formatDate(inv.invoiceDate)} • {inv.saleType.toUpperCase()}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="text-slate-800 font-medium">{inv.customerName}</div>
                          <div className="text-[11px] text-slate-400">{inv.customerMarket}</div>
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-slate-700">
                          {formatKES(inv.subtotalExclVat)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          <span className="font-semibold text-emerald-700">{formatKES(inv.grossProfit)}</span>
                          <div className="text-[10px] text-slate-400">{formatPercent(inv.marginPercent)}</div>
                        </td>
                        <td className="py-3 px-5 text-right">
                          <InvoiceStatusBadge status={inv.paymentStatus} isOverdue={inv.isOverdue} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Top Balances & Reorder Watch"
                subtitle="Highest customer credit exposure"
                action={
                  <Link href="/customers" className="text-xs font-semibold text-[#1b5e8a] hover:underline">
                    Customers
                  </Link>
                }
              />
              <div className="p-4 space-y-3">
                {data.topCustomersByDebt.map((c) => (
                  <Link
                    key={c.id}
                    href={`/customers/${c.id}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 p-2.5 hover:bg-slate-50 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-900">{c.name}</div>
                      <div className="text-[11px] text-slate-500">{c.market}</div>
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <div className="text-xs font-bold text-slate-900">{formatKES(c.outstandingBalance)}</div>
                      {c.overdueBalance > 0 && (
                        <div className="text-[10px] font-medium text-rose-600">
                          {formatKES(c.overdueBalance)} overdue
                        </div>
                      )}
                    </div>
                  </Link>
                ))}
                {data.lowStockProducts.length > 0 && (
                  <div className="pt-3 border-t border-slate-100">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">
                        Low Stock Alerts
                      </span>
                      <Link href="/receive-stock" className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1b5e8a] hover:underline">
                        <PackagePlus className="h-3 w-3" /> Restock
                      </Link>
                    </div>
                    {data.lowStockProducts.map((p) => (
                      <div key={p.id} className="flex items-center justify-between text-xs py-1">
                        <span className="truncate text-slate-700">{p.name}</span>
                        <Badge tone="amber">{p.qtyAvailable} left</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}
