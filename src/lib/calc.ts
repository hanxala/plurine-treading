/**
 * Pure financial & inventory math helpers for Plurine Trading.
 * All monetary figures are rounded to 2 decimal places (KES cents).
 * Internal cost basis uses 4 decimal precision during WAC updates to avoid drift,
 * while display & stored line totals round accurately to 2 decimals.
 */

export type VatMode = "exclusive" | "inclusive" | "none";
export type DiscountType = "fixed" | "percent";

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

/**
 * Weighted Average Cost (WAC) formula recommended in brief Section 3.2:
 * Example: 100 shirts @ KES 500 + 50 shirts @ KES 600 = 150 shirts @ KES 533.3333
 */
export function calculateWeightedAverageCost(
  currentQty: number,
  currentUnitCost: number,
  receivedQty: number,
  receivedUnitCost: number
): { newQty: number; newAvgCost: number; newTotalValue: number } {
  const safeCurrentQty = Math.max(0, currentQty);
  const totalQty = safeCurrentQty + receivedQty;
  if (totalQty <= 0) {
    return { newQty: 0, newAvgCost: round4(receivedUnitCost), newTotalValue: 0 };
  }
  const existingValue = safeCurrentQty * currentUnitCost;
  const incomingValue = receivedQty * receivedUnitCost;
  const newAvgCost = round4((existingValue + incomingValue) / totalQty);
  const newTotalValue = round2(totalQty * newAvgCost);
  return { newQty: totalQty, newAvgCost, newTotalValue };
}

export interface LineCalcInput {
  quantity: number;
  unitPrice: number; // entered selling price (inclusive or exclusive depending on vatMode)
  unitCost: number; // current inventory WAC snapshot
  vatMode: VatMode;
  vatRate: number; // percentage e.g. 16 for 16%
  discountType?: DiscountType;
  discountValue?: number;
}

export interface LineCalcResult {
  grossEntered: number;
  discountAmount: number;
  netBeforeVat: number; // sales revenue excluding VAT (after discount)
  vatAmount: number;
  lineTotal: number; // final amount payable for this line (including VAT)
  cogs: number; // quantity * unitCost snapshot
  grossProfit: number; // netBeforeVat - cogs
  marginPercent: number; // grossProfit / netBeforeVat * 100
}

/**
 * Calculates invoice line amounts strictly following brief Section 4.2 & 4.3:
 * - VAT inclusive: selling price already includes VAT; VAT extracted and excluded from profit.
 * - VAT exclusive: VAT added on top of selling price; excluded from profit.
 * - No VAT: 0% VAT.
 * - Discounts reduce sales revenue BEFORE VAT and BEFORE gross profit calculation.
 * - Gross profit = Sales revenue excluding VAT - Cost of goods sold.
 */
export function calculateInvoiceLine(input: LineCalcInput): LineCalcResult {
  const qty = Math.max(0, Number(input.quantity) || 0);
  const price = Math.max(0, Number(input.unitPrice) || 0);
  const unitCost = Math.max(0, Number(input.unitCost) || 0);
  const rate = input.vatMode === "none" ? 0 : Math.max(0, Number(input.vatRate) || 0) / 100;

  const grossEntered = round2(qty * price);

  let rawDiscount = 0;
  const dVal = Math.max(0, Number(input.discountValue) || 0);
  if (input.discountType === "percent") {
    rawDiscount = grossEntered * (Math.min(100, dVal) / 100);
  } else {
    rawDiscount = dVal;
  }
  const discountAmount = round2(Math.min(grossEntered, rawDiscount));
  const afterDiscountEntered = round2(grossEntered - discountAmount);

  let netBeforeVat = 0;
  let vatAmount = 0;
  let lineTotal = 0;

  if (input.vatMode === "inclusive" && rate > 0) {
    // Entered price includes VAT
    netBeforeVat = round2(afterDiscountEntered / (1 + rate));
    vatAmount = round2(afterDiscountEntered - netBeforeVat);
    lineTotal = afterDiscountEntered;
  } else if (input.vatMode === "exclusive" && rate > 0) {
    // VAT added on top
    netBeforeVat = afterDiscountEntered;
    vatAmount = round2(netBeforeVat * rate);
    lineTotal = round2(netBeforeVat + vatAmount);
  } else {
    // No VAT
    netBeforeVat = afterDiscountEntered;
    vatAmount = 0;
    lineTotal = netBeforeVat;
  }

  const cogs = round2(qty * unitCost);
  const grossProfit = round2(netBeforeVat - cogs);
  const marginPercent = netBeforeVat > 0 ? round2((grossProfit / netBeforeVat) * 100) : 0;

  return {
    grossEntered,
    discountAmount,
    netBeforeVat,
    vatAmount,
    lineTotal,
    cogs,
    grossProfit,
    marginPercent,
  };
}

