import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

async function run() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "plurine-verify-"));
  const tempDb = path.join(tempDir, "test.db");
  process.env.PLURINE_DB_PATH = tempDb;

  const { calculateInvoiceLine, calculateInvoiceTotals, calculateWeightedAverageCost } =
    await import("../src/lib/calc");
  const { getDb, resetDbForTests } = await import("../src/lib/db");
  const { formatKES, todayISO } = await import("../src/lib/format");
  const {
    allocateUnallocatedPayment,
    createInvoice,
    createProductWithInitialStock,
    generateReport,
    getCustomerById,
    getInvoiceDetail,
    getOutstandingInvoices,
    listInvoices,
    listPayments,
    receiveMoreStock,
    recordCustomerPayment,
    reversePayment,
    voidInvoice,
  } = await import("../src/lib/services");

  console.log("=== Plurine Trading Acceptance Criteria Verification ===\n");

  // 1. Pure math check — Weighted Average Cost (PDF Section 3.2 example)
  const wac = calculateWeightedAverageCost(100, 500, 50, 600);
  assert.equal(wac.newQty, 150, "WAC qty should be 150");
  assert.equal(Math.round(wac.newAvgCost * 100) / 100, 533.33, "WAC cost should be 533.33");
  console.log("PASS [1] Pure WAC formula: 100@500 + 50@600 = 150 @ KES 533.33");

  // 2. Pure math check — Invoice Profit & VAT handling (PDF Section 4.2 & 4.3 example)
  const exclLine = calculateInvoiceLine({
    quantity: 10,
    unitPrice: 800,
    unitCost: 500,
    vatMode: "exclusive",
    vatRate: 16,
  });
  assert.equal(exclLine.netBeforeVat, 8000);
  assert.equal(exclLine.vatAmount, 1280);
  assert.equal(exclLine.lineTotal, 9280);
  assert.equal(exclLine.cogs, 5000);
  assert.equal(exclLine.grossProfit, 3000, "VAT exclusive profit must exclude VAT");

  const inclLine = calculateInvoiceLine({
    quantity: 10,
    unitPrice: 928,
    unitCost: 500,
    vatMode: "inclusive",
    vatRate: 16,
  });
  assert.equal(inclLine.netBeforeVat, 8000);
  assert.equal(inclLine.vatAmount, 1280);
  assert.equal(inclLine.lineTotal, 9280);
  assert.equal(inclLine.grossProfit, 3000, "VAT inclusive profit must extract VAT first");

  const noVatLine = calculateInvoiceLine({
    quantity: 10,
    unitPrice: 800,
    unitCost: 500,
    vatMode: "none",
    vatRate: 16,
    discountType: "fixed",
    discountValue: 500,
  });
  assert.equal(noVatLine.vatAmount, 0);
  assert.equal(noVatLine.netBeforeVat, 7500);
  assert.equal(noVatLine.grossProfit, 2500, "Discount must reduce revenue before profit");

  const invTotals = calculateInvoiceTotals({
    lines: [{ quantity: 10, unitPrice: 800, unitCost: 500, vatMode: "exclusive", vatRate: 16 }],
    vatMode: "exclusive",
    vatRate: 16,
    invoiceDiscountType: "percent",
    invoiceDiscountValue: 10,
  });
  assert.equal(invTotals.subtotalExclVat, 7200);
  assert.equal(invTotals.vatTotal, 1152);
  assert.equal(invTotals.grossProfit, 2200);
  assert.equal(formatKES(2479366.38), "KES 2,479,366.38");
  console.log("PASS [2] VAT exclusive/inclusive/none, discounts, KES format & gross profit calculations");

  // 3. Database integration — auto seed sanity check (isolated temp DB)
  const db = getDb();
  const ownerRow = db.prepare("SELECT id, full_name, role FROM users WHERE username = 'owner'").get() as {
    id: number;
    full_name: string;
    role: "admin";
  };
  const owner = { id: ownerRow.id, fullName: ownerRow.full_name, role: ownerRow.role };

  const custRes = db
    .prepare("INSERT INTO customers (name, market, default_payment_terms_days) VALUES (?, ?, ?)")
    .run("Verification Test Mart", "Nairobi CBD", 90);
  const custId = Number(custRes.lastInsertRowid);

  // Acceptance Criterion 1: Adding stock increases available quantity and inventory value
  const { product: prod } = createProductWithInitialStock(
    db,
    {
      sku: "TEST-FS-001",
      name: "Test Formal Shirt",
      category: "Formal Shirts",
      quantity: 100,
      unitCost: 500,
      defaultSellingPrice: 800,
      dateReceived: todayISO(),
    },
    owner
  );
  assert.equal(prod.qtyAvailable, 100);
  assert.equal(prod.stockValue, 50000);

  const { product: prod2 } = receiveMoreStock(
    db,
    {
      productId: prod.id,
      quantity: 50,
      unitCost: 600,
      dateReceived: todayISO(),
      shipmentRef: "TEST-SHIP-2",
    },
    owner
  );
  assert.equal(prod2.qtyAvailable, 150);
  assert.equal(Math.round(prod2.avgCost * 100) / 100, 533.33);
  console.log("PASS [3] Adding & restocking updates qty, inventory value, and WAC accurately");

  // Acceptance Criterion 2 & 3: Creating a sale decreases stock & locks profit snapshot
  const cashInv = createInvoice(
    db,
    {
      customerId: custId,
      invoiceDate: todayISO(),
      saleType: "cash",
      paymentMethod: "mpesa",
      paymentReference: "VERIFY-MPESA-001",
      vatMode: "exclusive",
      vatRate: 16,
      lines: [{ productId: prod.id, quantity: 10, unitPrice: 800 }],
    },
    owner
  );
  assert.equal(cashInv.subtotalExclVat, 8000);
  assert.equal(cashInv.vatTotal, 1280);
  assert.equal(cashInv.totalAmount, 9280);
  assert.equal(cashInv.cogsTotal, 5333.33);
  assert.equal(cashInv.grossProfit, 2666.67);
  assert.equal(cashInv.paymentStatus, "paid");
  assert.equal(cashInv.outstandingBalance, 0);

  const afterSaleProd = db.prepare("SELECT qty_available FROM products WHERE id = ?").get(prod.id) as {
    qty_available: number;
  };
  assert.equal(afterSaleProd.qty_available, 140);

  // Historical profit MUST NOT change after receiving new stock at higher cost
  receiveMoreStock(
    db,
    {
      productId: prod.id,
      quantity: 100,
      unitCost: 900,
      dateReceived: todayISO(),
    },
    owner
  );
  const reloadedCashInv = getInvoiceDetail(db, cashInv.id)!;
  assert.equal(reloadedCashInv.cogsTotal, 5333.33, "Historical COGS must stay locked");
  assert.equal(reloadedCashInv.grossProfit, 2666.67, "Historical profit must stay locked");
  console.log("PASS [4] Cash sale decreases stock, records Paid, and locks historical profit against WAC changes");

  // Acceptance Criterion 4: Credit sales appear in Outstanding Invoices
  const cr1 = createInvoice(
    db,
    {
      customerId: custId,
      invoiceDate: todayISO(),
      saleType: "credit",
      paymentTermsDays: 90,
      vatMode: "none",
      lines: [{ productId: prod.id, quantity: 20, unitPrice: 1000 }],
    },
    owner
  );
  const cr2 = createInvoice(
    db,
    {
      customerId: custId,
      invoiceDate: todayISO(),
      saleType: "credit",
      paymentTermsDays: 90,
      vatMode: "none",
      lines: [{ productId: prod.id, quantity: 15, unitPrice: 1000 }],
    },
    owner
  );
  const cr3 = createInvoice(
    db,
    {
      customerId: custId,
      invoiceDate: todayISO(),
      saleType: "credit",
      paymentTermsDays: 90,
      vatMode: "none",
      lines: [{ productId: prod.id, quantity: 10, unitPrice: 1000 }],
    },
    owner
  );
  assert.equal(cr1.outstandingBalance, 20000);
  assert.equal(cr2.outstandingBalance, 15000);
  assert.equal(cr3.outstandingBalance, 10000);

  // Acceptance Criterion 5 & 6: PDF Section 7.2 multi-invoice partial payment example (KES 25,000 vs 45,000 owed)
  const pmtBeforeCount = listPayments(db, { customerId: custId }).length;
  const multiPmt = recordCustomerPayment(
    db,
    {
      customerId: custId,
      paymentDate: todayISO(),
      amountReceived: 25000,
      paymentMethod: "bank_transfer",
      reference: "VERIFY-BANK-72",
      allocations: [
        { invoiceId: cr1.id, amountAllocated: 20000 },
        { invoiceId: cr2.id, amountAllocated: 5000 },
      ],
    },
    owner
  );
  const pmtAfterCount = listPayments(db, { customerId: custId }).length;
  assert.equal(pmtAfterCount - pmtBeforeCount, 1, "Multi-invoice payment must be recorded ONCE");
  assert.equal(multiPmt.amountReceived, 25000);
  assert.equal(multiPmt.amountAllocated, 25000);
  assert.equal(multiPmt.unallocatedAmount, 0);

  // Duplicate payment reference blocked
  assert.throws(() => {
    recordCustomerPayment(
      db,
      {
        customerId: custId,
        paymentDate: todayISO(),
        amountReceived: 1000,
        paymentMethod: "bank_transfer",
        reference: "VERIFY-BANK-72",
      },
      owner
    );
  }, /Duplicate payment detected/);

  // Acceptance Criterion 7: Fully paid invoice removed from Outstanding Invoices, stays in Sales History
  const outstandingForCust = getOutstandingInvoices(db, { customerId: custId });
  const outstandingIds = outstandingForCust.items.map((i) => i.id);
  assert.ok(!outstandingIds.includes(cr1.id), "Fully paid cr1 must leave outstanding list");
  assert.ok(outstandingIds.includes(cr2.id), "Partially paid cr2 stays in outstanding list");
  assert.ok(outstandingIds.includes(cr3.id), "Unpaid cr3 stays in outstanding list");
  assert.equal(outstandingForCust.summary.totalOutstanding, 20000);

  const historyForCust = listInvoices(db, { customerId: custId });
  assert.ok(historyForCust.some((i) => i.id === cr1.id), "Fully paid cr1 must remain in Sales History");
  assert.equal(getCustomerById(db, custId)!.outstandingBalance, 20000);
  console.log("PASS [5] Multi-invoice payment recorded once, duplicate blocked, paid invoice leaves outstanding");

  // Unallocated payment + later allocation + reversal + void invoice
  const unallocPmt = recordCustomerPayment(
    db,
    {
      customerId: custId,
      paymentDate: todayISO(),
      amountReceived: 8000,
      paymentMethod: "cash",
    },
    owner
  );
  assert.equal(unallocPmt.unallocatedAmount, 8000);
  const afterAlloc = allocateUnallocatedPayment(
    db,
    unallocPmt.id,
    [{ invoiceId: cr3.id, amountAllocated: 5000 }],
    owner
  );
  assert.equal(afterAlloc.unallocatedAmount, 3000);
  reversePayment(db, afterAlloc.id, "Test audit reversal", owner);
  assert.equal(getCustomerById(db, custId)!.outstandingBalance, 20000);

  const beforeVoidStock = (
    db.prepare("SELECT qty_available FROM products WHERE id = ?").get(prod.id) as { qty_available: number }
  ).qty_available;
  voidInvoice(db, cr3.id, "Order cancelled before dispatch", owner);
  const afterVoidStock = (
    db.prepare("SELECT qty_available FROM products WHERE id = ?").get(prod.id) as { qty_available: number }
  ).qty_available;
  assert.equal(afterVoidStock, beforeVoidStock + 10);
  console.log("PASS [6] Unallocated credit, later allocation, payment reversal, and invoice voiding audit trails");

  // Acceptance Criterion 8: Reports distinguish sales, gross profit, payments received, and outstanding balances
  const salesRep = generateReport(db, "sales", "2020-01-01", "2099-12-31");
  const profitRep = generateReport(db, "profit", "2020-01-01", "2099-12-31");
  const payRep = generateReport(db, "payments", "2020-01-01", "2099-12-31");
  const outRep = generateReport(db, "outstanding", "2020-01-01", "2099-12-31");

  const sVal = Number((salesRep.summary as Record<string, number>).subtotalExclVat);
  const gpVal = Number((profitRep.summary as Record<string, number>).grossProfit);
  const pVal = Number((payRep.summary as Record<string, number>).totalReceived);
  const oVal = Number((outRep.summary as Record<string, number>).totalOutstanding);
  assert.ok(sVal > gpVal && gpVal > 0);
  assert.ok(pVal > 0 && oVal > 0);
  console.log(
    `PASS [7] Reports distinct — Sales excl. VAT: ${formatKES(sVal)}, Profit: ${formatKES(gpVal)}, Payments: ${formatKES(pVal)}, Outstanding: ${formatKES(oVal)}`
  );

  resetDbForTests();
  fs.rmSync(tempDir, { recursive: true, force: true });
  console.log("\nALL 7 ACCEPTANCE CHECK SUITES PASSED SUCCESSFULLY!");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
