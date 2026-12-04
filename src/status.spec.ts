import { describe, expect, it } from 'vitest';
import { deriveInvoiceStatus } from './status.ts';
import { InvoiceStatus } from './types.ts';

describe('deriveInvoiceStatus', () => {
  it.each([
    { total: 100000, outstanding: 100000, expected: InvoiceStatus.Pending },
    { total: 100000, outstanding: 70000, expected: InvoiceStatus.PartiallyPaid },
    { total: 100000, outstanding: 1, expected: InvoiceStatus.PartiallyPaid },
    { total: 100000, outstanding: 0, expected: InvoiceStatus.Paid },
    { total: 0, outstanding: 0, expected: InvoiceStatus.Paid },
    { total: 100000, outstanding: -5000, expected: InvoiceStatus.Overpaid },
    { total: 0, outstanding: -1, expected: InvoiceStatus.Overpaid },
  ])(
    'gives $expected for total $total and outstanding $outstanding cents',
    ({ total, outstanding, expected }) => {
      expect(deriveInvoiceStatus(total, outstanding)).toBe(expected);
    },
  );
});
