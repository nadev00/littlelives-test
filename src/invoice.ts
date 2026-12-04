import { BillingErrorCode } from './errors.ts';
import {
  calculateTaxCents,
  fromCents,
  hasAtMostTwoDecimals,
  isWithinCap,
  sumInCents,
  toCents,
} from './money.ts';
import { InvoiceStatus } from './types.ts';
import type {
  Invoice,
  InvoiceDetails,
  InvoiceItem,
  InvoiceItemInput,
  InvoiceTotals,
} from './types.ts';
import {
  assertItemList,
  assertQuantity,
  assertTaxRate,
  assertUnitPrice,
  assertWithinRange,
  fail,
  isNonEmptyArray,
} from './validation.ts';

const STORED_AMOUNT = 'must be a non-negative amount within range with at most two decimals';

export function deriveInvoiceStatus(totalCents: number, outstandingCents: number): InvoiceStatus {
  if (outstandingCents < 0) {
    return InvoiceStatus.Overpaid;
  }
  if (outstandingCents === 0) {
    return InvoiceStatus.Paid;
  }
  return outstandingCents === totalCents ? InvoiceStatus.Pending : InvoiceStatus.PartiallyPaid;
}

function buildInvoiceItem(item: InvoiceItemInput, taxRate: number): InvoiceItem {
  assertQuantity(item.quantity);
  assertUnitPrice(item.unitPrice);
  const lineCents = item.quantity * toCents(item.unitPrice);
  assertWithinRange(lineCents, 'lineTotal');
  return {
    id: item.id,
    description: item.description,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    lineTotal: fromCents(lineCents),
    taxRate,
    taxAmount: fromCents(calculateTaxCents(lineCents, taxRate)),
  };
}

export function calculateInvoiceTotal(items: InvoiceItemInput[], taxRate: number): InvoiceTotals {
  assertItemList(items);
  assertTaxRate(taxRate);
  const lines = items.map((item) => buildInvoiceItem(item, taxRate));
  const subtotalCents = sumInCents(lines.map((line) => line.lineTotal));
  const totalTaxCents = sumInCents(lines.map((line) => line.taxAmount));
  assertWithinRange(subtotalCents + totalTaxCents, 'totalAmount');
  return {
    items: lines,
    subtotal: fromCents(subtotalCents),
    totalTax: fromCents(totalTaxCents),
    totalAmount: fromCents(subtotalCents + totalTaxCents),
  };
}

export function createInvoice(details: InvoiceDetails): Invoice {
  const totals = calculateInvoiceTotal(details.items, details.taxRate);
  const totalCents = toCents(totals.totalAmount);
  return {
    id: details.id,
    invoiceNumber: details.invoiceNumber,
    invoiceDate: new Date(details.invoiceDate),
    items: totals.items,
    totalAmount: totals.totalAmount,
    totalTax: totals.totalTax,
    outstandingAmount: totals.totalAmount,
    status: deriveInvoiceStatus(totalCents, totalCents),
  };
}

function assertStoredAmount(amount: number, field: string): void {
  const isValid =
    Number.isFinite(amount) &&
    amount >= 0 &&
    hasAtMostTwoDecimals(amount) &&
    isWithinCap(toCents(amount));
  if (!isValid) {
    fail(BillingErrorCode.InvalidInvoice, field, STORED_AMOUNT, amount);
  }
}

function assertInvoiceLines(items: InvoiceItem[]): void {
  if (!isNonEmptyArray(items)) {
    fail(BillingErrorCode.InvalidInvoice, 'items', 'must be a non-empty array', items);
  }
  items.forEach((item, index) => {
    assertStoredAmount(item.lineTotal, `items[${index}].lineTotal`);
    assertStoredAmount(item.taxAmount, `items[${index}].taxAmount`);
  });
}

function assertOutstandingAmount(invoice: Invoice): void {
  const { outstandingAmount, totalAmount } = invoice;
  const isValid =
    Number.isFinite(outstandingAmount) &&
    hasAtMostTwoDecimals(outstandingAmount) &&
    isWithinCap(toCents(outstandingAmount)) &&
    toCents(outstandingAmount) <= toCents(totalAmount);
  if (!isValid) {
    fail(
      BillingErrorCode.InvalidInvoice,
      'outstandingAmount',
      'must be a number within range with at most two decimals, not above totalAmount',
      outstandingAmount,
    );
  }
}

function assertLinesAddUp(invoice: Invoice): void {
  const linesCents = sumInCents(invoice.items.flatMap((item) => [item.lineTotal, item.taxAmount]));
  if (linesCents !== toCents(invoice.totalAmount)) {
    fail(
      BillingErrorCode.InvalidInvoice,
      'totalAmount',
      `must equal the sum of its lines ${fromCents(linesCents)}`,
      invoice.totalAmount,
    );
  }
  const taxCents = sumInCents(invoice.items.map((item) => item.taxAmount));
  if (taxCents !== toCents(invoice.totalTax)) {
    fail(
      BillingErrorCode.InvalidInvoice,
      'totalTax',
      `must equal the sum of its line taxes ${fromCents(taxCents)}`,
      invoice.totalTax,
    );
  }
}

function assertStatusMatchesAmounts(invoice: Invoice): void {
  const expected = deriveInvoiceStatus(
    toCents(invoice.totalAmount),
    toCents(invoice.outstandingAmount),
  );
  if (invoice.status !== expected) {
    fail(BillingErrorCode.InvalidInvoice, 'status', `must be ${expected}`, invoice.status);
  }
}

export function assertConsistentInvoice(invoice: Invoice): void {
  assertInvoiceLines(invoice.items);
  assertStoredAmount(invoice.totalAmount, 'totalAmount');
  assertStoredAmount(invoice.totalTax, 'totalTax');
  assertOutstandingAmount(invoice);
  assertLinesAddUp(invoice);
  assertStatusMatchesAmounts(invoice);
}
