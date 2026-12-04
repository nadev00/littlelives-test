import { describe, expect, it } from 'vitest';
import {
  BillingError,
  BillingErrorCode,
  InvoiceStatus,
  PaymentMethod,
  PaymentStatus,
  calculateInvoiceTotal,
  createInvoice,
  generateReceipt,
  processPayment,
} from './index.ts';

describe('public API', () => {
  it('runs the complete flow: invoice, two payments and a receipt for each', () => {
    const invoice = createInvoice({
      id: 'inv-1',
      invoiceNumber: 'INV-2026-0001',
      invoiceDate: new Date('2026-12-01T00:00:00.000Z'),
      taxRate: 0.07,
      items: [
        { id: 'line-1', description: 'Monthly fee', quantity: 1, unitPrice: 500 },
        { id: 'line-2', description: 'Meal plan', quantity: 2, unitPrice: 25.5 },
      ],
    });

    const first = processPayment(invoice, 300, PaymentMethod.Cash);
    const firstReceipt = generateReceipt(first.payment, first.invoice);
    const second = processPayment(first.invoice, 289.57, PaymentMethod.BankTransfer);
    const secondReceipt = generateReceipt(second.payment, second.invoice);

    expect(invoice.totalAmount).toBe(589.57);
    expect(invoice.status).toBe(InvoiceStatus.Pending);
    expect(first.payment.status).toBe(PaymentStatus.Completed);
    expect(first.invoice.status).toBe(InvoiceStatus.PartiallyPaid);
    expect(firstReceipt.remainingBalance).toBe(289.57);
    expect(second.invoice.status).toBe(InvoiceStatus.Paid);
    expect(secondReceipt.remainingBalance).toBe(0);
    expect(secondReceipt.receiptNumber).not.toBe(firstReceipt.receiptNumber);
  });

  it('reports invalid input as a BillingError with a code from BillingErrorCode', () => {
    const attempt = () => calculateInvoiceTotal([], 0.07);

    expect(attempt).toThrow(BillingError);
    expect(attempt).toThrow(expect.objectContaining({ code: BillingErrorCode.InvalidItems }));
  });
});
