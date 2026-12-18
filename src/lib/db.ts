import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync as DatabaseSyncType } from "node:sqlite";
import { seedDatabase } from "./seed";

function loadDatabaseSync(): typeof DatabaseSyncType {
  // process.getBuiltinModule is built into Node.js 22.3+ and bypasses Turbopack/Webpack externals cleanly
  const getter = (process as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule;
  if (typeof getter === "function") {
    const mod = getter("node:sqlite") as { DatabaseSync: typeof DatabaseSyncType } | undefined;
    if (mod?.DatabaseSync) return mod.DatabaseSync;
  }
  throw new Error(
    "Node.js built-in module 'node:sqlite' is unavailable. Please run Plurine Trading on Node.js 22.5+."
  );
}

const DB_DIR = process.env.PLURINE_DB_PATH
  ? path.dirname(path.resolve(process.env.PLURINE_DB_PATH))
  : path.join(process.cwd(), "data");

export const DB_FILE = process.env.PLURINE_DB_PATH
  ? path.resolve(process.env.PLURINE_DB_PATH)
  : path.join(DB_DIR, "plurine.db");

declare global {
  var __plurineDb: DatabaseSyncType | undefined;
  var __plurineInitialized: boolean | undefined;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'manager', 'sales')) DEFAULT 'sales',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sequences (
  name TEXT PRIMARY KEY,
  current_value INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  variant TEXT NOT NULL DEFAULT '',
  size TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '',
  style TEXT NOT NULL DEFAULT '',
  unit_label TEXT NOT NULL DEFAULT 'pcs',
  qty_received REAL NOT NULL DEFAULT 0,
  qty_sold REAL NOT NULL DEFAULT 0,
  qty_available REAL NOT NULL DEFAULT 0,
  avg_cost REAL NOT NULL DEFAULT 0,
  default_selling_price REAL NOT NULL DEFAULT 0,
  reorder_level REAL NOT NULL DEFAULT 20,
  is_active INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS stock_receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  receipt_number TEXT NOT NULL UNIQUE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  quantity REAL NOT NULL,
  unit_cost REAL NOT NULL,
  total_cost REAL NOT NULL,
  purchase_currency TEXT NOT NULL DEFAULT 'KES',
  original_unit_cost REAL NOT NULL DEFAULT 0,
  exchange_rate REAL NOT NULL DEFAULT 1,
  previous_qty REAL NOT NULL DEFAULT 0,
  previous_avg_cost REAL NOT NULL DEFAULT 0,
  new_avg_cost REAL NOT NULL DEFAULT 0,
  date_received TEXT NOT NULL,
  supplier TEXT NOT NULL DEFAULT '',
  shipment_ref TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  contact_person TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  market TEXT NOT NULL DEFAULT 'Nairobi CBD',
  address TEXT NOT NULL DEFAULT '',
  tax_pin TEXT NOT NULL DEFAULT '',
  default_payment_terms_days INTEGER NOT NULL DEFAULT 90,
  credit_limit REAL NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_number TEXT NOT NULL UNIQUE,
  invoice_date TEXT NOT NULL,
  due_date TEXT,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL DEFAULT '',
  customer_market TEXT NOT NULL DEFAULT '',
  sale_type TEXT NOT NULL CHECK (sale_type IN ('cash', 'credit')),
  payment_terms_days INTEGER NOT NULL DEFAULT 0,
  vat_mode TEXT NOT NULL CHECK (vat_mode IN ('exclusive', 'inclusive', 'none')) DEFAULT 'exclusive',
  vat_rate REAL NOT NULL DEFAULT 16,
  invoice_discount_type TEXT NOT NULL CHECK (invoice_discount_type IN ('fixed', 'percent')) DEFAULT 'fixed',
  invoice_discount_value REAL NOT NULL DEFAULT 0,
  invoice_discount_amount REAL NOT NULL DEFAULT 0,
  subtotal_excl_vat REAL NOT NULL,
  vat_total REAL NOT NULL,
  discount_total REAL NOT NULL DEFAULT 0,
  total_amount REAL NOT NULL,
  cogs_total REAL NOT NULL,
  gross_profit REAL NOT NULL,
  margin_percent REAL NOT NULL DEFAULT 0,
  stock_override_used INTEGER NOT NULL DEFAULT 0,
  stock_override_reason TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  is_void INTEGER NOT NULL DEFAULT 0,
  void_reason TEXT NOT NULL DEFAULT '',
  voided_at TEXT,
  voided_by INTEGER REFERENCES users(id),
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS invoice_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  product_name TEXT NOT NULL,
  product_sku TEXT NOT NULL,
  product_variant TEXT NOT NULL DEFAULT '',
  quantity REAL NOT NULL,
  unit_price REAL NOT NULL,
  unit_cost_snapshot REAL NOT NULL,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('fixed', 'percent')) DEFAULT 'fixed',
  discount_value REAL NOT NULL DEFAULT 0,
  discount_amount REAL NOT NULL DEFAULT 0,
  net_before_vat REAL NOT NULL,
  vat_amount REAL NOT NULL,
  line_total REAL NOT NULL,
  cogs REAL NOT NULL,
  gross_profit REAL NOT NULL,
  margin_percent REAL NOT NULL DEFAULT 0,
  stock_overridden INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_number TEXT NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  payment_date TEXT NOT NULL,
  amount_received REAL NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'mpesa', 'bank_transfer', 'cheque', 'other')),
  reference TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL CHECK (source IN ('cash_sale', 'credit_deposit', 'customer_payment')) DEFAULT 'customer_payment',
  is_reversed INTEGER NOT NULL DEFAULT 0,
  reversal_reason TEXT NOT NULL DEFAULT '',
  reversed_at TEXT,
  reversed_by INTEGER REFERENCES users(id),
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payment_allocations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_id INTEGER NOT NULL REFERENCES payments(id),
  invoice_id INTEGER NOT NULL REFERENCES invoices(id),
  amount_allocated REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id),
  user_name TEXT NOT NULL DEFAULT 'System',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_stock_receipts_product ON stock_receipts(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_receipts_date ON stock_receipts(date_received);
CREATE INDEX IF NOT EXISTS idx_invoices_customer ON invoices(customer_id);
CREATE INDEX IF NOT EXISTS idx_invoices_date ON invoices(invoice_date);
CREATE INDEX IF NOT EXISTS idx_invoice_lines_invoice ON invoice_lines(invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_lines_product ON invoice_lines(product_id);
CREATE INDEX IF NOT EXISTS idx_payments_customer ON payments(customer_id);
CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(payment_date);
CREATE INDEX IF NOT EXISTS idx_payment_alloc_payment ON payment_allocations(payment_id);
CREATE INDEX IF NOT EXISTS idx_payment_alloc_invoice ON payment_allocations(invoice_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
`;

export function getDb(): DatabaseSyncType {
  if (!globalThis.__plurineDb) {
    fs.mkdirSync(DB_DIR, { recursive: true });
    const DatabaseSync = loadDatabaseSync();
    const db = new DatabaseSync(DB_FILE);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec("PRAGMA busy_timeout = 5000;");
    db.exec(SCHEMA_SQL);
    globalThis.__plurineDb = db;
  }
  if (!globalThis.__plurineInitialized) {
    globalThis.__plurineInitialized = true;
    const db = globalThis.__plurineDb;
    const row = db.prepare("SELECT COUNT(*) AS cnt FROM users").get() as { cnt: number };
    if (row.cnt === 0) {
      seedDatabase(db);
    }
  }
  return globalThis.__plurineDb;
}

export function withTransaction<T>(db: DatabaseSyncType, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE;");
  try {
    const result = fn();
    db.exec("COMMIT;");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK;");
    } catch {
      // ignore rollback failure if connection closed
    }
    throw err;
  }
}

export function nextSequence(
  db: DatabaseSyncType,
  name: string,
  prefix: string,
  padWidth = 4
): string {
  db.prepare(
    `INSERT INTO sequences (name, current_value) VALUES (?, 1)
     ON CONFLICT(name) DO UPDATE SET current_value = current_value + 1`
  ).run(name);
  const row = db.prepare("SELECT current_value FROM sequences WHERE name = ?").get(name) as {
    current_value: number;
  };
  return `${prefix}-${String(row.current_value).padStart(padWidth, "0")}`;
}

export function resetDbForTests(): void {
  if (globalThis.__plurineDb) {
    try {
      globalThis.__plurineDb.close();
    } catch {
      // ignore
    }
    globalThis.__plurineDb = undefined;
    globalThis.__plurineInitialized = false;
  }
}
