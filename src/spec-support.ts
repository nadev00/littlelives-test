import { expect } from 'vitest';
import type { BillingErrorCode } from './errors.ts';
import { createInvoice } from './invoice.ts';
import type { Invoice, InvoiceItemInput } from './types.ts';

export function billingErrorWith(code: BillingErrorCode, messagePart = '') {
  return expect.objectContaining({ code, message: expect.stringContaining(messagePart) });
}

export function invoiceOf(items: InvoiceItemInput[], taxRate = 0): Invoice {
  return createInvoice({
    id: 'inv-1',
    invoiceNumber: 'INV-2026-0001',
    invoiceDate: new Date('2026-12-01T00:00:00.000Z'),
    items,
    taxRate,
  });
}
