"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Plus, Search, Users, Wallet } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FieldLabel,
  inputClass,
  KpiCard,
  LoadingSpinner,
  Modal,
  PageHeader,
} from "@/components/ui";
import { emitDataChanged } from "@/lib/events";
import { formatKES } from "@/lib/format";
import { MARKET_REGIONS, type Customer } from "@/lib/types";

export default function CustomersPage() {
  const { dataVersion, toast } = useAuth();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [marketFilter, setMarketFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState({
    name: "",
    contactPerson: "",
    phone: "",
    email: "",
    market: "Nairobi CBD",
    address: "",
    taxPin: "",
    defaultPaymentTermsDays: "90",
    creditLimit: "0",
    notes: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
      const res = await fetch(`/api/customers${qs}`, { cache: "no-store" });
      if (res.ok) {
        const d = (await res.json()) as { customers: Customer[] };
        setCustomers(d.customers);
      }
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  const filtered =
    marketFilter === "all"
      ? customers
      : customers.filter((c) => c.market === marketFilter);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: "",
      contactPerson: "",
      phone: "",
      email: "",
      market: "Nairobi CBD",
      address: "",
      taxPin: "",
      defaultPaymentTermsDays: "90",
      creditLimit: "0",
      notes: "",
    });
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setForm({
      name: c.name,
      contactPerson: c.contactPerson,
      phone: c.phone,
      email: c.email,
      market: c.market,
      address: c.address,
      taxPin: c.taxPin,
      defaultPaymentTermsDays: String(c.defaultPaymentTermsDays),
      creditLimit: String(c.creditLimit),
      notes: c.notes,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = editing ? `/api/customers/${editing.id}` : "/api/customers";
    const method = editing ? "PATCH" : "POST";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        defaultPaymentTermsDays: Number(form.defaultPaymentTermsDays || 90),
        creditLimit: Number(form.creditLimit || 0),
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      toast(data.error || "Could not save customer", "error");
      return;
    }
    toast(editing ? "Customer updated" : "Customer added");
    setModalOpen(false);
    emitDataChanged();
  };

  const totalDebt = filtered.reduce((s, c) => s + c.outstandingBalance, 0);
  const totalOverdue = filtered.reduce((s, c) => s + c.overdueBalance, 0);
  const totalUnalloc = filtered.reduce((s, c) => s + c.unallocatedCredit, 0);

  return (
    <div>
      <PageHeader
        title="Customers"
        subtitle="Wholesale buyers across Nairobi CBD, Nakuru, Mombasa, and regional markets with live credit balances."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Add Customer
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <KpiCard label="Wholesale Accounts" value={String(filtered.length)} hint="Active retail partners" icon={Users} tone="navy" />
        <KpiCard label="Total Outstanding" value={formatKES(totalDebt)} hint="Across all accounts" icon={Wallet} tone="amber" />
        <KpiCard label="Overdue Debt" value={formatKES(totalOverdue)} hint="Past agreed credit terms" icon={AlertTriangle} tone={totalOverdue > 0 ? "rose" : "emerald"} />
        <KpiCard label="Unallocated Credits" value={formatKES(totalUnalloc)} hint="Advance payments held" icon={Wallet} tone="blue" />
      </div>

      <Card>
        <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-slate-100">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer, contact person, phone, or market..."
              className={`${inputClass} pl-9`}
            />
          </div>
          <select
            value={marketFilter}
            onChange={(e) => setMarketFilter(e.target.value)}
            className={`${inputClass} sm:w-48`}
          >
            <option value="all">All Markets</option>
            {MARKET_REGIONS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <LoadingSpinner />
        ) : filtered.length === 0 ? (
          <EmptyState icon={Users} title="No customers found" description="Add your first wholesale buyer account." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-3 px-4 text-left">Customer / Contact</th>
                  <th className="py-3 px-3 text-left">Market &amp; Terms</th>
                  <th className="py-3 px-3 text-right">Invoiced</th>
                  <th className="py-3 px-3 text-right">Paid</th>
                  <th className="py-3 px-3 text-right">Outstanding</th>
                  <th className="py-3 px-3 text-right">Overdue</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => {
                  const overLimit = c.creditLimit > 0 && c.outstandingBalance > c.creditLimit;
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <Link
                          href={`/customers/${c.id}`}
                          className="font-semibold text-[#0f2942] hover:underline"
                        >
                          {c.name}
                        </Link>
                        <div className="text-xs text-slate-500">
                          {c.contactPerson || "—"} {c.phone ? `• ${c.phone}` : ""}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <Badge tone="navy">{c.market}</Badge>
                        <div className="text-[11px] text-slate-400 mt-1">Net {c.defaultPaymentTermsDays} days</div>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-slate-700">
                        <div>{formatKES(c.totalInvoiced)}</div>
                        <div className="text-[10px] text-slate-400">{c.invoiceCount} inv.</div>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-emerald-700">
                        <div>{formatKES(c.totalPaid)}</div>
                        {c.unallocatedCredit > 0.01 && (
                          <div className="text-[10px] text-violet-700 font-semibold">
                            +{formatKES(c.unallocatedCredit)} credit
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums font-bold text-slate-900">
                        {formatKES(c.outstandingBalance)}
                        {overLimit && <div className="text-[10px] text-rose-600">Over limit</div>}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {c.overdueBalance > 0.01 ? (
                          <Badge tone="rose">{formatKES(c.overdueBalance)}</Badge>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            href={`/customers/${c.id}`}
                            className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            Statement
                          </Link>
                          <button
                            onClick={() => openEdit(c)}
                            className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            Edit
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : "Add Wholesale Customer"}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <FieldLabel required>Business / Shop Name</FieldLabel>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputClass}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel>Contact Person</FieldLabel>
              <input value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} className={inputClass} />
            </div>
            <div>
              <FieldLabel>Phone</FieldLabel>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputClass} />
            </div>
            <div>
              <FieldLabel>Email</FieldLabel>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
            </div>
            <div>
              <FieldLabel>Market / City</FieldLabel>
              <select value={form.market} onChange={(e) => setForm({ ...form, market: e.target.value })} className={inputClass}>
                {MARKET_REGIONS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel>Default Payment Terms (Days)</FieldLabel>
              <input type="number" min="0" value={form.defaultPaymentTermsDays} onChange={(e) => setForm({ ...form, defaultPaymentTermsDays: e.target.value })} className={inputClass} />
            </div>
            <div>
              <FieldLabel>Credit Limit (KES, 0 = none)</FieldLabel>
              <input type="number" min="0" value={form.creditLimit} onChange={(e) => setForm({ ...form, creditLimit: e.target.value })} className={inputClass} />
            </div>
            <div>
              <FieldLabel>Address</FieldLabel>
              <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputClass} />
            </div>
            <div>
              <FieldLabel>Tax / KRA PIN</FieldLabel>
              <input value={form.taxPin} onChange={(e) => setForm({ ...form, taxPin: e.target.value })} className={inputClass} />
            </div>
          </div>
          <div>
            <FieldLabel>Notes</FieldLabel>
            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">{editing ? "Save Changes" : "Create Customer"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
