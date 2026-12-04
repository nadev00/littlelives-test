import { describe, expect, it } from 'vitest';
import { BillingErrorCode } from './errors.ts';
import { sumInCents, toCents } from './money.ts';
import { processPayment } from './payment.ts';
import { generateReceipt } from './receipt.ts';
import { billingErrorWith, invoiceOf } from './spec-support.ts';
import { InvoiceStatus, PaymentMethod } from './types.ts';
import type { BillingContext, Invoice, Payment, Receipt } from './types.ts';

const paymentMoment = new Date('2026-12-02T09:15:00.000Z');

function contextWithId(newId: string): BillingContext {
  return { now: () => paymentMoment, newId: () => newId };
}

function twoLineInvoice(): Invoice {
  return invoiceOf(
    [
      { id: 'line-1', description: 'Monthly fee', quantity: 1, unitPrice: 500 },
      { id: 'line-2', description: 'Meal plan', quantity: 2, unitPrice: 25.5 },
    ],
    0.07,
  );
}

function oneLineInvoice(unitPrice: number): Invoice {
  return invoiceOf([{ id: 'line-1', description: 'Monthly fee', quantity: 1, unitPrice }], 0);
}

function appliedAmounts(receipt: Receipt): number[] {
  return receipt.items.map((item) => item.amountApplied);
}

function outstandingAmounts(receipt: Receipt): number[] {
  return receipt.items.map((item) => item.lineOutstanding);
}

