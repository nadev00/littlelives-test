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

function assertInvoiceAcceptsPayment(invoice: Invoice): void {
  if (invoice.status === InvoiceStatus.Paid || invoice.status === InvoiceStatus.Overpaid) {
    fail(
      BillingErrorCode.InvoiceAlreadySettled,
      'invoice status',
      'must allow further payments',
      invoice.status,
    );
  }
}

function createPayment(
  invoice: Invoice,
  amount: number,
  paymentMethod: PaymentMethod,
  context: BillingContext,
): Payment {
  const id = context.newId();
  const paymentDate = new Date(context.now());
  return {
    id,
    invoiceId: invoice.id,
    paymentMethod,
    amount,
    paymentDate,
    referenceNumber: formatDatedReference(PAYMENT_REFERENCE_PREFIX, paymentDate, id),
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
    payment: createPayment(invoice, paymentAmount, paymentMethod, context),
    invoice: applyPaymentToInvoice(invoice, outstandingCents),
    overpaidAmount: fromCents(Math.max(0, -outstandingCents)),
  };
}
