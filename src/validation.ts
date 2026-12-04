import { inspect } from 'node:util';
import { BillingError, BillingErrorCode } from './errors.ts';
import {
  MAX_AMOUNT_CENTS,
  fromCents,
  hasAtMostFourDecimals,
  hasAtMostTwoDecimals,
  isWithinCap,
  sumInCents,
  toCents,
} from './money.ts';
import { deriveInvoiceStatus } from './status.ts';
import { PaymentMethod } from './types.ts';
import type { Invoice, InvoiceItem } from './types.ts';

const MAX_AMOUNT_TEXT = fromCents(MAX_AMOUNT_CENTS).toFixed(2);

interface Rejection {
  code: BillingErrorCode;
  field: string;
  expectation: string;
  value: unknown;
}

function describeValue(value: unknown): string {
  return inspect(value, { depth: 1, breakLength: Infinity });
}

export function fail({ code, field, expectation, value }: Rejection): never {
  throw new BillingError(code, `${field} ${expectation}, received ${describeValue(value)}`);
}

export function isRecord(value: unknown): boolean {
  return typeof value === 'object' && value !== null;
}

export function isNonEmptyArray(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0;
}

export function isNonEmptyString(value: unknown): boolean {
  return typeof value === 'string' && value.length > 0;
}

export function isValidDate(value: unknown): boolean {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

export function assertItemList(items: unknown): void {
  if (!isNonEmptyArray(items)) {
    fail({
      code: BillingErrorCode.InvalidItems,
      field: 'items',
      expectation: 'must be a non-empty array',
      value: items,
    });
  }
}

export function assertItem(item: unknown): void {
  if (!isRecord(item)) {
    fail({
      code: BillingErrorCode.InvalidItems,
      field: 'items',
      expectation: 'must contain only objects',
      value: item,
    });
  }
}

function isTaxRate(taxRate: number): boolean {
  return Number.isFinite(taxRate) && taxRate >= 0 && taxRate <= 1 && hasAtMostFourDecimals(taxRate);
}

export function assertTaxRate(taxRate: number): void {
  if (!isTaxRate(taxRate)) {
    fail({
      code: BillingErrorCode.InvalidTaxRate,
      field: 'taxRate',
      expectation: 'must be a number from 0 to 1 with at most four decimals',
      value: taxRate,
    });
  }
}

export function assertQuantity(quantity: number): void {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    fail({
      code: BillingErrorCode.InvalidQuantity,
      field: 'quantity',
      expectation: 'must be a positive integer',
      value: quantity,
    });
  }
}

export function assertWithinRange(cents: number, field: string): void {
  if (!isWithinCap(cents)) {
    fail({
      code: BillingErrorCode.AmountOutOfRange,
      field,
      expectation: `must be at most ${MAX_AMOUNT_TEXT}`,
      value: fromCents(cents),
    });
  }
}

export function assertUnitPrice(unitPrice: number): void {
  if (!Number.isFinite(unitPrice) || unitPrice < 0 || !hasAtMostTwoDecimals(unitPrice)) {
    fail({
      code: BillingErrorCode.InvalidAmount,
      field: 'unitPrice',
      expectation: 'must be a non-negative number with at most two decimals',
      value: unitPrice,
    });
  }

  assertWithinRange(toCents(unitPrice), 'unitPrice');
}

export function assertPaymentAmount(amount: number): void {
  if (!Number.isFinite(amount) || amount <= 0 || !hasAtMostTwoDecimals(amount)) {
    fail({
      code: BillingErrorCode.InvalidPaymentAmount,
      field: 'paymentAmount',
      expectation: 'must be greater than 0 with at most two decimals',
      value: amount,
    });
  }

  assertWithinRange(toCents(amount), 'paymentAmount');
}

export function assertPaymentMethod(paymentMethod: PaymentMethod): void {
  if (!Object.values(PaymentMethod).includes(paymentMethod)) {
    fail({
      code: BillingErrorCode.InvalidPaymentMethod,
      field: 'paymentMethod',
      expectation: `must be one of ${Object.values(PaymentMethod).join(', ')}`,
      value: paymentMethod,
    });
  }
}

