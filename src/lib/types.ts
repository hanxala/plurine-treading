import type { DerivedPaymentStatus, DiscountType, VatMode } from "./calc";

export type UserRole = "admin" | "manager" | "sales";

export type SaleType = "cash" | "credit";

export type PaymentMethod = "cash" | "mpesa" | "bank_transfer" | "cheque" | "other";

export const PRODUCT_CATEGORIES = [
  "Formal Shirts",
  "Men's Trousers & Pants",
  "Belts",
  "Men's Formal Shoes",
  "Accessories",
] as const;

export const MARKET_REGIONS = [
  "Nairobi CBD",
  "Nakuru",
  "Mombasa",
  "Kisumu",
  "Eldoret",
  "Thika",
  "Other",
] as const;

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Cash",
  mpesa: "M-Pesa / Mobile Money",
  bank_transfer: "Bank Transfer",
  cheque: "Cheque",
  other: "Other",
};

export interface SessionUser {
  id: number;
  username: string;
  fullName: string;
  email: string;
  role: UserRole;
  isActive: number;
}

export interface Settings {
  companyName: string;
  tagline: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  kraPin: string;
  currency: string;
  vatRate: number;
  defaultVatMode: VatMode;
  invoicePrefix: string;
  paymentPrefix: string;
  defaultPaymentTermsDays: number;
  allowNegativeStockOverride: boolean;
  lowStockThreshold: number;
  bankDetails: string;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  category: string;
  variant: string;
  size: string;
  color: string;
  style: string;
  unitLabel: string;
  qtyReceived: number;
  qtySold: number;
  qtyAvailable: number;
  avgCost: number;
  stockValue: number;
  defaultSellingPrice: number;
  reorderLevel: number;
  isActive: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface StockReceipt {
  id: number;
  receiptNumber: string;
  productId: number;
  productName?: string;
  productSku?: string;
  productCategory?: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  purchaseCurrency: string;
  originalUnitCost: number;
  exchangeRate: number;
  previousQty: number;
  previousAvgCost: number;
  newAvgCost: number;
  dateReceived: string;
  supplier: string;
  shipmentRef: string;
  notes: string;
  createdByName?: string;
  createdAt: string;
}

export interface Customer {
  id: number;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  market: string;
  address: string;
  taxPin: string;
  defaultPaymentTermsDays: number;
  creditLimit: number;
  notes: string;
  isActive: number;
  createdAt: string;
  // Computed fields
  invoiceCount: number;
  totalInvoiced: number;
  totalPaid: number;
  unallocatedCredit: number;
  outstandingBalance: number;
  overdueBalance: number;
}

export interface InvoiceLine {
  id: number;
  invoiceId: number;
  productId: number;
  productName: string;
  productSku: string;
  productVariant: string;
  quantity: number;
  unitPrice: number;
  unitCostSnapshot: number;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  netBeforeVat: number;
  vatAmount: number;
  lineTotal: number;
  cogs: number;
  grossProfit: number;
  marginPercent: number;
  stockOverridden: number;
}

export interface Invoice {
  id: number;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  customerId: number;
  customerName: string;
  customerPhone: string;
  customerMarket: string;
  saleType: SaleType;
  paymentTermsDays: number;
  vatMode: VatMode;
  vatRate: number;
  invoiceDiscountType: DiscountType;
  invoiceDiscountValue: number;
  invoiceDiscountAmount: number;
  subtotalExclVat: number;
  vatTotal: number;
  discountTotal: number;
  totalAmount: number;
  cogsTotal: number;
  grossProfit: number;
  marginPercent: number;
  amountPaid: number;
  outstandingBalance: number;
  paymentStatus: DerivedPaymentStatus;
  isOverdue: boolean;
  daysOutstanding: number;
  daysOverdue: number;
  stockOverrideUsed: number;
  stockOverrideReason: string;
  notes: string;
  isVoid: number;
  voidReason: string;
  voidedAt: string | null;
  createdByName?: string;
  createdAt: string;
  lines?: InvoiceLine[];
  allocations?: PaymentAllocation[];
}

export interface PaymentAllocation {
  id: number;
  paymentId: number;
  invoiceId: number;
  invoiceNumber?: string;
  invoiceTotal?: number;
  paymentNumber?: string;
  paymentDate?: string;
  paymentMethod?: PaymentMethod;
  reference?: string;
  amountAllocated: number;
  createdAt: string;
}

export interface Payment {
  id: number;
  paymentNumber: string;
  customerId: number;
  customerName: string;
  paymentDate: string;
  amountReceived: number;
  amountAllocated: number;
  unallocatedAmount: number;
  paymentMethod: PaymentMethod;
  reference: string;
  notes: string;
  source: "cash_sale" | "credit_deposit" | "customer_payment";
  isReversed: number;
  reversalReason: string;
  reversedAt: string | null;
  createdByName?: string;
  createdAt: string;
  allocations: PaymentAllocation[];
}

export interface AuditLogEntry {
  id: number;
  userId: number | null;
  userName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  details: string;
  createdAt: string;
}
