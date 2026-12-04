import { describe, expect, it } from 'vitest';
import { BillingErrorCode } from './errors.ts';
import { processPayment } from './payment.ts';
import { billingErrorWith, invoiceOf } from './spec-support.ts';
import { InvoiceStatus, PaymentMethod, PaymentStatus } from './types.ts';
import type { BillingContext, Invoice } from './types.ts';

const paymentMoment = new Date('2026-12-31T23:30:00.000Z');
const paymentId = 'abcdef12-3456-7890-abcd-ef1234567890';

function fixedContext(): BillingContext {
  return { now: () => paymentMoment, newId: () => paymentId };
}

function singleLineInvoice(unitPrice: number): Invoice {
  return invoiceOf([{ id: 'line-1', description: 'Monthly fee', quantity: 1, unitPrice }]);
}

describe('processPayment', () => {
  describe('partial, full and overpaid payments', () => {
    it('leaves 700.00 outstanding and the invoice partially_paid after 300.00 cash on 1000.00', () => {
      const result = processPayment(
        singleLineInvoice(1000),
        300,
        PaymentMethod.Cash,
        fixedContext(),
      );

      expect(result.invoice.outstandingAmount).toBe(700);
      expect(result.invoice.status).toBe(InvoiceStatus.PartiallyPaid);
      expect(result.overpaidAmount).toBe(0);
    });

    it('settles the invoice as paid when the payment equals the outstanding amount', () => {
      const result = processPayment(
        singleLineInvoice(1000),
        1000,
        PaymentMethod.Cash,
        fixedContext(),
      );

      expect(result.invoice.outstandingAmount).toBe(0);
      expect(result.invoice.status).toBe(InvoiceStatus.Paid);
      expect(result.overpaidAmount).toBe(0);
    });

    it('follows the brief scenario: 300.00 cash, then 750.00 bank transfer overpays by 50.00', () => {
      const first = processPayment(
        singleLineInvoice(1000),
        300,
        PaymentMethod.Cash,
        fixedContext(),
      );
      const second = processPayment(first.invoice, 750, PaymentMethod.BankTransfer, fixedContext());

      expect(second.invoice.outstandingAmount).toBe(-50);
      expect(second.invoice.status).toBe(InvoiceStatus.Overpaid);
      expect(second.overpaidAmount).toBe(50);
    });

    it('refuses a third payment on the overpaid invoice with INVOICE_ALREADY_SETTLED', () => {
      const first = processPayment(
        singleLineInvoice(1000),
        300,
        PaymentMethod.Cash,
        fixedContext(),
      );
      const second = processPayment(first.invoice, 750, PaymentMethod.BankTransfer, fixedContext());

      expect(() => processPayment(second.invoice, 10, PaymentMethod.Cash, fixedContext())).toThrow(
        billingErrorWith(BillingErrorCode.InvoiceAlreadySettled, "received 'overpaid'"),
      );
    });

    it('refuses a payment on an invoice that is already paid', () => {
      const paid = processPayment(singleLineInvoice(100), 100, PaymentMethod.Cash, fixedContext());

      expect(() => processPayment(paid.invoice, 1, PaymentMethod.Cash, fixedContext())).toThrow(
        billingErrorWith(BillingErrorCode.InvoiceAlreadySettled, "received 'paid'"),
      );
    });

    it('stays exact in cents when payments of 0.10 and 0.20 settle 0.30', () => {
      const first = processPayment(singleLineInvoice(0.3), 0.1, PaymentMethod.Cash, fixedContext());
      const second = processPayment(first.invoice, 0.2, PaymentMethod.Cash, fixedContext());

      expect(first.invoice.outstandingAmount).toBe(0.2);
      expect(second.invoice.outstandingAmount).toBe(0);
      expect(second.invoice.status).toBe(InvoiceStatus.Paid);
    });

    it('accepts a payment of exactly 1,000,000,000.00 on a 999,999,999.99 invoice', () => {
      const result = processPayment(
        singleLineInvoice(999999999.99),
        1000000000,
        PaymentMethod.Cash,
        fixedContext(),
      );

      expect(result.invoice.outstandingAmount).toBe(-0.01);
      expect(result.overpaidAmount).toBe(0.01);
    });
  });

  describe('the payment record', () => {
    it('is built from the injected context, so the same inputs give the same payment', () => {
      const invoice = singleLineInvoice(1000);

      const first = processPayment(invoice, 300, PaymentMethod.Cash, fixedContext());
      const second = processPayment(invoice, 300, PaymentMethod.Cash, fixedContext());

      expect(first).toEqual(second);
      expect(first.payment).toEqual({
        id: paymentId,
        invoiceId: 'inv-1',
        paymentMethod: PaymentMethod.Cash,
        amount: 300,
        paymentDate: paymentMoment,
        referenceNumber: 'PAY-20261231-abcdef12',
        status: PaymentStatus.Completed,
      });
    });

    it('still returns an id, a date and a well-formed reference without a context', () => {
      const before = Date.now();

      const { payment } = processPayment(singleLineInvoice(1000), 300, PaymentMethod.Cash);

      expect(payment.id.length).toBeGreaterThan(8);
      expect(payment.paymentDate).toBeInstanceOf(Date);
      expect(payment.paymentDate.getTime()).toBeGreaterThanOrEqual(before);
      expect(payment.paymentDate.getTime()).toBeLessThanOrEqual(Date.now());
      expect(payment.referenceNumber).toMatch(/^PAY-\d{8}-[0-9a-f]{8}$/);
      expect(payment.referenceNumber.endsWith(payment.id.slice(0, 8))).toBe(true);
    });

    it('gives two payments made without a context different ids', () => {
      const invoice = singleLineInvoice(1000);

      const first = processPayment(invoice, 100, PaymentMethod.Cash).payment;
      const second = processPayment(invoice, 100, PaymentMethod.Cash).payment;

      expect(first.id).not.toBe(second.id);
    });

    it('accepts the literal payment method values of the brief', () => {
      const result = processPayment(singleLineInvoice(1000), 300, 'cash', fixedContext());

      expect(result.payment.paymentMethod).toBe(PaymentMethod.Cash);
      expect(
        processPayment(singleLineInvoice(1000), 300, 'bank_transfer', fixedContext()).payment
          .paymentMethod,
      ).toBe(PaymentMethod.BankTransfer);
    });
  });

  describe('the returned invoice', () => {
    it('is a new object with the same identity and lines and a new balance', () => {
      const invoice = invoiceOf(
        [{ id: 'line-1', description: 'Fee', quantity: 1, unitPrice: 500 }],
        0.07,
      );

      const result = processPayment(invoice, 100, PaymentMethod.Cash, fixedContext());

      expect(result.invoice).not.toBe(invoice);
      expect(result.invoice).toEqual({
        ...invoice,
        outstandingAmount: 435,
        status: InvoiceStatus.PartiallyPaid,
      });
    });

    it('does not change the invoice passed in and shares no references with it', () => {
      const invoice = singleLineInvoice(1000);
      const before = structuredClone(invoice);

      const result = processPayment(invoice, 300, PaymentMethod.Cash, fixedContext());

      expect(invoice).toEqual(before);
      expect(result.invoice.invoiceDate).not.toBe(invoice.invoiceDate);
      expect(result.invoice.items).not.toBe(invoice.items);
      expect(result.invoice.items[0]).not.toBe(invoice.items[0]);
    });

    it('stores a copy of the date the context returns', () => {
      const result = processPayment(
        singleLineInvoice(1000),
        300,
        PaymentMethod.Cash,
        fixedContext(),
      );

      expect(result.payment.paymentDate).not.toBe(paymentMoment);
    });
  });

  describe('rejections', () => {
    it('rejects a negative payment with INVALID_PAYMENT_AMOUNT, naming the field', () => {
      expect(() => processPayment(singleLineInvoice(1000), -50, PaymentMethod.Cash)).toThrow(
        billingErrorWith(
          BillingErrorCode.InvalidPaymentAmount,
          'paymentAmount must be greater than 0',
        ),
      );
    });

    it('rejects a payment one cent above 1,000,000,000.00 with AMOUNT_OUT_OF_RANGE', () => {
      expect(() =>
        processPayment(singleLineInvoice(1000), 1000000000.01, PaymentMethod.Cash),
      ).toThrow(billingErrorWith(BillingErrorCode.AmountOutOfRange, 'paymentAmount'));
    });

    it('rejects an unknown payment method passed by a caller without types', () => {
      expect(() => processPayment(singleLineInvoice(1000), 300, 'cheque' as PaymentMethod)).toThrow(
        billingErrorWith(BillingErrorCode.InvalidPaymentMethod, "received 'cheque'"),
      );
    });

    it('refuses any payment on a zero-amount invoice, which is paid from the start', () => {
      const invoice = singleLineInvoice(0);

      expect(invoice.status).toBe(InvoiceStatus.Paid);
      expect(() => processPayment(invoice, 10, PaymentMethod.Cash)).toThrow(
        billingErrorWith(BillingErrorCode.InvoiceAlreadySettled),
      );
    });

    it('checks the invoice first, then the amount, then the method, then the status', () => {
      const tampered = { ...singleLineInvoice(1000), status: InvoiceStatus.Paid };
      const settled = processPayment(singleLineInvoice(100), 100, PaymentMethod.Cash).invoice;

      expect(() => processPayment(tampered, -1, 'cheque' as PaymentMethod)).toThrow(
        billingErrorWith(BillingErrorCode.InvalidInvoice),
      );
      expect(() => processPayment(settled, -1, 'cheque' as PaymentMethod)).toThrow(
        billingErrorWith(BillingErrorCode.InvalidPaymentAmount),
      );
      expect(() => processPayment(settled, 5, 'cheque' as PaymentMethod)).toThrow(
        billingErrorWith(BillingErrorCode.InvalidPaymentMethod),
      );
      expect(() => processPayment(settled, 5, PaymentMethod.Cash)).toThrow(
        billingErrorWith(BillingErrorCode.InvoiceAlreadySettled),
      );
    });

    it('rejects an invoice that is not an object with INVALID_INVOICE', () => {
      expect(() => processPayment(null as unknown as Invoice, 100, PaymentMethod.Cash)).toThrow(
        billingErrorWith(BillingErrorCode.InvalidInvoice, 'invoice must be an object'),
      );
    });

    const brokenContexts: Array<{ name: string; context: unknown; problem: string }> = [
      { name: 'is null', context: null, problem: 'context must provide the functions' },
      {
        name: 'has no clock',
        context: { newId: () => paymentId },
        problem: 'context must provide the functions',
      },
      {
        name: 'has no id generator',
        context: { now: () => paymentMoment },
        problem: 'context must provide the functions',
      },
      {
        name: 'returns an invalid date',
        context: { now: () => new Date('not a date'), newId: () => paymentId },
        problem: 'context.now() must return a valid date, received Invalid Date',
      },
      {
        name: 'returns a date as text',
        context: { now: () => '2026-12-31', newId: () => paymentId },
        problem: 'context.now() must return a valid date',
      },
      {
        name: 'returns an empty id',
        context: { now: () => paymentMoment, newId: () => '' },
        problem: 'context.newId() must return a non-empty string',
      },
      {
        name: 'returns a numeric id',
        context: { now: () => paymentMoment, newId: () => 7 },
        problem: 'context.newId() must return a non-empty string, received 7',
      },
    ];

    it.each(brokenContexts)(
      'rejects a context that $name with INVALID_CONTEXT',
      ({ context, problem }) => {
        const attempt = () =>
          processPayment(
            singleLineInvoice(1000),
            100,
            PaymentMethod.Cash,
            context as BillingContext,
          );

        expect(attempt).toThrow(billingErrorWith(BillingErrorCode.InvalidContext, problem));
      },
    );

    it('checks the context after the invoice, the amount, the method and the status', () => {
      const settled = processPayment(singleLineInvoice(100), 100, PaymentMethod.Cash).invoice;
      const noContext = null as unknown as BillingContext;

      expect(() => processPayment(settled, 5, PaymentMethod.Cash, noContext)).toThrow(
        billingErrorWith(BillingErrorCode.InvoiceAlreadySettled),
      );
    });
  });
});
