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
import type { BillingContext, Invoice, InvoiceDetails, Payment } from './index.ts';

const selfReferring: Record<string, unknown> = {};
selfReferring.self = selfReferring;

const malformedValues: unknown[] = [
  null,
  undefined,
  0,
  -1,
  1.005,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  '',
  'text',
  true,
  5n,
  Symbol('value'),
  [],
  [null],
  {},
  selfReferring,
  new Date('not a date'),
  () => 'value',
];

const validDetails: InvoiceDetails = {
  id: 'inv-1',
  invoiceNumber: 'INV-2026-0001',
  invoiceDate: new Date('2026-12-01T00:00:00.000Z'),
  taxRate: 0.07,
  items: [{ id: 'line-1', description: 'Monthly fee', quantity: 1, unitPrice: 500 }],
};

const validContext: BillingContext = {
  now: () => new Date('2026-12-02T09:00:00.000Z'),
  newId: () => 'pay-0001',
};

function withEachFieldMalformed(record: object): unknown[] {
  const variants = Object.keys(record).flatMap((field) =>
    malformedValues.map((value) => ({ ...record, [field]: value })),
  );

  return [...malformedValues, ...variants];
}

function errorsOtherThanBillingError(attempts: Array<() => unknown>): unknown[] {
  return attempts.flatMap((attempt) => {
    try {
      attempt();

      return [];
    } catch (error) {
      return error instanceof BillingError ? [] : [error];
    }
  });
}

describe('malformed input', () => {
  const invoice = createInvoice(validDetails);
  const paid = processPayment(invoice, 100, PaymentMethod.Cash, validContext);
  const [item] = invoice.items;

  it('never makes calculateInvoiceTotal fail with anything but a BillingError', () => {
    const itemLists = [
      ...malformedValues,
      ...withEachFieldMalformed({ ...item }).map((line) => [line]),
    ];
    const attempts = [
      ...itemLists.map((items) => () => calculateInvoiceTotal(items as never, 0.07)),
      ...malformedValues.map((rate) => () => calculateInvoiceTotal([], rate as never)),
      ...malformedValues.map(
        (rate) => () => calculateInvoiceTotal(validDetails.items, rate as never),
      ),
    ];

    expect(errorsOtherThanBillingError(attempts)).toEqual([]);
  });

  it('never makes createInvoice fail with anything but a BillingError', () => {
    const attempts = withEachFieldMalformed(validDetails).map(
      (details) => () => createInvoice(details as InvoiceDetails),
    );

    expect(errorsOtherThanBillingError(attempts)).toEqual([]);
  });

  it('never makes processPayment fail with anything but a BillingError', () => {
    const invoices = [
      ...withEachFieldMalformed(invoice),
      ...withEachFieldMalformed({ ...item }).map((line) => ({ ...invoice, items: [line] })),
    ];
    const contexts = [
      ...withEachFieldMalformed(validContext),
      ...malformedValues.map((value) => ({ ...validContext, now: () => value })),
      ...malformedValues.map((value) => ({ ...validContext, newId: () => value })),
    ];
    const attempts = [
      ...invoices.map((bad) => () => processPayment(bad as Invoice, 100, PaymentMethod.Cash)),
      ...malformedValues.map((amount) => () => processPayment(invoice, amount as never, 'cash')),
      ...malformedValues.map((method) => () => processPayment(invoice, 100, method as never)),
      ...contexts.map(
        (context) => () => processPayment(invoice, 100, 'cash', context as BillingContext),
      ),
    ];

    expect(errorsOtherThanBillingError(attempts)).toEqual([]);
  });

  it('never makes generateReceipt fail with anything but a BillingError', () => {
    const invoices = [
      ...withEachFieldMalformed(paid.invoice),
      ...withEachFieldMalformed({ ...item }).map((line) => ({ ...paid.invoice, items: [line] })),
    ];
    const attempts = [
      ...withEachFieldMalformed(paid.payment).map(
        (payment) => () => generateReceipt(payment as Payment, paid.invoice),
      ),
      ...invoices.map((bad) => () => generateReceipt(paid.payment, bad as Invoice)),
    ];

    expect(errorsOtherThanBillingError(attempts)).toEqual([]);
  });
});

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
