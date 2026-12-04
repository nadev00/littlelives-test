import { randomUUID } from 'node:crypto';
import { BillingErrorCode } from './errors.ts';
import { assertConsistentInvoice, deriveInvoiceStatus } from './invoice.ts';
import { fromCents, toCents } from './money.ts';
import { formatDatedReference } from './reference.ts';
import { InvoiceStatus, PaymentStatus } from './types.ts';
import type { BillingContext, Invoice, Payment, PaymentMethod, PaymentResult } from './types.ts';
import { assertPaymentAmount, assertPaymentMethod, fail } from './validation.ts';

const PAYMENT_REFERENCE_PREFIX = 'PAY';

const defaultContext: BillingContext = {
  now: () => new Date(),
  newId: () => randomUUID(),
};

interface PaymentDetails {
  invoice: Invoice;
  amount: number;
  paymentMethod: PaymentMethod;
  context: BillingContext;
}

function assertInvoiceAcceptsPayment(invoice: Invoice): void {
  if (invoice.status === InvoiceStatus.Paid || invoice.status === InvoiceStatus.Overpaid) {
    fail({
      code: BillingErrorCode.InvoiceAlreadySettled,
      field: 'invoice status',
      expectation: 'must allow further payments',
      value: invoice.status,
    });
  }
}

function createPayment({ invoice, amount, paymentMethod, context }: PaymentDetails): Payment {
  const id = context.newId();
  const paymentDate = new Date(context.now());

  return {
    id,
    invoiceId: invoice.id,
    paymentMethod,
    amount,
    paymentDate,
    referenceNumber: formatDatedReference({
      prefix: PAYMENT_REFERENCE_PREFIX,
      date: paymentDate,
      id,
    }),
    status: PaymentStatus.Completed,
  };
}

function applyPaymentToInvoice(invoice: Invoice, outstandingCents: number): Invoice {
  return {
    ...invoice,
    invoiceDate: new Date(invoice.invoiceDate),
    items: invoice.items.map((item) => ({ ...item })),
    outstandingAmount: fromCents(outstandingCents),
    status: deriveInvoiceStatus(toCents(invoice.totalAmount), outstandingCents),
  };
}

export function processPayment(
  invoice: Invoice,
  paymentAmount: number,
  paymentMethod: PaymentMethod,
  context: BillingContext = defaultContext,
): PaymentResult {
  assertConsistentInvoice(invoice);
  assertPaymentAmount(paymentAmount);
  assertPaymentMethod(paymentMethod);
  assertInvoiceAcceptsPayment(invoice);
  const outstandingCents = toCents(invoice.outstandingAmount) - toCents(paymentAmount);

  return {
    payment: createPayment({ invoice, amount: paymentAmount, paymentMethod, context }),
    invoice: applyPaymentToInvoice(invoice, outstandingCents),
    overpaidAmount: fromCents(Math.max(0, -outstandingCents)),
  };
}
