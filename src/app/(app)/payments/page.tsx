"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  RotateCcw,
  Sparkles,
  Split,
  Wallet,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  FieldLabel,
  inputClass,
  InvoiceStatusBadge,
  LoadingSpinner,
  Modal,
  PageHeader,
} from "@/components/ui";
import { round2 } from "@/lib/calc";
import { emitDataChanged } from "@/lib/events";
import { formatDate, formatKES, todayISO } from "@/lib/format";
import {
  PAYMENT_METHOD_LABELS,
  type Customer,
  type Invoice,
  type Payment,
  type PaymentMethod,
} from "@/lib/types";

function PaymentsInner() {
  const searchParams = useSearchParams();
  const initialCustomerId = searchParams.get("customerId") || "";
  const initialInvoiceId = searchParams.get("invoiceId") || "";
  const { user, dataVersion, toast } = useAuth();

  const [tab, setTab] = useState<"record" | "history">("record");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [openInvoices, setOpenInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Payment form
  const [customerId, setCustomerId] = useState(initialCustomerId);
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [amountReceived, setAmountReceived] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("bank_transfer");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [allocMap, setAllocMap] = useState<Record<number, string>>({});

  // History filter
  const [histSearch, setHistSearch] = useState("");
  const [histMethod, setHistMethod] = useState("all");

  // Reversal modal
  const [reverseTarget, setReverseTarget] = useState<Payment | null>(null);
  const [reverseReason, setReverseReason] = useState("");

  // Allocate existing unallocated payment modal
  const [allocTarget, setAllocTarget] = useState<Payment | null>(null);
  const [allocTargetInvoices, setAllocTargetInvoices] = useState<Invoice[]>([]);
  const [modalAllocMap, setModalAllocMap] = useState<Record<number, string>>({});

  const loadBase = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (histSearch.trim()) qs.set("search", histSearch.trim());
      if (histMethod !== "all") qs.set("method", histMethod);
      const [cRes, pRes] = await Promise.all([
        fetch("/api/customers", { cache: "no-store" }),
        fetch(`/api/payments?${qs.toString()}`, { cache: "no-store" }),
      ]);
      if (cRes.ok) {
        const cd = (await cRes.json()) as { customers: Customer[] };
        setCustomers(cd.customers);
      }
      if (pRes.ok) {
        const pd = (await pRes.json()) as { payments: Payment[] };
        setPayments(pd.payments);
      }
    } finally {
      setLoading(false);
    }
  }, [histSearch, histMethod]);

  const loadCustomerOpenInvoices = useCallback(async (cid: string) => {
    if (!cid) {
      setOpenInvoices([]);
      return;
    }
    const res = await fetch(`/api/outstanding?customerId=${cid}`, { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { items: Invoice[] };
      // Oldest first for clean FIFO allocation
      const sorted = [...data.items].sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate));
      setOpenInvoices(sorted);
      if (initialInvoiceId && cid === initialCustomerId) {
        const target = sorted.find((i) => String(i.id) === initialInvoiceId);
        if (target) {
          setAllocMap({ [target.id]: String(target.outstandingBalance) });
          setAmountReceived((prev) => prev || String(target.outstandingBalance));
        }
      }
    }
  }, [initialCustomerId, initialInvoiceId]);

  useEffect(() => {
    loadBase();
  }, [loadBase, dataVersion]);

  useEffect(() => {
    loadCustomerOpenInvoices(customerId);
  }, [customerId, loadCustomerOpenInvoices, dataVersion]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => String(c.id) === customerId) ?? null,
    [customers, customerId]
  );

  const amountNum = Number(amountReceived) || 0;
  const totalAllocated = useMemo(
    () =>
      round2(
        Object.values(allocMap).reduce((s, val) => s + (Math.max(0, Number(val) || 0)), 0)
      ),
    [allocMap]
  );
  const unallocated = round2(amountNum - totalAllocated);

  const handleAutoAllocate = () => {
    let remaining = amountNum;
    if (remaining <= 0) {
      toast("Enter the amount received first.", "info");
      return;
    }
    const next: Record<number, string> = {};
    for (const inv of openInvoices) {
      if (remaining <= 0.009) break;
      const take = round2(Math.min(remaining, inv.outstandingBalance));
      if (take > 0) {
        next[inv.id] = String(take);
        remaining = round2(remaining - take);
      }
    }
    setAllocMap(next);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId) {
      toast("Select a customer first.", "error");
      return;
    }
    if (amountNum <= 0) {
      toast("Enter a positive payment amount.", "error");
      return;
    }
    if (totalAllocated > amountNum + 0.01) {
      toast("Allocated total cannot exceed amount received.", "error");
      return;
    }
    const allocations = Object.entries(allocMap)
      .map(([invId, val]) => ({ invoiceId: Number(invId), amountAllocated: round2(Number(val) || 0) }))
      .filter((a) => a.amountAllocated > 0);

    setSubmitting(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: Number(customerId),
          paymentDate,
          amountReceived: amountNum,
          paymentMethod,
          reference,
          notes,
          allocations,
        }),
      });
      const data = (await res.json()) as { error?: string; payment?: Payment };
      if (!res.ok) {
        toast(data.error || "Failed to record payment", "error");
        return;
      }
      toast(
        `Payment ${data.payment?.paymentNumber} recorded once (${allocations.length} allocation(s)).`
      );
      setAmountReceived("");
      setReference("");
      setNotes("");
      setAllocMap({});
      emitDataChanged();
    } finally {
      setSubmitting(false);
    }
  };

  const openAllocateModal = async (payment: Payment) => {
    setAllocTarget(payment);
    setModalAllocMap({});
    const res = await fetch(`/api/outstanding?customerId=${payment.customerId}`, { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { items: Invoice[] };
      setAllocTargetInvoices(data.items.sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate)));
    }
  };

  const handleAllocateCredit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocTarget) return;
    const allocations = Object.entries(modalAllocMap)
      .map(([invId, val]) => ({ invoiceId: Number(invId), amountAllocated: round2(Number(val) || 0) }))
      .filter((a) => a.amountAllocated > 0);
    if (allocations.length === 0) {
      toast("Enter at least one allocation amount.", "error");
      return;
    }
    const res = await fetch(`/api/payments/${allocTarget.id}/allocate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allocations }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      toast(data.error || "Allocation failed", "error");
      return;
    }
    toast("Unallocated credit applied to selected invoice(s).");
    setAllocTarget(null);
    emitDataChanged();
  };

  const handleReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    const res = await fetch(`/api/payments/${reverseTarget.id}/reverse`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: reverseReason }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      toast(data.error || "Could not reverse payment", "error");
      return;
    }
    toast(`Payment ${reverseTarget.paymentNumber} reversed with audit trail.`);
    setReverseTarget(null);
    setReverseReason("");
    emitDataChanged();
  };

  const canReverse = user?.role === "admin" || user?.role === "manager";
  const totalCollectedShown = payments
    .filter((p) => p.isReversed === 0)
    .reduce((s, p) => s + p.amountReceived, 0);

  return (
    <div>
      <PageHeader
        title="Receive Customer Payment"
        subtitle="Record payments once, allocate across one or more invoices, or hold unallocated customer credit."
      />

      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 mb-6 shadow-xs">
        <button
          onClick={() => setTab("record")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
            tab === "record" ? "bg-[#0f2942] text-white" : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Wallet className="h-4 w-4" /> Record New Payment
        </button>
        <button
          onClick={() => setTab("history")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
            tab === "history" ? "bg-[#0f2942] text-white" : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Split className="h-4 w-4" /> Payment History ({payments.length})
        </button>
      </div>

      {tab === "record" ? (
        <form onSubmit={handleRecordPayment} className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 space-y-5">
            <Card>
              <CardHeader
                title="Payment Details"
                subtitle="A customer payment reduces debt owed and is never counted as a new sale or extra profit"
              />
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <FieldLabel required>Customer</FieldLabel>
                    <select
                      value={customerId}
                      onChange={(e) => {
                        setCustomerId(e.target.value);
                        setAllocMap({});
                      }}
                      className={inputClass}
                      required
                    >
                      <option value="">Select customer...</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.market})
                          {c.outstandingBalance > 0
                            ? ` — Owes ${formatKES(c.outstandingBalance)}`
                            : " — Settled"}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <FieldLabel required>Payment Date</FieldLabel>
                    <input
                      type="date"
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      className={inputClass}
                      required
                    />
                  </div>
                  <div>
                    <FieldLabel required>Amount Received (KES)</FieldLabel>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      placeholder="e.g. 25000"
                      value={amountReceived}
                      onChange={(e) => setAmountReceived(e.target.value)}
                      className={`${inputClass} tabular-nums font-semibold`}
                      required
                    />
                  </div>
                  <div>
                    <FieldLabel required>Payment Method</FieldLabel>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      className={inputClass}
                    >
                      {Object.entries(PAYMENT_METHOD_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <FieldLabel>Bank / M-Pesa Transaction Ref</FieldLabel>
                    <input
                      placeholder="Checked for duplicates automatically"
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <FieldLabel>Notes (Optional)</FieldLabel>
                    <input
                      placeholder="Optional note on remittance"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>
            </Card>

            {/* Invoice Allocation Table */}
            <Card>
              <CardHeader
                title="Allocate Payment to Open Invoices"
                subtitle={
                  selectedCustomer
                    ? `${openInvoices.length} unpaid / partially paid invoice(s) for ${selectedCustomer.name}`
                    : "Select a customer to view their open invoices"
                }
                action={
                  openInvoices.length > 0 ? (
                    <div className="flex gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => setAllocMap({})}>
                        Clear
                      </Button>
                      <Button type="button" size="sm" variant="secondary" onClick={handleAutoAllocate}>
                        <Sparkles className="h-3.5 w-3.5" /> Auto-Allocate Oldest First
                      </Button>
                    </div>
                  ) : null
                }
              />
              {!customerId ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Choose a customer above to load their open invoices.
                </div>
              ) : openInvoices.length === 0 ? (
                <div className="py-10 text-center text-xs text-emerald-700 font-medium">
                  This customer has no unpaid invoices. Any amount recorded will stay as unallocated credit.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        <th className="py-2.5 px-4 text-left">Invoice / Date</th>
                        <th className="py-2.5 px-3 text-right">Original Total</th>
                        <th className="py-2.5 px-3 text-right">Already Paid</th>
                        <th className="py-2.5 px-3 text-right">Remaining</th>
                        <th className="py-2.5 px-4 text-right w-44">Allocate Now (KES)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {openInvoices.map((inv) => {
                        const entered = Number(allocMap[inv.id] || 0);
                        const overBal = entered > inv.outstandingBalance + 0.01;
                        return (
                          <tr key={inv.id} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2">
                                <Link
                                  href={`/sales/${inv.id}`}
                                  className="font-mono text-xs font-bold text-[#0f2942] hover:underline"
                                >
                                  {inv.invoiceNumber}
                                </Link>
                                <InvoiceStatusBadge status={inv.paymentStatus} isOverdue={inv.isOverdue} />
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {formatDate(inv.invoiceDate)}
                                {inv.dueDate ? ` • Due ${formatDate(inv.dueDate)}` : ""}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums text-slate-700">
                              {formatKES(inv.totalAmount, true)}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums text-emerald-700">
                              {formatKES(inv.amountPaid, true)}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums font-bold text-slate-900">
                              {formatKES(inv.outstandingBalance, true)}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="flex items-center gap-1 justify-end">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  max={inv.outstandingBalance}
                                  placeholder="0"
                                  value={allocMap[inv.id] ?? ""}
                                  onChange={(e) =>
                                    setAllocMap({ ...allocMap, [inv.id]: e.target.value })
                                  }
                                  className={`w-32 rounded-lg border px-2.5 py-1.5 text-right text-sm tabular-nums focus:outline-none ${
                                    overBal
                                      ? "border-rose-400 bg-rose-50 text-rose-700"
                                      : "border-slate-300 bg-white focus:border-[#1b5e8a]"
                                  }`}
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAllocMap({
                                      ...allocMap,
                                      [inv.id]: String(inv.outstandingBalance),
                                    })
                                  }
                                  className="text-[10px] font-semibold text-[#1b5e8a] hover:underline cursor-pointer"
                                  title="Fill remaining balance"
                                >
                                  Full
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          {/* Sticky Allocation Summary */}
          <div>
            <Card className="sticky top-20">
              <CardHeader title="Allocation Summary" subtitle="Recorded once as a single receipt" />
              <div className="p-5 space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600">Amount Received</span>
                  <span className="tabular-nums font-bold text-slate-900">{formatKES(amountNum, true)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Total Allocated</span>
                  <span className="tabular-nums font-semibold text-emerald-700">
                    {formatKES(totalAllocated, true)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2.5">
                  <span className="text-slate-700 font-semibold">Unallocated Balance</span>
                  <span
                    className={`tabular-nums font-bold ${
                      unallocated < -0.01
                        ? "text-rose-600"
                        : unallocated > 0.01
                          ? "text-violet-700"
                          : "text-slate-500"
                    }`}
                  >
                    {formatKES(unallocated, true)}
                  </span>
                </div>
                {unallocated > 0.01 && (
                  <p className="text-[11px] rounded-lg bg-violet-50 border border-violet-200 text-violet-800 p-2.5">
                    This remaining <strong>{formatKES(unallocated, true)}</strong> will be stored as
                    unallocated customer credit and can be applied to future or existing invoices later.
                  </p>
                )}
                {unallocated < -0.01 && (
                  <p className="text-[11px] rounded-lg bg-rose-50 border border-rose-200 text-rose-700 p-2.5">
                    You allocated more than the amount received. Please reduce allocations.
                  </p>
                )}
                {selectedCustomer && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Current Customer Debt</span>
                      <span className="tabular-nums font-semibold">{formatKES(selectedCustomer.outstandingBalance)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">After This Allocation</span>
                      <span className="tabular-nums font-bold text-[#0f2942]">
                        {formatKES(Math.max(0, selectedCustomer.outstandingBalance - totalAllocated))}
                      </span>
                    </div>
                  </div>
                )}

                <Button
                  type="submit"
                  size="lg"
                  variant="success"
                  className="w-full"
                  disabled={submitting || !customerId || amountNum <= 0 || unallocated < -0.01}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {submitting ? "Saving Payment..." : "Record Payment Once"}
                </Button>
              </div>
            </Card>
          </div>
        </form>
      ) : (
        <Card>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 border-b border-slate-100">
            <input
              value={histSearch}
              onChange={(e) => setHistSearch(e.target.value)}
              placeholder="Search receipt #, customer, or bank/M-Pesa reference..."
              className={`${inputClass} flex-1`}
            />
            <select
              value={histMethod}
              onChange={(e) => setHistMethod(e.target.value)}
              className={`${inputClass} sm:w-48`}
            >
              <option value="all">All Methods</option>
              {Object.entries(PAYMENT_METHOD_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            <div className="text-xs font-semibold text-slate-600 whitespace-nowrap">
              Active Total: <span className="text-emerald-700 tabular-nums">{formatKES(totalCollectedShown)}</span>
            </div>
          </div>

          {loading ? (
            <LoadingSpinner />
          ) : payments.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title="No payments found"
              description="Record customer payments using the form above."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-3 px-4 text-left">Payment # / Date</th>
                    <th className="py-3 px-3 text-left">Customer</th>
                    <th className="py-3 px-3 text-left">Method / Ref</th>
                    <th className="py-3 px-3 text-left">Invoice Allocations</th>
                    <th className="py-3 px-3 text-right">Amount Received</th>
                    <th className="py-3 px-3 text-right">Unallocated</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <tr
                      key={p.id}
                      className={`hover:bg-slate-50/70 ${p.isReversed ? "opacity-55 bg-slate-50/40" : ""}`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-mono text-xs font-bold text-[#0f2942]">{p.paymentNumber}</div>
                        <div className="text-[11px] text-slate-400">{formatDate(p.paymentDate)}</div>
                      </td>
                      <td className="py-3 px-3">
                        <Link
                          href={`/customers/${p.customerId}`}
                          className="font-medium text-slate-900 hover:underline"
                        >
                          {p.customerName}
                        </Link>
                      </td>
                      <td className="py-3 px-3 text-xs">
                        <div className="font-medium text-slate-700">
                          {PAYMENT_METHOD_LABELS[p.paymentMethod]}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400">{p.reference || "—"}</div>
                      </td>
                      <td className="py-3 px-3 text-xs">
                        {p.allocations.length === 0 ? (
                          <span className="text-slate-400">Unallocated</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {p.allocations.map((a) => (
                              <Link
                                key={a.id}
                                href={`/sales/${a.invoiceId}`}
                                className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-sky-50 hover:text-[#1b5e8a]"
                              >
                                <span className="font-mono">{a.invoiceNumber}</span>: {formatKES(a.amountAllocated)}
                              </Link>
                            ))}
                          </div>
                        )}
                        {p.isReversed === 1 && (
                          <div className="text-[10px] text-rose-600 font-semibold mt-1">
                            REVERSED: {p.reversalReason}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums font-bold text-emerald-700">
                        {formatKES(p.amountReceived, true)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {p.unallocatedAmount > 0.01 ? (
                          <Badge tone="purple">{formatKES(p.unallocatedAmount)}</Badge>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {p.isReversed === 0 && p.unallocatedAmount > 0.01 && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openAllocateModal(p)}
                            >
                              Allocate
                            </Button>
                          )}
                          {p.isReversed === 0 && canReverse && (
                            <button
                              onClick={() => setReverseTarget(p)}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
                              title="Reverse payment with audit trail"
                            >
                              <RotateCcw className="h-3 w-3" /> Reverse
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Allocate Unallocated Credit Modal */}
      <Modal
        open={Boolean(allocTarget)}
        onClose={() => setAllocTarget(null)}
        title={`Allocate Credit from ${allocTarget?.paymentNumber || ""}`}
        subtitle={`Available unallocated credit: ${formatKES(allocTarget?.unallocatedAmount || 0, true)}`}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleAllocateCredit} className="space-y-4">
          {allocTargetInvoices.length === 0 ? (
            <p className="text-xs text-slate-500">This customer has no open invoices right now.</p>
          ) : (
            <div className="space-y-2">
              {allocTargetInvoices.map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs"
                >
                  <div>
                    <div className="font-mono font-bold text-[#0f2942]">{inv.invoiceNumber}</div>
                    <div className="text-slate-500">
                      Balance: <strong>{formatKES(inv.outstandingBalance, true)}</strong>
                    </div>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={inv.outstandingBalance}
                    placeholder="Amount"
                    value={modalAllocMap[inv.id] ?? ""}
                    onChange={(e) =>
                      setModalAllocMap({ ...modalAllocMap, [inv.id]: e.target.value })
                    }
                    className={`${inputClass} w-32 text-right tabular-nums`}
                  />
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAllocTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={allocTargetInvoices.length === 0}>
              Apply Credit
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reverse Payment Modal */}
      <Modal
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title={`Reverse Payment ${reverseTarget?.paymentNumber || ""}`}
        subtitle="Preserves the original payment record and re-opens linked invoice balances with an audit trail."
      >
        <form onSubmit={handleReverse} className="space-y-4">
          <div>
            <FieldLabel required>Reason for Reversal / Correction</FieldLabel>
            <textarea
              rows={3}
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="e.g. Bounced cheque, duplicate bank entry, wrong customer..."
              className={inputClass}
              required
              minLength={3}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReverseTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger">
              Confirm Reversal
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function PaymentsPage() {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <PaymentsInner />
    </Suspense>
  );
}
