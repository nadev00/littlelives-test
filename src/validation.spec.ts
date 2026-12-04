import { describe, expect, it } from 'vitest';
import { BillingErrorCode } from './errors.ts';
import { billingErrorWith } from './spec-support.ts';
import { PaymentMethod } from './types.ts';
import {
  assertItemList,
  assertPaymentAmount,
  assertPaymentMethod,
  assertQuantity,
  assertTaxRate,
  assertUnitPrice,
  assertWithinRange,
  fail,
  isNonEmptyArray,
} from './validation.ts';

describe('fail', () => {
  it('names the field, the expectation and the received value', () => {
    const rejection = {
      code: BillingErrorCode.InvalidQuantity,
      field: 'quantity',
      expectation: 'must be big',
      value: 3,
    };

    expect(() => fail(rejection)).toThrow(
      billingErrorWith(BillingErrorCode.InvalidQuantity, 'quantity must be big, received 3'),
    );
  });

  it.each([
    { value: [], shown: '[]' },
    { value: { id: 'line-1' }, shown: '{"id":"line-1"}' },
    { value: null, shown: 'null' },
    { value: undefined, shown: 'undefined' },
  ])('shows $shown for a received value of that kind', ({ value, shown }) => {
    const rejection = {
      code: BillingErrorCode.InvalidItems,
      field: 'items',
      expectation: 'must be a list',
      value,
    };

    expect(() => fail(rejection)).toThrow(
      billingErrorWith(BillingErrorCode.InvalidItems, `received ${shown}`),
    );
  });
});

describe('isNonEmptyArray', () => {
  it('is true only for an array with at least one element', () => {
    expect(isNonEmptyArray([1])).toBe(true);
    expect(isNonEmptyArray([])).toBe(false);
    expect(isNonEmptyArray(null)).toBe(false);
    expect(isNonEmptyArray('abc')).toBe(false);
  });
});

describe('assertItemList', () => {
  it('accepts a list with one item', () => {
    expect(() => assertItemList([{}])).not.toThrow();
  });

  it.each([[], null, undefined, 'items', {}])('rejects %j with INVALID_ITEMS', (items) => {
    expect(() => assertItemList(items)).toThrow(
      billingErrorWith(BillingErrorCode.InvalidItems, 'items'),
    );
  });
});

describe('assertTaxRate', () => {
  it.each([0, 0.07, 0.0725, 1])('accepts %s', (rate) => {
    expect(() => assertTaxRate(rate)).not.toThrow();
  });

  it.each([
    Number.NaN,
    Number.POSITIVE_INFINITY,
    -0.01,
    1.01,
    0.12345,
    '0.07' as unknown as number,
    null as unknown as number,
  ])('rejects %s with INVALID_TAX_RATE', (rate) => {
    expect(() => assertTaxRate(rate)).toThrow(
      billingErrorWith(BillingErrorCode.InvalidTaxRate, 'taxRate'),
    );
  });
});

describe('assertQuantity', () => {
  it.each([1, 2, 1000])('accepts %s', (quantity) => {
    expect(() => assertQuantity(quantity)).not.toThrow();
  });

  it.each([0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 2, '2' as unknown as number])(
    'rejects %s with INVALID_QUANTITY',
    (quantity) => {
      expect(() => assertQuantity(quantity)).toThrow(
        billingErrorWith(BillingErrorCode.InvalidQuantity, 'quantity must be a positive integer'),
      );
    },
  );

  it('reports the received value in the message', () => {
    expect(() => assertQuantity(1.5)).toThrow(
      billingErrorWith(
        BillingErrorCode.InvalidQuantity,
        'quantity must be a positive integer, received 1.5',
      ),
    );
  });
});

describe('assertUnitPrice', () => {
  it.each([0, 0.01, 25.5, 1000000000])('accepts %s', (unitPrice) => {
    expect(() => assertUnitPrice(unitPrice)).not.toThrow();
  });

  it.each([
    -1,
    1.005,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '5' as unknown as number,
    null as unknown as number,
  ])('rejects %s with INVALID_AMOUNT', (unitPrice) => {
    expect(() => assertUnitPrice(unitPrice)).toThrow(
      billingErrorWith(BillingErrorCode.InvalidAmount, 'unitPrice'),
    );
  });

  it('rejects one cent above the cap with AMOUNT_OUT_OF_RANGE', () => {
    expect(() => assertUnitPrice(1000000000.01)).toThrow(
      billingErrorWith(
        BillingErrorCode.AmountOutOfRange,
        'unitPrice must be at most 1000000000.00',
      ),
    );
  });
});

describe('assertPaymentAmount', () => {
  it.each([0.01, 300, 750.5, 1000000000])('accepts %s', (amount) => {
    expect(() => assertPaymentAmount(amount)).not.toThrow();
  });

  it.each([
    0,
    -5,
    10.001,
    Number.NaN,
    Number.NEGATIVE_INFINITY,
    '100' as unknown as number,
    undefined as unknown as number,
  ])('rejects %s with INVALID_PAYMENT_AMOUNT', (amount) => {
    expect(() => assertPaymentAmount(amount)).toThrow(
      billingErrorWith(BillingErrorCode.InvalidPaymentAmount, 'paymentAmount'),
    );
  });

  it('rejects one cent above the cap with AMOUNT_OUT_OF_RANGE', () => {
    expect(() => assertPaymentAmount(1000000000.01)).toThrow(
      billingErrorWith(BillingErrorCode.AmountOutOfRange, 'paymentAmount'),
    );
  });
});

describe('assertWithinRange', () => {
  it('accepts the cap and rejects one cent above it', () => {
    expect(() => assertWithinRange(100_000_000_000, 'lineTotal')).not.toThrow();
    expect(() => assertWithinRange(100_000_000_001, 'lineTotal')).toThrow(
      billingErrorWith(
        BillingErrorCode.AmountOutOfRange,
        'lineTotal must be at most 1000000000.00',
      ),
    );
  });
});

describe('assertPaymentMethod', () => {
  it.each(Object.values(PaymentMethod))('accepts %s', (method) => {
    expect(() => assertPaymentMethod(method)).not.toThrow();
  });

  it.each(['cheque', '', 'CASH', null, 5])('rejects %j with INVALID_PAYMENT_METHOD', (method) => {
    expect(() => assertPaymentMethod(method as PaymentMethod)).toThrow(
      billingErrorWith(BillingErrorCode.InvalidPaymentMethod, 'paymentMethod must be one of'),
    );
  });
});