export function assertInvoiceIdentity(invoice: Pick<Invoice, 'id' | 'invoiceDate'>): void {
  if (!isRecord(invoice)) {
    fail({
      code: BillingErrorCode.InvalidInvoice,
      field: 'invoice',
      expectation: 'must be an object',
      value: invoice,
    });
  }

  if (!isNonEmptyString(invoice.id)) {
    fail({
      code: BillingErrorCode.InvalidInvoice,
      field: 'id',
      expectation: 'must be a non-empty string',
      value: invoice.id,
    });
  }

  if (!isValidDate(invoice.invoiceDate)) {
    fail({
      code: BillingErrorCode.InvalidInvoice,
      field: 'invoiceDate',
      expectation: 'must be a valid date',
      value: invoice.invoiceDate,
    });
  }
}

function isStoredAmount(amount: number): boolean {
  return (
    Number.isFinite(amount) &&
    amount >= 0 &&
    hasAtMostTwoDecimals(amount) &&
    isWithinCap(toCents(amount))
  );
}

function assertStoredAmount(amount: number, field: string): void {
  if (!isStoredAmount(amount)) {
    fail({
      code: BillingErrorCode.InvalidInvoice,
      field,
      expectation: 'must be a non-negative amount within range with at most two decimals',
      value: amount,
    });
  }
}

function assertInvoiceLine(item: InvoiceItem, index: number): void {
  if (!isRecord(item)) {
    fail({
      code: BillingErrorCode.InvalidInvoice,
      field: `items[${index}]`,
      expectation: 'must be an object',
      value: item,
    });
  }

  assertStoredAmount(item.lineTotal, `items[${index}].lineTotal`);
  assertStoredAmount(item.taxAmount, `items[${index}].taxAmount`);
}

function assertInvoiceLines(items: InvoiceItem[]): void {
  if (!isNonEmptyArray(items)) {
    fail({
      code: BillingErrorCode.InvalidInvoice,
      field: 'items',
      expectation: 'must be a non-empty array',
      value: items,
    });
  }

  for (const [index, item] of items.entries()) {
    assertInvoiceLine(item, index);
  }
}

function isOutstandingAmountOf({ outstandingAmount, totalAmount }: Invoice): boolean {
  return (
    Number.isFinite(outstandingAmount) &&
    hasAtMostTwoDecimals(outstandingAmount) &&
    isWithinCap(toCents(outstandingAmount)) &&
    toCents(outstandingAmount) <= toCents(totalAmount)
  );
}

function assertOutstandingAmount(invoice: Invoice): void {
  if (!isOutstandingAmountOf(invoice)) {
    fail({
      code: BillingErrorCode.InvalidInvoice,
      field: 'outstandingAmount',
      expectation: 'must be a number within range with at most two decimals, not above totalAmount',
      value: invoice.outstandingAmount,
    });
  }
}

function assertLinesAddUpToTotalAmount(invoice: Invoice): void {
  const linesCents = sumInCents(invoice.items.flatMap((item) => [item.lineTotal, item.taxAmount]));

  if (linesCents !== toCents(invoice.totalAmount)) {
    fail({
      code: BillingErrorCode.InvalidInvoice,
      field: 'totalAmount',
      expectation: `must equal the sum of its lines ${fromCents(linesCents)}`,
      value: invoice.totalAmount,
    });
  }
}

function assertLineTaxesAddUpToTotalTax(invoice: Invoice): void {
  const taxCents = sumInCents(invoice.items.map((item) => item.taxAmount));

  if (taxCents !== toCents(invoice.totalTax)) {
    fail({
      code: BillingErrorCode.InvalidInvoice,
      field: 'totalTax',
      expectation: `must equal the sum of its line taxes ${fromCents(taxCents)}`,
      value: invoice.totalTax,
    });
  }
}

function assertStatusMatchesAmounts(invoice: Invoice): void {
  const expected = deriveInvoiceStatus(
    toCents(invoice.totalAmount),
    toCents(invoice.outstandingAmount),
  );

  if (invoice.status !== expected) {
    fail({
      code: BillingErrorCode.InvalidInvoice,
      field: 'status',
      expectation: `must be ${expected}`,
      value: invoice.status,
    });
  }
}

export function assertConsistentInvoice(invoice: Invoice): void {
  assertInvoiceIdentity(invoice);
  assertInvoiceLines(invoice.items);
  assertStoredAmount(invoice.totalAmount, 'totalAmount');
  assertStoredAmount(invoice.totalTax, 'totalTax');
  assertOutstandingAmount(invoice);
  assertLinesAddUpToTotalAmount(invoice);
  assertLineTaxesAddUpToTotalTax(invoice);
  assertStatusMatchesAmounts(invoice);
}
