"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  FilePlus2,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PackagePlus,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useAuth } from "./AuthProvider";
import { cn, LoadingSpinner } from "./ui";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, section: "Overview" },
  { href: "/inventory", label: "Stock / Inventory", icon: Boxes, section: "Inventory" },
  { href: "/receive-stock", label: "Receive Stock", icon: PackagePlus, section: "Inventory", roles: ["admin", "manager"] },
  { href: "/sales/new", label: "New Sale / Invoice", icon: FilePlus2, section: "Sales & Billing" },
  { href: "/sales", label: "Sales History", icon: History, section: "Sales & Billing" },
  { href: "/payments", label: "Receive Payment", icon: Wallet, section: "Receivables" },
  { href: "/outstanding", label: "Outstanding Invoices", icon: AlertTriangle, section: "Receivables" },
  { href: "/customers", label: "Customers", icon: Users, section: "Receivables" },
  { href: "/reports", label: "Reports", icon: BarChart3, section: "Analytics" },
  { href: "/settings", label: "Settings & Audit", icon: Settings, section: "System", roles: ["admin", "manager"] },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, settings, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f6f9]">
        <LoadingSpinner label="Loading Plurine Trading workspace..." />
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(user.role));

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    if (href === "/sales") {
      return pathname === "/sales" || (pathname.startsWith("/sales/") && !pathname.startsWith("/sales/new"));
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const roleLabels = {
    admin: "Owner / Admin",
    manager: "Manager",
    sales: "Sales Clerk",
  };

  const sections = Array.from(new Set(visibleNav.map((n) => n.section)));

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0f2942] text-white">
      {/* Brand header */}
      <div className="flex items-center justify-between px-5 py-5 border-b border-white/10">
        <Link href="/" className="flex items-center gap-3" onClick={() => setMobileOpen(false)}>
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 to-[#1b5e8a] text-white font-extrabold text-sm shadow-inner">
            PT
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight truncate">
              {settings?.companyName || "Plurine Trading"}
            </div>
            <div className="text-[11px] text-sky-200/75 truncate">Nairobi Wholesale ERP</div>
          </div>
        </Link>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-lg p-1 text-slate-300 hover:bg-white/10 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {sections.map((section) => (
          <div key={section}>
            <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-sky-200/50">
              {section}
            </div>
            <div className="space-y-0.5">
              {visibleNav
                .filter((i) => i.section === section)
                .map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors",
                        active
                          ? "bg-[#1b5e8a] text-white shadow-sm"
                          : "text-slate-200/85 hover:bg-white/8 hover:text-white"
                      )}
                    >
                      <Icon className={cn("h-4 w-4 shrink-0", active ? "text-white" : "text-sky-200/70")} />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
            </div>
          </div>
        ))}
      </nav>

      {/* User Footer */}
      <div className="border-t border-white/10 p-3">
        <div className="rounded-xl bg-white/6 p-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-500/20 text-sky-200 text-xs font-bold shrink-0">
              {user.fullName
                .split(" ")
                .map((p) => p[0])
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-white">{user.fullName}</div>
              <div className="flex items-center gap-1 text-[10px] text-sky-200/75">
                <ShieldCheck className="h-3 w-3" />
                {roleLabels[user.role]}
              </div>
            </div>
            <button
              onClick={logout}
              title="Sign out"
              className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f4f6f9]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col z-30">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
          <div className="relative flex w-64 max-w-full flex-1 flex-col z-50">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64 print-reset">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/95 px-4 sm:px-6 backdrop-blur-sm">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500">
              <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              <span className="font-medium text-slate-700">{settings?.city || "Nairobi, Kenya"}</span>
              <span className="text-slate-300">|</span>
              <span>Currency: {settings?.currency || "KES"}</span>
              <span className="text-slate-300">|</span>
              <span>Default VAT: {settings?.vatRate ?? 16}%</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/payments"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Wallet className="h-3.5 w-3.5 text-emerald-600" />
              Record Payment
            </Link>
            <Link
              href="/sales/new"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#163a5c] transition-colors shadow-xs"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              New Invoice
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto print-reset">
          {children}
        </main>
      </div>
    </div>
  );
}
