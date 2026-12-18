import type { DatabaseSync as DatabaseSyncType } from "node:sqlite";
import {
  calculateInvoiceTotals,
  calculateWeightedAverageCost,
  derivePaymentStatus,
  round2,
  round4,
  type DiscountType,
  type VatMode,
} from "./calc";
import { nextSequence, withTransaction } from "./db";
import { addDaysISO, daysBetween, getAgingBucket, todayISO } from "./format";
import type {
  AuditLogEntry,
  Customer,
  Invoice,
  InvoiceLine,
  Payment,
  PaymentAllocation,
  PaymentMethod,
  Product,
  SaleType,
  Settings,
  StockReceipt,
  UserRole,
} from "./types";

export class AppError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "AppError";
    this.status = status;
  }
}

export const DEFAULT_SETTINGS: Settings = {
  companyName: "Plurine Trading",
  tagline: "Men's Garments Wholesale & Distribution",
  address: "Biashara Street, Nairobi CBD",
  city: "Nairobi, Kenya",
  phone: "+254 700 412 890",
  email: "accounts@plurinetrading.co.ke",
  kraPin: "P051928473K",
  currency: "KES",
  vatRate: 16,
  defaultVatMode: "exclusive",
  invoicePrefix: "PT",
  paymentPrefix: "PMT",
  defaultPaymentTermsDays: 90,
  allowNegativeStockOverride: true,
  lowStockThreshold: 25,
  bankDetails: "Equity Bank Kenya • Nairobi CBD Branch • Acc: 0180294857301 • M-Pesa Paybill: 247247 • Acc: PLURINE",
};

