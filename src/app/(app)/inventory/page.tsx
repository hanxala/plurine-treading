"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Boxes, Eye, PackagePlus, Search, TrendingUp } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import {
  Badge,
  Card,
  EmptyState,
  inputClass,
  KpiCard,
  LoadingSpinner,
  PageHeader,
} from "@/components/ui";
import { formatKES, formatNumber } from "@/lib/format";
import { PRODUCT_CATEGORIES, type Product } from "@/lib/types";

export default function InventoryPage() {
  const { dataVersion, user } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [stockFilter, setStockFilter] = useState("all");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("search", search.trim());
      if (category !== "all") qs.set("category", category);
      if (stockFilter !== "all") qs.set("stockFilter", stockFilter);
      const res = await fetch(`/api/products?${qs.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { products: Product[] };
        setProducts(data.products);
      }
    } finally {
      setLoading(false);
    }
  }, [search, category, stockFilter]);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  const totalUnits = products.reduce((s, p) => s + Math.max(0, p.qtyAvailable), 0);
  const totalReceived = products.reduce((s, p) => s + p.qtyReceived, 0);
  const totalSold = products.reduce((s, p) => s + p.qtySold, 0);
  const totalValue = products.reduce((s, p) => s + p.stockValue, 0);
  const lowCount = products.filter((p) => p.qtyAvailable <= p.reorderLevel).length;
  const canReceive = user?.role === "admin" || user?.role === "manager";

  return (
    <div>
      <PageHeader
        title="Stock & Inventory"
        subtitle="Track available quantities, Weighted Average Cost (WAC) per unit, and total stock valuation."
        actions={
          canReceive ? (
            <Link
              href="/receive-stock"
              className="inline-flex items-center gap-2 rounded-lg bg-[#0f2942] px-4 py-2 text-sm font-semibold text-white hover:bg-[#163a5c] transition-colors shadow-sm"
            >
              <PackagePlus className="h-4 w-4" />
              Receive Stock / Add Product
            </Link>
          ) : null
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <KpiCard
          label="Total Stock Value"
          value={formatKES(totalValue)}
          hint="Valued at Weighted Average Cost"
          icon={TrendingUp}
          tone="navy"
        />
        <KpiCard
          label="Available Units"
          value={`${formatNumber(totalUnits)} pcs`}
          hint={`${products.length} product SKUs shown`}
          icon={Boxes}
          tone="blue"
        />
        <KpiCard
          label="Received vs Sold"
          value={`${formatNumber(totalSold)} / ${formatNumber(totalReceived)}`}
          hint={
            totalReceived > 0
              ? `${((totalSold / totalReceived) * 100).toFixed(1)}% sell-through`
              : "No receipts yet"
          }
          icon={PackagePlus}
          tone="emerald"
        />
        <KpiCard
          label="Low / Out of Stock"
          value={`${lowCount} SKU${lowCount === 1 ? "" : "s"}`}
          hint="At or below reorder threshold"
          icon={AlertCircle}
          tone={lowCount > 0 ? "amber" : "slate"}
        />
      </div>

      <Card>
        {/* Filter bar */}
        <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-slate-100">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, SKU, category, size, or colour..."
              className={`${inputClass} pl-9`}
            />
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={`${inputClass} sm:w-52`}
          >
            <option value="all">All Categories</option>
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value)}
            className={`${inputClass} sm:w-44`}
          >
            <option value="all">All Stock Status</option>
            <option value="in">In Stock</option>
            <option value="low">Low Stock</option>
            <option value="out">Out of Stock</option>
          </select>
        </div>

        {loading ? (
          <LoadingSpinner />
        ) : products.length === 0 ? (
          <EmptyState
            icon={Boxes}
            title="No matching products"
            description="Adjust your search filters or add new stock from your latest shipment."
            action={
              canReceive ? (
                <Link
                  href="/receive-stock"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-3.5 py-2 text-xs font-semibold text-white"
                >
                  <PackagePlus className="h-4 w-4" /> Add New Product
                </Link>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-3 px-4 text-left">SKU / Product</th>
                  <th className="py-3 px-3 text-left">Category &amp; Variant</th>
                  <th className="py-3 px-3 text-right">Received</th>
                  <th className="py-3 px-3 text-right">Sold</th>
                  <th className="py-3 px-3 text-right">Available</th>
                  <th className="py-3 px-3 text-right">WAC Cost / Unit</th>
                  <th className="py-3 px-3 text-right">Stock Value</th>
                  <th className="py-3 px-3 text-right">Guide Price</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => {
                  const isOut = p.qtyAvailable <= 0;
                  const isLow = !isOut && p.qtyAvailable <= p.reorderLevel;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <Link
                          href={`/inventory/${p.id}`}
                          className="font-semibold text-[#0f2942] hover:underline"
                        >
                          {p.name}
                        </Link>
                        <div className="font-mono text-[11px] text-slate-500">{p.sku}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-xs font-medium text-slate-700">{p.category}</div>
                        <div className="text-[11px] text-slate-400">
                          {p.variant || "Standard"}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-slate-600">
                        {formatNumber(p.qtyReceived)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-slate-600">
                        {formatNumber(p.qtySold)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        <Badge tone={isOut ? "rose" : isLow ? "amber" : "emerald"}>
                          {formatNumber(p.qtyAvailable)} {p.unitLabel}
                        </Badge>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums font-medium text-slate-800">
                        {formatKES(p.avgCost, true)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums font-bold text-slate-900">
                        {formatKES(p.stockValue)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-slate-500">
                        {p.defaultSellingPrice > 0 ? formatKES(p.defaultSellingPrice) : "—"}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            href={`/inventory/${p.id}`}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            History
                          </Link>
                          {canReceive && (
                            <Link
                              href={`/receive-stock?productId=${p.id}`}
                              className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2.5 py-1 text-xs font-semibold text-[#1b5e8a] hover:bg-sky-100"
                            >
                              <PackagePlus className="h-3.5 w-3.5" />
                              Restock
                            </Link>
                          )}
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
  );
}
