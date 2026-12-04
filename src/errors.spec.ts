import { describe, expect, it } from 'vitest';
import { BillingError, BillingErrorCode } from './errors.ts';

describe('BillingError', () => {
  it('is an Error that carries a stable code and a readable message', () => {
    const error = new BillingError(BillingErrorCode.InvalidAmount, 'unitPrice must be positive');

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(BillingError);
    expect(error.name).toBe('BillingError');
    expect(error.code).toBe('INVALID_AMOUNT');
    expect(error.message).toBe('unitPrice must be positive');
  });
});

describe('BillingErrorCode', () => {
  it('lists the twelve codes of the specification', () => {
    expect(Object.values(BillingErrorCode).sort()).toEqual([
      'AMOUNT_OUT_OF_RANGE',
      'INVALID_AMOUNT',
      'INVALID_CONTEXT',
      'INVALID_INVOICE',
      'INVALID_ITEMS',
      'INVALID_PAYMENT',
      'INVALID_PAYMENT_AMOUNT',
      'INVALID_PAYMENT_METHOD',
      'INVALID_QUANTITY',
      'INVALID_TAX_RATE',
      'INVOICE_ALREADY_SETTLED',
      'PAYMENT_INVOICE_MISMATCH',
    ]);
  });
});
