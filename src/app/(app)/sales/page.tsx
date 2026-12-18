"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FilePlus2, FileText, Search } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import {
  Badge,
  Card,
  EmptyState,
  inputClass,
  InvoiceStatusBadge,
  LoadingSpinner,
  PageHeader,
} from "@/components/ui";
import { formatDate, formatKES, formatPercent } from "@/lib/format";
import type { Invoice } from "@/lib/types";

export default function SalesHistoryPage() {
  const { dataVersion } = useAuth();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [saleType, setSaleType] = useState("all");
  const [paymentStatus, setPaymentStatus] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("search", search.trim());
      if (saleType !== "all") qs.set("saleType", saleType);
      if (paymentStatus !== "all") qs.set("paymentStatus", paymentStatus);
      if (dateFrom) qs.set("dateFrom", dateFrom);
      if (dateTo) qs.set("dateTo", dateTo);
      const res = await fetch(`/api/invoices?${qs.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { invoices: Invoice[] };
        setInvoices(data.invoices);
      }
    } finally {
      setLoading(false);
    }
  }, [search, saleType, paymentStatus, dateFrom, dateTo]);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  const active = invoices.filter((i) => i.isVoid === 0);
  const totalExcl = active.reduce((s, i) => s + i.subtotalExclVat, 0);
  const totalProfit = active.reduce((s, i) => s + i.grossProfit, 0);
  const totalPayable = active.reduce((s, i) => s + i.totalAmount, 0);
  const totalBalance = active.reduce((s, i) => s + i.outstandingBalance, 0);

  return (
    <div>
      <PageHeader
        title="Sales History"
        subtitle="Permanent searchable record of every wholesale invoice, locked COGS, profit, and payment status."
        actions={
          <Link
            href="/sales/new"
            className="inline-flex items-center gap-2 rounded-lg bg-[#0f2942] px-4 py-2 text-sm font-semibold text-white hover:bg-[#163a5c]"
          >
            <FilePlus2 className="h-4 w-4" />
            New Sale / Invoice
          </Link>
        }
      />

      {/* Quick Totals Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Invoices Shown</div>
          <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">{active.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Sales (Excl. VAT)</div>
          <div className="text-lg font-bold text-[#0f2942] mt-1 tabular-nums">{formatKES(totalExcl)}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Gross Profit</div>
          <div className="text-lg font-bold text-emerald-700 mt-1 tabular-nums">
            {formatKES(totalProfit)}
            <span className="ml-1.5 text-xs font-medium text-slate-400">
              ({totalExcl > 0 ? formatPercent((totalProfit / totalExcl) * 100) : "0%"})
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Open Balance</div>
          <div className="text-lg font-bold text-rose-700 mt-1 tabular-nums">
            {formatKES(totalBalance)}
            <span className="ml-1.5 text-[11px] font-normal text-slate-400">of {formatKES(totalPayable)}</span>
          </div>
        </div>
      </div>

      <Card>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-4 border-b border-slate-100">
          <div className="relative lg:col-span-2">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice #, customer, or product..."
              className={`${inputClass} pl-9`}
            />
          </div>
          <select value={saleType} onChange={(e) => setSaleType(e.target.value)} className={inputClass}>
            <option value="all">Cash &amp; Credit</option>
            <option value="cash">Cash Sales Only</option>
            <option value="credit">Credit Sales Only</option>
          </select>
          <select value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)} className={inputClass}>
            <option value="all">All Statuses</option>
            <option value="paid">Paid</option>
            <option value="partially_paid">Partially Paid</option>
            <option value="unpaid">Unpaid</option>
            <option value="overdue">Overdue</option>
            <option value="void">Voided</option>
          </select>
          <div className="flex gap-1.5">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className={`${inputClass} px-2 text-xs`}
              title="From Date"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className={`${inputClass} px-2 text-xs`}
              title="To Date"
            />
          </div>
        </div>

        {loading ? (
          <LoadingSpinner />
        ) : invoices.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No invoices found"
            description="Try adjusting your filters or create a new wholesale sale invoice."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-3 px-4 text-left">Invoice # / Date</th>
                  <th className="py-3 px-3 text-left">Customer</th>
                  <th className="py-3 px-3 text-center">Type</th>
                  <th className="py-3 px-3 text-right">Excl. VAT</th>
                  <th className="py-3 px-3 text-right">Total Payable</th>
                  <th className="py-3 px-3 text-right">Gross Profit</th>
                  <th className="py-3 px-3 text-right">Balance</th>
                  <th className="py-3 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr
                    key={inv.id}
                    className={`hover:bg-slate-50/70 transition-colors ${inv.isVoid ? "opacity-55" : ""}`}
                  >
                    <td className="py-3 px-4">
                      <Link
                        href={`/sales/${inv.id}`}
                        className="font-mono text-xs font-bold text-[#0f2942] hover:underline"
                      >
                        {inv.invoiceNumber}
                      </Link>
                      <div className="text-[11px] text-slate-400">{formatDate(inv.invoiceDate)}</div>
                    </td>
                    <td className="py-3 px-3">
                      <Link
                        href={`/customers/${inv.customerId}`}
                        className="font-medium text-slate-900 hover:underline"
                      >
                        {inv.customerName}
                      </Link>
                      <div className="text-[11px] text-slate-400">{inv.customerMarket}</div>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <Badge tone={inv.saleType === "cash" ? "emerald" : "navy"}>
                        {inv.saleType}
                      </Badge>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-slate-700">
                      {formatKES(inv.subtotalExclVat)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-semibold text-slate-900">
                      {formatKES(inv.totalAmount)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">
                      <div className="font-semibold text-emerald-700">{formatKES(inv.grossProfit)}</div>
                      <div className="text-[10px] text-slate-400">{formatPercent(inv.marginPercent)}</div>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-semibold">
                      <span className={inv.outstandingBalance > 0.01 ? "text-rose-600" : "text-slate-400"}>
                        {formatKES(inv.outstandingBalance)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <InvoiceStatusBadge status={inv.paymentStatus} isOverdue={inv.isOverdue} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
