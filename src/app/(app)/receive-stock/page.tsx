"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Calculator, CheckCircle2, PackagePlus, PlusCircle } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  FieldLabel,
  inputClass,
  LoadingSpinner,
  PageHeader,
} from "@/components/ui";
import { calculateWeightedAverageCost } from "@/lib/calc";
import { emitDataChanged } from "@/lib/events";
import { formatDate, formatKES, formatNumber, todayISO } from "@/lib/format";
import { PRODUCT_CATEGORIES, type Product, type StockReceipt } from "@/lib/types";

function ReceiveStockInner() {
  const searchParams = useSearchParams();
  const initialProductId = searchParams.get("productId") || "";
  const { user, dataVersion, toast } = useAuth();

  const [tab, setTab] = useState<"existing" | "new">(initialProductId ? "existing" : "existing");
  const [products, setProducts] = useState<Product[]>([]);
  const [receipts, setReceipts] = useState<StockReceipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Existing product form
  const [existingForm, setExistingForm] = useState({
    productId: initialProductId,
    quantity: "",
    unitCost: "",
    purchaseCurrency: "KES",
    exchangeRate: "1",
    dateReceived: todayISO(),
    supplier: "",
    shipmentRef: "",
    notes: "",
  });

  // New product form
  const [newForm, setNewForm] = useState({
    sku: "",
    name: "",
    category: PRODUCT_CATEGORIES[0] as string,
    size: "",
    color: "",
    style: "",
    unitLabel: "pcs",
    quantity: "",
    unitCost: "",
    purchaseCurrency: "KES",
    exchangeRate: "1",
    defaultSellingPrice: "",
    reorderLevel: "25",
    dateReceived: todayISO(),
    supplier: "",
    shipmentRef: "",
    notes: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, rRes] = await Promise.all([
        fetch("/api/products", { cache: "no-store" }),
        fetch("/api/stock-receipts?limit=30", { cache: "no-store" }),
      ]);
      if (pRes.ok) {
        const pd = (await pRes.json()) as { products: Product[] };
        setProducts(pd.products);
        setExistingForm((prev) => ({
          ...prev,
          productId: prev.productId || initialProductId || (pd.products[0]?.id ? String(pd.products[0].id) : ""),
        }));
      }
      if (rRes.ok) {
        const rd = (await rRes.json()) as { receipts: StockReceipt[] };
        setReceipts(rd.receipts);
      }
    } finally {
      setLoading(false);
    }
  }, [initialProductId]);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  const selectedProduct = useMemo(
    () => products.find((p) => String(p.id) === existingForm.productId) ?? null,
    [products, existingForm.productId]
  );

  // Live WAC Preview
  const wacPreview = useMemo(() => {
    if (!selectedProduct) return null;
    const qty = Number(existingForm.quantity) || 0;
    const rawCost = Number(existingForm.unitCost) || 0;
    const rate = existingForm.purchaseCurrency === "KES" ? 1 : Number(existingForm.exchangeRate) || 1;
    const kesCost = rawCost * rate;
    if (qty <= 0 || kesCost <= 0) return null;
    return {
      kesCost,
      ...calculateWeightedAverageCost(
        selectedProduct.qtyAvailable,
        selectedProduct.avgCost,
        qty,
        kesCost
      ),
    };
  }, [selectedProduct, existingForm.quantity, existingForm.unitCost, existingForm.purchaseCurrency, existingForm.exchangeRate]);

  if (user && user.role === "sales") {
    return (
      <Card>
        <div className="p-8 text-center">
          <h2 className="text-base font-bold text-slate-900">Restricted to Admin &amp; Manager</h2>
          <p className="mt-1 text-sm text-slate-500">
            Sales Clerk accounts cannot add products or alter stock purchase costs.
          </p>
        </div>
      </Card>
    );
  }

  const handleReceiveExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/stock-receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: Number(existingForm.productId),
          quantity: Number(existingForm.quantity),
          unitCost: Number(existingForm.unitCost),
          purchaseCurrency: existingForm.purchaseCurrency,
          exchangeRate: existingForm.purchaseCurrency === "KES" ? 1 : Number(existingForm.exchangeRate),
          dateReceived: existingForm.dateReceived,
          supplier: existingForm.supplier,
          shipmentRef: existingForm.shipmentRef,
          notes: existingForm.notes,
        }),
      });
      const data = (await res.json()) as { error?: string; receipt?: StockReceipt };
      if (!res.ok) {
        toast(data.error || "Failed to receive stock", "error");
        return;
      }
      toast(
        `Received stock (${data.receipt?.receiptNumber}). Weighted average cost updated cleanly!`
      );
      setExistingForm((prev) => ({ ...prev, quantity: "", unitCost: "", notes: "" }));
      emitDataChanged();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newForm,
          quantity: Number(newForm.quantity || 0),
          unitCost: Number(newForm.unitCost || 0),
          exchangeRate: newForm.purchaseCurrency === "KES" ? 1 : Number(newForm.exchangeRate || 1),
          defaultSellingPrice: Number(newForm.defaultSellingPrice || 0),
          reorderLevel: Number(newForm.reorderLevel || 20),
        }),
      });
      const data = (await res.json()) as { error?: string; product?: Product };
      if (!res.ok) {
        toast(data.error || "Failed to add product", "error");
        return;
      }
      toast(`Added ${data.product?.sku} — ${data.product?.name} to inventory!`);
      setNewForm({
        sku: "",
        name: "",
        category: PRODUCT_CATEGORIES[0] as string,
        size: "",
        color: "",
        style: "",
        unitLabel: "pcs",
        quantity: "",
        unitCost: "",
        purchaseCurrency: "KES",
        exchangeRate: "1",
        defaultSellingPrice: "",
        reorderLevel: "25",
        dateReceived: todayISO(),
        supplier: "",
        shipmentRef: "",
        notes: "",
      });
      emitDataChanged();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Receive Stock"
        subtitle="Add new SKUs or restock existing products with automatic Weighted Average Cost recalculation."
      />

      {/* Mode Switch Tabs */}
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 mb-6 shadow-xs">
        <button
          onClick={() => setTab("existing")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
            tab === "existing" ? "bg-[#0f2942] text-white" : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <PackagePlus className="h-4 w-4" />
          Receive More Stock (Existing Product)
        </button>
        <button
          onClick={() => setTab("new")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
            tab === "new" ? "bg-[#0f2942] text-white" : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <PlusCircle className="h-4 w-4" />
          Add New Product
        </button>
      </div>

      {loading && products.length === 0 ? (
        <LoadingSpinner />
      ) : (
        <div className="space-y-6">
          {tab === "existing" ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <Card className="lg:col-span-2">
                <CardHeader
                  title="Receive Shipment Batch for Existing SKU"
                  subtitle="Avoid duplicate products — search and select the existing SKU below"
                />
                <form onSubmit={handleReceiveExisting} className="p-5 space-y-4">
                  <div>
                    <FieldLabel required>Select Existing Product</FieldLabel>
                    <select
                      value={existingForm.productId}
                      onChange={(e) => setExistingForm({ ...existingForm, productId: e.target.value })}
                      className={inputClass}
                      required
                    >
                      <option value="">Choose a product...</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} — {p.name} ({p.variant || p.category}) • In stock: {p.qtyAvailable} @ KES{" "}
                          {p.avgCost.toFixed(2)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <FieldLabel required>Quantity Received</FieldLabel>
                      <input
                        type="number"
                        step="1"
                        min="1"
                        placeholder="e.g. 150"
                        value={existingForm.quantity}
                        onChange={(e) => setExistingForm({ ...existingForm, quantity: e.target.value })}
                        className={inputClass}
                        required
                      />
                    </div>
                    <div>
                      <FieldLabel required>Purchase Currency</FieldLabel>
                      <select
                        value={existingForm.purchaseCurrency}
                        onChange={(e) =>
                          setExistingForm({
                            ...existingForm,
                            purchaseCurrency: e.target.value,
                            exchangeRate:
                              e.target.value === "KES"
                                ? "1"
                                : e.target.value === "INR"
                                  ? "1.55"
                                  : e.target.value === "USD"
                                    ? "129.0"
                                    : "1",
                          })
                        }
                        className={inputClass}
                      >
                        <option value="KES">KES (Kenyan Shillings)</option>
                        <option value="INR">INR (Indian Rupees)</option>
                        <option value="USD">USD (US Dollars)</option>
                      </select>
                    </div>
                    <div>
                      <FieldLabel required>
                        Unit Purchase Cost ({existingForm.purchaseCurrency})
                      </FieldLabel>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        placeholder="e.g. 600"
                        value={existingForm.unitCost}
                        onChange={(e) => setExistingForm({ ...existingForm, unitCost: e.target.value })}
                        className={inputClass}
                        required
                      />
                    </div>
                  </div>

                  {existingForm.purchaseCurrency !== "KES" && (
                    <div className="rounded-lg bg-sky-50 border border-sky-200 p-3 flex flex-col sm:flex-row sm:items-center gap-3">
                      <div className="text-xs text-sky-900 flex-1">
                        <strong>FX Conversion Helper:</strong> Convert {existingForm.purchaseCurrency} to
                        base currency KES before updating WAC.
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-sky-800 whitespace-nowrap">
                          1 {existingForm.purchaseCurrency} =
                        </span>
                        <input
                          type="number"
                          step="0.0001"
                          value={existingForm.exchangeRate}
                          onChange={(e) =>
                            setExistingForm({ ...existingForm, exchangeRate: e.target.value })
                          }
                          className={`${inputClass} w-28 py-1.5`}
                        />
                        <span className="text-xs font-semibold text-sky-900">KES</span>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <FieldLabel required>Date Received</FieldLabel>
                      <input
                        type="date"
                        value={existingForm.dateReceived}
                        onChange={(e) =>
                          setExistingForm({ ...existingForm, dateReceived: e.target.value })
                        }
                        className={inputClass}
                        required
                      />
                    </div>
                    <div>
                      <FieldLabel>Shipment / Container Ref</FieldLabel>
                      <input
                        placeholder="e.g. IND-2026-04"
                        value={existingForm.shipmentRef}
                        onChange={(e) =>
                          setExistingForm({ ...existingForm, shipmentRef: e.target.value })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <FieldLabel>Supplier Name</FieldLabel>
                      <input
                        placeholder="e.g. Mumbai Textiles Pvt"
                        value={existingForm.supplier}
                        onChange={(e) =>
                          setExistingForm({ ...existingForm, supplier: e.target.value })
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div>
                    <FieldLabel>Notes (Optional)</FieldLabel>
                    <input
                      placeholder="Carton count, customs notes, or landed cost comments..."
                      value={existingForm.notes}
                      onChange={(e) => setExistingForm({ ...existingForm, notes: e.target.value })}
                      className={inputClass}
                    />
                  </div>

                  <div className="flex justify-end pt-2">
                    <Button type="submit" size="lg" disabled={submitting || !selectedProduct}>
                      <CheckCircle2 className="h-4 w-4" />
                      {submitting ? "Recording Receipt..." : "Record Stock Receipt"}
                    </Button>
                  </div>
                </form>
              </Card>

              {/* Live WAC Calculation Preview */}
              <Card className="h-fit">
                <CardHeader
                  title="Weighted Average Cost Preview"
                  subtitle="Automatic valuation update before you save"
                  action={<Calculator className="h-4 w-4 text-[#1b5e8a]" />}
                />
                <div className="p-5 space-y-4 text-sm">
                  {selectedProduct ? (
                    <>
                      <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-100">
                        <div className="text-xs font-semibold text-slate-500">Current Inventory</div>
                        <div className="mt-1 font-bold text-slate-900">{selectedProduct.name}</div>
                        <div className="mt-2 flex justify-between text-xs">
                          <span className="text-slate-500">Available Qty</span>
                          <span className="tabular-nums font-semibold">
                            {formatNumber(selectedProduct.qtyAvailable)} {selectedProduct.unitLabel}
                          </span>
                        </div>
                        <div className="mt-1 flex justify-between text-xs">
                          <span className="text-slate-500">Current WAC</span>
                          <span className="tabular-nums font-semibold">
                            {formatKES(selectedProduct.avgCost, true)}
                          </span>
                        </div>
                        <div className="mt-1 flex justify-between text-xs">
                          <span className="text-slate-500">Current Value</span>
                          <span className="tabular-nums font-semibold">
                            {formatKES(selectedProduct.stockValue)}
                          </span>
                        </div>
                      </div>

                      {wacPreview ? (
                        <div className="rounded-xl bg-emerald-50/70 p-3.5 border border-emerald-200 space-y-2">
                          <div className="text-xs font-bold text-emerald-900">After This Receipt</div>
                          <div className="flex justify-between text-xs">
                            <span className="text-emerald-800">Incoming Unit Cost (KES)</span>
                            <span className="tabular-nums font-semibold">
                              {formatKES(wacPreview.kesCost, true)}
                            </span>
                          </div>
                          <div className="flex justify-between text-xs">
                            <span className="text-emerald-800">Incoming Batch Value</span>
                            <span className="tabular-nums font-semibold">
                              {formatKES(Number(existingForm.quantity) * wacPreview.kesCost)}
                            </span>
                          </div>
                          <div className="border-t border-emerald-200 pt-2 flex justify-between text-xs">
                            <span className="text-emerald-800">New Available Qty</span>
                            <span className="tabular-nums font-bold text-emerald-950">
                              {formatNumber(wacPreview.newQty)} {selectedProduct.unitLabel}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-emerald-800">New WAC / Unit</span>
                            <span className="tabular-nums font-bold text-emerald-950 inline-flex items-center gap-1">
                              <span className="font-normal text-emerald-700/80">
                                {formatKES(selectedProduct.avgCost, true)}
                              </span>
                              <ArrowRight className="h-3 w-3" />
                              {formatKES(wacPreview.newAvgCost, true)}
                            </span>
                          </div>
                          <div className="flex justify-between text-xs">
                            <span className="text-emerald-800">New Total Stock Value</span>
                            <span className="tabular-nums font-bold text-emerald-950">
                              {formatKES(wacPreview.newTotalValue)}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500">
                          Enter a quantity and unit purchase cost to preview the updated weighted
                          average cost and inventory value.
                        </p>
                      )}
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Note: Historical invoices keep their original cost basis snapshot so past
                        gross profit never silently changes.
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-slate-500">Select an existing product to inspect.</p>
                  )}
                </div>
              </Card>
            </div>
          ) : (
            <Card>
              <CardHeader
                title="Add New Product & Initial Stock"
                subtitle="Creates a unique SKU record and logs the opening stock receipt"
              />
              <form onSubmit={handleCreateProduct} className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <FieldLabel required>Unique SKU / Code</FieldLabel>
                    <input
                      placeholder="e.g. FS-MRN-SLM"
                      value={newForm.sku}
                      onChange={(e) => setNewForm({ ...newForm, sku: e.target.value.toUpperCase() })}
                      className={`${inputClass} font-mono`}
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <FieldLabel required>Product Name</FieldLabel>
                    <input
                      placeholder="e.g. Maroon Cotton Formal Shirt"
                      value={newForm.name}
                      onChange={(e) => setNewForm({ ...newForm, name: e.target.value })}
                      className={inputClass}
                      required
                    />
                  </div>
                  <div>
                    <FieldLabel required>Category</FieldLabel>
                    <select
                      value={newForm.category}
                      onChange={(e) => setNewForm({ ...newForm, category: e.target.value })}
                      className={inputClass}
                    >
                      {PRODUCT_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <FieldLabel>Size Range</FieldLabel>
                    <input
                      placeholder="e.g. M–XL / 30–38 / 40–45"
                      value={newForm.size}
                      onChange={(e) => setNewForm({ ...newForm, size: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <FieldLabel>Colour / Variant</FieldLabel>
                    <input
                      placeholder="e.g. Navy Blue, Black"
                      value={newForm.color}
                      onChange={(e) => setNewForm({ ...newForm, color: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <FieldLabel>Style / Fit</FieldLabel>
                    <input
                      placeholder="e.g. Slim Fit, Classic"
                      value={newForm.style}
                      onChange={(e) => setNewForm({ ...newForm, style: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <FieldLabel required>Initial Quantity Received</FieldLabel>
                    <input
                      type="number"
                      min="0"
                      placeholder="e.g. 100"
                      value={newForm.quantity}
                      onChange={(e) => setNewForm({ ...newForm, quantity: e.target.value })}
                      className={inputClass}
                      required
                    />
                  </div>
                  <div>
                    <FieldLabel required>Purchase Cost / Unit (KES)</FieldLabel>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="e.g. 500"
                      value={newForm.unitCost}
                      onChange={(e) => setNewForm({ ...newForm, unitCost: e.target.value })}
                      className={inputClass}
                      required
                    />
                  </div>
                  <div>
                    <FieldLabel>Guide Selling Price (KES)</FieldLabel>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="e.g. 600"
                      value={newForm.defaultSellingPrice}
                      onChange={(e) =>
                        setNewForm({ ...newForm, defaultSellingPrice: e.target.value })
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <FieldLabel>Low Stock Alert Threshold</FieldLabel>
                    <input
                      type="number"
                      min="0"
                      value={newForm.reorderLevel}
                      onChange={(e) => setNewForm({ ...newForm, reorderLevel: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <FieldLabel required>Date Received</FieldLabel>
                    <input
                      type="date"
                      value={newForm.dateReceived}
                      onChange={(e) => setNewForm({ ...newForm, dateReceived: e.target.value })}
                      className={inputClass}
                      required
                    />
                  </div>
                  <div>
                    <FieldLabel>Shipment Ref (Optional)</FieldLabel>
                    <input
                      placeholder="e.g. IND-2026-04"
                      value={newForm.shipmentRef}
                      onChange={(e) => setNewForm({ ...newForm, shipmentRef: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <FieldLabel>Supplier (Optional)</FieldLabel>
                    <input
                      placeholder="e.g. Mumbai Textiles Exports Pvt Ltd"
                      value={newForm.supplier}
                      onChange={(e) => setNewForm({ ...newForm, supplier: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                </div>
                <div>
                  <FieldLabel>Notes (Optional)</FieldLabel>
                  <input
                    value={newForm.notes}
                    onChange={(e) => setNewForm({ ...newForm, notes: e.target.value })}
                    placeholder="Packaging, carton breakdown, fabric notes..."
                    className={inputClass}
                  />
                </div>
                <div className="flex items-center justify-between pt-2">
                  <div className="text-xs text-slate-500">
                    Initial stock value:{" "}
                    <strong className="text-slate-900 tabular-nums">
                      {formatKES((Number(newForm.quantity) || 0) * (Number(newForm.unitCost) || 0))}
                    </strong>
                  </div>
                  <Button type="submit" size="lg" disabled={submitting}>
                    <PlusCircle className="h-4 w-4" />
                    {submitting ? "Adding Product..." : "Add Product & Opening Stock"}
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* Recent Receipts Table */}
          <Card>
            <CardHeader
              title="Recent Stock Receipts"
              subtitle="Audit trail of every shipment received and WAC adjustment"
            />
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-2.5 px-4 text-left">GRN #</th>
                    <th className="py-2.5 px-3 text-left">Product</th>
                    <th className="py-2.5 px-3 text-left">Shipment</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-3 text-right">Unit Cost</th>
                    <th className="py-2.5 px-3 text-right">Total Value</th>
                    <th className="py-2.5 px-4 text-right">New WAC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {receipts.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-4">
                        <div className="font-mono text-xs font-semibold text-[#0f2942]">
                          {r.receiptNumber}
                        </div>
                        <div className="text-[11px] text-slate-400">{formatDate(r.dateReceived)}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="text-xs font-medium text-slate-900">{r.productName}</div>
                        <div className="font-mono text-[10px] text-slate-400">{r.productSku}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        {r.shipmentRef ? (
                          <Badge tone="navy">{r.shipmentRef}</Badge>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-emerald-700">
                        +{formatNumber(r.quantity)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {formatKES(r.unitCost, true)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-medium">
                        {formatKES(r.totalCost)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-[#0f2942]">
                        {formatKES(r.newAvgCost, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

export default function ReceiveStockPage() {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <ReceiveStockInner />
    </Suspense>
  );
}
