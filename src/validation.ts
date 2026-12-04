import { BillingError, BillingErrorCode } from './errors.ts';
import {
  MAX_AMOUNT_CENTS,
  fromCents,
  hasAtMostFourDecimals,
  hasAtMostTwoDecimals,
  isWithinCap,
  toCents,
} from './money.ts';
import { PaymentMethod } from './types.ts';

const MAX_AMOUNT_TEXT = fromCents(MAX_AMOUNT_CENTS).toFixed(2);

interface Rejection {
  code: BillingErrorCode;
  field: string;
  expectation: string;
  value: unknown;
}

function describeValue(value: unknown): string {
  if (typeof value === 'object' && value !== null) {
    return JSON.stringify(value);
  }

  return String(value);
}

export function fail({ code, field, expectation, value }: Rejection): never {
  throw new BillingError(code, `${field} ${expectation}, received ${describeValue(value)}`);
}

export function isNonEmptyArray(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0;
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
