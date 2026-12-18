import { z } from "zod";

export const loginSchema = z.object({
  username: z.string().trim().min(1, "Username is required"),
  password: z.string().min(1, "Password is required"),
});

export const createProductSchema = z.object({
  sku: z.string().trim().min(2, "SKU is required").max(50),
  name: z.string().trim().min(2, "Product name is required").max(160),
  category: z.string().trim().min(2, "Category is required").max(80),
  size: z.string().trim().max(50).optional().default(""),
  color: z.string().trim().max(50).optional().default(""),
  style: z.string().trim().max(80).optional().default(""),
  unitLabel: z.string().trim().max(24).optional().default("pcs"),
  quantity: z.coerce.number().min(0, "Quantity cannot be negative"),
  unitCost: z.coerce.number().min(0, "Purchase cost cannot be negative"),
  purchaseCurrency: z.string().trim().min(3).max(6).optional().default("KES"),
  exchangeRate: z.coerce.number().positive().optional().default(1),
  defaultSellingPrice: z.coerce.number().min(0).optional().default(0),
  reorderLevel: z.coerce.number().min(0).optional().default(20),
  dateReceived: z.string().trim().min(8),
  supplier: z.string().trim().max(120).optional().default(""),
  shipmentRef: z.string().trim().max(80).optional().default(""),
  notes: z.string().trim().max(500).optional().default(""),
});

export const updateProductSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  category: z.string().trim().min(2).max(80).optional(),
  size: z.string().trim().max(50).optional(),
  color: z.string().trim().max(50).optional(),
  style: z.string().trim().max(80).optional(),
  defaultSellingPrice: z.coerce.number().min(0).optional(),
  reorderLevel: z.coerce.number().min(0).optional(),
  notes: z.string().trim().max(500).optional(),
  isActive: z.coerce.number().min(0).max(1).optional(),
});

export const receiveStockSchema = z.object({
  productId: z.coerce.number().int().positive("Select an existing product"),
  quantity: z.coerce.number().positive("Quantity received must be greater than 0"),
  unitCost: z.coerce.number().positive("Purchase unit cost must be greater than 0"),
  purchaseCurrency: z.string().trim().min(3).max(6).optional().default("KES"),
  exchangeRate: z.coerce.number().positive().optional().default(1),
  dateReceived: z.string().trim().min(8),
  supplier: z.string().trim().max(120).optional().default(""),
  shipmentRef: z.string().trim().max(80).optional().default(""),
  notes: z.string().trim().max(500).optional().default(""),
});

export const customerSchema = z.object({
  name: z.string().trim().min(2, "Customer name is required").max(150),
  contactPerson: z.string().trim().max(100).optional().default(""),
  phone: z.string().trim().max(40).optional().default(""),
  email: z.string().trim().max(120).optional().default(""),
  market: z.string().trim().max(80).optional().default("Nairobi CBD"),
  address: z.string().trim().max(250).optional().default(""),
  taxPin: z.string().trim().max(40).optional().default(""),
  defaultPaymentTermsDays: z.coerce.number().int().min(0).max(365).optional().default(90),
  creditLimit: z.coerce.number().min(0).optional().default(0),
  notes: z.string().trim().max(500).optional().default(""),
});

export const invoiceLineInputSchema = z.object({
  productId: z.coerce.number().int().positive("Select a product"),
  quantity: z.coerce.number().positive("Quantity must be > 0"),
  unitPrice: z.coerce.number().min(0, "Selling price cannot be negative"),
  discountType: z.enum(["fixed", "percent"]).optional().default("fixed"),
  discountValue: z.coerce.number().min(0).optional().default(0),
});

export const createInvoiceSchema = z.object({
  customerId: z.coerce.number().int().positive("Select a customer"),
  invoiceDate: z.string().trim().min(8),
  saleType: z.enum(["cash", "credit"]),
  paymentMethod: z.enum(["cash", "mpesa", "bank_transfer", "cheque", "other"]).optional(),
  paymentReference: z.string().trim().max(80).optional().default(""),
  paymentTermsDays: z.coerce.number().int().min(0).max(365).optional().default(90),
  dueDate: z.string().trim().optional().nullable(),
  initialPaymentAmount: z.coerce.number().min(0).optional().default(0),
  vatMode: z.enum(["exclusive", "inclusive", "none"]).default("exclusive"),
  vatRate: z.coerce.number().min(0).max(100).optional(),
  invoiceDiscountType: z.enum(["fixed", "percent"]).optional().default("fixed"),
  invoiceDiscountValue: z.coerce.number().min(0).optional().default(0),
  allowStockOverride: z.boolean().optional().default(false),
  stockOverrideReason: z.string().trim().max(250).optional().default(""),
  notes: z.string().trim().max(500).optional().default(""),
  lines: z.array(invoiceLineInputSchema).min(1, "Add at least one product line"),
});

export const recordPaymentSchema = z.object({
  customerId: z.coerce.number().int().positive("Select a customer"),
  paymentDate: z.string().trim().min(8),
  amountReceived: z.coerce.number().positive("Amount received must be greater than 0"),
  paymentMethod: z.enum(["cash", "mpesa", "bank_transfer", "cheque", "other"]),
  reference: z.string().trim().max(100).optional().default(""),
  notes: z.string().trim().max(500).optional().default(""),
  allocations: z
    .array(
      z.object({
        invoiceId: z.coerce.number().int().positive(),
        amountAllocated: z.coerce.number().positive(),
      })
    )
    .optional()
    .default([]),
});

export const allocatePaymentSchema = z.object({
  allocations: z
    .array(
      z.object({
        invoiceId: z.coerce.number().int().positive(),
        amountAllocated: z.coerce.number().positive(),
      })
    )
    .min(1, "Provide at least one allocation"),
});

export const reasonSchema = z.object({
  reason: z.string().trim().min(3, "Please enter a brief audit reason (min 3 characters)").max(300),
});

export const settingsSchema = z.object({
  companyName: z.string().trim().min(2).max(150).optional(),
  tagline: z.string().trim().max(200).optional(),
  address: z.string().trim().max(250).optional(),
  city: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(60).optional(),
  email: z.string().trim().max(120).optional(),
  kraPin: z.string().trim().max(40).optional(),
  currency: z.string().trim().min(3).max(6).optional(),
  vatRate: z.coerce.number().min(0).max(50).optional(),
  defaultVatMode: z.enum(["exclusive", "inclusive", "none"]).optional(),
  invoicePrefix: z.string().trim().min(1).max(12).optional(),
  paymentPrefix: z.string().trim().min(1).max(12).optional(),
  defaultPaymentTermsDays: z.coerce.number().int().min(0).max(365).optional(),
  allowNegativeStockOverride: z.boolean().optional(),
  lowStockThreshold: z.coerce.number().int().min(0).max(1000).optional(),
  bankDetails: z.string().trim().max(400).optional(),
});

export const createUserSchema = z.object({
  username: z.string().trim().min(3).max(40),
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().max(120).optional().default(""),
  password: z.string().min(6, "Password must be at least 6 characters"),
  role: z.enum(["admin", "manager", "sales"]),
});

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  email: z.string().trim().max(120).optional(),
  role: z.enum(["admin", "manager", "sales"]).optional(),
  isActive: z.coerce.number().min(0).max(1).optional(),
  password: z.string().min(6).optional(),
});
