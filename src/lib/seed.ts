import type { DatabaseSync as DatabaseSyncType } from "node:sqlite";
import { hashPassword } from "./auth";
import { daysAgoISO } from "./format";
import {
  createInvoice,
  createProductWithInitialStock,
  DEFAULT_SETTINGS,
  logAudit,
  receiveMoreStock,
  recordCustomerPayment,
} from "./services";

export function seedDatabase(db: DatabaseSyncType): void {
  const existingUsers = db.prepare("SELECT COUNT(*) AS cnt FROM users").get() as { cnt: number };
  if (existingUsers.cnt > 0) return;

  // 1. Seed Settings
  const settingStmt = db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  );
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    settingStmt.run(k, String(v));
  }

  // 2. Seed Users (Owner/Admin, Manager, Sales Clerk)
  const insertUser = db.prepare(
    "INSERT INTO users (username, full_name, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?, 1)"
  );
  const adminRes = insertUser.run(
    "owner",
    "Rajesh Patel",
    "rajesh@plurinetrading.co.ke",
    hashPassword("admin123"),
    "admin"
  );
  const managerRes = insertUser.run(
    "manager",
    "David Mwangi",
    "david@plurinetrading.co.ke",
    hashPassword("manager123"),
    "manager"
  );
  insertUser.run(
    "sales",
    "Grace Wanjiku",
    "grace@plurinetrading.co.ke",
    hashPassword("sales123"),
    "sales"
  );

  const owner = { id: Number(adminRes.lastInsertRowid), fullName: "Rajesh Patel", role: "admin" as const };
  const manager = { id: Number(managerRes.lastInsertRowid), fullName: "David Mwangi", role: "manager" as const };

  // 3. Seed Customers (Nairobi CBD, Nakuru, Mombasa, Kisumu, Eldoret)
  const customerDefs = [
    {
      name: "Kimathi Executive Wear",
      contactPerson: "Samuel Kimani",
      phone: "+254 722 310 445",
      email: "orders@kimathiwear.co.ke",
      market: "Nairobi CBD",
      address: "Kimathi Street, Shop 14",
      taxPin: "P051348291A",
      terms: 90,
      limit: 1200000,
    },
    {
      name: "Rift Valley Menswear Ltd",
      contactPerson: "Peter Kiprop",
      phone: "+254 712 889 201",
      email: "accounts@riftmenswear.co.ke",
      market: "Nakuru",
      address: "Kenyatta Avenue, Nakuru",
      taxPin: "P051662934M",
      terms: 120,
      limit: 1500000,
    },
    {
      name: "Coastal Classic Outfitters",
      contactPerson: "Hassan Omar",
      phone: "+254 733 502 118",
      email: "hassan@coastalclassics.co.ke",
      market: "Mombasa",
      address: "Moi Avenue, Mombasa CBD",
      taxPin: "P051773019B",
      terms: 90,
      limit: 1000000,
    },
    {
      name: "Biashara Smart Boutique",
      contactPerson: "Amina Yusuf",
      phone: "+254 720 443 789",
      email: "amina@biasharasmart.co.ke",
      market: "Nairobi CBD",
      address: "Biashara Street, Arcade 3",
      taxPin: "P051823110C",
      terms: 60,
      limit: 800000,
    },
    {
      name: "Lakeview Formal Fashions",
      contactPerson: "Brian Otieno",
      phone: "+254 724 912 330",
      email: "brian@lakeviewfashions.co.ke",
      market: "Kisumu",
      address: "Oginga Odinga St, Kisumu",
      taxPin: "P051449201K",
      terms: 90,
      limit: 650000,
    },
    {
      name: "Highlands Suits & Tailors",
      contactPerson: "John Njoroge",
      phone: "+254 728 601 227",
      email: "highlands@tailors.co.ke",
      market: "Eldoret",
      address: "Uganda Road, Eldoret",
      taxPin: "P051908124D",
      terms: 90,
      limit: 600000,
    },
    {
      name: "Mombasa Harbour Men's Plaza",
      contactPerson: "Farid Salim",
      phone: "+254 701 776 540",
      email: "farid@harbourplaza.co.ke",
      market: "Mombasa",
      address: "Nkrumah Road, Mombasa",
      taxPin: "P051553872E",
      terms: 120,
      limit: 900000,
    },
    {
      name: "Savannah Corporate Apparel",
      contactPerson: "Beatrice Mutua",
      phone: "+254 721 118 903",
      email: "procurement@savannahapparel.co.ke",
      market: "Nairobi CBD",
      address: "Tom Mboya St, Floor 2",
      taxPin: "P051219404F",
      terms: 30,
      limit: 750000,
    },
  ];

  const custIds: number[] = [];
  const custStmt = db.prepare(
    `INSERT INTO customers (name, contact_person, phone, email, market, address, tax_pin, default_payment_terms_days, credit_limit)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const c of customerDefs) {
    const info = custStmt.run(
      c.name,
      c.contactPerson,
      c.phone,
      c.email,
      c.market,
      c.address,
      c.taxPin,
      c.terms,
      c.limit
    );
    custIds.push(Number(info.lastInsertRowid));
  }

  // 4. Seed Products & India Shipment Receipts (including Weighted Average Cost examples!)
  const p1 = createProductWithInitialStock(
    db,
    {
      sku: "FS-WHT-SLM",
      name: "Raymond Cotton Formal Shirt",
      category: "Formal Shirts",
      size: "M–XL Assorted",
      color: "Pure White",
      style: "Slim Fit",
      quantity: 450,
      unitCost: 780,
      defaultSellingPrice: 910,
      reorderLevel: 80,
      dateReceived: daysAgoISO(135),
      supplier: "Mumbai Textiles Exports Pvt Ltd",
      shipmentRef: "IND-2026-01",
      notes: "100% Giza cotton, packaged in boxes of 12",
    },
    owner
  ).product;

  // Receive 2nd batch of White Formal Shirts at higher cost to showcase WAC recalculation!
  receiveMoreStock(
    db,
    {
      productId: p1.id,
      quantity: 300,
      unitCost: 840,
      dateReceived: daysAgoISO(48),
      supplier: "Mumbai Textiles Exports Pvt Ltd",
      shipmentRef: "IND-2026-03",
      notes: "Restock container #3 — updated freight & FX rate",
    },
    manager
  );

  const p2 = createProductWithInitialStock(
    db,
    {
      sku: "FS-BLU-CLS",
      name: "Classic Oxford Formal Shirt",
      category: "Formal Shirts",
      size: "15–17.5",
      color: "Sky Blue",
      style: "Regular Fit",
      quantity: 520,
      unitCost: 740,
      defaultSellingPrice: 865,
      reorderLevel: 80,
      dateReceived: daysAgoISO(135),
      supplier: "Surat Garment House",
      shipmentRef: "IND-2026-01",
    },
    owner
  ).product;

  const p3 = createProductWithInitialStock(
    db,
    {
      sku: "FS-STR-NVY",
      name: "Executive Striped Formal Shirt",
      category: "Formal Shirts",
      size: "15–17",
      color: "Navy Stripe",
      style: "Tailored Fit",
      quantity: 280,
      unitCost: 820,
      defaultSellingPrice: 960,
      reorderLevel: 60,
      dateReceived: daysAgoISO(90),
      supplier: "Mumbai Textiles Exports Pvt Ltd",
      shipmentRef: "IND-2026-02",
    },
    owner
  ).product;

  const p4 = createProductWithInitialStock(
    db,
    {
      sku: "TR-CHR-3038",
      name: "Wool-Blend Pleated Trousers",
      category: "Men's Trousers & Pants",
      size: "30–38",
      color: "Charcoal Grey",
      style: "Classic Pleat",
      quantity: 400,
      unitCost: 1120,
      defaultSellingPrice: 1310,
      reorderLevel: 60,
      dateReceived: daysAgoISO(135),
      supplier: "Ludhiana Suiting Mills",
      shipmentRef: "IND-2026-01",
    },
    owner
  ).product;

  receiveMoreStock(
    db,
    {
      productId: p4.id,
      quantity: 200,
      unitCost: 1180,
      dateReceived: daysAgoISO(48),
      supplier: "Ludhiana Suiting Mills",
      shipmentRef: "IND-2026-03",
      notes: "Second shipment at KES 1,180 landed cost",
    },
    owner
  );

  const p5 = createProductWithInitialStock(
    db,
    {
      sku: "TR-NVY-SLM",
      name: "Stretch Gabardine Trousers",
      category: "Men's Trousers & Pants",
      size: "28–36",
      color: "Deep Navy",
      style: "Flat Front Slim",
      quantity: 350,
      unitCost: 1050,
      defaultSellingPrice: 1220,
      reorderLevel: 50,
      dateReceived: daysAgoISO(90),
      supplier: "Ludhiana Suiting Mills",
      shipmentRef: "IND-2026-02",
    },
    owner
  ).product;

  const p6 = createProductWithInitialStock(
    db,
    {
      sku: "BL-REV-BLK",
      name: "Genuine Leather Reversible Belt",
      category: "Belts",
      size: "32–42",
      color: "Black / Brown",
      style: "Auto-Lock Buckle",
      quantity: 420,
      unitCost: 420,
      defaultSellingPrice: 510,
      reorderLevel: 70,
      dateReceived: daysAgoISO(135),
      supplier: "Kanpur Leathercraft Co.",
      shipmentRef: "IND-2026-01",
    },
    owner
  ).product;

  const p7 = createProductWithInitialStock(
    db,
    {
      sku: "BL-BRN-CLS",
      name: "Italian-Finish Formal Belt",
      category: "Belts",
      size: "34–44",
      color: "Espresso Brown",
      style: "Pin Buckle",
      quantity: 220,
      unitCost: 480,
      defaultSellingPrice: 580,
      reorderLevel: 60,
      dateReceived: daysAgoISO(48),
      supplier: "Kanpur Leathercraft Co.",
      shipmentRef: "IND-2026-03",
    },
    owner
  ).product;

  const p8 = createProductWithInitialStock(
    db,
    {
      sku: "SH-OXF-BLK",
      name: "Leather Cap-Toe Oxford Shoes",
      category: "Men's Formal Shoes",
      size: "40–45",
      color: "Jet Black",
      style: "Goodyear Welted",
      quantity: 180,
      unitCost: 2350,
      defaultSellingPrice: 2740,
      reorderLevel: 35,
      dateReceived: daysAgoISO(90),
      supplier: "Agra Footwear Exports",
      shipmentRef: "IND-2026-02",
    },
    owner
  ).product;

  const p9 = createProductWithInitialStock(
    db,
    {
      sku: "SH-LOF-TAN",
      name: "Executive Penny Loafer Shoes",
      category: "Men's Formal Shoes",
      size: "40–44",
      color: "Cognac Tan",
      style: "Slip-On Formal",
      quantity: 110,
      unitCost: 2480,
      defaultSellingPrice: 2890,
      reorderLevel: 30,
      dateReceived: daysAgoISO(48),
      supplier: "Agra Footwear Exports",
      shipmentRef: "IND-2026-03",
    },
    owner
  ).product;

  const p10 = createProductWithInitialStock(
    db,
    {
      sku: "AC-TIE-SET",
      name: "Silk Tie & Pocket Square Box",
      category: "Accessories",
      size: "One Size",
      color: "Assorted Executive",
      style: "Gift Box Set",
      quantity: 190,
      unitCost: 390,
      defaultSellingPrice: 470,
      reorderLevel: 40,
      dateReceived: daysAgoISO(48),
      supplier: "Surat Garment House",
      shipmentRef: "IND-2026-03",
    },
    owner
  ).product;

  // 5. Seed Invoices across past 4 months (Cash + Credit, Paid + Partial + Unpaid + Overdue)
  // Overdue credit invoice #1 (125 days ago, 90-day terms -> 35 days overdue!)
  const inv1 = createInvoice(
    db,
    {
      customerId: custIds[0], // Kimathi Executive Wear
      invoiceDate: daysAgoISO(125),
      saleType: "credit",
      paymentTermsDays: 90,
      vatMode: "exclusive",
      vatRate: 16,
      lines: [
        { productId: p1.id, quantity: 120, unitPrice: 900 },
        { productId: p4.id, quantity: 80, unitPrice: 1290 },
      ],
      notes: "Q3 showroom restock — Net 90 agreed",
    },
    owner
  );

  // Overdue credit invoice #2 (110 days ago, 90-day terms -> 20 days overdue)
  const inv2 = createInvoice(
    db,
    {
      customerId: custIds[1], // Rift Valley Menswear Ltd (Nakuru)
      invoiceDate: daysAgoISO(110),
      saleType: "credit",
      paymentTermsDays: 90,
      vatMode: "exclusive",
      vatRate: 16,
      lines: [
        { productId: p2.id, quantity: 160, unitPrice: 855 },
        { productId: p6.id, quantity: 100, unitPrice: 500 },
        { productId: p8.id, quantity: 40, unitPrice: 2700 },
      ],
      notes: "Nakuru branch opening order",
    },
    owner
  );

  // Fully paid credit invoice (95 days ago)
  const inv3 = createInvoice(
    db,
    {
      customerId: custIds[2], // Coastal Classic Outfitters (Mombasa)
      invoiceDate: daysAgoISO(95),
      saleType: "credit",
      paymentTermsDays: 90,
      vatMode: "exclusive",
      vatRate: 16,
      lines: [
        { productId: p2.id, quantity: 120, unitPrice: 865 },
        { productId: p5.id, quantity: 90, unitPrice: 1220 },
      ],
    },
    manager
  );

  // Cash sale (78 days ago)
  createInvoice(
    db,
    {
      customerId: custIds[3], // Biashara Smart Boutique
      invoiceDate: daysAgoISO(78),
      saleType: "cash",
      paymentMethod: "mpesa",
      paymentReference: "MPESA-UI928374K",
      vatMode: "exclusive",
      vatRate: 16,
      lines: [
        { productId: p1.id, quantity: 85, unitPrice: 910 },
        { productId: p6.id, quantity: 80, unitPrice: 510 },
      ],
      notes: "Walk-in wholesale cash pickup",
    },
    manager
  );

  // Partial credit invoice #5 — demonstrates multi-invoice allocation with inv1!
  const inv5 = createInvoice(
    db,
    {
      customerId: custIds[0], // Kimathi Executive Wear
      invoiceDate: daysAgoISO(62),
      saleType: "credit",
      paymentTermsDays: 90,
      vatMode: "exclusive",
      vatRate: 16,
      lines: [
        { productId: p3.id, quantity: 90, unitPrice: 950 },
        { productId: p8.id, quantity: 35, unitPrice: 2740 },
      ],
    },
    owner
  );

  // Credit invoice #6 (Kisumu) - overdue (75 days ago, 60-day terms? set 60 days)
  const inv6 = createInvoice(
    db,
    {
      customerId: custIds[4], // Lakeview Formal Fashions
      invoiceDate: daysAgoISO(75),
      saleType: "credit",
      paymentTermsDays: 60,
      vatMode: "inclusive",
      vatRate: 16,
      lines: [
        { productId: p4.id, quantity: 70, unitPrice: 1520 },
        { productId: p7.id, quantity: 55, unitPrice: 670 },
      ],
      notes: "VAT inclusive wholesale pricing agreed",
    },
    manager
  );

  // Credit invoice #7 (Mombasa Harbour) - recent, current
  createInvoice(
    db,
    {
      customerId: custIds[6], // Mombasa Harbour Men's Plaza
      invoiceDate: daysAgoISO(34),
      saleType: "credit",
      paymentTermsDays: 120,
      vatMode: "exclusive",
      vatRate: 16,
      initialPaymentAmount: 85000,
      paymentMethod: "bank_transfer",
      paymentReference: "EQB-2026-88412",
      lines: [
        { productId: p1.id, quantity: 140, unitPrice: 915 },
        { productId: p4.id, quantity: 100, unitPrice: 1320 },
        { productId: p9.id, quantity: 40, unitPrice: 2900 },
      ],
      notes: "Initial deposit received on dispatch",
    },
    owner
  );

  // Cash sale (24 days ago) — Bank Transfer
  createInvoice(
    db,
    {
      customerId: custIds[7], // Savannah Corporate Apparel
      invoiceDate: daysAgoISO(24),
      saleType: "cash",
      paymentMethod: "bank_transfer",
      paymentReference: "KCB-99201441",
      vatMode: "exclusive",
      vatRate: 16,
      lines: [
        { productId: p1.id, quantity: 100, unitPrice: 920 },
        { productId: p5.id, quantity: 75, unitPrice: 1230 },
        { productId: p10.id, quantity: 80, unitPrice: 470 },
      ],
      notes: "Corporate uniform bulk order — paid in full",
    },
    owner
  );

  // Credit sale (18 days ago) — Eldoret
  createInvoice(
    db,
    {
      customerId: custIds[5], // Highlands Suits & Tailors
      invoiceDate: daysAgoISO(18),
      saleType: "credit",
      paymentTermsDays: 90,
      vatMode: "exclusive",
      vatRate: 16,
      lines: [
        { productId: p3.id, quantity: 65, unitPrice: 965 },
        { productId: p9.id, quantity: 30, unitPrice: 2920 },
        { productId: p7.id, quantity: 60, unitPrice: 580 },
      ],
    },
    manager
  );

  // Recent Cash sale (6 days ago)
  createInvoice(
    db,
    {
      customerId: custIds[3], // Biashara Smart Boutique
      invoiceDate: daysAgoISO(6),
      saleType: "cash",
      paymentMethod: "cash",
      vatMode: "none",
      vatRate: 0,
      lines: [
        { productId: p2.id, quantity: 70, unitPrice: 860 },
        { productId: p6.id, quantity: 90, unitPrice: 505 },
        { productId: p10.id, quantity: 55, unitPrice: 465 },
      ],
      notes: "Zero-rated export-bound sample batch",
    },
    manager
  );

  // Recent Credit sale (4 days ago) to Mombasa
  createInvoice(
    db,
    {
      customerId: custIds[2], // Coastal Classic Outfitters
      invoiceDate: daysAgoISO(4),
      saleType: "credit",
      paymentTermsDays: 90,
      vatMode: "exclusive",
      vatRate: 16,
      lines: [
        { productId: p1.id, quantity: 110, unitPrice: 925 },
        { productId: p4.id, quantity: 95, unitPrice: 1325 },
        { productId: p8.id, quantity: 55, unitPrice: 2760 },
      ],
    },
    owner
  );

  // 6. Seed Multi-Invoice & Partial Payments (matching PDF Section 7.2 rule: recorded ONCE!)
  // Kimathi Executive Wear pays KES 300,000 split across inv1 (full) + inv5 (partial)
  recordCustomerPayment(
    db,
    {
      customerId: custIds[0],
      paymentDate: daysAgoISO(12),
      amountReceived: 300000,
      paymentMethod: "bank_transfer",
      reference: "EQB-2026-99104",
      notes: "Part payment against Q3 & mid-season invoices",
      allocations: [
        { invoiceId: inv1.id, amountAllocated: inv1.totalAmount },
        { invoiceId: inv5.id, amountAllocated: Math.round((300000 - inv1.totalAmount) * 100) / 100 },
      ],
    },
    owner
  );

  // Rift Valley Menswear partial payment on overdue inv2
  recordCustomerPayment(
    db,
    {
      customerId: custIds[1],
      paymentDate: daysAgoISO(28),
      amountReceived: 180000,
      paymentMethod: "mpesa",
      reference: "SHK72M4P9X",
      notes: "First installment — balance promised within 30 days",
      allocations: [{ invoiceId: inv2.id, amountAllocated: 180000 }],
    },
    manager
  );

  // Coastal Classic pays inv3 in FULL + leaves KES 40,000 UNALLOCATED customer credit!
  recordCustomerPayment(
    db,
    {
      customerId: custIds[2],
      paymentDate: daysAgoISO(15),
      amountReceived: Math.round((inv3.totalAmount + 40000) * 100) / 100,
      paymentMethod: "bank_transfer",
      reference: "NCBA-5541209",
      notes: "Full settlement of previous invoice plus advance credit toward next order",
      allocations: [{ invoiceId: inv3.id, amountAllocated: inv3.totalAmount }],
    },
    owner
  );

  // Lakeview Formal Fashions partial payment on inv6
  recordCustomerPayment(
    db,
    {
      customerId: custIds[4],
      paymentDate: daysAgoISO(8),
      amountReceived: 60000,
      paymentMethod: "cheque",
      reference: "CHQ-004129",
      notes: "Cleared cheque — partial payment",
      allocations: [{ invoiceId: inv6.id, amountAllocated: 60000 }],
    },
    manager
  );

  logAudit(db, {
    userId: owner.id,
    userName: owner.fullName,
    action: "SYSTEM_SEEDED",
    entityType: "system",
    summary: "Initialized Plurine Trading workspace with sample India import stock, wholesale customers, invoices, and credit payments",
  });
}
