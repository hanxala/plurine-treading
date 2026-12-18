"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  FieldLabel,
  inputClass,
  LoadingSpinner,
  Modal,
  PageHeader,
} from "@/components/ui";
import {
  calculateInvoiceTotals,
  type DiscountType,
  type VatMode,
} from "@/lib/calc";
import { emitDataChanged } from "@/lib/events";
import { addDaysISO, formatKES, formatPercent, todayISO } from "@/lib/format";
import {
  MARKET_REGIONS,
  PAYMENT_METHOD_LABELS,
  type Customer,
  type Invoice,
  type PaymentMethod,
  type Product,
  type SaleType,
} from "@/lib/types";

interface DraftLine {
  key: string;
  productId: string;
  quantity: string;
  unitPrice: string;
  discountType: DiscountType;
  discountValue: string;
}

export default function NewSalePage() {
  const router = useRouter();
  const { user, settings, dataVersion, toast } = useAuth();

  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Invoice header state
  const [customerId, setCustomerId] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(todayISO());
  const [saleType, setSaleType] = useState<SaleType>("credit");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("bank_transfer");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentTermsDays, setPaymentTermsDays] = useState("90");
  const [dueDate, setDueDate] = useState(addDaysISO(todayISO(), 90));
  const [initialPaymentAmount, setInitialPaymentAmount] = useState("");
  const [vatMode, setVatMode] = useState<VatMode>("exclusive");
  const [vatRate, setVatRate] = useState("16");
  const [invoiceDiscountType, setInvoiceDiscountType] = useState<DiscountType>("fixed");
  const [invoiceDiscountValue, setInvoiceDiscountValue] = useState("");
  const [notes, setNotes] = useState("");

  // Stock override
  const [allowStockOverride, setAllowStockOverride] = useState(false);
  const [stockOverrideReason, setStockOverrideReason] = useState("");

  // Draft lines
  const [lines, setLines] = useState<DraftLine[]>([
    { key: "line-1", productId: "", quantity: "10", unitPrice: "", discountType: "fixed", discountValue: "" },
  ]);

  // Quick-add customer modal
  const [custModalOpen, setCustModalOpen] = useState(false);
  const [newCust, setNewCust] = useState({
    name: "",
    contactPerson: "",
    phone: "",
    market: "Nairobi CBD",
    defaultPaymentTermsDays: "90",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, cRes] = await Promise.all([
        fetch("/api/products", { cache: "no-store" }),
        fetch("/api/customers", { cache: "no-store" }),
      ]);
      if (pRes.ok) {
        const pd = (await pRes.json()) as { products: Product[] };
        setProducts(pd.products);
      }
      if (cRes.ok) {
        const cd = (await cRes.json()) as { customers: Customer[] };
        setCustomers(cd.customers);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  useEffect(() => {
    if (settings) {
      setVatRate(String(settings.vatRate));
      setVatMode(settings.defaultVatMode);
      setPaymentTermsDays(String(settings.defaultPaymentTermsDays));
      setDueDate(addDaysISO(todayISO(), settings.defaultPaymentTermsDays));
    }
  }, [settings]);

  const productMap = useMemo(() => new Map(products.map((p) => [String(p.id), p])), [products]);
  const selectedCustomer = useMemo(
    () => customers.find((c) => String(c.id) === customerId) ?? null,
    [customers, customerId]
  );

  // Sync due date when customer or terms change
  const handleCustomerChange = (id: string) => {
    setCustomerId(id);
    const cust = customers.find((c) => String(c.id) === id);
    if (cust) {
      setPaymentTermsDays(String(cust.defaultPaymentTermsDays));
      setDueDate(addDaysISO(invoiceDate, cust.defaultPaymentTermsDays));
    }
  };

  const handleTermsChange = (daysStr: string) => {
    setPaymentTermsDays(daysStr);
    const d = Number(daysStr);
    if (Number.isFinite(d) && d >= 0 && invoiceDate) {
      setDueDate(addDaysISO(invoiceDate, d));
    }
  };

  const handleLineProductChange = (key: string, prodId: string) => {
    const prod = productMap.get(prodId);
    setLines((prev) =>
      prev.map((l) =>
        l.key === key
          ? {
              ...l,
              productId: prodId,
              unitPrice:
                prod && prod.defaultSellingPrice > 0
                  ? String(prod.defaultSellingPrice)
                  : l.unitPrice,
            }
          : l
      )
    );
  };

  const updateLine = (key: string, patch: Partial<DraftLine>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };

  const addLine = () => {
    setLines((prev) => [
      ...prev,
      {
        key: `line-${Date.now()}`,
        productId: "",
        quantity: "1",
        unitPrice: "",
        discountType: "fixed",
        discountValue: "",
      },
    ]);
  };

  const removeLine = (key: string) => {
    setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== key) : prev));
  };

  // Detect any stock warnings
  const stockIssues = useMemo(() => {
    const qtyByProd = new Map<string, number>();
    for (const l of lines) {
      if (!l.productId) continue;
      qtyByProd.set(l.productId, (qtyByProd.get(l.productId) ?? 0) + (Number(l.quantity) || 0));
    }
    const issues: { product: Product; requested: number; available: number }[] = [];
    for (const [pid, req] of qtyByProd.entries()) {
      const p = productMap.get(pid);
      if (p && req > p.qtyAvailable) {
        issues.push({ product: p, requested: req, available: p.qtyAvailable });
      }
    }
    return issues;
  }, [lines, productMap]);

  // Live financial calculation matching backend calc.ts EXACTLY
  const calcResult = useMemo(() => {
    const calcLines = lines.map((l) => {
      const p = productMap.get(l.productId);
      return {
        quantity: Number(l.quantity) || 0,
        unitPrice: Number(l.unitPrice) || 0,
        unitCost: p?.avgCost ?? 0,
        vatMode,
        vatRate: Number(vatRate) || 0,
        discountType: l.discountType,
        discountValue: Number(l.discountValue) || 0,
      };
    });
    return calculateInvoiceTotals({
      lines: calcLines,
      vatMode,
      vatRate: Number(vatRate) || 0,
      invoiceDiscountType,
      invoiceDiscountValue: Number(invoiceDiscountValue) || 0,
    });
  }, [lines, productMap, vatMode, vatRate, invoiceDiscountType, invoiceDiscountValue]);

  const canOverride =
    (user?.role === "admin" || user?.role === "manager") &&
    (settings?.allowNegativeStockOverride ?? true);

  const handleQuickCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...newCust,
        defaultPaymentTermsDays: Number(newCust.defaultPaymentTermsDays || 90),
      }),
    });
    const data = (await res.json()) as { error?: string; customer?: Customer };
    if (!res.ok) {
      toast(data.error || "Could not create customer", "error");
      return;
    }
    toast(`Customer "${data.customer?.name}" added`);
    setCustModalOpen(false);
    setNewCust({ name: "", contactPerson: "", phone: "", market: "Nairobi CBD", defaultPaymentTermsDays: "90" });
    await load();
    if (data.customer) {
      setCustomerId(String(data.customer.id));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validLines = lines.filter((l) => l.productId && Number(l.quantity) > 0);
    if (!customerId) {
      toast("Please select a customer.", "error");
      return;
    }
    if (validLines.length === 0) {
      toast("Please add at least one product line.", "error");
      return;
    }
    if (stockIssues.length > 0 && !(canOverride && allowStockOverride)) {
      toast("One or more items exceed available stock.", "error");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: Number(customerId),
          invoiceDate,
          saleType,
          paymentMethod: saleType === "cash" || Number(initialPaymentAmount) > 0 ? paymentMethod : undefined,
          paymentReference: saleType === "cash" || Number(initialPaymentAmount) > 0 ? paymentReference : "",
          paymentTermsDays: saleType === "credit" ? Number(paymentTermsDays || 90) : 0,
          dueDate: saleType === "credit" ? dueDate : invoiceDate,
          initialPaymentAmount: saleType === "credit" ? Number(initialPaymentAmount || 0) : 0,
          vatMode,
          vatRate: vatMode === "none" ? 0 : Number(vatRate || 0),
          invoiceDiscountType,
          invoiceDiscountValue: Number(invoiceDiscountValue || 0),
          allowStockOverride: canOverride && allowStockOverride,
          stockOverrideReason,
          notes,
          lines: validLines.map((l) => ({
            productId: Number(l.productId),
            quantity: Number(l.quantity),
            unitPrice: Number(l.unitPrice || 0),
            discountType: l.discountType,
            discountValue: Number(l.discountValue || 0),
          })),
        }),
      });
      const data = (await res.json()) as { error?: string; invoice?: Invoice };
      if (!res.ok) {
        toast(data.error || "Failed to create invoice", "error");
        return;
      }
      toast(`Invoice ${data.invoice?.invoiceNumber} created cleanly! Profit locked.`);
      emitDataChanged();
      if (data.invoice) {
        router.push(`/sales/${data.invoice.id}`);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && products.length === 0) return <LoadingSpinner />;

  const immediatePay =
    saleType === "cash"
      ? calcResult.totalAmount
      : Math.min(calcResult.totalAmount, Number(initialPaymentAmount) || 0);
  const balanceAddedToCredit = Math.max(0, calcResult.totalAmount - immediatePay);

  return (
    <div>
      <PageHeader
        title="New Sale / Create Invoice"
        subtitle="Multi-product wholesale invoicing with automatic VAT handling, locked COGS, and real-time profit preview."
      />

      <form onSubmit={handleSubmit} className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Left Main Builder */}
        <div className="xl:col-span-2 space-y-5">
          {/* Customer & Invoice Info */}
          <Card>
            <CardHeader title="Customer & Sale Terms" />
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <FieldLabel required>Customer</FieldLabel>
                    <button
                      type="button"
                      onClick={() => setCustModalOpen(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1b5e8a] hover:underline cursor-pointer"
                    >
                      <UserPlus className="h-3 w-3" /> Quick Add Customer
                    </button>
                  </div>
                  <select
                    value={customerId}
                    onChange={(e) => handleCustomerChange(e.target.value)}
                    className={inputClass}
                    required
                  >
                    <option value="">Select wholesale customer...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.market})
                        {c.outstandingBalance > 0 ? ` — Owes ${formatKES(c.outstandingBalance)}` : ""}
                      </option>
                    ))}
                  </select>
                  {selectedCustomer && selectedCustomer.outstandingBalance > 0 && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                      <span>Current balance: <strong className="text-slate-900">{formatKES(selectedCustomer.outstandingBalance)}</strong></span>
                      {selectedCustomer.overdueBalance > 0 && (
                        <Badge tone="rose">{formatKES(selectedCustomer.overdueBalance)} overdue</Badge>
                      )}
                      {selectedCustomer.unallocatedCredit > 0 && (
                        <Badge tone="purple">{formatKES(selectedCustomer.unallocatedCredit)} credit available</Badge>
                      )}
                    </div>
                  )}
                </div>
                <div>
                  <FieldLabel required>Invoice Date</FieldLabel>
                  <input
                    type="date"
                    value={invoiceDate}
                    onChange={(e) => {
                      setInvoiceDate(e.target.value);
                      const d = Number(paymentTermsDays);
                      if (Number.isFinite(d) && d >= 0) {
                        setDueDate(addDaysISO(e.target.value, d));
                      }
                    }}
                    className={inputClass}
                    required
                  />
                </div>
              </div>

              {/* Cash vs Credit Toggle */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div>
                  <FieldLabel required>Sale Type</FieldLabel>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSaleType("cash")}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        saleType === "cash"
                          ? "border-emerald-600 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-600"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      Cash Sale (Paid Now)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSaleType("credit")}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        saleType === "credit"
                          ? "border-[#0f2942] bg-[#0f2942]/5 text-[#0f2942] ring-1 ring-[#0f2942]"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      Credit Sale (Pay Later)
                    </button>
                  </div>
                </div>

                <div>
                  <FieldLabel required>VAT Setting</FieldLabel>
                  <div className="flex gap-2">
                    <select
                      value={vatMode}
                      onChange={(e) => setVatMode(e.target.value as VatMode)}
                      className={inputClass}
                    >
                      <option value="exclusive">VAT Exclusive (add VAT)</option>
                      <option value="inclusive">VAT Inclusive (extract VAT)</option>
                      <option value="none">No VAT (0%)</option>
                    </select>
                    {vatMode !== "none" && (
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="50"
                        value={vatRate}
                        onChange={(e) => setVatRate(e.target.value)}
                        className={`${inputClass} w-20 text-right`}
                        title="VAT Rate %"
                      />
                    )}
                  </div>
                </div>
              </div>

              {saleType === "cash" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl bg-emerald-50/60 border border-emerald-200 p-3.5">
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
                    <FieldLabel>Transaction Reference (Optional)</FieldLabel>
                    <input
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      placeholder="e.g. M-Pesa code or Bank ref"
                      className={inputClass}
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                  <div>
                    <FieldLabel>Payment Terms (Days)</FieldLabel>
                    <input
                      type="number"
                      min="0"
                      value={paymentTermsDays}
                      onChange={(e) => handleTermsChange(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <FieldLabel>Due Date</FieldLabel>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <FieldLabel>Initial Deposit (Optional KES)</FieldLabel>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0"
                      value={initialPaymentAmount}
                      onChange={(e) => setInitialPaymentAmount(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  {Number(initialPaymentAmount) > 0 && (
                    <>
                      <div>
                        <FieldLabel>Deposit Method</FieldLabel>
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
                      <div className="sm:col-span-2">
                        <FieldLabel>Deposit Reference</FieldLabel>
                        <input
                          value={paymentReference}
                          onChange={(e) => setPaymentReference(e.target.value)}
                          placeholder="Bank / M-Pesa reference"
                          className={inputClass}
                        />
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </Card>

          {/* Product Lines */}
          <Card>
            <CardHeader
              title="Product Line Items"
              subtitle="Selling prices exclude VAT when set to Exclusive, or include VAT when set to Inclusive"
              action={
                <Button type="button" size="sm" variant="outline" onClick={addLine}>
                  <Plus className="h-3.5 w-3.5" /> Add Product Line
                </Button>
              }
            />
            <div className="p-4 space-y-3">
              {lines.map((line, idx) => {
                const prod = productMap.get(line.productId);
                const res = calcResult.lineResults[idx];
                const exceeds = prod && (Number(line.quantity) || 0) > prod.qtyAvailable;

                return (
                  <div
                    key={line.key}
                    className={`rounded-xl border p-3.5 space-y-3 ${
                      exceeds ? "border-rose-300 bg-rose-50/40" : "border-slate-200 bg-slate-50/40"
                    }`}
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-5">
                        <FieldLabel required>Product</FieldLabel>
                        <select
                          value={line.productId}
                          onChange={(e) => handleLineProductChange(line.key, e.target.value)}
                          className={inputClass}
                          required
                        >
                          <option value="">Choose product...</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.sku} — {p.name} ({p.qtyAvailable} avail • Cost {p.avgCost.toFixed(2)})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <FieldLabel required>Qty</FieldLabel>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={line.quantity}
                          onChange={(e) => updateLine(line.key, { quantity: e.target.value })}
                          className={`${inputClass} tabular-nums`}
                          required
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <FieldLabel required>Unit Price</FieldLabel>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="KES"
                          value={line.unitPrice}
                          onChange={(e) => updateLine(line.key, { unitPrice: e.target.value })}
                          className={`${inputClass} tabular-nums`}
                          required
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <FieldLabel>Discount</FieldLabel>
                        <div className="flex">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="0"
                            value={line.discountValue}
                            onChange={(e) => updateLine(line.key, { discountValue: e.target.value })}
                            className="w-full rounded-l-lg border border-slate-300 bg-white px-2.5 py-2 text-sm tabular-nums focus:outline-none focus:border-[#1b5e8a]"
                          />
                          <select
                            value={line.discountType}
                            onChange={(e) =>
                              updateLine(line.key, { discountType: e.target.value as DiscountType })
                            }
                            className="rounded-r-lg border border-l-0 border-slate-300 bg-slate-50 px-1.5 py-2 text-xs font-semibold text-slate-700"
                          >
                            <option value="fixed">KES</option>
                            <option value="percent">%</option>
                          </select>
                        </div>
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => removeLine(line.key)}
                          disabled={lines.length === 1}
                          className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                          title="Remove line"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {prod && res && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-2 border-t border-slate-200/70">
                        <div className="flex flex-wrap items-center gap-3 text-slate-500">
                          <span>Avail: <strong className={exceeds ? "text-rose-600" : "text-slate-800"}>{prod.qtyAvailable}</strong></span>
                          <span>WAC Cost: <strong className="tabular-nums text-slate-700">{formatKES(prod.avgCost, true)}</strong></span>
                          <span>COGS: <strong className="tabular-nums text-slate-700">{formatKES(res.cogs)}</strong></span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 tabular-nums">
                          <span>Rev (excl. VAT): <strong>{formatKES(res.netBeforeVat)}</strong></span>
                          <span className={res.grossProfit >= 0 ? "text-emerald-700 font-bold" : "text-rose-600 font-bold"}>
                            Profit: {formatKES(res.grossProfit)} ({formatPercent(res.marginPercent)})
                          </span>
                          <span className="font-bold text-[#0f2942]">Line Total: {formatKES(res.lineTotal)}</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Stock Warning & Override */}
              {stockIssues.length > 0 && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 space-y-2.5">
                  <div className="flex items-start gap-2.5 text-rose-800">
                    <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
                    <div className="text-xs">
                      <div className="font-bold">Insufficient Stock Warning</div>
                      <ul className="list-disc ml-4 mt-1 space-y-0.5">
                        {stockIssues.map((iss) => (
                          <li key={iss.product.id}>
                            <strong>{iss.product.name}</strong> ({iss.product.sku}): requested{" "}
                            {iss.requested}, only {iss.available} available.
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  {canOverride ? (
                    <div className="pt-2 border-t border-rose-200 space-y-2">
                      <label className="flex items-center gap-2 text-xs font-semibold text-rose-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowStockOverride}
                          onChange={(e) => setAllowStockOverride(e.target.checked)}
                          className="h-4 w-4 rounded border-rose-400"
                        />
                        Authorize stock override ({user?.role.toUpperCase()} permission)
                      </label>
                      {allowStockOverride && (
                        <input
                          value={stockOverrideReason}
                          onChange={(e) => setStockOverrideReason(e.target.value)}
                          placeholder="Mandatory audit reason (e.g. Incoming container awaiting GRN entry)"
                          className={inputClass}
                          required
                        />
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] font-medium text-rose-700">
                      Reduce quantities or ask a Manager/Admin to authorize a stock override.
                    </p>
                  )}
                </div>
              )}

              {/* Invoice Discount & Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100">
                <div>
                  <FieldLabel>Extra Invoice Discount</FieldLabel>
                  <div className="flex">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0"
                      value={invoiceDiscountValue}
                      onChange={(e) => setInvoiceDiscountValue(e.target.value)}
                      className="w-full rounded-l-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums focus:outline-none"
                    />
                    <select
                      value={invoiceDiscountType}
                      onChange={(e) => setInvoiceDiscountType(e.target.value as DiscountType)}
                      className="rounded-r-lg border border-l-0 border-slate-300 bg-slate-50 px-2 py-2 text-xs font-semibold"
                    >
                      <option value="fixed">KES</option>
                      <option value="percent">%</option>
                    </select>
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <FieldLabel>Invoice Notes (Optional)</FieldLabel>
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Dispatch notes, agreed credit conditions..."
                    className={inputClass}
                  />
                </div>
              </div>
            </div>
          </Card>
        </div>

        {/* Right Sticky Summary */}
        <div className="space-y-4">
          <Card className="sticky top-20">
            <CardHeader
              title="Invoice Summary & Profit"
              subtitle="Live calculation — VAT excluded from profit"
            />
            <div className="p-5 space-y-3 text-sm">
              {calcResult.discountTotal > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Discounts Applied</span>
                  <span className="tabular-nums">-{formatKES(calcResult.discountTotal, true)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-600">Sales Revenue (Excl. VAT)</span>
                <span className="tabular-nums font-semibold text-slate-900">
                  {formatKES(calcResult.subtotalExclVat, true)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">
                  VAT ({vatMode === "none" ? "0%" : `${vatRate}% ${vatMode}`})
                </span>
                <span className="tabular-nums text-slate-700">
                  {formatKES(calcResult.vatTotal, true)}
                </span>
              </div>
              <div className="flex justify-between border-t-2 border-[#0f2942] pt-2.5 text-base font-extrabold text-[#0f2942]">
                <span>Final Amount Payable</span>
                <span className="tabular-nums">{formatKES(calcResult.totalAmount, true)}</span>
              </div>

              {/* Internal Profit Box */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-1.5 mt-2">
                <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">
                  Internal Profit Snapshot (Locked)
                </div>
                <div className="flex justify-between text-xs text-emerald-900">
                  <span>Cost of Goods Sold (WAC)</span>
                  <span className="tabular-nums font-medium">{formatKES(calcResult.cogsTotal, true)}</span>
                </div>
                <div className="flex justify-between text-sm font-extrabold text-emerald-800 pt-1 border-t border-emerald-200">
                  <span>Gross Profit</span>
                  <span className="tabular-nums">{formatKES(calcResult.grossProfit, true)}</span>
                </div>
                <div className="text-right text-[11px] font-semibold text-emerald-700">
                  Gross Margin: {formatPercent(calcResult.marginPercent)}
                </div>
              </div>

              {/* Settlement Box */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600">Payment Recorded Today</span>
                  <span className="tabular-nums font-semibold text-emerald-700">
                    {formatKES(immediatePay, true)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Added to Outstanding Debt</span>
                  <span className="tabular-nums font-bold text-slate-900">
                    {formatKES(balanceAddedToCredit, true)}
                  </span>
                </div>
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full mt-2"
                disabled={submitting || !customerId}
              >
                <CheckCircle2 className="h-4 w-4" />
                {submitting
                  ? "Creating Invoice..."
                  : saleType === "cash"
                    ? "Create Cash Invoice (Paid)"
                    : "Create Credit Invoice"}
              </Button>
            </div>
          </Card>
        </div>
      </form>

      {/* Quick Add Customer Modal */}
      <Modal open={custModalOpen} onClose={() => setCustModalOpen(false)} title="Quick Add Customer">
        <form onSubmit={handleQuickCreateCustomer} className="space-y-4">
          <div>
            <FieldLabel required>Business / Customer Name</FieldLabel>
            <input
              value={newCust.name}
              onChange={(e) => setNewCust({ ...newCust, name: e.target.value })}
              className={inputClass}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel>Contact Person</FieldLabel>
              <input
                value={newCust.contactPerson}
                onChange={(e) => setNewCust({ ...newCust, contactPerson: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel>Phone</FieldLabel>
              <input
                value={newCust.phone}
                onChange={(e) => setNewCust({ ...newCust, phone: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel>Market / City</FieldLabel>
              <select
                value={newCust.market}
                onChange={(e) => setNewCust({ ...newCust, market: e.target.value })}
                className={inputClass}
              >
                {MARKET_REGIONS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel>Default Terms (Days)</FieldLabel>
              <input
                type="number"
                value={newCust.defaultPaymentTermsDays}
                onChange={(e) => setNewCust({ ...newCust, defaultPaymentTermsDays: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCustModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Add Customer</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
