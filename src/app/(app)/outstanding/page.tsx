"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowRight, CheckCircle2, Clock, Users } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import {
  Badge,
  Card,
  EmptyState,
  inputClass,
  InvoiceStatusBadge,
  KpiCard,
  LoadingSpinner,
  PageHeader,
} from "@/components/ui";
import { formatDate, formatKES } from "@/lib/format";
import type { Customer, Invoice } from "@/lib/types";

type OutstandingRow = Invoice & {
  customerTotalOutstanding: number;
  agingBucket: string;
  dueSoon: boolean;
};

function OutstandingInner() {
  const searchParams = useSearchParams();
  const { dataVersion } = useAuth();
  const [items, setItems] = useState<OutstandingRow[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [summary, setSummary] = useState({
    count: 0,
    overdueCount: 0,
    totalOutstanding: 0,
    totalOverdue: 0,
    uniqueCustomers: 0,
  });
  const [loading, setLoading] = useState(true);

  const [customerId, setCustomerId] = useState("");
  const [overdueStatus, setOverdueStatus] = useState(searchParams.get("overdueStatus") || "all");
  const [agingBucket, setAgingBucket] = useState("all");
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (customerId) qs.set("customerId", customerId);
      if (overdueStatus !== "all") qs.set("overdueStatus", overdueStatus);
      if (agingBucket !== "all") qs.set("agingBucket", agingBucket);
      if (minAmount) qs.set("minAmount", minAmount);
      if (maxAmount) qs.set("maxAmount", maxAmount);
      const [oRes, cRes] = await Promise.all([
        fetch(`/api/outstanding?${qs.toString()}`, { cache: "no-store" }),
        fetch("/api/customers", { cache: "no-store" }),
      ]);
      if (oRes.ok) {
        const d = (await oRes.json()) as { items: OutstandingRow[]; summary: typeof summary };
        setItems(d.items);
        setSummary(d.summary);
      }
      if (cRes.ok) {
        const cd = (await cRes.json()) as { customers: Customer[] };
        setCustomers(cd.customers);
      }
    } finally {
      setLoading(false);
    }
  }, [customerId, overdueStatus, agingBucket, minAmount, maxAmount]);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  return (
    <div>
      <PageHeader
        title="Outstanding Invoices"
        subtitle="Automatically lists all unpaid and partially paid invoices. Fully paid invoices move cleanly to Sales History."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <KpiCard
          label="Total Outstanding"
          value={formatKES(summary.totalOutstanding)}
          hint={`${summary.count} open invoice(s)`}
          icon={Clock}
          tone="amber"
        />
        <KpiCard
          label="Overdue Receivables"
          value={formatKES(summary.totalOverdue)}
          hint={`${summary.overdueCount} past due date`}
          icon={AlertTriangle}
          tone={summary.overdueCount > 0 ? "rose" : "emerald"}
        />
        <KpiCard
          label="Customers with Balance"
          value={String(summary.uniqueCustomers)}
          hint="Active debtor accounts"
          icon={Users}
          tone="navy"
        />
        <KpiCard
          label="Collection Action"
          value={summary.overdueCount > 0 ? "Follow Up Due" : "All Current"}
          hint="Record multi-invoice settlements"
          icon={CheckCircle2}
          tone={summary.overdueCount > 0 ? "rose" : "emerald"}
        />
      </div>

      <Card>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-4 border-b border-slate-100">
          <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className={inputClass}>
            <option value="">All Customers</option>
            {customers
              .filter((c) => c.outstandingBalance > 0)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({formatKES(c.outstandingBalance)})
                </option>
              ))}
          </select>
          <select
            value={overdueStatus}
            onChange={(e) => setOverdueStatus(e.target.value)}
            className={inputClass}
          >
            <option value="all">All Open Invoices</option>
            <option value="overdue">Overdue Only</option>
            <option value="due_soon">Due Within 14 Days</option>
            <option value="current">Current (Not Overdue)</option>
          </select>
          <select
            value={agingBucket}
            onChange={(e) => setAgingBucket(e.target.value)}
            className={inputClass}
          >
            <option value="all">All Aging Buckets</option>
            <option value="0–30 days">0–30 days</option>
            <option value="31–60 days">31–60 days</option>
            <option value="61–90 days">61–90 days</option>
            <option value="91–120 days">91–120 days</option>
            <option value="120+ days">120+ days</option>
          </select>
          <input
            type="number"
            placeholder="Min Balance KES"
            value={minAmount}
            onChange={(e) => setMinAmount(e.target.value)}
            className={inputClass}
          />
          <input
            type="number"
            placeholder="Max Balance KES"
            value={maxAmount}
            onChange={(e) => setMaxAmount(e.target.value)}
            className={inputClass}
          />
        </div>

        {loading ? (
          <LoadingSpinner />
        ) : items.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="No matching outstanding invoices"
            description="All matching invoices are paid in full."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-3 px-4 text-left">Customer / Invoice</th>
                  <th className="py-3 px-3 text-left">Issued / Due</th>
                  <th className="py-3 px-3 text-right">Original</th>
                  <th className="py-3 px-3 text-right">Paid</th>
                  <th className="py-3 px-3 text-right">Balance</th>
                  <th className="py-3 px-3 text-right">Customer Total</th>
                  <th className="py-3 px-3 text-center">Age</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <Link
                        href={`/customers/${inv.customerId}`}
                        className="font-semibold text-slate-900 hover:underline"
                      >
                        {inv.customerName}
                      </Link>
                      <div className="flex items-center gap-2 mt-0.5">
                        <Link
                          href={`/sales/${inv.id}`}
                          className="font-mono text-xs text-[#1b5e8a] hover:underline"
                        >
                          {inv.invoiceNumber}
                        </Link>
                        <InvoiceStatusBadge status={inv.paymentStatus} isOverdue={inv.isOverdue} />
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs">
                      <div className="text-slate-700">{formatDate(inv.invoiceDate)}</div>
                      <div className={inv.isOverdue ? "text-rose-600 font-semibold" : "text-slate-400"}>
                        Due: {formatDate(inv.dueDate)}
                        {inv.isOverdue ? ` (${inv.daysOverdue}d late)` : ""}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-slate-600">
                      {formatKES(inv.totalAmount)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-emerald-700">
                      {formatKES(inv.amountPaid)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-bold text-slate-900">
                      {formatKES(inv.outstandingBalance)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-xs text-slate-600">
                      {formatKES(inv.customerTotalOutstanding)}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <Badge
                        tone={
                          inv.daysOutstanding > 90
                            ? "rose"
                            : inv.daysOutstanding > 60
                              ? "amber"
                              : "slate"
                        }
                      >
                        {inv.daysOutstanding}d
                      </Badge>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <Link
                        href={`/payments?customerId=${inv.customerId}&invoiceId=${inv.id}`}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                      >
                        Receive Payment
                        <ArrowRight className="h-3 w-3" />
                      </Link>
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

export default function OutstandingPage() {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <OutstandingInner />
    </Suspense>
  );
}