export function logAudit(
  db: DatabaseSyncType,
  entry: {
    userId?: number | null;
    userName?: string;
    action: string;
    entityType: string;
    entityId?: string | number;
    summary: string;
    details?: unknown;
  }
): void {
  const detailsStr =
    entry.details === undefined
      ? ""
      : typeof entry.details === "string"
        ? entry.details
        : JSON.stringify(entry.details);
  db.prepare(
    `INSERT INTO audit_logs (user_id, user_name, action, entity_type, entity_id, summary, details)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    entry.userId ?? null,
    entry.userName ?? "System",
    entry.action,
    entry.entityType,
    String(entry.entityId ?? ""),
    entry.summary,
    detailsStr
  );
}

export function getSettings(db: DatabaseSyncType): Settings {
  const rows = db.prepare("SELECT key, value FROM settings").all() as { key: string; value: string }[];
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    companyName: map.get("companyName") ?? DEFAULT_SETTINGS.companyName,
    tagline: map.get("tagline") ?? DEFAULT_SETTINGS.tagline,
    address: map.get("address") ?? DEFAULT_SETTINGS.address,
    city: map.get("city") ?? DEFAULT_SETTINGS.city,
    phone: map.get("phone") ?? DEFAULT_SETTINGS.phone,
    email: map.get("email") ?? DEFAULT_SETTINGS.email,
    kraPin: map.get("kraPin") ?? DEFAULT_SETTINGS.kraPin,
    currency: map.get("currency") ?? DEFAULT_SETTINGS.currency,
    vatRate: map.has("vatRate") ? Number(map.get("vatRate")) : DEFAULT_SETTINGS.vatRate,
    defaultVatMode: (map.get("defaultVatMode") as VatMode) ?? DEFAULT_SETTINGS.defaultVatMode,
    invoicePrefix: map.get("invoicePrefix") ?? DEFAULT_SETTINGS.invoicePrefix,
    paymentPrefix: map.get("paymentPrefix") ?? DEFAULT_SETTINGS.paymentPrefix,
    defaultPaymentTermsDays: map.has("defaultPaymentTermsDays")
      ? Number(map.get("defaultPaymentTermsDays"))
      : DEFAULT_SETTINGS.defaultPaymentTermsDays,
    allowNegativeStockOverride: map.has("allowNegativeStockOverride")
      ? map.get("allowNegativeStockOverride") === "true"
      : DEFAULT_SETTINGS.allowNegativeStockOverride,
    lowStockThreshold: map.has("lowStockThreshold")
      ? Number(map.get("lowStockThreshold"))
      : DEFAULT_SETTINGS.lowStockThreshold,
    bankDetails: map.get("bankDetails") ?? DEFAULT_SETTINGS.bankDetails,
  };
}

export function updateSettings(
  db: DatabaseSyncType,
  patch: Partial<Settings>,
  actor: { id: number; fullName: string }
): Settings {
  const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
  withTransaction(db, () => {
    const stmt = db.prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    );
    for (const [k, v] of entries) {
      stmt.run(k, String(v));
    }
    logAudit(db, {
      userId: actor.id,
      userName: actor.fullName,
      action: "SETTINGS_UPDATED",
      entityType: "settings",
      summary: `Updated application settings (${entries.map(([k]) => k).join(", ")})`,
      details: patch,
    });
  });
  return getSettings(db);
}

// ============================================================
// PRODUCTS & STOCK RECEIPTS
// ============================================================

function mapProductRow(row: Record<string, unknown>): Product {
  const qtyAvailable = Number(row.qty_available ?? 0);
  const avgCost = Number(row.avg_cost ?? 0);
  return {
    id: Number(row.id),
    sku: String(row.sku),
    name: String(row.name),
    category: String(row.category),
    variant: String(row.variant ?? ""),
    size: String(row.size ?? ""),
    color: String(row.color ?? ""),
    style: String(row.style ?? ""),
    unitLabel: String(row.unit_label ?? "pcs"),
    qtyReceived: Number(row.qty_received ?? 0),
    qtySold: Number(row.qty_sold ?? 0),
    qtyAvailable,
    avgCost,
    stockValue: round2(Math.max(0, qtyAvailable) * avgCost),
    defaultSellingPrice: Number(row.default_selling_price ?? 0),
    reorderLevel: Number(row.reorder_level ?? 20),
    isActive: Number(row.is_active ?? 1),
    notes: String(row.notes ?? ""),
    createdAt: String(row.created_at ?? ""),
    updatedAt: String(row.updated_at ?? ""),
  };
}

function mapReceiptRow(row: Record<string, unknown>): StockReceipt {
  return {
    id: Number(row.id),
    receiptNumber: String(row.receipt_number),
    productId: Number(row.product_id),
    productName: row.product_name ? String(row.product_name) : undefined,
    productSku: row.product_sku ? String(row.product_sku) : undefined,
    productCategory: row.product_category ? String(row.product_category) : undefined,
    quantity: Number(row.quantity),
    unitCost: Number(row.unit_cost),
    totalCost: Number(row.total_cost),
    purchaseCurrency: String(row.purchase_currency ?? "KES"),
    originalUnitCost: Number(row.original_unit_cost ?? row.unit_cost),
    exchangeRate: Number(row.exchange_rate ?? 1),
    previousQty: Number(row.previous_qty ?? 0),
    previousAvgCost: Number(row.previous_avg_cost ?? 0),
    newAvgCost: Number(row.new_avg_cost ?? 0),
    dateReceived: String(row.date_received),
    supplier: String(row.supplier ?? ""),
    shipmentRef: String(row.shipment_ref ?? ""),
    notes: String(row.notes ?? ""),
    createdByName: row.created_by_name ? String(row.created_by_name) : undefined,
    createdAt: String(row.created_at ?? ""),
  };
}

export function listProducts(
  db: DatabaseSyncType,
  filters?: { search?: string; category?: string; stockFilter?: string; includeInactive?: boolean }
): Product[] {
  const where: string[] = [];
  const params: (string | number)[] = [];

  if (!filters?.includeInactive) {
    where.push("is_active = 1");
  }
  if (filters?.category && filters.category !== "all") {
    where.push("category = ?");
    params.push(filters.category);
  }
  if (filters?.search?.trim()) {
    const q = `%${filters.search.trim().toLowerCase()}%`;
    where.push(
      "(LOWER(name) LIKE ? OR LOWER(sku) LIKE ? OR LOWER(category) LIKE ? OR LOWER(size) LIKE ? OR LOWER(color) LIKE ? OR LOWER(style) LIKE ?)"
    );
    params.push(q, q, q, q, q, q);
  }
  if (filters?.stockFilter === "low") {
    where.push("qty_available > 0 AND qty_available <= reorder_level");
  } else if (filters?.stockFilter === "out") {
    where.push("qty_available <= 0");
  } else if (filters?.stockFilter === "in") {
    where.push("qty_available > 0");
  }

  const sql = `SELECT * FROM products ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY category ASC, name ASC, sku ASC`;
  const rows = db.prepare(sql).all(...params) as Record<string, unknown>[];
  return rows.map(mapProductRow);
}

export function getProductDetail(db: DatabaseSyncType, productId: number) {
  const pRow = db.prepare("SELECT * FROM products WHERE id = ?").get(productId) as
    | Record<string, unknown>
    | undefined;
  if (!pRow) return null;
  const product = mapProductRow(pRow);

  const receipts = (
    db
      .prepare(
        `SELECT r.*, p.name AS product_name, p.sku AS product_sku, p.category AS product_category, u.full_name AS created_by_name
         FROM stock_receipts r
         JOIN products p ON p.id = r.product_id
         LEFT JOIN users u ON u.id = r.created_by
         WHERE r.product_id = ?
         ORDER BY r.date_received DESC, r.id DESC`
      )
      .all(productId) as Record<string, unknown>[]
  ).map(mapReceiptRow);

  const salesHistory = db
    .prepare(
      `SELECT il.id, il.invoice_id, i.invoice_number, i.invoice_date, i.customer_name, i.sale_type,
              i.is_void, il.quantity, il.unit_price, il.unit_cost_snapshot, il.net_before_vat,
              il.cogs, il.gross_profit, il.margin_percent
       FROM invoice_lines il
       JOIN invoices i ON i.id = il.invoice_id
       WHERE il.product_id = ?
       ORDER BY i.invoice_date DESC, i.id DESC`
    )
    .all(productId) as Record<string, unknown>[];

  return {
    product,
    receipts,
    salesHistory: salesHistory.map((r) => ({
      id: Number(r.id),
      invoiceId: Number(r.invoice_id),
      invoiceNumber: String(r.invoice_number),
      invoiceDate: String(r.invoice_date),
      customerName: String(r.customer_name),
      saleType: String(r.sale_type),
      isVoid: Number(r.is_void),
      quantity: Number(r.quantity),
      unitPrice: Number(r.unit_price),
      unitCostSnapshot: Number(r.unit_cost_snapshot),
      netBeforeVat: Number(r.net_before_vat),
      cogs: Number(r.cogs),
      grossProfit: Number(r.gross_profit),
      marginPercent: Number(r.margin_percent),
    })),
  };
}

export function listStockReceipts(
  db: DatabaseSyncType,
  filters?: { search?: string; shipmentRef?: string; dateFrom?: string; dateTo?: string; limit?: number }
): StockReceipt[] {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (filters?.shipmentRef) {
    where.push("r.shipment_ref = ?");
    params.push(filters.shipmentRef);
  }
  if (filters?.dateFrom) {
    where.push("r.date_received >= ?");
    params.push(filters.dateFrom);
  }
  if (filters?.dateTo) {
    where.push("r.date_received <= ?");
    params.push(filters.dateTo);
  }
  if (filters?.search?.trim()) {
    const q = `%${filters.search.trim().toLowerCase()}%`;
    where.push(
      "(LOWER(p.name) LIKE ? OR LOWER(p.sku) LIKE ? OR LOWER(r.shipment_ref) LIKE ? OR LOWER(r.supplier) LIKE ? OR LOWER(r.receipt_number) LIKE ?)"
    );
    params.push(q, q, q, q, q);
  }
  const limitClause = filters?.limit ? `LIMIT ${Math.min(500, Math.max(1, filters.limit))}` : "";
  const sql = `
    SELECT r.*, p.name AS product_name, p.sku AS product_sku, p.category AS product_category, u.full_name AS created_by_name
    FROM stock_receipts r
    JOIN products p ON p.id = r.product_id
    LEFT JOIN users u ON u.id = r.created_by
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY r.date_received DESC, r.id DESC
    ${limitClause}
  `;
  return (db.prepare(sql).all(...params) as Record<string, unknown>[]).map(mapReceiptRow);
}

export function createProductWithInitialStock(
  db: DatabaseSyncType,
  input: {
    sku: string;
    name: string;
    category: string;
    size?: string;
    color?: string;
    style?: string;
    unitLabel?: string;
    quantity: number;
    unitCost: number;
    purchaseCurrency?: string;
    exchangeRate?: number;
    defaultSellingPrice?: number;
    reorderLevel?: number;
    dateReceived: string;
    supplier?: string;
    shipmentRef?: string;
    notes?: string;
  },
  actor: { id: number; fullName: string }
): { product: Product; receipt: StockReceipt | null } {
  const sku = input.sku.trim().toUpperCase();
  const existing = db.prepare("SELECT id FROM products WHERE UPPER(sku) = ?").get(sku);
  if (existing) {
    throw new AppError(
      `SKU "${sku}" already exists. Use "Receive More Stock" to add quantity to the existing product.`,
      409
    );
  }

  const currency = (input.purchaseCurrency || "KES").toUpperCase();
  const exRate = currency === "KES" ? 1 : Number(input.exchangeRate || 1);
  const kesUnitCost = round4(input.unitCost * exRate);
  const variant = [input.size, input.color, input.style].filter(Boolean).join(" • ");

  return withTransaction(db, () => {
    const info = db
      .prepare(
        `INSERT INTO products (sku, name, category, variant, size, color, style, unit_label, qty_received, qty_sold, qty_available, avg_cost, default_selling_price, reorder_level, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`
      )
      .run(
        sku,
        input.name.trim(),
        input.category.trim(),
        variant,
        input.size?.trim() ?? "",
        input.color?.trim() ?? "",
        input.style?.trim() ?? "",
        input.unitLabel?.trim() || "pcs",
        input.quantity,
        input.quantity,
        kesUnitCost,
        round2(input.defaultSellingPrice ?? 0),
        input.reorderLevel ?? 20,
        input.notes?.trim() ?? ""
      );
    const productId = Number(info.lastInsertRowid);

    let receipt: StockReceipt | null = null;
    if (input.quantity > 0) {
      const receiptNumber = nextSequence(db, "stock_receipt", "GRN", 4);
      const totalCost = round2(input.quantity * kesUnitCost);
      const rInfo = db
        .prepare(
          `INSERT INTO stock_receipts (receipt_number, product_id, quantity, unit_cost, total_cost, purchase_currency, original_unit_cost, exchange_rate, previous_qty, previous_avg_cost, new_avg_cost, date_received, supplier, shipment_ref, notes, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          receiptNumber,
          productId,
          input.quantity,
          kesUnitCost,
          totalCost,
          currency,
          input.unitCost,
          exRate,
          kesUnitCost,
          input.dateReceived,
          input.supplier?.trim() ?? "",
          input.shipmentRef?.trim() ?? "",
          input.notes?.trim() ?? "",
          actor.id
        );
      const rRow = db
        .prepare(
          `SELECT r.*, p.name AS product_name, p.sku AS product_sku, p.category AS product_category, u.full_name AS created_by_name
           FROM stock_receipts r JOIN products p ON p.id = r.product_id LEFT JOIN users u ON u.id = r.created_by WHERE r.id = ?`
        )
        .get(Number(rInfo.lastInsertRowid)) as Record<string, unknown>;
      receipt = mapReceiptRow(rRow);
    }

    logAudit(db, {
      userId: actor.id,
      userName: actor.fullName,
      action: "PRODUCT_CREATED",
      entityType: "product",
      entityId: productId,
      summary: `Added product ${sku} — ${input.name.trim()} (${input.quantity} ${input.unitLabel || "pcs"} @ KES ${round2(kesUnitCost)})`,
      details: { sku, quantity: input.quantity, unitCost: kesUnitCost, shipmentRef: input.shipmentRef },
    });

    const pRow = db.prepare("SELECT * FROM products WHERE id = ?").get(productId) as Record<string, unknown>;
    return { product: mapProductRow(pRow), receipt };
  });
}