export interface InvoiceTotalsInput {
  lines: LineCalcInput[];
  invoiceDiscountType?: DiscountType;
  invoiceDiscountValue?: number;
  vatMode: VatMode;
  vatRate: number;
}

export interface InvoiceTotalsResult {
  lineResults: LineCalcResult[];
  subtotalBeforeInvoiceDiscount: number;
  lineDiscountTotal: number;
  invoiceDiscountAmount: number;
  discountTotal: number;
  subtotalExclVat: number;
  vatTotal: number;
  totalAmount: number;
  cogsTotal: number;
  grossProfit: number;
  marginPercent: number;
}

/**
 * Calculates full invoice totals. If an invoice-level discount is applied,
 * it reduces revenue proportionally across lines before VAT and profit calculation.
 */
export function calculateInvoiceTotals(input: InvoiceTotalsInput): InvoiceTotalsResult {
  const baseLines = input.lines.map((l) =>
    calculateInvoiceLine({ ...l, vatMode: input.vatMode, vatRate: input.vatRate })
  );

  const lineDiscountTotal = round2(baseLines.reduce((s, l) => s + l.discountAmount, 0));
  const netLinesSum = round2(baseLines.reduce((s, l) => s + l.netBeforeVat, 0));

  let invDiscountRaw = 0;
  const dVal = Math.max(0, Number(input.invoiceDiscountValue) || 0);
  if (dVal > 0 && netLinesSum > 0) {
    if (input.invoiceDiscountType === "percent") {
      invDiscountRaw = netLinesSum * (Math.min(100, dVal) / 100);
    } else {
      invDiscountRaw = dVal;
    }
  }
  const invoiceDiscountAmount = round2(Math.min(netLinesSum, invDiscountRaw));

  const rate = input.vatMode === "none" ? 0 : Math.max(0, Number(input.vatRate) || 0) / 100;

  let adjustedLines = baseLines;
  if (invoiceDiscountAmount > 0 && netLinesSum > 0) {
    let remainingDisc = invoiceDiscountAmount;
    adjustedLines = baseLines.map((line, idx) => {
      const share =
        idx === baseLines.length - 1
          ? remainingDisc
          : round2((line.netBeforeVat / netLinesSum) * invoiceDiscountAmount);
      remainingDisc = round2(remainingDisc - share);
      const newNet = round2(Math.max(0, line.netBeforeVat - share));
      const newVat = round2(newNet * rate);
      const newTotal = round2(newNet + newVat);
      const newProfit = round2(newNet - line.cogs);
      const newMargin = newNet > 0 ? round2((newProfit / newNet) * 100) : 0;
      return {
        ...line,
        discountAmount: round2(line.discountAmount + share),
        netBeforeVat: newNet,
        vatAmount: newVat,
        lineTotal: newTotal,
        grossProfit: newProfit,
        marginPercent: newMargin,
      };
    });
  }

  const subtotalExclVat = round2(adjustedLines.reduce((s, l) => s + l.netBeforeVat, 0));
  const vatTotal = round2(adjustedLines.reduce((s, l) => s + l.vatAmount, 0));
  const totalAmount = round2(subtotalExclVat + vatTotal);
  const cogsTotal = round2(adjustedLines.reduce((s, l) => s + l.cogs, 0));
  const grossProfit = round2(subtotalExclVat - cogsTotal);
  const marginPercent = subtotalExclVat > 0 ? round2((grossProfit / subtotalExclVat) * 100) : 0;

  return {
    lineResults: adjustedLines,
    subtotalBeforeInvoiceDiscount: netLinesSum,
    lineDiscountTotal,
    invoiceDiscountAmount,
    discountTotal: round2(lineDiscountTotal + invoiceDiscountAmount),
    subtotalExclVat,
    vatTotal,
    totalAmount,
    cogsTotal,
    grossProfit,
    marginPercent,
  };
}

export type DerivedPaymentStatus = "paid" | "partially_paid" | "unpaid" | "void";

export function derivePaymentStatus(
  totalAmount: number,
  amountPaid: number,
  isVoid = false
): DerivedPaymentStatus {
  if (isVoid) return "void";
  const bal = round2(totalAmount - amountPaid);
  if (bal <= 0.009) return "paid";
  if (amountPaid > 0.009) return "partially_paid";
  return "unpaid";
}
