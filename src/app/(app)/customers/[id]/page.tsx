"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Printer, Wallet } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  InvoiceStatusBadge,
  KpiCard,
  LoadingSpinner,
  PageHeader,
} from "@/components/ui";
import { formatDate, formatKES } from "@/lib/format";
import { PAYMENT_METHOD_LABELS, type Customer, type Invoice, type Payment } from "@/lib/types";

export default function CustomerDetailPage() {
  const params = useParams<{ id: string }>();
  const { dataVersion } = useAuth();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/customers/${params.id}`, { cache: "no-store" });
      if (res.ok) {
        const d = (await res.json()) as {
          customer: Customer;
          invoices: Invoice[];
          payments: Payment[];
        };
        setCustomer(d.customer);
        setInvoices(d.invoices);
        setPayments(d.payments);
      }
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  if (loading && !customer) return <LoadingSpinner />;
  if (!customer) {
    return (
      <div className="py-12 text-center">
        <p className="text-slate-600">Customer not found.</p>
        <Link href="/customers" className="text-sm font-semibold text-[#1b5e8a] hover:underline mt-2 inline-block">
          ← Back to Customers
        </Link>
      </div>
    );
  }

  return (
    <div>
      <Link
        href="/customers"
        className="no-print inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 mb-3"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Customers
      </Link>

      <PageHeader
        title={customer.name}
        subtitle={`${customer.market}${customer.contactPerson ? ` • ${customer.contactPerson}` : ""}${customer.phone ? ` • ${customer.phone}` : ""} • Default Net ${customer.defaultPaymentTermsDays} days`}
        actions={
          <>
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> Print Statement
            </Button>
            <Link
              href={`/payments?customerId=${customer.id}`}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <Wallet className="h-4 w-4" /> Receive Payment
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <KpiCard label="Total Invoiced" value={formatKES(customer.totalInvoiced)} hint={`${customer.invoiceCount} active invoice(s)`} icon={Wallet} tone="navy" />
        <KpiCard label="Total Payments Received" value={formatKES(customer.totalPaid)} hint={customer.unallocatedCredit > 0 ? `${formatKES(customer.unallocatedCredit)} unallocated` : "Fully allocated"} icon={Wallet} tone="emerald" />
        <KpiCard label="Outstanding Balance" value={formatKES(customer.outstandingBalance)} hint={customer.creditLimit > 0 ? `Limit: ${formatKES(customer.creditLimit)}` : "No credit limit set"} icon={Wallet} tone={customer.outstandingBalance > 0 ? "amber" : "slate"} />
        <KpiCard label="Overdue Balance" value={formatKES(customer.overdueBalance)} hint="Past agreed due date" icon={Wallet} tone={customer.overdueBalance > 0 ? "rose" : "emerald"} />
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader title="Order & Invoice History" subtitle="All invoices issued to this customer" />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 px-4 text-left">Invoice # / Date</th>
                  <th className="py-2.5 px-3 text-left">Due Date</th>
                  <th className="py-2.5 px-3 text-center">Type</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3 text-right">Paid</th>
                  <th className="py-2.5 px-3 text-right">Balance</th>
                  <th className="py-2.5 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv.id} className={`hover:bg-slate-50/70 ${inv.isVoid ? "opacity-50" : ""}`}>
                    <td className="py-3 px-4">
                      <Link href={`/sales/${inv.id}`} className="font-mono text-xs font-bold text-[#0f2942] hover:underline">
                        {inv.invoiceNumber}
                      </Link>
                      <div className="text-[11px] text-slate-400">{formatDate(inv.invoiceDate)}</div>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600">{formatDate(inv.dueDate)}</td>
                    <td className="py-3 px-3 text-center">
                      <Badge tone={inv.saleType === "cash" ? "emerald" : "navy"}>{inv.saleType}</Badge>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-medium">{formatKES(inv.totalAmount)}</td>
                    <td className="py-3 px-3 text-right tabular-nums text-emerald-700">{formatKES(inv.amountPaid)}</td>
                    <td className="py-3 px-3 text-right tabular-nums font-bold">{formatKES(inv.outstandingBalance)}</td>
                    <td className="py-3 px-4 text-right">
                      <InvoiceStatusBadge status={inv.paymentStatus} isOverdue={inv.isOverdue} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHeader title="Payment History" subtitle="Every recorded receipt and its invoice allocations" />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 px-4 text-left">Payment # / Date</th>
                  <th className="py-2.5 px-3 text-left">Method / Ref</th>
                  <th className="py-2.5 px-3 text-left">Allocations</th>
                  <th className="py-2.5 px-3 text-right">Received</th>
                  <th className="py-2.5 px-4 text-right">Unallocated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <tr key={p.id} className={`hover:bg-slate-50/70 ${p.isReversed ? "opacity-50" : ""}`}>
                    <td className="py-3 px-4">
                      <div className="font-mono text-xs font-bold text-[#0f2942]">{p.paymentNumber}</div>
                      <div className="text-[11px] text-slate-400">{formatDate(p.paymentDate)}</div>
                    </td>
                    <td className="py-3 px-3 text-xs">
                      <div>{PAYMENT_METHOD_LABELS[p.paymentMethod]}</div>
                      <div className="font-mono text-[10px] text-slate-400">{p.reference || "—"}</div>
                    </td>
                    <td className="py-3 px-3 text-xs">
                      {p.allocations.map((a) => (
                        <div key={a.id}>
                          {a.invoiceNumber}: {formatKES(a.amountAllocated)}
                        </div>
                      ))}
                      {p.isReversed === 1 && (
                        <div className="text-[10px] text-rose-600 font-semibold">REVERSED</div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-bold text-emerald-700">
                      {formatKES(p.amountReceived)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums">
                      {p.unallocatedAmount > 0.01 ? (
                        <Badge tone="purple">{formatKES(p.unallocatedAmount)}</Badge>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
