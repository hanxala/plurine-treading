"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Database, Download, History, Plus, Save, Settings as SettingsIcon, Shield, Users } from "lucide-react";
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
import { formatDateTime } from "@/lib/format";
import type { AuditLogEntry, Settings, UserRole } from "@/lib/types";

interface UserRow {
  id: number;
  username: string;
  fullName: string;
  email: string;
  role: UserRole;
  isActive: number;
  createdAt: string;
}

export default function SettingsPage() {
  const { user, refreshAuth, dataVersion, toast } = useAuth();
  const [tab, setTab] = useState<"business" | "users" | "audit" | "backup">("business");
  const [settings, setSettings] = useState<Settings | null>(null);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Add user modal
  const [userModal, setUserModal] = useState(false);
  const [newUser, setNewUser] = useState({
    username: "",
    fullName: "",
    email: "",
    password: "",
    role: "sales" as UserRole,
  });

  const isAdmin = user?.role === "admin";

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sRes = await fetch("/api/settings", { cache: "no-store" });
      if (sRes.ok) {
        const d = (await sRes.json()) as { settings: Settings };
        setSettings(d.settings);
      }
      if (user?.role === "admin" || user?.role === "manager") {
        const lRes = await fetch("/api/audit-logs?limit=150", { cache: "no-store" });
        if (lRes.ok) {
          const d = (await lRes.json()) as { logs: AuditLogEntry[] };
          setLogs(d.logs);
        }
      }
      if (user?.role === "admin") {
        const uRes = await fetch("/api/users", { cache: "no-store" });
        if (uRes.ok) {
          const d = (await uRes.json()) as { users: UserRow[] };
          setUsers(d.users);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  if (user && user.role === "sales") {
    return (
      <Card>
        <div className="p-8 text-center">
          <h2 className="text-base font-bold text-slate-900">Restricted Area</h2>
          <p className="mt-1 text-sm text-slate-500">
            Settings and Audit Logs are accessible only to Owners and Managers.
          </p>
        </div>
      </Card>
    );
  }

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast(data.error || "Failed to save settings", "error");
        return;
      }
      toast("Application settings updated");
      await refreshAuth();
      load();
    } finally {
      setSaving(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newUser),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      toast(data.error || "Failed to create user", "error");
      return;
    }
    toast(`User "${newUser.username}" created`);
    setUserModal(false);
    setNewUser({ username: "", fullName: "", email: "", password: "", role: "sales" });
    load();
  };

  const toggleUserActive = async (u: UserRow) => {
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: u.id, isActive: u.isActive ? 0 : 1 }),
    });
    if (res.ok) {
      toast(`User ${u.username} ${u.isActive ? "deactivated" : "reactivated"}`);
      load();
    }
  };

  return (
    <div>
      <PageHeader
        title="Settings, Roles & Audit Log"
        subtitle="Configure VAT rate, invoice numbering, stock override policy, staff access, and database backups."
      />

      <div className="flex flex-wrap gap-1.5 mb-6">
        <button
          onClick={() => setTab("business")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer ${
            tab === "business" ? "bg-[#0f2942] text-white" : "bg-white border border-slate-200 text-slate-600"
          }`}
        >
          <SettingsIcon className="h-3.5 w-3.5" /> Business &amp; Tax Config
        </button>
        {isAdmin && (
          <button
            onClick={() => setTab("users")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer ${
              tab === "users" ? "bg-[#0f2942] text-white" : "bg-white border border-slate-200 text-slate-600"
            }`}
          >
            <Users className="h-3.5 w-3.5" /> Users &amp; Roles
          </button>
        )}
        <button
          onClick={() => setTab("audit")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer ${
            tab === "audit" ? "bg-[#0f2942] text-white" : "bg-white border border-slate-200 text-slate-600"
          }`}
        >
          <History className="h-3.5 w-3.5" /> Audit Trail ({logs.length})
        </button>
        {isAdmin && (
          <button
            onClick={() => setTab("backup")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer ${
              tab === "backup" ? "bg-[#0f2942] text-white" : "bg-white border border-slate-200 text-slate-600"
            }`}
          >
            <Database className="h-3.5 w-3.5" /> Data Backups
          </button>
        )}
      </div>

      {loading || !settings ? (
        <LoadingSpinner />
      ) : (
        <>
          {tab === "business" && (
            <Card>
              <CardHeader
                title="Company, VAT & Policy Settings"
                subtitle={isAdmin ? "All changes are logged in the audit trail" : "Read-only for Manager role — Admin required to edit"}
              />
              <form onSubmit={handleSaveSettings} className="p-6 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <FieldLabel>Company Name</FieldLabel>
                    <input
                      value={settings.companyName}
                      disabled={!isAdmin}
                      onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <FieldLabel>Tagline / Subtitle</FieldLabel>
                    <input
                      value={settings.tagline}
                      disabled={!isAdmin}
                      onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <FieldLabel>Address</FieldLabel>
                    <input
                      value={settings.address}
                      disabled={!isAdmin}
                      onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <FieldLabel>City / Country</FieldLabel>
                    <input
                      value={settings.city}
                      disabled={!isAdmin}
                      onChange={(e) => setSettings({ ...settings, city: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <FieldLabel>KRA PIN</FieldLabel>
                    <input
                      value={settings.kraPin}
                      disabled={!isAdmin}
                      onChange={(e) => setSettings({ ...settings, kraPin: e.target.value })}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <FieldLabel>Phone</FieldLabel>
                    <input
                      value={settings.phone}
                      disabled={!isAdmin}
                      onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <FieldLabel>Email</FieldLabel>
                    <input
                      value={settings.email}
                      disabled={!isAdmin}
                      onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <FieldLabel>Default VAT Rate (%)</FieldLabel>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="50"
                      value={settings.vatRate}
                      disabled={!isAdmin}
                      onChange={(e) => setSettings({ ...settings, vatRate: Number(e.target.value) })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <FieldLabel>Default VAT Mode</FieldLabel>
                    <select
                      value={settings.defaultVatMode}
                      disabled={!isAdmin}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          defaultVatMode: e.target.value as Settings["defaultVatMode"],
                        })
                      }
                      className={inputClass}
                    >
                      <option value="exclusive">VAT Exclusive</option>
                      <option value="inclusive">VAT Inclusive</option>
                      <option value="none">No VAT</option>
                    </select>
                  </div>
                  <div>
                    <FieldLabel>Invoice Prefix</FieldLabel>
                    <input
                      value={settings.invoicePrefix}
                      disabled={!isAdmin}
                      onChange={(e) => setSettings({ ...settings, invoicePrefix: e.target.value.toUpperCase() })}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <FieldLabel>Payment Receipt Prefix</FieldLabel>
                    <input
                      value={settings.paymentPrefix}
                      disabled={!isAdmin}
                      onChange={(e) => setSettings({ ...settings, paymentPrefix: e.target.value.toUpperCase() })}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <FieldLabel>Default Credit Terms (Days)</FieldLabel>
                    <input
                      type="number"
                      min="0"
                      value={settings.defaultPaymentTermsDays}
                      disabled={!isAdmin}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          defaultPaymentTermsDays: Number(e.target.value),
                        })
                      }
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <FieldLabel>Invoice Bank / M-Pesa Payment Instructions</FieldLabel>
                  <textarea
                    rows={2}
                    value={settings.bankDetails}
                    disabled={!isAdmin}
                    onChange={(e) => setSettings({ ...settings, bankDetails: e.target.value })}
                    className={inputClass}
                  />
                </div>

                <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.allowNegativeStockOverride}
                    disabled={!isAdmin}
                    onChange={(e) =>
                      setSettings({ ...settings, allowNegativeStockOverride: e.target.checked })
                    }
                    className="h-4 w-4 mt-0.5 rounded"
                  />
                  <div className="text-xs">
                    <div className="font-semibold text-slate-900">
                      Allow Authorized Negative Stock Overrides
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      When enabled, only Admin and Manager accounts can override an out-of-stock
                      warning during invoicing, and a written audit reason is always required.
                    </div>
                  </div>
                </label>

                {isAdmin && (
                  <div className="flex justify-end">
                    <Button type="submit" disabled={saving}>
                      <Save className="h-4 w-4" />
                      {saving ? "Saving..." : "Save Settings"}
                    </Button>
                  </div>
                )}
              </form>
            </Card>
          )}

          {tab === "users" && isAdmin && (
            <Card>
              <CardHeader
                title="Staff Accounts & Role Permissions"
                subtitle="Control who can receive stock, authorize overrides, reverse payments, and change settings"
                action={
                  <Button size="sm" onClick={() => setUserModal(true)}>
                    <Plus className="h-3.5 w-3.5" /> Add Staff Account
                  </Button>
                }
              />
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                      <th className="py-3 px-4 text-left">Staff Name</th>
                      <th className="py-3 px-3 text-left">Username</th>
                      <th className="py-3 px-3 text-left">Role</th>
                      <th className="py-3 px-3 text-center">Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{u.fullName}</div>
                          <div className="text-xs text-slate-400">{u.email || "—"}</div>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs">{u.username}</td>
                        <td className="py-3 px-3">
                          <Badge tone={u.role === "admin" ? "navy" : u.role === "manager" ? "blue" : "slate"}>
                            <Shield className="h-3 w-3" /> {u.role}
                          </Badge>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <Badge tone={u.isActive ? "emerald" : "rose"}>
                            {u.isActive ? "Active" : "Disabled"}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {u.id !== user.id && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => toggleUserActive(u)}
                            >
                              {u.isActive ? "Disable" : "Enable"}
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {tab === "audit" && (
            <Card>
              <CardHeader
                title="Traceable Audit Log"
                subtitle="Permanent log of stock receipts, invoices, overrides, voids, payments, reversals & settings changes"
              />
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold uppercase text-slate-500">
                      <th className="py-2.5 px-4 text-left">Timestamp</th>
                      <th className="py-2.5 px-3 text-left">User</th>
                      <th className="py-2.5 px-3 text-left">Action</th>
                      <th className="py-2.5 px-4 text-left">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {logs.map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">
                          {formatDateTime(l.createdAt)}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-800 whitespace-nowrap">
                          {l.userName}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <Badge
                            tone={
                              l.action.includes("VOID") || l.action.includes("REVERSED")
                                ? "rose"
                                : l.action.includes("OVERRIDE")
                                  ? "amber"
                                  : l.action.includes("PAYMENT")
                                    ? "emerald"
                                    : "navy"
                            }
                          >
                            {l.action}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">{l.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {tab === "backup" && isAdmin && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <Card>
                <CardHeader
                  title="Download Full JSON Snapshot"
                  subtitle="Human-readable backup of all products, receipts, customers, invoices, payments & audit logs"
                />
                <div className="p-5">
                  <p className="text-xs text-slate-600 mb-4 leading-relaxed">
                    Ideal for off-site archival, spreadsheet auditing, or migrating records between
                    computers. Password hashes are excluded for security.
                  </p>
                  <a
                    href="/api/backup?format=json"
                    className="inline-flex items-center gap-2 rounded-lg bg-[#0f2942] px-4 py-2 text-sm font-semibold text-white hover:bg-[#163a5c]"
                  >
                    <Download className="h-4 w-4" /> Download JSON Backup
                  </a>
                </div>
              </Card>

              <Card>
                <CardHeader
                  title="Download SQLite Database (.db)"
                  subtitle="Complete transactional SQLite binary backup for instant full restore"
                />
                <div className="p-5">
                  <p className="text-xs text-slate-600 mb-4 leading-relaxed">
                    Performs a WAL checkpoint before streaming the live SQLite database file so all
                    recent invoices and payments are guaranteed inside the backup.
                  </p>
                  <a
                    href="/api/backup?format=sqlite"
                    className="inline-flex items-center gap-2 rounded-lg bg-[#1b5e8a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#154c70]"
                  >
                    <Database className="h-4 w-4" /> Download SQLite (.db)
                  </a>
                </div>
              </Card>
            </div>
          )}
        </>
      )}

      <Modal open={userModal} onClose={() => setUserModal(false)} title="Create Staff Account">
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel required>Username</FieldLabel>
              <input
                value={newUser.username}
                onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                className={inputClass}
                required
              />
            </div>
            <div>
              <FieldLabel required>Role</FieldLabel>
              <select
                value={newUser.role}
                onChange={(e) => setNewUser({ ...newUser, role: e.target.value as UserRole })}
                className={inputClass}
              >
                <option value="sales">Sales Clerk</option>
                <option value="manager">Manager</option>
                <option value="admin">Owner / Admin</option>
              </select>
            </div>
          </div>
          <div>
            <FieldLabel required>Full Name</FieldLabel>
            <input
              value={newUser.fullName}
              onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
              className={inputClass}
              required
            />
          </div>
          <div>
            <FieldLabel>Email</FieldLabel>
            <input
              type="email"
              value={newUser.email}
              onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <FieldLabel required>Initial Password</FieldLabel>
            <input
              type="password"
              minLength={6}
              value={newUser.password}
              onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              className={inputClass}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setUserModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Create User</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
