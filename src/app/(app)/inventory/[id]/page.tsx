"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Boxes, Edit3, PackagePlus, TrendingUp } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  FieldLabel,
  inputClass,
  KpiCard,
  LoadingSpinner,
  Modal,
  PageHeader,
} from "@/components/ui";
import { emitDataChanged } from "@/lib/events";
import { formatDate, formatKES, formatNumber, formatPercent } from "@/lib/format";
import { PRODUCT_CATEGORIES, type Product, type StockReceipt } from "@/lib/types";

interface SaleHistoryRow {
  id: number;
  invoiceId: number;
  invoiceNumber: string;
  invoiceDate: string;
  customerName: string;
  saleType: string;
  isVoid: number;
  quantity: number;
  unitPrice: number;
  unitCostSnapshot: number;
  netBeforeVat: number;
  cogs: number;
  grossProfit: number;
  marginPercent: number;
}

export default function ProductDetailPage() {
  const params = useParams<{ id: string }>();
  const { user, dataVersion, toast } = useAuth();
  const [product, setProduct] = useState<Product | null>(null);
  const [receipts, setReceipts] = useState<StockReceipt[]>([]);
  const [salesHistory, setSalesHistory] = useState<SaleHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    category: "",
    size: "",
    color: "",
    style: "",
    defaultSellingPrice: "",
    reorderLevel: "",
    notes: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/products/${params.id}`, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as {
          product: Product;
          receipts: StockReceipt[];
          salesHistory: SaleHistoryRow[];
        };
        setProduct(data.product);
        setReceipts(data.receipts);
        setSalesHistory(data.salesHistory);
        setForm({
          name: data.product.name,
          category: data.product.category,
          size: data.product.size,
          color: data.product.color,
          style: data.product.style,
          defaultSellingPrice: String(data.product.defaultSellingPrice),
          reorderLevel: String(data.product.reorderLevel),
          notes: data.product.notes,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/products/${params.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        defaultSellingPrice: Number(form.defaultSellingPrice || 0),
        reorderLevel: Number(form.reorderLevel || 0),
      }),
    });
    if (res.ok) {
      toast("Product updated");
      setEditOpen(false);
      emitDataChanged();
    } else {
      const err = (await res.json()) as { error?: string };
      toast(err.error || "Update failed", "error");
    }
  };

  if (loading && !product) return <LoadingSpinner />;
  if (!product) {
    return (
      <div className="py-12 text-center">
        <p className="text-slate-600">Product not found.</p>
        <Link href="/inventory" className="text-sm font-semibold text-[#1b5e8a] hover:underline mt-2 inline-block">
          ← Back to Inventory
        </Link>
      </div>
    );
  }

  const canManage = user?.role === "admin" || user?.role === "manager";
  const totalProfitGenerated = salesHistory
    .filter((s) => s.isVoid === 0)
    .reduce((sum, s) => sum + s.grossProfit, 0);

  return (
    <div>
      <Link
        href="/inventory"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 mb-3"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Stock / Inventory
      </Link>

      <PageHeader
        title={product.name}
        subtitle={`SKU: ${product.sku} • ${product.category}${product.variant ? ` • ${product.variant}` : ""}`}
        actions={
          canManage ? (
            <>
              <Button variant="outline" onClick={() => setEditOpen(true)}>
                <Edit3 className="h-4 w-4" /> Edit Details
              </Button>
              <Link
                href={`/receive-stock?productId=${product.id}`}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0f2942] px-4 py-2 text-sm font-semibold text-white hover:bg-[#163a5c]"
              >
                <PackagePlus className="h-4 w-4" /> Receive More Stock
              </Link>
            </>
          ) : null
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <KpiCard
          label="Available Quantity"
          value={`${formatNumber(product.qtyAvailable)} ${product.unitLabel}`}
          hint={`Received ${formatNumber(product.qtyReceived)} • Sold ${formatNumber(product.qtySold)}`}
          icon={Boxes}
          tone={product.qtyAvailable <= product.reorderLevel ? "amber" : "emerald"}
        />
        <KpiCard
          label="Weighted Avg Cost (WAC)"
          value={formatKES(product.avgCost, true)}
          hint="Recalculated on each receipt"
          icon={TrendingUp}
          tone="navy"
        />
        <KpiCard
          label="Current Stock Value"
          value={formatKES(product.stockValue)}
          hint={`Guide sell price: ${product.defaultSellingPrice > 0 ? formatKES(product.defaultSellingPrice) : "—"}`}
          icon={Boxes}
          tone="blue"
        />
        <KpiCard
          label="Historical Gross Profit"
          value={formatKES(totalProfitGenerated)}
          hint="Locked from historical cost snapshots"
          icon={TrendingUp}
          tone="emerald"
        />
      </div>

      <div className="grid grid-cols-1 gap-6">
        {/* Stock Receipt History */}
        <Card>
          <CardHeader
            title="Stock Receipt History"
            subtitle="Every import batch & Weighted Average Cost recalculation (never overwritten)"
          />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 px-4 text-left">GRN # / Date</th>
                  <th className="py-2.5 px-3 text-left">Shipment / Supplier</th>
                  <th className="py-2.5 px-3 text-right">Qty Added</th>
                  <th className="py-2.5 px-3 text-right">Unit Cost (KES)</th>
                  <th className="py-2.5 px-3 text-right">Total Cost</th>
                  <th className="py-2.5 px-4 text-right">WAC Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {receipts.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4">
                      <div className="font-mono text-xs font-semibold text-[#0f2942]">{r.receiptNumber}</div>
                      <div className="text-[11px] text-slate-400">{formatDate(r.dateReceived)}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="text-xs font-medium text-slate-800">{r.shipmentRef || "Direct Receipt"}</div>
                      <div className="text-[11px] text-slate-400">{r.supplier || "—"}</div>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-semibold text-emerald-700">
                      +{formatNumber(r.quantity)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">
                      {formatKES(r.unitCost, true)}
                      {r.purchaseCurrency !== "KES" && (
                        <div className="text-[10px] text-slate-400">
                          ({r.purchaseCurrency} {r.originalUnitCost} × {r.exchangeRate})
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-medium">{formatKES(r.totalCost)}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-xs">
                      <span className="text-slate-400">{formatKES(r.previousAvgCost, true)}</span>
                      <span className="mx-1 text-slate-300">→</span>
                      <span className="font-semibold text-[#0f2942]">{formatKES(r.newAvgCost, true)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Sales History */}
        <Card>
          <CardHeader
            title="Product Sales History"
            subtitle="Each invoice retains the exact unit cost snapshot used at the time of sale"
          />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 px-4 text-left">Invoice / Date</th>
                  <th className="py-2.5 px-3 text-left">Customer</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3 text-right">Unit Price</th>
                  <th className="py-2.5 px-3 text-right">Cost Basis</th>
                  <th className="py-2.5 px-3 text-right">Revenue (Excl. VAT)</th>
                  <th className="py-2.5 px-4 text-right">Gross Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {salesHistory.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                      No sales recorded for this product yet.
                    </td>
                  </tr>
                ) : (
                  salesHistory.map((s) => (
                    <tr key={s.id} className={`hover:bg-slate-50/60 ${s.isVoid ? "opacity-50 line-through" : ""}`}>
                      <td className="py-3 px-4">
                        <Link href={`/sales/${s.invoiceId}`} className="font-semibold text-[#0f2942] hover:underline">
                          {s.invoiceNumber}
                        </Link>
                        <div className="text-[11px] text-slate-400">{formatDate(s.invoiceDate)}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-xs font-medium text-slate-800">{s.customerName}</div>
                        <Badge tone={s.saleType === "cash" ? "emerald" : "blue"}>{s.saleType}</Badge>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">{formatNumber(s.quantity)}</td>
                      <td className="py-3 px-3 text-right tabular-nums">{formatKES(s.unitPrice)}</td>
                      <td className="py-3 px-3 text-right tabular-nums text-slate-500">
                        {formatKES(s.unitCostSnapshot, true)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">{formatKES(s.netBeforeVat)}</td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        <div className="font-semibold text-emerald-700">{formatKES(s.grossProfit)}</div>
                        <div className="text-[10px] text-slate-400">{formatPercent(s.marginPercent)}</div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Product Details">
        <form onSubmit={handleUpdate} className="space-y-4">
          <div>
            <FieldLabel required>Product Name</FieldLabel>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputClass}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel required>Category</FieldLabel>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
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
              <FieldLabel>Size</FieldLabel>
              <input value={form.size} onChange={(e) => setForm({ ...form, size: e.target.value })} className={inputClass} />
            </div>
            <div>
              <FieldLabel>Colour</FieldLabel>
              <input value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} className={inputClass} />
            </div>
            <div>
              <FieldLabel>Style / Fit</FieldLabel>
              <input value={form.style} onChange={(e) => setForm({ ...form, style: e.target.value })} className={inputClass} />
            </div>
            <div>
              <FieldLabel>Guide Selling Price (KES)</FieldLabel>
              <input
                type="number"
                step="0.01"
                value={form.defaultSellingPrice}
                onChange={(e) => setForm({ ...form, defaultSellingPrice: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel>Low Stock Alert Level</FieldLabel>
              <input
                type="number"
                value={form.reorderLevel}
                onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
          <div>
            <FieldLabel>Notes</FieldLabel>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Changes</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
