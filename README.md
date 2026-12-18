# Plurine Trading — Stock, Sales, Invoice Profit & Customer Credit Management

A comprehensive Next.js 16 (App Router, TypeScript, Tailwind CSS v4) web application built for **Plurine Trading** (Nairobi, Kenya) to manage imported men's garments wholesale operations.

## Key Features

- **Executive Dashboard (`/`)** — Separates Sales (excl. VAT), Gross Profit, Payments Received, Outstanding Customer Debt, Overdue Invoices, and Inventory Valuation (WAC), with monthly cashflow, receivables aging, and category valuation charts.
- **Stock & Inventory (`/inventory`, `/inventory/[id]`)** — Searchable SKU catalog by name, SKU, category, size, or colour. Displays quantity received, sold, available, Weighted Average Cost (WAC), stock valuation, receipt history, and sales history.
- **Receive Stock (`/receive-stock`)** — Add new SKUs or restock existing products with live WAC recalculation preview, shipment/container references, optional FX conversion (KES/INR/USD), and immutable receipt history.
- **New Sale / Create Invoice (`/sales/new`)** — Multi-product invoicing with **Cash** and **Credit** sales, **VAT Exclusive / Inclusive / No VAT** handling (configurable rate), line & invoice discounts, live profit preview (excluding VAT), and role-gated stock override with mandatory audit reason.
- **Sales History & Printable Invoice (`/sales`, `/sales/[id]`)** — Permanent searchable record of all invoices with print/PDF customer invoice layout (hiding internal COGS & profit when printed), locked historical profit breakdown, payment allocations, and traceable voiding.
- **Receive Customer Payment (`/payments`)** — Separate menu to record customer payments **once**, allocate across one or more open invoices (with FIFO auto-allocate), leave unallocated customer credit, prevent duplicate transaction references, and reverse payments with an audit trail.
- **Outstanding Invoices (`/outstanding`)** — Automatically lists all unpaid and partially paid invoices with days outstanding, aging buckets, overdue badges, and customer total balance. Fully paid invoices disappear here while staying in Sales History.
- **Customers (`/customers`, `/customers/[id]`)** — Wholesale customer directory (Nairobi CBD, Nakuru, Mombasa, Kisumu, Eldoret, etc.) with credit terms, credit limits, and printable account statements.
- **Reports & Exports (`/reports`)** — Sales, Profit (by invoice, product, or customer), Stock Valuation, Customer Balances, Outstanding Invoices, and Payments Received reports with date filters and **Excel (.xlsx)**, **CSV**, and **Print/PDF** export.
- **Settings, Roles & Audit Log (`/settings`)** — Company details, configurable VAT rate & invoice/payment prefixes, stock override policy, staff account management (`admin`, `manager`, `sales`), traceable audit log, and one-click **JSON / SQLite (.db)** backups.

## Getting Started

Requires **Node.js 22+** (uses built-in `node:sqlite` — zero native compilation required).

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). On first launch, the app creates `data/plurine.db` and automatically seeds realistic sample data (India import shipments, WAC restock batches, Nairobi/Nakuru/Mombasa wholesale accounts, cash/credit/overdue invoices, and multi-invoice payment allocations).

### Demo Staff Accounts

| Role | Username | Password | Permissions |
| --- | --- | --- | --- |
| Owner / Admin | `owner` | `admin123` | Full access including settings, users, backups, voids & overrides |
| Manager | `manager` | `manager123` | Stock receipts, stock overrides, voids, reversals & audit trail |
| Sales Clerk | `sales` | `sales123` | Create invoices, manage customers & record/allocate payments |

### Production Build

```bash
npm run build
# For local HTTP testing so session cookies work without HTTPS:
PLURINE_ALLOW_HTTP=1 npm start
```

### Verification

Run the automated calculation & acceptance-criteria suite (uses an isolated temporary SQLite database):

```bash
npx tsx scripts/verify-acceptance.ts
```