export function receiveMoreStock(
  db: DatabaseSyncType,
  input: {
    productId: number;
    quantity: number;
    unitCost: number;
    purchaseCurrency?: string;
    exchangeRate?: number;
    dateReceived: string;
    supplier?: string;
    shipmentRef?: string;
    notes?: string;
  },
  actor: { id: number; fullName: string }
): { product: Product; receipt: StockReceipt } {
  const currency = (input.purchaseCurrency || "KES").toUpperCase();
  const exRate = currency === "KES" ? 1 : Number(input.exchangeRate || 1);
  const kesUnitCost = round4(input.unitCost * exRate);

  return withTransaction(db, () => {
    const pRow = db.prepare("SELECT * FROM products WHERE id = ?").get(input.productId) as
      | Record<string, unknown>
      | undefined;
    if (!pRow) throw new AppError("Selected product was not found.", 404);

    const prevQty = Number(pRow.qty_available);
    const prevAvgCost = Number(pRow.avg_cost);
    const prevReceived = Number(pRow.qty_received);

    const wac = calculateWeightedAverageCost(prevQty, prevAvgCost, input.quantity, kesUnitCost);
    const newQtyReceived = prevReceived + input.quantity;

    db.prepare(
      `UPDATE products
       SET qty_received = ?, qty_available = ?, avg_cost = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(newQtyReceived, prevQty + input.quantity, wac.newAvgCost, input.productId);

    const receiptNumber = nextSequence(db, "stock_receipt", "GRN", 4);
    const totalCost = round2(input.quantity * kesUnitCost);
    const rInfo = db
      .prepare(
        `INSERT INTO stock_receipts (receipt_number, product_id, quantity, unit_cost, total_cost, purchase_currency, original_unit_cost, exchange_rate, previous_qty, previous_avg_cost, new_avg_cost, date_received, supplier, shipment_ref, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        receiptNumber,
        input.productId,
        input.quantity,
        kesUnitCost,
        totalCost,
        currency,
        input.unitCost,
        exRate,
        prevQty,
        prevAvgCost,
        wac.newAvgCost,
        input.dateReceived,
        input.supplier?.trim() ?? "",
        input.shipmentRef?.trim() ?? "",
        input.notes?.trim() ?? "",
        actor.id
      );

    logAudit(db, {
      userId: actor.id,
      userName: actor.fullName,
      action: "STOCK_RECEIVED",
      entityType: "stock_receipt",
      entityId: receiptNumber,
      summary: `Received +${input.quantity} of ${String(pRow.sku)} @ KES ${round2(kesUnitCost)}. WAC: KES ${round2(prevAvgCost)} → KES ${round2(wac.newAvgCost)}`,
      details: {
        productId: input.productId,
        quantity: input.quantity,
        unitCost: kesUnitCost,
        previousAvgCost: prevAvgCost,
        newAvgCost: wac.newAvgCost,
        shipmentRef: input.shipmentRef,
      },
    });

    const updatedProduct = db.prepare("SELECT * FROM products WHERE id = ?").get(input.productId) as Record<
      string,
      unknown
    >;
    const receiptRow = db
      .prepare(
        `SELECT r.*, p.name AS product_name, p.sku AS product_sku, p.category AS product_category, u.full_name AS created_by_name
         FROM stock_receipts r JOIN products p ON p.id = r.product_id LEFT JOIN users u ON u.id = r.created_by WHERE r.id = ?`
      )
      .get(Number(rInfo.lastInsertRowid)) as Record<string, unknown>;
    return { product: mapProductRow(updatedProduct), receipt: mapReceiptRow(receiptRow) };
  });
}

// ============================================================
// CUSTOMERS
// ============================================================

export function listCustomers(db: DatabaseSyncType, search?: string): Customer[] {
  const today = todayISO();
  const where = search?.trim()
    ? "WHERE (LOWER(c.name) LIKE ? OR LOWER(c.contact_person) LIKE ? OR LOWER(c.phone) LIKE ? OR LOWER(c.market) LIKE ?)"
    : "";
  const params: string[] = [];
  if (search?.trim()) {
    const q = `%${search.trim().toLowerCase()}%`;
    params.push(q, q, q, q);
  }

  const rows = db
    .prepare(
      `SELECT
        c.*,
        COALESCE(inv.inv_count, 0) AS invoice_count,
        COALESCE(inv.total_invoiced, 0) AS total_invoiced,
        COALESCE(alloc.total_allocated_paid, 0) AS total_allocated_paid,
        COALESCE(pay.total_received, 0) AS total_received,
        COALESCE(ov.overdue_balance, 0) AS overdue_balance
      FROM customers c
      LEFT JOIN (
        SELECT customer_id, COUNT(*) AS inv_count, SUM(total_amount) AS total_invoiced
        FROM invoices WHERE is_void = 0
        GROUP BY customer_id
      ) inv ON inv.customer_id = c.id
      LEFT JOIN (
        SELECT i.customer_id, SUM(pa.amount_allocated) AS total_allocated_paid
        FROM payment_allocations pa
        JOIN payments p ON p.id = pa.payment_id AND p.is_reversed = 0
        JOIN invoices i ON i.id = pa.invoice_id AND i.is_void = 0
        GROUP BY i.customer_id
      ) alloc ON alloc.customer_id = c.id
      LEFT JOIN (
        SELECT customer_id, SUM(amount_received) AS total_received
        FROM payments WHERE is_reversed = 0
        GROUP BY customer_id
      ) pay ON pay.customer_id = c.id
      LEFT JOIN (
        SELECT i.customer_id,
               SUM(MAX(0, i.total_amount - COALESCE(a.paid, 0))) AS overdue_balance
        FROM invoices i
        LEFT JOIN (
          SELECT pa.invoice_id, SUM(pa.amount_allocated) AS paid
          FROM payment_allocations pa
          JOIN payments p ON p.id = pa.payment_id AND p.is_reversed = 0
          GROUP BY pa.invoice_id
        ) a ON a.invoice_id = i.id
        WHERE i.is_void = 0
          AND i.due_date IS NOT NULL
          AND i.due_date < ?
          AND (i.total_amount - COALESCE(a.paid, 0)) > 0.01
        GROUP BY i.customer_id
      ) ov ON ov.customer_id = c.id
      ${where}
      ORDER BY c.name ASC`
    )
    .all(today, ...params) as Record<string, unknown>[];

  return rows.map((r) => {
    const totalInvoiced = round2(Number(r.total_invoiced ?? 0));
    const totalAllocatedPaid = round2(Number(r.total_allocated_paid ?? 0));
    const totalReceived = round2(Number(r.total_received ?? 0));
    return {
      id: Number(r.id),
      name: String(r.name),
      contactPerson: String(r.contact_person ?? ""),
      phone: String(r.phone ?? ""),
      email: String(r.email ?? ""),
      market: String(r.market ?? "Nairobi CBD"),
      address: String(r.address ?? ""),
      taxPin: String(r.tax_pin ?? ""),
      defaultPaymentTermsDays: Number(r.default_payment_terms_days ?? 90),
      creditLimit: Number(r.credit_limit ?? 0),
      notes: String(r.notes ?? ""),
      isActive: Number(r.is_active ?? 1),
      createdAt: String(r.created_at ?? ""),
      invoiceCount: Number(r.invoice_count ?? 0),
      totalInvoiced,
      totalPaid: totalReceived,
      unallocatedCredit: round2(Math.max(0, totalReceived - totalAllocatedPaid)),
      outstandingBalance: round2(Math.max(0, totalInvoiced - totalAllocatedPaid)),
      overdueBalance: round2(Number(r.overdue_balance ?? 0)),
    };
  });
}

export function getCustomerById(db: DatabaseSyncType, id: number): Customer | null {
  return listCustomers(db).find((c) => c.id === id) ?? null;
}

// ============================================================
// INVOICES / SALES
// ============================================================

function enrichInvoiceRow(row: Record<string, unknown>): Invoice {
  const totalAmount = round2(Number(row.total_amount ?? 0));
  const amountPaid = round2(Number(row.amount_paid ?? 0));
  const isVoid = Number(row.is_void ?? 0) === 1;
  const outstandingBalance = isVoid ? 0 : round2(Math.max(0, totalAmount - amountPaid));
  const paymentStatus = derivePaymentStatus(totalAmount, amountPaid, isVoid);
  const dueDate = row.due_date ? String(row.due_date) : null;
  const today = todayISO();
  const isOverdue = !isVoid && outstandingBalance > 0.01 && Boolean(dueDate && dueDate < today);
  const daysOutstanding =
    !isVoid && outstandingBalance > 0.01 ? daysBetween(String(row.invoice_date), today) : 0;
  const daysOverdue = isOverdue && dueDate ? daysBetween(dueDate, today) : 0;

  return {
    id: Number(row.id),
    invoiceNumber: String(row.invoice_number),
    invoiceDate: String(row.invoice_date),
    dueDate,
    customerId: Number(row.customer_id),
    customerName: String(row.customer_name),
    customerPhone: String(row.customer_phone ?? ""),
    customerMarket: String(row.customer_market ?? ""),
    saleType: String(row.sale_type) as SaleType,
    paymentTermsDays: Number(row.payment_terms_days ?? 0),
    vatMode: String(row.vat_mode) as VatMode,
    vatRate: Number(row.vat_rate ?? 0),
    invoiceDiscountType: String(row.invoice_discount_type ?? "fixed") as DiscountType,
    invoiceDiscountValue: Number(row.invoice_discount_value ?? 0),
    invoiceDiscountAmount: Number(row.invoice_discount_amount ?? 0),
    subtotalExclVat: Number(row.subtotal_excl_vat ?? 0),
    vatTotal: Number(row.vat_total ?? 0),
    discountTotal: Number(row.discount_total ?? 0),
    totalAmount,
    cogsTotal: Number(row.cogs_total ?? 0),
    grossProfit: Number(row.gross_profit ?? 0),
    marginPercent: Number(row.margin_percent ?? 0),
    amountPaid,
    outstandingBalance,
    paymentStatus,
    isOverdue,
    daysOutstanding,
    daysOverdue,
    stockOverrideUsed: Number(row.stock_override_used ?? 0),
    stockOverrideReason: String(row.stock_override_reason ?? ""),
    notes: String(row.notes ?? ""),
    isVoid: isVoid ? 1 : 0,
    voidReason: String(row.void_reason ?? ""),
    voidedAt: row.voided_at ? String(row.voided_at) : null,
    createdByName: row.created_by_name ? String(row.created_by_name) : undefined,
    createdAt: String(row.created_at ?? ""),
  };
}

export function listInvoices(
  db: DatabaseSyncType,
  filters?: {
    search?: string;
    customerId?: number;
    dateFrom?: string;
    dateTo?: string;
    saleType?: string;
    paymentStatus?: string;
    productId?: number;
    includeVoid?: boolean;
  }
): Invoice[] {
  const where: string[] = [];
  const params: (string | number)[] = [];

  if (filters?.includeVoid === false) {
    where.push("i.is_void = 0");
  }
  if (filters?.customerId) {
    where.push("i.customer_id = ?");
    params.push(filters.customerId);
  }
  if (filters?.dateFrom) {
    where.push("i.invoice_date >= ?");
    params.push(filters.dateFrom);
  }
  if (filters?.dateTo) {
    where.push("i.invoice_date <= ?");
    params.push(filters.dateTo);
  }
  if (filters?.saleType && filters.saleType !== "all") {
    where.push("i.sale_type = ?");
    params.push(filters.saleType);
  }
  if (filters?.productId) {
    where.push(
      "EXISTS (SELECT 1 FROM invoice_lines il WHERE il.invoice_id = i.id AND il.product_id = ?)"
    );
    params.push(filters.productId);
  }
  if (filters?.search?.trim()) {
    const q = `%${filters.search.trim().toLowerCase()}%`;
    where.push(
      "(LOWER(i.invoice_number) LIKE ? OR LOWER(i.customer_name) LIKE ? OR LOWER(i.customer_market) LIKE ? OR EXISTS (SELECT 1 FROM invoice_lines il WHERE il.invoice_id = i.id AND (LOWER(il.product_name) LIKE ? OR LOWER(il.product_sku) LIKE ?)))"
    );
    params.push(q, q, q, q, q);
  }

  const sql = `
    SELECT
      i.*,
      u.full_name AS created_by_name,
      COALESCE(a.paid, 0) AS amount_paid
    FROM invoices i
    LEFT JOIN users u ON u.id = i.created_by
    LEFT JOIN (
      SELECT pa.invoice_id, SUM(pa.amount_allocated) AS paid
      FROM payment_allocations pa
      JOIN payments p ON p.id = pa.payment_id AND p.is_reversed = 0
      GROUP BY pa.invoice_id
    ) a ON a.invoice_id = i.id
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY i.invoice_date DESC, i.id DESC
  `;

  let items = (db.prepare(sql).all(...params) as Record<string, unknown>[]).map(enrichInvoiceRow);

  if (filters?.paymentStatus && filters.paymentStatus !== "all") {
    if (filters.paymentStatus === "overdue") {
      items = items.filter((inv) => inv.isOverdue);
    } else if (filters.paymentStatus === "outstanding") {
      items = items.filter((inv) => inv.isVoid === 0 && inv.outstandingBalance > 0.01);
    } else {
      items = items.filter((inv) => inv.paymentStatus === filters.paymentStatus);
    }
  }
  return items;
}

export function getInvoiceDetail(db: DatabaseSyncType, invoiceId: number): Invoice | null {
  const row = db
    .prepare(
      `SELECT i.*, u.full_name AS created_by_name, COALESCE(a.paid, 0) AS amount_paid
       FROM invoices i
       LEFT JOIN users u ON u.id = i.created_by
       LEFT JOIN (
         SELECT pa.invoice_id, SUM(pa.amount_allocated) AS paid
         FROM payment_allocations pa
         JOIN payments p ON p.id = pa.payment_id AND p.is_reversed = 0
         GROUP BY pa.invoice_id
       ) a ON a.invoice_id = i.id
       WHERE i.id = ?`
    )
    .get(invoiceId) as Record<string, unknown> | undefined;
  if (!row) return null;

  const invoice = enrichInvoiceRow(row);
  const lines = db
    .prepare("SELECT * FROM invoice_lines WHERE invoice_id = ? ORDER BY id ASC")
    .all(invoiceId) as Record<string, unknown>[];

  invoice.lines = lines.map((l): InvoiceLine => ({
    id: Number(l.id),
    invoiceId: Number(l.invoice_id),
    productId: Number(l.product_id),
    productName: String(l.product_name),
    productSku: String(l.product_sku),
    productVariant: String(l.product_variant ?? ""),
    quantity: Number(l.quantity),
    unitPrice: Number(l.unit_price),
    unitCostSnapshot: Number(l.unit_cost_snapshot),
    discountType: String(l.discount_type) as DiscountType,
    discountValue: Number(l.discount_value),
    discountAmount: Number(l.discount_amount),
    netBeforeVat: Number(l.net_before_vat),
    vatAmount: Number(l.vat_amount),
    lineTotal: Number(l.line_total),
    cogs: Number(l.cogs),
    grossProfit: Number(l.gross_profit),
    marginPercent: Number(l.margin_percent),
    stockOverridden: Number(l.stock_overridden ?? 0),
  }));

  const allocs = db
    .prepare(
      `SELECT pa.*, p.payment_number, p.payment_date, p.payment_method, p.reference, p.is_reversed
       FROM payment_allocations pa
       JOIN payments p ON p.id = pa.payment_id
       WHERE pa.invoice_id = ? AND p.is_reversed = 0
       ORDER BY p.payment_date ASC, pa.id ASC`
    )
    .all(invoiceId) as Record<string, unknown>[];

  invoice.allocations = allocs.map((a): PaymentAllocation => ({
    id: Number(a.id),
    paymentId: Number(a.payment_id),
    invoiceId: Number(a.invoice_id),
    paymentNumber: String(a.payment_number),
    paymentDate: String(a.payment_date),
    paymentMethod: String(a.payment_method) as PaymentMethod,
    reference: String(a.reference ?? ""),
    amountAllocated: Number(a.amount_allocated),
    createdAt: String(a.created_at),
  }));

  return invoice;
}

export function createInvoice(
  db: DatabaseSyncType,
  input: {
    customerId: number;
    invoiceDate: string;
    saleType: SaleType;
    paymentMethod?: PaymentMethod;
    paymentReference?: string;
    paymentTermsDays?: number;
    dueDate?: string | null;
    initialPaymentAmount?: number;
    vatMode: VatMode;
    vatRate?: number;
    invoiceDiscountType?: DiscountType;
    invoiceDiscountValue?: number;
    allowStockOverride?: boolean;
    stockOverrideReason?: string;
    notes?: string;
    lines: {
      productId: number;
      quantity: number;
      unitPrice: number;
      discountType?: DiscountType;
      discountValue?: number;
    }[];
  },
  actor: { id: number; fullName: string; role: UserRole }
): Invoice {
  const settings = getSettings(db);
  const vatRate = input.vatRate !== undefined ? input.vatRate : settings.vatRate;

  return withTransaction(db, () => {
    const cust = db.prepare("SELECT * FROM customers WHERE id = ?").get(input.customerId) as
      | Record<string, unknown>
      | undefined;
    if (!cust) throw new AppError("Selected customer was not found.", 404);

    // Aggregate quantities per product to validate total stock accurately
    const qtyByProduct = new Map<number, number>();
    for (const l of input.lines) {
      qtyByProduct.set(l.productId, (qtyByProduct.get(l.productId) ?? 0) + l.quantity);
    }

    const productMap = new Map<number, Record<string, unknown>>();
    const overriddenProducts = new Set<number>();

    for (const [productId, totalQtyNeeded] of qtyByProduct.entries()) {
      const pRow = db.prepare("SELECT * FROM products WHERE id = ?").get(productId) as
        | Record<string, unknown>
        | undefined;
      if (!pRow) throw new AppError(`Product ID ${productId} not found.`, 404);
      productMap.set(productId, pRow);

      const available = Number(pRow.qty_available);
      if (totalQtyNeeded > available + 1e-9) {
        const canOverride =
          input.allowStockOverride &&
          settings.allowNegativeStockOverride &&
          (actor.role === "admin" || actor.role === "manager");
        if (!canOverride) {
          throw new AppError(
            `Insufficient stock for ${String(pRow.name)} (${String(pRow.sku)}): requested ${totalQtyNeeded}, available ${available}. ${
              settings.allowNegativeStockOverride
                ? "An Admin or Manager must explicitly authorize a stock override."
                : "Negative stock overrides are disabled in Settings."
            }`,
            400
          );
        }
        overriddenProducts.add(productId);
      }
    }

    if (overriddenProducts.size > 0 && !(input.stockOverrideReason || "").trim()) {
      throw new AppError("Please provide a reason when authorizing a stock override.", 400);
    }

    // Calculate line & invoice totals using SNAPSHOTTED WAC unit costs
    const calcInputLines = input.lines.map((l) => {
      const pRow = productMap.get(l.productId)!;
      return {
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        unitCost: Number(pRow.avg_cost), // locked cost basis!
        vatMode: input.vatMode,
        vatRate,
        discountType: l.discountType ?? "fixed",
        discountValue: l.discountValue ?? 0,
      };
    });

    const totals = calculateInvoiceTotals({
      lines: calcInputLines,
      vatMode: input.vatMode,
      vatRate,
      invoiceDiscountType: input.invoiceDiscountType ?? "fixed",
      invoiceDiscountValue: input.invoiceDiscountValue ?? 0,
    });

    const year = input.invoiceDate.slice(0, 4) || String(new Date().getFullYear());
    const invoiceNumber = nextSequence(
      db,
      `invoice_${year}`,
      `${settings.invoicePrefix}-${year}`,
      4
    );

    const termsDays =
      input.saleType === "cash"
        ? 0
        : input.paymentTermsDays ?? Number(cust.default_payment_terms_days ?? settings.defaultPaymentTermsDays);
    const dueDate =
      input.saleType === "cash"
        ? input.invoiceDate
        : input.dueDate && input.dueDate.length >= 8
          ? input.dueDate
          : addDaysISO(input.invoiceDate, termsDays);

    const invInfo = db
      .prepare(
        `INSERT INTO invoices (
          invoice_number, invoice_date, due_date, customer_id, customer_name, customer_phone, customer_market,
          sale_type, payment_terms_days, vat_mode, vat_rate,
          invoice_discount_type, invoice_discount_value, invoice_discount_amount,
          subtotal_excl_vat, vat_total, discount_total, total_amount,
          cogs_total, gross_profit, margin_percent,
          stock_override_used, stock_override_reason, notes, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        invoiceNumber,
        input.invoiceDate,
        dueDate,
        input.customerId,
        String(cust.name),
        String(cust.phone ?? ""),
        String(cust.market ?? ""),
        input.saleType,
        termsDays,
        input.vatMode,
        vatRate,
        input.invoiceDiscountType ?? "fixed",
        input.invoiceDiscountValue ?? 0,
        totals.invoiceDiscountAmount,
        totals.subtotalExclVat,
        totals.vatTotal,
        totals.discountTotal,
        totals.totalAmount,
        totals.cogsTotal,
        totals.grossProfit,
        totals.marginPercent,
        overriddenProducts.size > 0 ? 1 : 0,
        overriddenProducts.size > 0 ? input.stockOverrideReason?.trim() ?? "" : "",
        input.notes?.trim() ?? "",
        actor.id
      );

    const invoiceId = Number(invInfo.lastInsertRowid);

    const lineStmt = db.prepare(
      `INSERT INTO invoice_lines (
        invoice_id, product_id, product_name, product_sku, product_variant,
        quantity, unit_price, unit_cost_snapshot,
        discount_type, discount_value, discount_amount,
        net_before_vat, vat_amount, line_total, cogs, gross_profit, margin_percent, stock_overridden
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const updateProdStmt = db.prepare(
      `UPDATE products
       SET qty_sold = qty_sold + ?, qty_available = qty_available - ?, updated_at = datetime('now')
       WHERE id = ?`
    );

    input.lines.forEach((l, idx) => {
      const pRow = productMap.get(l.productId)!;
      const lr = totals.lineResults[idx];
      lineStmt.run(
        invoiceId,
        l.productId,
        String(pRow.name),
        String(pRow.sku),
        String(pRow.variant ?? ""),
        l.quantity,
        round2(l.unitPrice),
        round4(Number(pRow.avg_cost)), // locked WAC snapshot!
        l.discountType ?? "fixed",
        l.discountValue ?? 0,
        lr.discountAmount,
        lr.netBeforeVat,
        lr.vatAmount,
        lr.lineTotal,
        lr.cogs,
        lr.grossProfit,
        lr.marginPercent,
        overriddenProducts.has(l.productId) ? 1 : 0
      );
      updateProdStmt.run(l.quantity, l.quantity, l.productId);
    });

    // Payment handling:
    // Cash sale → full payment recorded once & allocated immediately.
    // Credit sale → ONLY record a payment if initialPaymentAmount > 0 (partial deposit).
    const immediatePay =
      input.saleType === "cash"
        ? totals.totalAmount
        : Math.min(totals.totalAmount, round2(input.initialPaymentAmount ?? 0));

    if (immediatePay > 0) {
      const ref = (input.paymentReference || "").trim();
      if (ref) {
        const dup = db
          .prepare("SELECT id FROM payments WHERE LOWER(reference) = LOWER(?) AND is_reversed = 0")
          .get(ref);
        if (dup) {
          throw new AppError(
            `Payment reference "${ref}" has already been recorded. Duplicate payments are not allowed.`,
            409
          );
        }
      }
      const paymentNumber = nextSequence(db, "payment", settings.paymentPrefix, 4);
      const pInfo = db
        .prepare(
          `INSERT INTO payments (payment_number, customer_id, payment_date, amount_received, payment_method, reference, notes, source, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          paymentNumber,
          input.customerId,
          input.invoiceDate,
          immediatePay,
          input.paymentMethod ?? "cash",
          ref,
          input.saleType === "cash"
            ? `Immediate settlement for cash sale ${invoiceNumber}`
            : `Initial deposit on credit sale ${invoiceNumber}`,
          input.saleType === "cash" ? "cash_sale" : "credit_deposit",
          actor.id
        );
      db.prepare(
        "INSERT INTO payment_allocations (payment_id, invoice_id, amount_allocated) VALUES (?, ?, ?)"
      ).run(Number(pInfo.lastInsertRowid), invoiceId, immediatePay);
    }

    logAudit(db, {
      userId: actor.id,
      userName: actor.fullName,
      action: overriddenProducts.size > 0 ? "INVOICE_CREATED_WITH_OVERRIDE" : "INVOICE_CREATED",
      entityType: "invoice",
      entityId: invoiceNumber,
      summary: `Created ${input.saleType} invoice ${invoiceNumber} for ${String(cust.name)} — Total KES ${totals.totalAmount.toLocaleString()} (Profit KES ${totals.grossProfit.toLocaleString()})${
        overriddenProducts.size > 0 ? ` [Stock Override: ${input.stockOverrideReason}]` : ""
      }`,
      details: {
        saleType: input.saleType,
        subtotalExclVat: totals.subtotalExclVat,
        vatTotal: totals.vatTotal,
        totalAmount: totals.totalAmount,
        cogsTotal: totals.cogsTotal,
        grossProfit: totals.grossProfit,
        immediatePay,
      },
    });

    return getInvoiceDetail(db, invoiceId)!;
  });
}

export function voidInvoice(
  db: DatabaseSyncType,
  invoiceId: number,
  reason: string,
  actor: { id: number; fullName: string }
): Invoice {
  return withTransaction(db, () => {
    const inv = getInvoiceDetail(db, invoiceId);
    if (!inv) throw new AppError("Invoice not found.", 404);
    if (inv.isVoid === 1) throw new AppError("Invoice is already voided.", 400);

    // Check active allocations
    const activeAllocs = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM payment_allocations pa
         JOIN payments p ON p.id = pa.payment_id
         WHERE pa.invoice_id = ? AND p.is_reversed = 0`
      )
      .get(invoiceId) as { cnt: number };

    if (activeAllocs.cnt > 0) {
      throw new AppError(
        "This invoice has active payments allocated. Reverse the associated payment(s) first so financial records remain traceable.",
        400
      );
    }

    // Restore stock for each line
    for (const line of inv.lines ?? []) {
      db.prepare(
        `UPDATE products
         SET qty_sold = MAX(0, qty_sold - ?), qty_available = qty_available + ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(line.quantity, line.quantity, line.productId);
    }

    db.prepare(
      `UPDATE invoices
       SET is_void = 1, void_reason = ?, voided_at = datetime('now'), voided_by = ?
       WHERE id = ?`
    ).run(reason.trim(), actor.id, invoiceId);

    logAudit(db, {
      userId: actor.id,
      userName: actor.fullName,
      action: "INVOICE_VOIDED",
      entityType: "invoice",
      entityId: inv.invoiceNumber,
      summary: `Voided invoice ${inv.invoiceNumber} (${inv.customerName}, KES ${inv.totalAmount.toLocaleString()}). Stock restored. Reason: ${reason.trim()}`,
    });

    return getInvoiceDetail(db, invoiceId)!;
  });
}

// ============================================================
// PAYMENTS & ALLOCATIONS
// ============================================================

export function listPayments(
  db: DatabaseSyncType,
  filters?: { customerId?: number; dateFrom?: string; dateTo?: string; method?: string; search?: string; includeReversed?: boolean }
): Payment[] {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (filters?.includeReversed === false) {
    where.push("p.is_reversed = 0");
  }
  if (filters?.customerId) {
    where.push("p.customer_id = ?");
    params.push(filters.customerId);
  }
  if (filters?.dateFrom) {
    where.push("p.payment_date >= ?");
    params.push(filters.dateFrom);
  }
  if (filters?.dateTo) {
    where.push("p.payment_date <= ?");
    params.push(filters.dateTo);
  }
  if (filters?.method && filters.method !== "all") {
    where.push("p.payment_method = ?");
    params.push(filters.method);
  }
  if (filters?.search?.trim()) {
    const q = `%${filters.search.trim().toLowerCase()}%`;
    where.push(
      "(LOWER(p.payment_number) LIKE ? OR LOWER(c.name) LIKE ? OR LOWER(p.reference) LIKE ? OR LOWER(p.notes) LIKE ?)"
    );
    params.push(q, q, q, q);
  }

  const rows = db
    .prepare(
      `SELECT p.*, c.name AS customer_name, u.full_name AS created_by_name
       FROM payments p
       JOIN customers c ON c.id = p.customer_id
       LEFT JOIN users u ON u.id = p.created_by
       ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY p.payment_date DESC, p.id DESC`
    )
    .all(...params) as Record<string, unknown>[];

  const allocRows = db
    .prepare(
      `SELECT pa.*, i.invoice_number, i.total_amount AS invoice_total
       FROM payment_allocations pa
       JOIN invoices i ON i.id = pa.invoice_id
       ORDER BY pa.id ASC`
    )
    .all() as Record<string, unknown>[];

  const allocByPayment = new Map<number, PaymentAllocation[]>();
  for (const a of allocRows) {
    const pid = Number(a.payment_id);
    const list = allocByPayment.get(pid) ?? [];
    list.push({
      id: Number(a.id),
      paymentId: pid,
      invoiceId: Number(a.invoice_id),
      invoiceNumber: String(a.invoice_number),
      invoiceTotal: Number(a.invoice_total),
      amountAllocated: Number(a.amount_allocated),
      createdAt: String(a.created_at),
    });
    allocByPayment.set(pid, list);
  }

  return rows.map((r) => {
    const id = Number(r.id);
    const allocations = allocByPayment.get(id) ?? [];
    const amountAllocated = round2(allocations.reduce((s, a) => s + a.amountAllocated, 0));
    const amountReceived = round2(Number(r.amount_received));
    return {
      id,
      paymentNumber: String(r.payment_number),
      customerId: Number(r.customer_id),
      customerName: String(r.customer_name),
      paymentDate: String(r.payment_date),
      amountReceived,
      amountAllocated: Number(r.is_reversed) === 1 ? 0 : amountAllocated,
      unallocatedAmount:
        Number(r.is_reversed) === 1 ? 0 : round2(Math.max(0, amountReceived - amountAllocated)),
      paymentMethod: String(r.payment_method) as PaymentMethod,
      reference: String(r.reference ?? ""),
      notes: String(r.notes ?? ""),
      source: String(r.source ?? "customer_payment") as Payment["source"],
      isReversed: Number(r.is_reversed ?? 0),
      reversalReason: String(r.reversal_reason ?? ""),
      reversedAt: r.reversed_at ? String(r.reversed_at) : null,
      createdByName: r.created_by_name ? String(r.created_by_name) : undefined,
      createdAt: String(r.created_at ?? ""),
      allocations,
    };
  });
}

export function recordCustomerPayment(
  db: DatabaseSyncType,
  input: {
    customerId: number;
    paymentDate: string;
    amountReceived: number;
    paymentMethod: PaymentMethod;
    reference?: string;
    notes?: string;
    allocations?: { invoiceId: number; amountAllocated: number }[];
  },
  actor: { id: number; fullName: string }
): Payment {
  const settings = getSettings(db);
  return withTransaction(db, () => {
    const cust = db.prepare("SELECT * FROM customers WHERE id = ?").get(input.customerId) as
      | Record<string, unknown>
      | undefined;
    if (!cust) throw new AppError("Selected customer was not found.", 404);

    // Prevent duplicate payment recording by transaction reference
    const ref = (input.reference || "").trim();
    if (ref) {
      const dup = db
        .prepare("SELECT payment_number FROM payments WHERE LOWER(reference) = LOWER(?) AND is_reversed = 0")
        .get(ref) as { payment_number: string } | undefined;
      if (dup) {
        throw new AppError(
          `Duplicate payment detected: reference "${ref}" is already recorded on payment ${dup.payment_number}.`,
          409
        );
      }
    }

    const allocations = input.allocations ?? [];
    const totalAllocated = round2(allocations.reduce((s, a) => s + a.amountAllocated, 0));
    if (totalAllocated > input.amountReceived + 0.01) {
      throw new AppError(
        `Total allocated (KES ${totalAllocated.toLocaleString()}) exceeds amount received (KES ${input.amountReceived.toLocaleString()}).`,
        400
      );
    }

    // Validate each invoice belongs to customer, isn't void, and isn't over-allocated
    const seenInv = new Set<number>();
    for (const alloc of allocations) {
      if (seenInv.has(alloc.invoiceId)) {
        throw new AppError("Duplicate invoice ID in allocation list.", 400);
      }
      seenInv.add(alloc.invoiceId);
      const inv = getInvoiceDetail(db, alloc.invoiceId);
      if (!inv) throw new AppError(`Invoice ID ${alloc.invoiceId} not found.`, 404);
      if (inv.isVoid === 1) throw new AppError(`Cannot allocate payment to void invoice ${inv.invoiceNumber}.`, 400);
      if (inv.customerId !== input.customerId) {
        throw new AppError(`Invoice ${inv.invoiceNumber} does not belong to ${String(cust.name)}.`, 400);
      }
      if (alloc.amountAllocated > inv.outstandingBalance + 0.01) {
        throw new AppError(
          `Allocation (KES ${alloc.amountAllocated.toLocaleString()}) exceeds outstanding balance (KES ${inv.outstandingBalance.toLocaleString()}) on invoice ${inv.invoiceNumber}.`,
          400
        );
      }
    }

    // Record the payment EXACTLY ONCE even when allocated across multiple invoices
    const paymentNumber = nextSequence(db, "payment", settings.paymentPrefix, 4);
    const pInfo = db
      .prepare(
        `INSERT INTO payments (payment_number, customer_id, payment_date, amount_received, payment_method, reference, notes, source, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'customer_payment', ?)`
      )
      .run(
        paymentNumber,
        input.customerId,
        input.paymentDate,
        round2(input.amountReceived),
        input.paymentMethod,
        ref,
        input.notes?.trim() ?? "",
        actor.id
      );
    const paymentId = Number(pInfo.lastInsertRowid);

    const allocStmt = db.prepare(
      "INSERT INTO payment_allocations (payment_id, invoice_id, amount_allocated) VALUES (?, ?, ?)"
    );
    for (const alloc of allocations) {
      allocStmt.run(paymentId, alloc.invoiceId, round2(alloc.amountAllocated));
    }

    const unallocated = round2(Math.max(0, input.amountReceived - totalAllocated));
    logAudit(db, {
      userId: actor.id,
      userName: actor.fullName,
      action: "PAYMENT_RECEIVED",
      entityType: "payment",
      entityId: paymentNumber,
      summary: `Received KES ${round2(input.amountReceived).toLocaleString()} from ${String(cust.name)} via ${input.paymentMethod} (${allocations.length} invoice allocation(s), KES ${unallocated.toLocaleString()} unallocated)`,
      details: { ref, allocations, unallocated },
    });

    return listPayments(db, { customerId: input.customerId }).find((p) => p.id === paymentId)!;
  });
}

export function allocateUnallocatedPayment(
  db: DatabaseSyncType,
  paymentId: number,
  allocations: { invoiceId: number; amountAllocated: number }[],
  actor: { id: number; fullName: string }
): Payment {
  return withTransaction(db, () => {
    const payment = listPayments(db).find((p) => p.id === paymentId);
    if (!payment) throw new AppError("Payment not found.", 404);
    if (payment.isReversed === 1) throw new AppError("Cannot allocate a reversed payment.", 400);

    const totalNew = round2(allocations.reduce((s, a) => s + a.amountAllocated, 0));
    if (totalNew > payment.unallocatedAmount + 0.01) {
      throw new AppError(
        `Total new allocation (KES ${totalNew.toLocaleString()}) exceeds unallocated balance (KES ${payment.unallocatedAmount.toLocaleString()}).`,
        400
      );
    }

    for (const alloc of allocations) {
      const inv = getInvoiceDetail(db, alloc.invoiceId);
      if (!inv || inv.isVoid === 1) throw new AppError(`Invoice ID ${alloc.invoiceId} is invalid or void.`, 400);
      if (inv.customerId !== payment.customerId) {
        throw new AppError(`Invoice ${inv.invoiceNumber} belongs to a different customer.`, 400);
      }
      if (alloc.amountAllocated > inv.outstandingBalance + 0.01) {
        throw new AppError(
          `Allocation exceeds outstanding balance on ${inv.invoiceNumber} (KES ${inv.outstandingBalance.toLocaleString()}).`,
          400
        );
      }
      db.prepare(
        "INSERT INTO payment_allocations (payment_id, invoice_id, amount_allocated) VALUES (?, ?, ?)"
      ).run(paymentId, alloc.invoiceId, round2(alloc.amountAllocated));
    }

    logAudit(db, {
      userId: actor.id,
      userName: actor.fullName,
      action: "PAYMENT_ALLOCATED",
      entityType: "payment",
      entityId: payment.paymentNumber,
      summary: `Allocated KES ${totalNew.toLocaleString()} from unallocated credit on ${payment.paymentNumber}`,
      details: allocations,
    });

    return listPayments(db).find((p) => p.id === paymentId)!;
  });
}

export function reversePayment(
  db: DatabaseSyncType,
  paymentId: number,
  reason: string,
  actor: { id: number; fullName: string }
): Payment {
  return withTransaction(db, () => {
    const payment = listPayments(db).find((p) => p.id === paymentId);
    if (!payment) throw new AppError("Payment not found.", 404);
    if (payment.isReversed === 1) throw new AppError("Payment is already reversed.", 400);

    db.prepare(
      `UPDATE payments
       SET is_reversed = 1, reversal_reason = ?, reversed_at = datetime('now'), reversed_by = ?
       WHERE id = ?`
    ).run(reason.trim(), actor.id, paymentId);

    logAudit(db, {
      userId: actor.id,
      userName: actor.fullName,
      action: "PAYMENT_REVERSED",
      entityType: "payment",
      entityId: payment.paymentNumber,
      summary: `Reversed payment ${payment.paymentNumber} (${payment.customerName}, KES ${payment.amountReceived.toLocaleString()}). Reason: ${reason.trim()}`,
      details: { previousAllocations: payment.allocations },
    });

    return listPayments(db).find((p) => p.id === paymentId)!;
  });
}

// ============================================================
// OUTSTANDING INVOICES, DASHBOARD & REPORTS
// ============================================================

export function getOutstandingInvoices(
  db: DatabaseSyncType,
  filters?: {
    customerId?: number;
    dateFrom?: string;
    dateTo?: string;
    minAmount?: number;
    maxAmount?: number;
    overdueStatus?: string; // all | overdue | current | due_soon
    agingBucket?: string;
  }
) {
  const customers = listCustomers(db);
  const custBalanceMap = new Map(customers.map((c) => [c.id, c.outstandingBalance]));
  const today = todayISO();
  const soonCutoff = addDaysISO(today, 14);

  let items = listInvoices(db, {
    includeVoid: false,
    customerId: filters?.customerId,
    dateFrom: filters?.dateFrom,
    dateTo: filters?.dateTo,
    paymentStatus: "outstanding",
  }).map((inv) => ({
    ...inv,
    customerTotalOutstanding: custBalanceMap.get(inv.customerId) ?? inv.outstandingBalance,
    agingBucket: getAgingBucket(inv.daysOutstanding),
    dueSoon: Boolean(inv.dueDate && inv.dueDate >= today && inv.dueDate <= soonCutoff),
  }));

  if (filters?.minAmount !== undefined && Number.isFinite(filters.minAmount)) {
    items = items.filter((i) => i.outstandingBalance >= filters.minAmount!);
  }
  if (filters?.maxAmount !== undefined && Number.isFinite(filters.maxAmount)) {
    items = items.filter((i) => i.outstandingBalance <= filters.maxAmount!);
  }
  if (filters?.overdueStatus === "overdue") {
    items = items.filter((i) => i.isOverdue);
  } else if (filters?.overdueStatus === "due_soon") {
    items = items.filter((i) => i.dueSoon);
  } else if (filters?.overdueStatus === "current") {
    items = items.filter((i) => !i.isOverdue);
  }
  if (filters?.agingBucket && filters.agingBucket !== "all") {
    items = items.filter((i) => i.agingBucket === filters.agingBucket);
  }

  const totalOutstanding = round2(items.reduce((s, i) => s + i.outstandingBalance, 0));
  const totalOverdue = round2(items.filter((i) => i.isOverdue).reduce((s, i) => s + i.outstandingBalance, 0));
  const uniqueCustomers = new Set(items.map((i) => i.customerId)).size;

  return {
    items,
    summary: {
      count: items.length,
      overdueCount: items.filter((i) => i.isOverdue).length,
      totalOutstanding,
      totalOverdue,
      uniqueCustomers,
    },
  };
}

export function getDashboardSummary(db: DatabaseSyncType, dateFrom: string, dateTo: string) {
  const periodInvoices = listInvoices(db, { includeVoid: false, dateFrom, dateTo });
  const periodPayments = listPayments(db, { includeReversed: false, dateFrom, dateTo });
  const allProducts = listProducts(db);
  const outstanding = getOutstandingInvoices(db);
  const customers = listCustomers(db);

  const salesExclVat = round2(periodInvoices.reduce((s, i) => s + i.subtotalExclVat, 0));
  const vatCollected = round2(periodInvoices.reduce((s, i) => s + i.vatTotal, 0));
  const grossSalesInclVat = round2(periodInvoices.reduce((s, i) => s + i.totalAmount, 0));
  const cogsTotal = round2(periodInvoices.reduce((s, i) => s + i.cogsTotal, 0));
  const grossProfit = round2(periodInvoices.reduce((s, i) => s + i.grossProfit, 0));
  const marginPercent = salesExclVat > 0 ? round2((grossProfit / salesExclVat) * 100) : 0;

  const cashInvoices = periodInvoices.filter((i) => i.saleType === "cash");
  const creditInvoices = periodInvoices.filter((i) => i.saleType === "credit");
  const paymentsReceived = round2(periodPayments.reduce((s, p) => s + p.amountReceived, 0));
  const unallocatedCredits = round2(customers.reduce((s, c) => s + c.unallocatedCredit, 0));

  const totalStockUnits = allProducts.reduce((s, p) => s + Math.max(0, p.qtyAvailable), 0);
  const totalStockReceived = allProducts.reduce((s, p) => s + Math.max(0, p.qtyReceived), 0);
  const totalStockSold = allProducts.reduce((s, p) => s + Math.max(0, p.qtySold), 0);
  const inventoryValue = round2(allProducts.reduce((s, p) => s + p.stockValue, 0));
  const lowStockProducts = allProducts.filter((p) => p.qtyAvailable <= p.reorderLevel);

  // Stock value by category
  const catMap = new Map<string, { category: string; value: number; qty: number }>();
  for (const p of allProducts) {
    const prev = catMap.get(p.category) ?? { category: p.category, value: 0, qty: 0 };
    prev.value = round2(prev.value + p.stockValue);
    prev.qty += Math.max(0, p.qtyAvailable);
    catMap.set(p.category, prev);
  }

  // Monthly trend over last 6 months (Sales excl VAT vs Gross Profit vs Payments Received)
  const monthlyMap = new Map<string, { month: string; label: string; sales: number; profit: number; collections: number }>();
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("en-KE", { month: "short", year: "2-digit" });
    monthlyMap.set(key, { month: key, label, sales: 0, profit: 0, collections: 0 });
  }

  const allActiveInvoices = listInvoices(db, { includeVoid: false });
  const allActivePayments = listPayments(db, { includeReversed: false });

  for (const inv of allActiveInvoices) {
    const key = inv.invoiceDate.slice(0, 7);
    const bucket = monthlyMap.get(key);
    if (bucket) {
      bucket.sales = round2(bucket.sales + inv.subtotalExclVat);
      bucket.profit = round2(bucket.profit + inv.grossProfit);
    }
  }
  for (const pay of allActivePayments) {
    const key = pay.paymentDate.slice(0, 7);
    const bucket = monthlyMap.get(key);
    if (bucket) {
      bucket.collections = round2(bucket.collections + pay.amountReceived);
    }
  }

  // Receivable Aging buckets
  const bucketOrder = ["0–30 days", "31–60 days", "61–90 days", "91–120 days", "120+ days"];
  const agingMap = new Map(bucketOrder.map((b) => [b, { bucket: b, amount: 0, count: 0 }]));
  for (const item of outstanding.items) {
    const b = agingMap.get(item.agingBucket);
    if (b) {
      b.amount = round2(b.amount + item.outstandingBalance);
      b.count += 1;
    }
  }

  return {
    period: { dateFrom, dateTo },
    kpis: {
      salesExclVat,
      vatCollected,
      grossSalesInclVat,
      cogsTotal,
      grossProfit,
      marginPercent,
      invoiceCount: periodInvoices.length,
      cashSalesCount: cashInvoices.length,
      cashSalesAmount: round2(cashInvoices.reduce((s, i) => s + i.subtotalExclVat, 0)),
      creditSalesCount: creditInvoices.length,
      creditSalesAmount: round2(creditInvoices.reduce((s, i) => s + i.subtotalExclVat, 0)),
      paymentsReceived,
      paymentsCount: periodPayments.length,
      totalOutstandingDebt: outstanding.summary.totalOutstanding,
      overdueDebt: outstanding.summary.totalOverdue,
      overdueCount: outstanding.summary.overdueCount,
      outstandingCount: outstanding.summary.count,
      unallocatedCredits,
      totalStockUnits,
      totalStockReceived,
      totalStockSold,
      sellThroughPercent: totalStockReceived > 0 ? round2((totalStockSold / totalStockReceived) * 100) : 0,
      inventoryValue,
      productCount: allProducts.length,
      lowStockCount: lowStockProducts.length,
    },
    charts: {
      monthlyTrend: Array.from(monthlyMap.values()),
      agingBuckets: Array.from(agingMap.values()),
      stockByCategory: Array.from(catMap.values()).sort((a, b) => b.value - a.value),
    },
    recentInvoices: allActiveInvoices.slice(0, 6),
    overdueInvoices: outstanding.items
      .filter((i) => i.isOverdue)
      .sort((a, b) => b.daysOverdue - a.daysOverdue)
      .slice(0, 6),
    lowStockProducts: lowStockProducts.slice(0, 6),
    topCustomersByDebt: [...customers]
      .filter((c) => c.outstandingBalance > 0)
      .sort((a, b) => b.outstandingBalance - a.outstandingBalance)
      .slice(0, 5),
  };
}

export function generateReport(
  db: DatabaseSyncType,
  type: "sales" | "profit" | "stock" | "customer_balances" | "outstanding" | "payments",
  dateFrom: string,
  dateTo: string,
  profitGroupBy: "invoice" | "product" | "customer" = "invoice"
) {
  if (type === "sales") {
    const rows = listInvoices(db, { includeVoid: false, dateFrom, dateTo });
    return {
      type,
      rows,
      summary: {
        invoiceCount: rows.length,
        subtotalExclVat: round2(rows.reduce((s, r) => s + r.subtotalExclVat, 0)),
        vatTotal: round2(rows.reduce((s, r) => s + r.vatTotal, 0)),
        totalAmount: round2(rows.reduce((s, r) => s + r.totalAmount, 0)),
        cashSalesCount: rows.filter((r) => r.saleType === "cash").length,
        creditSalesCount: rows.filter((r) => r.saleType === "credit").length,
      },
    };
  }

  if (type === "profit") {
    const invoices = listInvoices(db, { includeVoid: false, dateFrom, dateTo });
    const summary = {
      salesExclVat: round2(invoices.reduce((s, i) => s + i.subtotalExclVat, 0)),
      cogsTotal: round2(invoices.reduce((s, i) => s + i.cogsTotal, 0)),
      grossProfit: round2(invoices.reduce((s, i) => s + i.grossProfit, 0)),
      marginPercent: 0,
    };
    summary.marginPercent =
      summary.salesExclVat > 0 ? round2((summary.grossProfit / summary.salesExclVat) * 100) : 0;

    if (profitGroupBy === "product") {
      const prodRows = db
        .prepare(
          `SELECT il.product_id, il.product_sku, il.product_name, p.category,
                  SUM(il.quantity) AS qty_sold,
                  SUM(il.net_before_vat) AS revenue_excl_vat,
                  SUM(il.cogs) AS cogs,
                  SUM(il.gross_profit) AS gross_profit
           FROM invoice_lines il
           JOIN invoices i ON i.id = il.invoice_id
           LEFT JOIN products p ON p.id = il.product_id
           WHERE i.is_void = 0 AND i.invoice_date >= ? AND i.invoice_date <= ?
           GROUP BY il.product_id, il.product_sku, il.product_name, p.category
           ORDER BY gross_profit DESC`
        )
        .all(dateFrom, dateTo) as Record<string, unknown>[];
      return {
        type,
        groupBy: "product",
        summary,
        rows: prodRows.map((r) => {
          const rev = round2(Number(r.revenue_excl_vat));
          const gp = round2(Number(r.gross_profit));
          return {
            productId: Number(r.product_id),
            sku: String(r.product_sku),
            name: String(r.product_name),
            category: String(r.category ?? ""),
            qtySold: Number(r.qty_sold),
            revenueExclVat: rev,
            cogs: round2(Number(r.cogs)),
            grossProfit: gp,
            marginPercent: rev > 0 ? round2((gp / rev) * 100) : 0,
          };
        }),
      };
    }

    if (profitGroupBy === "customer") {
      const map = new Map<
        number,
        { customerId: number; customerName: string; market: string; invoiceCount: number; revenueExclVat: number; cogs: number; grossProfit: number; marginPercent: number }
      >();
      for (const inv of invoices) {
        const cur = map.get(inv.customerId) ?? {
          customerId: inv.customerId,
          customerName: inv.customerName,
          market: inv.customerMarket,
          invoiceCount: 0,
          revenueExclVat: 0,
          cogs: 0,
          grossProfit: 0,
          marginPercent: 0,
        };
        cur.invoiceCount += 1;
        cur.revenueExclVat = round2(cur.revenueExclVat + inv.subtotalExclVat);
        cur.cogs = round2(cur.cogs + inv.cogsTotal);
        cur.grossProfit = round2(cur.grossProfit + inv.grossProfit);
        cur.marginPercent = cur.revenueExclVat > 0 ? round2((cur.grossProfit / cur.revenueExclVat) * 100) : 0;
        map.set(inv.customerId, cur);
      }
      return {
        type,
        groupBy: "customer",
        summary,
        rows: Array.from(map.values()).sort((a, b) => b.grossProfit - a.grossProfit),
      };
    }

    return { type, groupBy: "invoice", summary, rows: invoices };
  }

  if (type === "stock") {
    const rows = listProducts(db);
    return {
      type,
      rows,
      summary: {
        skuCount: rows.length,
        totalQtyReceived: rows.reduce((s, r) => s + r.qtyReceived, 0),
        totalQtySold: rows.reduce((s, r) => s + r.qtySold, 0),
        totalQtyAvailable: rows.reduce((s, r) => s + Math.max(0, r.qtyAvailable), 0),
        totalStockValue: round2(rows.reduce((s, r) => s + r.stockValue, 0)),
      },
    };
  }

  if (type === "customer_balances") {
    const rows = listCustomers(db);
    return {
      type,
      rows,
      summary: {
        customerCount: rows.length,
        totalInvoiced: round2(rows.reduce((s, r) => s + r.totalInvoiced, 0)),
        totalPaid: round2(rows.reduce((s, r) => s + r.totalPaid, 0)),
        totalUnallocated: round2(rows.reduce((s, r) => s + r.unallocatedCredit, 0)),
        totalOutstanding: round2(rows.reduce((s, r) => s + r.outstandingBalance, 0)),
        totalOverdue: round2(rows.reduce((s, r) => s + r.overdueBalance, 0)),
      },
    };
  }

  if (type === "outstanding") {
    const result = getOutstandingInvoices(db);
    return { type, rows: result.items, summary: result.summary };
  }

  // payments report
  const rows = listPayments(db, { includeReversed: false, dateFrom, dateTo });
  return {
    type: "payments",
    rows,
    summary: {
      paymentCount: rows.length,
      totalReceived: round2(rows.reduce((s, r) => s + r.amountReceived, 0)),
      totalAllocated: round2(rows.reduce((s, r) => s + r.amountAllocated, 0)),
      totalUnallocated: round2(rows.reduce((s, r) => s + r.unallocatedAmount, 0)),
    },
  };
}

export function listAuditLogs(db: DatabaseSyncType, limit = 150): AuditLogEntry[] {
  const rows = db
    .prepare("SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?")
    .all(Math.min(500, Math.max(10, limit))) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: Number(r.id),
    userId: r.user_id !== null ? Number(r.user_id) : null,
    userName: String(r.user_name ?? "System"),
    action: String(r.action),
    entityType: String(r.entity_type),
    entityId: String(r.entity_id ?? ""),
    summary: String(r.summary),
    details: String(r.details ?? ""),
    createdAt: String(r.created_at),
  }));
}
