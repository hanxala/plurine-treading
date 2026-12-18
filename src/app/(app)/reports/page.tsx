"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import * as XLSX from "xlsx";
import {
  AlertTriangle,
  Boxes,
  Download,
  FileSpreadsheet,
  Info,
  Printer,
  ReceiptText,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import {
  Badge,
  Button,
  Card,
  inputClass,
  InvoiceStatusBadge,
  LoadingSpinner,
  PageHeader,
} from "@/components/ui";
import { daysAgoISO, formatDate, formatKES, formatNumber, formatPercent, todayISO } from "@/lib/format";
import { PAYMENT_METHOD_LABELS, type Customer, type Invoice, type Payment, type Product } from "@/lib/types";

type ReportType = "sales" | "profit" | "stock" | "customer_balances" | "outstanding" | "payments";
type ProfitGroup = "invoice" | "product" | "customer";

const REPORT_TABS: { key: ReportType; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "sales", label: "Sales Report", icon: ReceiptText },
  { key: "profit", label: "Profit Report", icon: TrendingUp },
  { key: "stock", label: "Stock Valuation", icon: Boxes },
  { key: "customer_balances", label: "Customer Balances", icon: Users },
  { key: "outstanding", label: "Outstanding Invoices", icon: AlertTriangle },
  { key: "payments", label: "Payments Received", icon: Wallet },
];

interface ProfitProductRow {
  productId: number;
  sku: string;
  name: string;
  category: string;
  qtySold: number;
  revenueExclVat: number;
  cogs: number;
  grossProfit: number;
  marginPercent: number;
}

interface ProfitCustomerRow {
  customerId: number;
  customerName: string;
  market: string;
  invoiceCount: number;
  revenueExclVat: number;
  cogs: number;
  grossProfit: number;
  marginPercent: number;
}

interface ReportResponse {
  type: ReportType;
  groupBy?: ProfitGroup;
  summary: Record<string, number>;
  rows: Record<string, unknown>[];
}

