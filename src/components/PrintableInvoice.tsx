"use client";

import React from "react";
import { formatDate, formatKES } from "@/lib/format";
import { PAYMENT_METHOD_LABELS, type Invoice, type Settings } from "@/lib/types";

export function PrintableInvoice({
  invoice,
  settings,
}: {
  invoice: Invoice;
  settings: Settings | null;
}) {
  return (
    <div className="bg-white text-slate-900 p-8 sm:p-10 rounded-xl border border-slate-200 print-reset">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between gap-6 border-b-2 border-[#0f2942] pb-6">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0f2942] text-white font-extrabold text-sm">
              PT
            </div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-[#0f2942]">
                {(settings?.companyName || "PLURINE TRADING").toUpperCase()}
              </h1>
              <p className="text-xs text-slate-500">
                {settings?.tagline || "Men's Garments Wholesale & Distribution"}
              </p>
            </div>
          </div>
          <div className="mt-3 text-xs text-slate-600 space-y-0.5">
            <div>{settings?.address || "Biashara Street, Nairobi CBD"}, {settings?.city || "Nairobi, Kenya"}</div>
            <div>Tel: {settings?.phone || "+254 700 412 890"} • {settings?.email || "accounts@plurinetrading.co.ke"}</div>
            {settings?.kraPin && <div>KRA PIN: <span className="font-mono font-semibold">{settings.kraPin}</span></div>}
          </div>
        </div>

        <div className="text-left sm:text-right">
          <div className="text-xs font-bold uppercase tracking-widest text-[#1b5e8a]">
            {invoice.vatMode === "none" ? "Wholesale Invoice" : "Tax Invoice"}
          </div>
          <div className="mt-1 text-2xl font-extrabold font-mono text-[#0f2942]">
            {invoice.invoiceNumber}
          </div>
          <div className="mt-2 text-xs text-slate-600 space-y-0.5">
            <div>Date Issued: <strong>{formatDate(invoice.invoiceDate)}</strong></div>
            <div>Sale Type: <strong className="uppercase">{invoice.saleType}</strong></div>
            {invoice.saleType === "credit" && invoice.dueDate && (
              <div>Due Date: <strong>{formatDate(invoice.dueDate)}</strong> ({invoice.paymentTermsDays} days)</div>
            )}
            <div>
              Status:{" "}
              <strong className={invoice.paymentStatus === "paid" ? "text-emerald-700" : invoice.isOverdue ? "text-rose-600" : "text-amber-700"}>
                {invoice.isVoid ? "VOIDED" : invoice.paymentStatus.replace("_", " ").toUpperCase()}
              </strong>
            </div>
          </div>
        </div>
      </div>

      {/* Bill To */}
      <div className="mt-6 flex flex-col sm:flex-row justify-between gap-4 text-xs">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">Bill To</div>
          <div className="text-sm font-bold text-slate-900">{invoice.customerName}</div>
          {invoice.customerMarket && <div className="text-slate-600">{invoice.customerMarket}</div>}
          {invoice.customerPhone && <div className="text-slate-600">Tel: {invoice.customerPhone}</div>}
        </div>
        <div className="sm:text-right">
          <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">VAT Setting</div>
          <div className="font-semibold text-slate-800 capitalize">
            {invoice.vatMode === "none"
              ? "No VAT (0%)"
              : `VAT ${invoice.vatMode} (${invoice.vatRate}%)`}
          </div>
        </div>
      </div>

      {/* Line Items */}
      <div className="mt-6 overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-[#0f2942] text-white">
              <th className="py-2.5 px-3 text-left font-semibold">#</th>
              <th className="py-2.5 px-3 text-left font-semibold">Item / SKU</th>
              <th className="py-2.5 px-3 text-right font-semibold">Qty</th>
              <th className="py-2.5 px-3 text-right font-semibold">Unit Price</th>
              <th className="py-2.5 px-3 text-right font-semibold">Discount</th>
              <th className="py-2.5 px-3 text-right font-semibold">Net (Excl. VAT)</th>
              <th className="py-2.5 px-3 text-right font-semibold">VAT</th>
              <th className="py-2.5 px-3 text-right font-semibold">Line Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 border-b border-slate-300">
            {(invoice.lines ?? []).map((line, idx) => (
              <tr key={line.id}>
                <td className="py-2.5 px-3 text-slate-500">{idx + 1}</td>
                <td className="py-2.5 px-3">
                  <div className="font-semibold text-slate-900">{line.productName}</div>
                  <div className="font-mono text-[10px] text-slate-500">
                    {line.productSku}
                    {line.productVariant ? ` • ${line.productVariant}` : ""}
                  </div>
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums">{line.quantity}</td>
                <td className="py-2.5 px-3 text-right tabular-nums">{formatKES(line.unitPrice, true)}</td>
                <td className="py-2.5 px-3 text-right tabular-nums text-slate-500">
                  {line.discountAmount > 0 ? `-${formatKES(line.discountAmount, true)}` : "—"}
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums">{formatKES(line.netBeforeVat, true)}</td>
                <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">{formatKES(line.vatAmount, true)}</td>
                <td className="py-2.5 px-3 text-right tabular-nums font-semibold">{formatKES(line.lineTotal, true)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Totals */}
      <div className="mt-6 flex flex-col sm:flex-row justify-between gap-6">
        <div className="max-w-sm text-xs text-slate-600 space-y-2">
          {invoice.notes && (
            <div>
              <div className="font-bold text-slate-800">Notes:</div>
              <div>{invoice.notes}</div>
            </div>
          )}
          {settings?.bankDetails && (
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
              <div className="font-bold text-[#0f2942] mb-0.5">Payment Details</div>
              <div>{settings.bankDetails}</div>
            </div>
          )}
          {(invoice.allocations ?? []).length > 0 && (
            <div className="pt-1">
              <div className="font-bold text-slate-800 mb-1">Payments Applied</div>
              {(invoice.allocations ?? []).map((a) => (
                <div key={a.id} className="text-[11px] text-slate-600">
                  • {formatDate(a.paymentDate)} — {a.paymentNumber} (
                  {a.paymentMethod ? PAYMENT_METHOD_LABELS[a.paymentMethod] : ""}):{" "}
                  <strong className="tabular-nums">{formatKES(a.amountAllocated, true)}</strong>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="w-full sm:w-72 text-xs space-y-1.5">
          {invoice.discountTotal > 0 && (
            <div className="flex justify-between text-slate-600">
              <span>Total Discounts</span>
              <span className="tabular-nums">-{formatKES(invoice.discountTotal, true)}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-slate-600">Subtotal (Excl. VAT)</span>
            <span className="tabular-nums font-medium">{formatKES(invoice.subtotalExclVat, true)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-600">Total VAT ({invoice.vatMode === "none" ? "0%" : `${invoice.vatRate}%`})</span>
            <span className="tabular-nums font-medium">{formatKES(invoice.vatTotal, true)}</span>
          </div>
          <div className="flex justify-between border-t-2 border-[#0f2942] pt-2 text-sm font-extrabold text-[#0f2942]">
            <span>Amount Payable</span>
            <span className="tabular-nums">{formatKES(invoice.totalAmount, true)}</span>
          </div>
          <div className="flex justify-between text-emerald-700 pt-1">
            <span>Amount Paid</span>
            <span className="tabular-nums font-semibold">{formatKES(invoice.amountPaid, true)}</span>
          </div>
          <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-1">
            <span>Balance Due</span>
            <span className="tabular-nums">{formatKES(invoice.outstandingBalance, true)}</span>
          </div>
        </div>
      </div>

      <div className="mt-10 pt-4 border-t border-slate-200 text-center text-[11px] text-slate-400">
        Thank you for doing business with {settings?.companyName || "Plurine Trading"}. Goods once sold are inspected and confirmed prior to dispatch.
      </div>
    </div>
  );
}