describe('generateReceipt', () => {
  describe('the receipt document', () => {
    it('derives id, number and date from the payment and reports the payment and the balance', () => {
      const result = processPayment(
        twoLineInvoice(),
        300,
        PaymentMethod.Cash,
        contextWithId('abcdef12-3456'),
      );

      const receipt = generateReceipt(result.payment, result.invoice);

      expect(receipt.id).toBe('receipt-abcdef12-3456');
      expect(receipt.paymentId).toBe('abcdef12-3456');
      expect(receipt.receiptNumber).toBe('RCP-20261202-abcdef12');
      expect(receipt.receiptDate).toEqual(paymentMoment);
      expect(receipt.receiptDate).not.toBe(result.payment.paymentDate);
      expect(receipt.totalPaid).toBe(300);
      expect(receipt.remainingBalance).toBe(289.57);
    });

    it('lists every invoice line with its description, its amount and what is left', () => {
      const result = processPayment(
        twoLineInvoice(),
        300,
        PaymentMethod.Cash,
        contextWithId('p-1'),
      );

      const receipt = generateReceipt(result.payment, result.invoice);

      expect(receipt.items).toEqual([
        {
          invoiceItemId: 'line-1',
          description: 'Monthly fee',
          lineAmount: 535,
          amountApplied: 300,
          lineOutstanding: 235,
        },
        {
          invoiceItemId: 'line-2',
          description: 'Meal plan',
          lineAmount: 54.57,
          amountApplied: 0,
          lineOutstanding: 54.57,
        },
      ]);
    });

    it('returns deeply equal receipts when called twice with the same arguments', () => {
      const result = processPayment(
        twoLineInvoice(),
        300,
        PaymentMethod.Cash,
        contextWithId('p-1'),
      );

      const first = generateReceipt(result.payment, result.invoice);
      const second = generateReceipt(result.payment, result.invoice);

      expect(second).toEqual(first);
      expect(second).not.toBe(first);
    });

    it('does not change the payment or the invoice', () => {
      const result = processPayment(
        twoLineInvoice(),
        300,
        PaymentMethod.Cash,
        contextWithId('p-1'),
      );
      const paymentBefore = structuredClone(result.payment);
      const invoiceBefore = structuredClone(result.invoice);

      generateReceipt(result.payment, result.invoice);

      expect(result.payment).toEqual(paymentBefore);
      expect(result.invoice).toEqual(invoiceBefore);
    });
  });

  describe('allocation first in, first out across several payments', () => {
    it('pays 300.00 then 289.57 on lines of 535.00 and 54.57 as 300.00/0.00 then 235.00/54.57', () => {
      const first = processPayment(twoLineInvoice(), 300, PaymentMethod.Cash, contextWithId('p-1'));
      const second = processPayment(
        first.invoice,
        289.57,
        PaymentMethod.BankTransfer,
        contextWithId('p-2'),
      );

      const firstReceipt = generateReceipt(first.payment, first.invoice);
      const secondReceipt = generateReceipt(second.payment, second.invoice);

      expect(appliedAmounts(firstReceipt)).toEqual([300, 0]);
      expect(firstReceipt.remainingBalance).toBe(289.57);
      expect(appliedAmounts(secondReceipt)).toEqual([235, 54.57]);
      expect(outstandingAmounts(secondReceipt)).toEqual([0, 0]);
      expect(secondReceipt.remainingBalance).toBe(0);
    });

    it('spreads one payment over several lines when it clears the first line', () => {
      const result = processPayment(
        twoLineInvoice(),
        550,
        PaymentMethod.Cash,
        contextWithId('p-1'),
      );

      const receipt = generateReceipt(result.payment, result.invoice);

      expect(appliedAmounts(receipt)).toEqual([535, 15]);
      expect(outstandingAmounts(receipt)).toEqual([0, 39.57]);
    });

    it('applies the payment minus the overpaid excess when the last payment overpays', () => {
      const first = processPayment(twoLineInvoice(), 300, PaymentMethod.Cash, contextWithId('p-1'));
      const second = processPayment(first.invoice, 300, PaymentMethod.Cash, contextWithId('p-2'));

      const receipt = generateReceipt(second.payment, second.invoice);

      expect(second.overpaidAmount).toBe(10.43);
      expect(appliedAmounts(receipt)).toEqual([235, 54.57]);
      expect(sumInCents(appliedAmounts(receipt))).toBe(toCents(300 - second.overpaidAmount));
      expect(outstandingAmounts(receipt)).toEqual([0, 0]);
      expect(receipt.totalPaid).toBe(300);
      expect(receipt.remainingBalance).toBe(-10.43);
    });

    it('reports a negative remaining balance and the full excess for the 750.00 payment on 1000.00', () => {
      const first = processPayment(
        oneLineInvoice(1000),
        300,
        PaymentMethod.Cash,
        contextWithId('p-1'),
      );
      const second = processPayment(
        first.invoice,
        750,
        PaymentMethod.BankTransfer,
        contextWithId('p-2'),
      );

      const receipt = generateReceipt(second.payment, second.invoice);

      expect(receipt.remainingBalance).toBe(-50);
      expect(appliedAmounts(receipt)).toEqual([700]);
      expect(outstandingAmounts(receipt)).toEqual([0]);
    });

    it('continues where the previous payment stopped over three payments', () => {
      const first = processPayment(twoLineInvoice(), 500, PaymentMethod.Cash, contextWithId('p-1'));
      const second = processPayment(first.invoice, 40, PaymentMethod.Cash, contextWithId('p-2'));
      const third = processPayment(second.invoice, 49.57, PaymentMethod.Cash, contextWithId('p-3'));

      expect(outstandingAmounts(generateReceipt(first.payment, first.invoice))).toEqual([
        35, 54.57,
      ]);
      expect(appliedAmounts(generateReceipt(second.payment, second.invoice))).toEqual([35, 5]);
      expect(appliedAmounts(generateReceipt(third.payment, third.invoice))).toEqual([0, 49.57]);
      expect(third.invoice.status).toBe(InvoiceStatus.Paid);
    });
  });

  describe('rejections', () => {
    function paidInvoiceWithPayment(): { payment: Payment; invoice: Invoice } {
      const result = processPayment(
        twoLineInvoice(),
        300,
        PaymentMethod.Cash,
        contextWithId('p-1'),
      );

      return { payment: result.payment, invoice: result.invoice };
    }

    it('rejects a payment that belongs to another invoice with PAYMENT_INVOICE_MISMATCH', () => {
      const { payment, invoice } = paidInvoiceWithPayment();

      expect(() => generateReceipt({ ...payment, invoiceId: 'inv-2' }, invoice)).toThrow(
        billingErrorWith(BillingErrorCode.PaymentInvoiceMismatch, "received 'inv-2'"),
      );
    });

    it('rejects a payment that was not applied to this invoice state: too large for what was paid', () => {
      const { payment } = paidInvoiceWithPayment();
      const untouched = twoLineInvoice();

      expect(() => generateReceipt(payment, untouched)).toThrow(
        billingErrorWith(BillingErrorCode.PaymentInvoiceMismatch, 'does not fit the invoice state'),
      );
    });

    it('rejects a payment too small to have produced an already settled invoice state', () => {
      const first = processPayment(
        oneLineInvoice(1000),
        300,
        PaymentMethod.Cash,
        contextWithId('p-1'),
      );
      const second = processPayment(first.invoice, 750, PaymentMethod.Cash, contextWithId('p-2'));

      expect(() => generateReceipt({ ...second.payment, amount: 10 }, second.invoice)).toThrow(
        billingErrorWith(BillingErrorCode.PaymentInvoiceMismatch),
      );
    });

    it('rejects a payment one cent larger than everything paid on the invoice', () => {
      const { payment, invoice } = paidInvoiceWithPayment();

      expect(() => generateReceipt({ ...payment, amount: 300.01 }, invoice)).toThrow(
        billingErrorWith(BillingErrorCode.PaymentInvoiceMismatch, 'would be -0.01'),
      );
    });

    it('rejects a payment equal to the overpaid excess, as the invoice was settled before it', () => {
      const first = processPayment(
        oneLineInvoice(1000),
        300,
        PaymentMethod.Cash,
        contextWithId('p-1'),
      );
      const second = processPayment(first.invoice, 750, PaymentMethod.Cash, contextWithId('p-2'));

      expect(() => generateReceipt({ ...second.payment, amount: 50 }, second.invoice)).toThrow(
        billingErrorWith(BillingErrorCode.PaymentInvoiceMismatch, 'would be 1000'),
      );
    });

    it('rejects any payment on a zero-amount invoice', () => {
      const invoice = oneLineInvoice(0);
      const payment: Payment = {
        ...paidInvoiceWithPayment().payment,
        invoiceId: invoice.id,
        amount: 10,
      };

      expect(() => generateReceipt(payment, invoice)).toThrow(
        billingErrorWith(BillingErrorCode.PaymentInvoiceMismatch),
      );
    });

    it('rejects a payment amount of zero with INVALID_PAYMENT_AMOUNT', () => {
      const { payment, invoice } = paidInvoiceWithPayment();

      expect(() => generateReceipt({ ...payment, amount: 0 }, invoice)).toThrow(
        billingErrorWith(BillingErrorCode.InvalidPaymentAmount, 'received 0'),
      );
    });

    it('rejects an invoice whose status does not match its amounts with INVALID_INVOICE', () => {
      const { payment, invoice } = paidInvoiceWithPayment();

      expect(() => generateReceipt(payment, { ...invoice, status: InvoiceStatus.Paid })).toThrow(
        billingErrorWith(BillingErrorCode.InvalidInvoice, 'status'),
      );
    });

    it.each([
      { name: 'is null', tampered: () => null, problem: 'payment must be an object' },
      {
        name: 'has an empty id',
        tampered: () => ({ ...paidInvoiceWithPayment().payment, id: '' }),
        problem: 'payment id must be a non-empty string',
      },
      {
        name: 'has a numeric id',
        tampered: () => ({ ...paidInvoiceWithPayment().payment, id: 12345678 }),
        problem: 'payment id must be a non-empty string, received 12345678',
      },
      {
        name: 'has an invalid date',
        tampered: () => ({
          ...paidInvoiceWithPayment().payment,
          paymentDate: new Date('not a date'),
        }),
        problem: 'payment paymentDate must be a valid date, received Invalid Date',
      },
      {
        name: 'has a date given as text',
        tampered: () => ({ ...paidInvoiceWithPayment().payment, paymentDate: '2026-12-02' }),
        problem: 'payment paymentDate must be a valid date',
      },
    ])('rejects a payment that $name with INVALID_PAYMENT', ({ tampered, problem }) => {
      const { invoice } = paidInvoiceWithPayment();

      expect(() => generateReceipt(tampered() as unknown as Payment, invoice)).toThrow(
        billingErrorWith(BillingErrorCode.InvalidPayment, problem),
      );
    });

    it('checks the invoice, then the payment record, its amount, its invoice and its fit', () => {
      const { payment, invoice } = paidInvoiceWithPayment();
      const tamperedInvoice = { ...invoice, status: InvoiceStatus.Paid };
      const broken = { ...payment, id: '', amount: -1, invoiceId: 'inv-2' };

      expect(() => generateReceipt(broken, tamperedInvoice)).toThrow(
        billingErrorWith(BillingErrorCode.InvalidInvoice),
      );
      expect(() => generateReceipt(broken, invoice)).toThrow(
        billingErrorWith(BillingErrorCode.InvalidPayment),
      );
      expect(() => generateReceipt({ ...broken, id: 'p-1' }, invoice)).toThrow(
        billingErrorWith(BillingErrorCode.InvalidPaymentAmount),
      );
      expect(() => generateReceipt({ ...broken, id: 'p-1', amount: 900 }, invoice)).toThrow(
        billingErrorWith(BillingErrorCode.PaymentInvoiceMismatch, 'must match the invoice id'),
      );
      expect(() => generateReceipt({ ...payment, amount: 900 }, invoice)).toThrow(
        billingErrorWith(BillingErrorCode.PaymentInvoiceMismatch, 'does not fit'),
      );
    });
  });
});