export default function ReportsPage() {
  const { dataVersion, toast } = useAuth();
  const [reportType, setReportType] = useState<ReportType>("sales");
  const [groupBy, setGroupBy] = useState<ProfitGroup>("invoice");
  const [dateFrom, setDateFrom] = useState(daysAgoISO(120));
  const [dateTo, setDateTo] = useState(todayISO());
  const [data, setData] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ type: reportType, dateFrom, dateTo });
      if (reportType === "profit") qs.set("groupBy", groupBy);
      const res = await fetch(`/api/reports?${qs.toString()}`, { cache: "no-store" });
      if (res.ok) {
        setData((await res.json()) as ReportResponse);
      }
    } finally {
      setLoading(false);
    }
  }, [reportType, groupBy, dateFrom, dateTo]);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  const buildExportRows = (): Record<string, string | number>[] => {
    if (!data) return [];
    if (reportType === "sales") {
      return (data.rows as unknown as Invoice[]).map((i) => ({
        "Invoice #": i.invoiceNumber,
        Date: i.invoiceDate,
        Customer: i.customerName,
        Market: i.customerMarket,
        Type: i.saleType.toUpperCase(),
        "VAT Mode": i.vatMode,
        "Sales Excl. VAT (KES)": i.subtotalExclVat,
        "VAT (KES)": i.vatTotal,
        "Total Payable (KES)": i.totalAmount,
        "Paid (KES)": i.amountPaid,
        "Balance (KES)": i.outstandingBalance,
        Status: i.paymentStatus,
      }));
    }
    if (reportType === "profit" && groupBy === "product") {
      return (data.rows as unknown as ProfitProductRow[]).map((r) => ({
        SKU: r.sku,
        Product: r.name,
        Category: r.category,
        "Qty Sold": r.qtySold,
        "Revenue Excl. VAT (KES)": r.revenueExclVat,
        "COGS (KES)": r.cogs,
        "Gross Profit (KES)": r.grossProfit,
        "Margin %": r.marginPercent,
      }));
    }
    if (reportType === "profit" && groupBy === "customer") {
      return (data.rows as unknown as ProfitCustomerRow[]).map((r) => ({
        Customer: r.customerName,
        Market: r.market,
        Invoices: r.invoiceCount,
        "Revenue Excl. VAT (KES)": r.revenueExclVat,
        "COGS (KES)": r.cogs,
        "Gross Profit (KES)": r.grossProfit,
        "Margin %": r.marginPercent,
      }));
    }
    if (reportType === "profit") {
      return (data.rows as unknown as Invoice[]).map((i) => ({
        "Invoice #": i.invoiceNumber,
        Date: i.invoiceDate,
        Customer: i.customerName,
        "Sales Excl. VAT (KES)": i.subtotalExclVat,
        "COGS (KES)": i.cogsTotal,
        "Gross Profit (KES)": i.grossProfit,
        "Margin %": i.marginPercent,
      }));
    }
    if (reportType === "stock") {
      return (data.rows as unknown as Product[]).map((p) => ({
        SKU: p.sku,
        Product: p.name,
        Category: p.category,
        Variant: p.variant,
        Received: p.qtyReceived,
        Sold: p.qtySold,
        Available: p.qtyAvailable,
        "WAC Unit Cost (KES)": p.avgCost,
        "Stock Value (KES)": p.stockValue,
      }));
    }
    if (reportType === "customer_balances") {
      return (data.rows as unknown as Customer[]).map((c) => ({
        Customer: c.name,
        Market: c.market,
        "Terms (Days)": c.defaultPaymentTermsDays,
        "Total Invoiced (KES)": c.totalInvoiced,
        "Total Paid (KES)": c.totalPaid,
        "Unallocated Credit (KES)": c.unallocatedCredit,
        "Outstanding Balance (KES)": c.outstandingBalance,
        "Overdue Balance (KES)": c.overdueBalance,
      }));
    }
    if (reportType === "outstanding") {
      return (data.rows as unknown as (Invoice & { agingBucket: string })[]).map((i) => ({
        "Invoice #": i.invoiceNumber,
        Customer: i.customerName,
        "Invoice Date": i.invoiceDate,
        "Due Date": i.dueDate || "",
        "Days Outstanding": i.daysOutstanding,
        Aging: i.agingBucket,
        "Original Total (KES)": i.totalAmount,
        "Paid (KES)": i.amountPaid,
        "Balance Due (KES)": i.outstandingBalance,
        Overdue: i.isOverdue ? "YES" : "NO",
      }));
    }
    return (data.rows as unknown as Payment[]).map((p) => ({
      "Payment #": p.paymentNumber,
      Date: p.paymentDate,
      Customer: p.customerName,
      Method: PAYMENT_METHOD_LABELS[p.paymentMethod],
      Reference: p.reference,
      "Amount Received (KES)": p.amountReceived,
      "Allocated (KES)": p.amountAllocated,
      "Unallocated (KES)": p.unallocatedAmount,
      "Invoice Refs": p.allocations.map((a) => a.invoiceNumber).join(", "),
    }));
  };

  const handleExportExcel = () => {
    const rows = buildExportRows();
    if (rows.length === 0) {
      toast("No data rows to export.", "info");
      return;
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, reportType.slice(0, 31));
    XLSX.writeFile(wb, `plurine-${reportType}-${dateFrom}-to-${dateTo}.xlsx`);
    toast("Excel (.xlsx) report downloaded");
  };

  const handleExportCSV = () => {
    const rows = buildExportRows();
    if (rows.length === 0) {
      toast("No data rows to export.", "info");
      return;
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `plurine-${reportType}-${dateFrom}-to-${dateTo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast("CSV report downloaded");
  };

  const needsDateRange =
    reportType === "sales" || reportType === "profit" || reportType === "payments";

  return (
    <div>
      <PageHeader
        title="Reports & Analytics"
        subtitle="Financial, profitability, stock valuation, customer balance, and collections reports with Excel, CSV & PDF export."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleExportCSV}>
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
            <Button variant="secondary" size="sm" onClick={handleExportExcel}>
              <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel
            </Button>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" /> Print / PDF
            </Button>
          </>
        }
      />

      {/* Accounting Separation Reminder */}
      <div className="no-print mb-5 flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-sky-900">
        <Info className="h-4 w-4 text-[#1b5e8a] shrink-0 mt-0.5" />
        <span>
          <strong>Reporting Guarantee:</strong> Sales revenue (excl. VAT), VAT collected, Cost of
          Goods Sold, Gross Profit, Payments Received, and Outstanding Customer Debt are tracked
          separately. Customer payments are never counted as new sales or extra profit.
        </span>
      </div>

      {/* Report Tabs */}
      <div className="no-print flex flex-wrap gap-1.5 mb-5">
        {REPORT_TABS.map((t) => {
          const Icon = t.icon;
          const active = reportType === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setReportType(t.key)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? "bg-[#0f2942] text-white shadow-xs"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      <Card className="print-reset">
        {/* Filter controls */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 p-4 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-3">
            {needsDateRange && (
              <>
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-600">From:</span>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className={`${inputClass} py-1.5 w-36`}
                  />
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-600">To:</span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className={`${inputClass} py-1.5 w-36`}
                  />
                </div>
              </>
            )}
            {reportType === "profit" && (
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-xs">
                {(["invoice", "product", "customer"] as ProfitGroup[]).map((g) => (
                  <button
                    key={g}
                    onClick={() => setGroupBy(g)}
                    className={`rounded-md px-2.5 py-1 font-semibold capitalize cursor-pointer ${
                      groupBy === g ? "bg-white text-[#0f2942] shadow-xs" : "text-slate-600"
                    }`}
                  >
                    By {g}
                  </button>
                ))}
              </div>
            )}
          </div>
          {needsDateRange && (
            <div className="flex gap-1.5">
              {[30, 60, 90, 180, 365].map((d) => (
                <button
                  key={d}
                  onClick={() => {
                    setDateFrom(daysAgoISO(d));
                    setDateTo(todayISO());
                  }}
                  className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  {d}d
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Print heading */}
        <div className="print-only p-4 border-b border-slate-300">
          <h2 className="text-lg font-bold">
            Plurine Trading — {REPORT_TABS.find((t) => t.key === reportType)?.label}
          </h2>
          {needsDateRange && (
            <p className="text-xs text-slate-600">
              Period: {formatDate(dateFrom)} to {formatDate(dateTo)}
            </p>
          )}
        </div>

        {loading || !data ? (
          <LoadingSpinner label="Generating report..." />
        ) : (
          <div>
            {/* Summary Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 p-4 bg-slate-50/70 border-b border-slate-100">
              {Object.entries(data.summary).map(([k, v]) => {
                const label = k
                  .replace(/([A-Z])/g, " $1")
                  .replace(/^./, (s) => s.toUpperCase());
                const isCount =
                  k.toLowerCase().includes("count") ||
                  k.toLowerCase().includes("qty") ||
                  k.toLowerCase().includes("unique");
                const isPercent = k.toLowerCase().includes("percent");
                return (
                  <div key={k} className="rounded-lg bg-white border border-slate-200/80 px-3.5 py-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      {label}
                    </div>
                    <div className="mt-0.5 text-base font-bold text-[#0f2942] tabular-nums">
                      {isPercent
                        ? formatPercent(v)
                        : isCount
                          ? formatNumber(v)
                          : formatKES(v)}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Report Tables */}
            <div className="overflow-x-auto">
              {reportType === "sales" && (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                      <th className="py-2.5 px-4 text-left">Invoice # / Date</th>
                      <th className="py-2.5 px-3 text-left">Customer</th>
                      <th className="py-2.5 px-3 text-center">Type</th>
                      <th className="py-2.5 px-3 text-right">Excl. VAT</th>
                      <th className="py-2.5 px-3 text-right">VAT</th>
                      <th className="py-2.5 px-3 text-right">Total Payable</th>
                      <th className="py-2.5 px-4 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.rows as unknown as Invoice[]).map((i) => (
                      <tr key={i.id}>
                        <td className="py-2.5 px-4">
                          <Link href={`/sales/${i.id}`} className="font-mono text-xs font-bold text-[#0f2942] hover:underline">
                            {i.invoiceNumber}
                          </Link>
                          <div className="text-[11px] text-slate-400">{formatDate(i.invoiceDate)}</div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-800">{i.customerName}</td>
                        <td className="py-2.5 px-3 text-center">
                          <Badge tone={i.saleType === "cash" ? "emerald" : "navy"}>{i.saleType}</Badge>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{formatKES(i.subtotalExclVat)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-slate-500">{formatKES(i.vatTotal)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold">{formatKES(i.totalAmount)}</td>
                        <td className="py-2.5 px-4 text-right">
                          <InvoiceStatusBadge status={i.paymentStatus} isOverdue={i.isOverdue} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {reportType === "profit" && groupBy === "invoice" && (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                      <th className="py-2.5 px-4 text-left">Invoice # / Date</th>
                      <th className="py-2.5 px-3 text-left">Customer</th>
                      <th className="py-2.5 px-3 text-right">Sales (Excl. VAT)</th>
                      <th className="py-2.5 px-3 text-right">COGS (Locked)</th>
                      <th className="py-2.5 px-3 text-right">Gross Profit</th>
                      <th className="py-2.5 px-4 text-right">Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.rows as unknown as Invoice[]).map((i) => (
                      <tr key={i.id}>
                        <td className="py-2.5 px-4">
                          <Link href={`/sales/${i.id}`} className="font-mono text-xs font-bold text-[#0f2942] hover:underline">
                            {i.invoiceNumber}
                          </Link>
                          <div className="text-[11px] text-slate-400">{formatDate(i.invoiceDate)}</div>
                        </td>
                        <td className="py-2.5 px-3">{i.customerName}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{formatKES(i.subtotalExclVat)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-slate-500">{formatKES(i.cogsTotal)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-emerald-700">{formatKES(i.grossProfit)}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums font-semibold">{formatPercent(i.marginPercent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {reportType === "profit" && groupBy === "product" && (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                      <th className="py-2.5 px-4 text-left">SKU / Product</th>
                      <th className="py-2.5 px-3 text-left">Category</th>
                      <th className="py-2.5 px-3 text-right">Qty Sold</th>
                      <th className="py-2.5 px-3 text-right">Revenue (Excl. VAT)</th>
                      <th className="py-2.5 px-3 text-right">COGS</th>
                      <th className="py-2.5 px-3 text-right">Gross Profit</th>
                      <th className="py-2.5 px-4 text-right">Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.rows as unknown as ProfitProductRow[]).map((r) => (
                      <tr key={r.productId}>
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-900">{r.name}</div>
                          <div className="font-mono text-[10px] text-slate-400">{r.sku}</div>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-600">{r.category}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{formatNumber(r.qtySold)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{formatKES(r.revenueExclVat)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-slate-500">{formatKES(r.cogs)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-emerald-700">{formatKES(r.grossProfit)}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums font-semibold">{formatPercent(r.marginPercent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {reportType === "profit" && groupBy === "customer" && (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                      <th className="py-2.5 px-4 text-left">Customer</th>
                      <th className="py-2.5 px-3 text-left">Market</th>
                      <th className="py-2.5 px-3 text-right">Invoices</th>
                      <th className="py-2.5 px-3 text-right">Revenue (Excl. VAT)</th>
                      <th className="py-2.5 px-3 text-right">COGS</th>
                      <th className="py-2.5 px-3 text-right">Gross Profit</th>
                      <th className="py-2.5 px-4 text-right">Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.rows as unknown as ProfitCustomerRow[]).map((r) => (
                      <tr key={r.customerId}>
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{r.customerName}</td>
                        <td className="py-2.5 px-3 text-xs text-slate-600">{r.market}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{r.invoiceCount}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{formatKES(r.revenueExclVat)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-slate-500">{formatKES(r.cogs)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-emerald-700">{formatKES(r.grossProfit)}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums font-semibold">{formatPercent(r.marginPercent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {reportType === "stock" && (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                      <th className="py-2.5 px-4 text-left">SKU / Product</th>
                      <th className="py-2.5 px-3 text-left">Category</th>
                      <th className="py-2.5 px-3 text-right">Received</th>
                      <th className="py-2.5 px-3 text-right">Sold</th>
                      <th className="py-2.5 px-3 text-right">Available</th>
                      <th className="py-2.5 px-3 text-right">WAC Cost</th>
                      <th className="py-2.5 px-4 text-right">Stock Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.rows as unknown as Product[]).map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-900">{p.name}</div>
                          <div className="font-mono text-[10px] text-slate-400">{p.sku}</div>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-600">{p.category}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{formatNumber(p.qtyReceived)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{formatNumber(p.qtySold)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold">{formatNumber(p.qtyAvailable)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{formatKES(p.avgCost, true)}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums font-bold text-[#0f2942]">{formatKES(p.stockValue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {reportType === "customer_balances" && (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                      <th className="py-2.5 px-4 text-left">Customer</th>
                      <th className="py-2.5 px-3 text-left">Market</th>
                      <th className="py-2.5 px-3 text-right">Invoiced</th>
                      <th className="py-2.5 px-3 text-right">Paid</th>
                      <th className="py-2.5 px-3 text-right">Unalloc. Credit</th>
                      <th className="py-2.5 px-3 text-right">Outstanding</th>
                      <th className="py-2.5 px-4 text-right">Overdue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.rows as unknown as Customer[]).map((c) => (
                      <tr key={c.id}>
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{c.name}</td>
                        <td className="py-2.5 px-3 text-xs text-slate-600">{c.market}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{formatKES(c.totalInvoiced)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700">{formatKES(c.totalPaid)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-violet-700">
                          {c.unallocatedCredit > 0 ? formatKES(c.unallocatedCredit) : "—"}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold">{formatKES(c.outstandingBalance)}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-rose-600 font-semibold">
                          {c.overdueBalance > 0 ? formatKES(c.overdueBalance) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {reportType === "outstanding" && (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                      <th className="py-2.5 px-4 text-left">Invoice / Customer</th>
                      <th className="py-2.5 px-3 text-left">Issued / Due</th>
                      <th className="py-2.5 px-3 text-center">Age</th>
                      <th className="py-2.5 px-3 text-right">Original</th>
                      <th className="py-2.5 px-3 text-right">Paid</th>
                      <th className="py-2.5 px-4 text-right">Balance Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.rows as unknown as (Invoice & { agingBucket: string })[]).map((i) => (
                      <tr key={i.id}>
                        <td className="py-2.5 px-4">
                          <div className="font-mono text-xs font-bold text-[#0f2942]">{i.invoiceNumber}</div>
                          <div className="text-xs text-slate-600">{i.customerName}</div>
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          <div>{formatDate(i.invoiceDate)}</div>
                          <div className={i.isOverdue ? "text-rose-600 font-semibold" : "text-slate-400"}>
                            Due {formatDate(i.dueDate)}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <Badge tone={i.isOverdue ? "rose" : "slate"}>{i.agingBucket}</Badge>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{formatKES(i.totalAmount)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700">{formatKES(i.amountPaid)}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums font-bold text-rose-700">{formatKES(i.outstandingBalance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {reportType === "payments" && (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                      <th className="py-2.5 px-4 text-left">Payment # / Date</th>
                      <th className="py-2.5 px-3 text-left">Customer</th>
                      <th className="py-2.5 px-3 text-left">Method / Ref</th>
                      <th className="py-2.5 px-3 text-left">Allocated To</th>
                      <th className="py-2.5 px-3 text-right">Received</th>
                      <th className="py-2.5 px-4 text-right">Unallocated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.rows as unknown as Payment[]).map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 px-4">
                          <div className="font-mono text-xs font-bold text-[#0f2942]">{p.paymentNumber}</div>
                          <div className="text-[11px] text-slate-400">{formatDate(p.paymentDate)}</div>
                        </td>
                        <td className="py-2.5 px-3">{p.customerName}</td>
                        <td className="py-2.5 px-3 text-xs">
                          <div>{PAYMENT_METHOD_LABELS[p.paymentMethod]}</div>
                          <div className="font-mono text-[10px] text-slate-400">{p.reference || "—"}</div>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-600">
                          {p.allocations.map((a) => a.invoiceNumber).join(", ") || "—"}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-emerald-700">
                          {formatKES(p.amountReceived)}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-violet-700">
                          {p.unallocatedAmount > 0 ? formatKES(p.unallocatedAmount) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
