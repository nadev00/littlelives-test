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

function describeValue(value: unknown): string {
  return typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value);
}

export function fail(
  code: BillingErrorCode,
  field: string,
  expectation: string,
  value: unknown,
): never {
  throw new BillingError(code, `${field} ${expectation}, received ${describeValue(value)}`);
}

export function isNonEmptyArray(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0;
}

export function assertItemList(items: unknown): void {
  if (!isNonEmptyArray(items)) {
    fail(BillingErrorCode.InvalidItems, 'items', 'must be a non-empty array', items);
  }
}

export function assertTaxRate(taxRate: number): void {
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 1 || !hasAtMostFourDecimals(taxRate)) {
    fail(
      BillingErrorCode.InvalidTaxRate,
      'taxRate',
      'must be a number from 0 to 1 with at most four decimals',
      taxRate,
    );
  }
}

export function assertQuantity(quantity: number): void {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    fail(BillingErrorCode.InvalidQuantity, 'quantity', 'must be a positive integer', quantity);
  }
}

export function assertWithinRange(cents: number, field: string): void {
  if (!isWithinCap(cents)) {
    fail(
      BillingErrorCode.AmountOutOfRange,
      field,
      `must be at most ${MAX_AMOUNT_TEXT}`,
      fromCents(cents),
    );
  }
}

export function assertUnitPrice(unitPrice: number): void {
  if (!Number.isFinite(unitPrice) || unitPrice < 0 || !hasAtMostTwoDecimals(unitPrice)) {
    fail(
      BillingErrorCode.InvalidAmount,
      'unitPrice',
      'must be a non-negative number with at most two decimals',
      unitPrice,
    );
  }
  assertWithinRange(toCents(unitPrice), 'unitPrice');
}

export function assertPaymentAmount(amount: number): void {
  if (!Number.isFinite(amount) || amount <= 0 || !hasAtMostTwoDecimals(amount)) {
    fail(
      BillingErrorCode.InvalidPaymentAmount,
      'paymentAmount',
      'must be greater than 0 with at most two decimals',
      amount,
    );
  }
  assertWithinRange(toCents(amount), 'paymentAmount');
}

export function assertPaymentMethod(paymentMethod: PaymentMethod): void {
  if (!Object.values(PaymentMethod).includes(paymentMethod)) {
    fail(
      BillingErrorCode.InvalidPaymentMethod,
      'paymentMethod',
      `must be one of ${Object.values(PaymentMethod).join(', ')}`,
      paymentMethod,
    );
  }
}
