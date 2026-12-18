"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, BarChart3, Boxes, ShieldCheck, Wallet } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { Button, FieldLabel, inputClass } from "@/components/ui";

const DEMO_ACCOUNTS = [
  { label: "Owner / Admin", username: "owner", pass: "admin123", desc: "Full access, WAC, profit, settings & backups" },
  { label: "Manager", username: "manager", pass: "manager123", desc: "Stock receipts, overrides, reversals & reports" },
  { label: "Sales Clerk", username: "sales", pass: "sales123", desc: "Create invoices, customers & record payments" },
];

export default function LoginPage() {
  const { user, refreshAuth, toast } = useAuth();
  const router = useRouter();
  const [username, setUsername] = useState("owner");
  const [password, setPassword] = useState("admin123");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      router.replace("/");
    }
  }, [user, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Sign in failed.");
        return;
      }
      await refreshAuth();
      toast("Signed in to Plurine Trading workspace");
      router.replace("/");
    } catch {
      setError("Network error while signing in.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-white">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex flex-col justify-between bg-[#0f2942] text-white p-12 relative overflow-hidden">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-sky-500/10 blur-3xl" />
        <div className="absolute -left-24 -bottom-24 h-96 w-96 rounded-full bg-emerald-500/10 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-[#1b5e8a] font-extrabold text-base shadow-lg">
            PT
          </div>
          <div>
            <div className="text-lg font-bold tracking-tight">PLURINE TRADING</div>
            <div className="text-xs text-sky-200/80">Nairobi, Kenya • Men&apos;s Garments Wholesale</div>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <h1 className="text-3xl font-bold leading-tight tracking-tight">
            Stock, Sales, Invoice Profit &amp; Customer Credit Control.
          </h1>
          <p className="text-sm leading-relaxed text-sky-100/80">
            Built for imported wholesale shipments from India to Nairobi CBD, Nakuru, Mombasa, and
            beyond. Track weighted average costs, calculate VAT-accurate invoice profit, and manage
            3–4 month customer receivables cleanly.
          </p>

          <div className="grid grid-cols-1 gap-3 pt-2">
            {[
              { icon: Boxes, title: "Weighted Average Cost Inventory", desc: "Separate shipment receipts without losing cost history" },
              { icon: BarChart3, title: "Locked Profit Per Invoice", desc: "Sales excl. VAT minus locked COGS snapshot" },
              { icon: Wallet, title: "Multi-Invoice Payment Allocation", desc: "Record payments once, allocate across invoices & track aging" },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-start gap-3 rounded-xl bg-white/6 p-3.5 border border-white/10">
                  <div className="rounded-lg bg-sky-400/15 p-2 text-sky-300 shrink-0">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold">{item.title}</div>
                    <div className="text-xs text-sky-100/70">{item.desc}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative z-10 text-xs text-sky-200/60">
          All monetary figures tracked in Kenyan Shillings (KES) • SQLite transactional ledger
        </div>
      </div>

      {/* Right Sign-in Form */}
      <div className="flex items-center justify-center p-6 sm:p-12 bg-[#f4f6f9]">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden flex items-center gap-3 mb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0f2942] text-white font-bold">
              PT
            </div>
            <div>
              <div className="font-bold text-slate-900">PLURINE TRADING</div>
              <div className="text-xs text-slate-500">Management System</div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
            <div className="mb-6">
              <h2 className="text-xl font-bold text-slate-900">Sign in to workspace</h2>
              <p className="mt-1 text-sm text-slate-500">
                Enter your staff credentials to continue.
              </p>
            </div>

            {error && (
              <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <FieldLabel htmlFor="username" required>
                  Username
                </FieldLabel>
                <input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className={inputClass}
                  placeholder="e.g. owner"
                  autoComplete="username"
                  required
                />
              </div>
              <div>
                <FieldLabel htmlFor="password" required>
                  Password
                </FieldLabel>
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                />
              </div>
              <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                {submitting ? "Signing in..." : "Sign In"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>

            {/* Demo Role Quick Fill */}
            <div className="mt-6 pt-5 border-t border-slate-100">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-2.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[#1b5e8a]" />
                Quick-Fill Role Accounts
              </div>
              <div className="space-y-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.username}
                    type="button"
                    onClick={() => {
                      setUsername(acc.username);
                      setPassword(acc.pass);
                    }}
                    className="w-full flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-left hover:border-[#1b5e8a] hover:bg-sky-50/40 transition-colors cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-800">{acc.label}</div>
                      <div className="text-[11px] text-slate-500">{acc.desc}</div>
                    </div>
                    <span className="font-mono text-[10px] rounded bg-white border border-slate-200 px-2 py-0.5 text-slate-600 shrink-0">
                      {acc.username} / {acc.pass}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
