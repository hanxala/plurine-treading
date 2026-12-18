"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Ban, Printer, Wallet } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { PrintableInvoice } from "@/components/PrintableInvoice";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  FieldLabel,
  inputClass,
  InvoiceStatusBadge,
  LoadingSpinner,
  Modal,
  PageHeader,
} from "@/components/ui";
import { emitDataChanged } from "@/lib/events";
import { formatDate, formatKES, formatPercent } from "@/lib/format";
import { PAYMENT_METHOD_LABELS, type Invoice, type Settings } from "@/lib/types";

export default function InvoiceDetailPage() {
  const params = useParams<{ id: string }>();
  const { user, dataVersion, toast } = useAuth();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/invoices/${params.id}`, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { invoice: Invoice; settings: Settings };
        setInvoice(data.invoice);
        setSettings(data.settings);
      }
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  const handleVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch(`/api/invoices/${params.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: voidReason }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast(data.error || "Could not void invoice", "error");
        return;
      }
      toast("Invoice voided with audit trail. Stock has been restored.");
      setVoidOpen(false);
      setVoidReason("");
      emitDataChanged();
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !invoice) return <LoadingSpinner />;
  if (!invoice) {
    return (
      <div className="py-12 text-center">
        <p className="text-slate-600">Invoice not found.</p>
        <Link href="/sales" className="text-sm font-semibold text-[#1b5e8a] hover:underline mt-2 inline-block">
          ← Back to Sales History
        </Link>
      </div>
    );
  }

  const canVoid = (user?.role === "admin" || user?.role === "manager") && invoice.isVoid === 0;

  return (
    <div>
      <Link
        href="/sales"
        className="no-print inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 mb-3"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Sales History
      </Link>

      <PageHeader
        title={`Invoice ${invoice.invoiceNumber}`}
        subtitle={`${invoice.customerName} • Issued ${formatDate(invoice.invoiceDate)}`}
        actions={
          <>
            <InvoiceStatusBadge status={invoice.paymentStatus} isOverdue={invoice.isOverdue} />
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> Print / Save PDF
            </Button>
            {invoice.isVoid === 0 && invoice.outstandingBalance > 0.01 && (
              <Link
                href={`/payments?customerId=${invoice.customerId}&invoiceId=${invoice.id}`}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                <Wallet className="h-4 w-4" /> Receive Payment
              </Link>
            )}
            {canVoid && (
              <Button variant="danger" onClick={() => setVoidOpen(true)}>
                <Ban className="h-4 w-4" /> Void
              </Button>
            )}
          </>
        }
      />

      {invoice.isVoid === 1 && (
        <div className="no-print mb-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <strong>This invoice was voided</strong> on {formatDate(invoice.voidedAt)}. Stock quantities were restored.
          <div className="text-xs mt-1">Audit reason: {invoice.voidReason}</div>
        </div>
      )}

      {invoice.stockOverrideUsed === 1 && (
        <div className="no-print mb-5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
          <strong>Stock Override Authorized:</strong> {invoice.stockOverrideReason}
        </div>
      )}

      {/* Printable Customer Invoice */}
      <PrintableInvoice invoice={invoice} settings={settings} />

      {/* Internal Profit & Cost Analysis (NEVER printed!) */}
      <div className="no-print mt-6 grid grid-cols-1 xl:grid-cols-2 gap-5">
        <Card>
          <CardHeader
            title="Internal Profit & Cost Basis Breakdown"
            subtitle="Hidden when printing customer invoice. Locked at time of sale."
          />
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 px-4 text-left">Product</th>
                  <th className="py-2.5 px-2 text-right">Qty</th>
                  <th className="py-2.5 px-2 text-right">Unit Cost Snapshot</th>
                  <th className="py-2.5 px-2 text-right">Rev (Excl. VAT)</th>
                  <th className="py-2.5 px-2 text-right">COGS</th>
                  <th className="py-2.5 px-4 text-right">Gross Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(invoice.lines ?? []).map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 px-4 font-medium text-slate-800">{l.productName}</td>
                    <td className="py-2.5 px-2 text-right tabular-nums">{l.quantity}</td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-slate-500">
                      {formatKES(l.unitCostSnapshot, true)}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">{formatKES(l.netBeforeVat, true)}</td>
                    <td className="py-2.5 px-2 text-right tabular-nums">{formatKES(l.cogs, true)}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-bold text-emerald-700">
                      {formatKES(l.grossProfit, true)}
                      <div className="text-[10px] font-normal text-slate-400">{formatPercent(l.marginPercent)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-emerald-50/70 border-t border-emerald-200 font-bold text-emerald-900">
                  <td colSpan={3} className="py-2.5 px-4">Total Invoice Profit</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{formatKES(invoice.subtotalExclVat, true)}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{formatKES(invoice.cogsTotal, true)}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums">
                    {formatKES(invoice.grossProfit, true)} ({formatPercent(invoice.marginPercent)})
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Allocated Customer Payments"
            subtitle="Payments reduce balance owed without affecting reported sales or profit"
          />
          <div className="p-4">
            {(invoice.allocations ?? []).length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                No payments allocated to this invoice yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {(invoice.allocations ?? []).map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-mono font-bold text-[#0f2942]">{a.paymentNumber}</div>
                      <div className="text-slate-500">
                        {formatDate(a.paymentDate)} •{" "}
                        {a.paymentMethod ? PAYMENT_METHOD_LABELS[a.paymentMethod] : ""}
                        {a.reference ? ` • Ref: ${a.reference}` : ""}
                      </div>
                    </div>
                    <Badge tone="emerald">{formatKES(a.amountAllocated, true)}</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      <Modal
        open={voidOpen}
        onClose={() => setVoidOpen(false)}
        title={`Void Invoice ${invoice.invoiceNumber}`}
        subtitle="Voiding restores inventory and keeps the record in Sales History with an audit trail."
      >
        <form onSubmit={handleVoid} className="space-y-4">
          <div>
            <FieldLabel required>Reason for Voiding / Correction</FieldLabel>
            <textarea
              rows={3}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="e.g. Duplicate entry, wrong customer selected, order cancelled before dispatch..."
              className={inputClass}
              required
              minLength={3}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setVoidOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={submitting}>
              {submitting ? "Voiding..." : "Confirm Void & Restore Stock"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
