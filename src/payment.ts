import { randomUUID } from 'node:crypto';
import { BillingErrorCode } from './errors.ts';
import { fromCents, toCents } from './money.ts';
import { formatDatedReference } from './reference.ts';
import { deriveInvoiceStatus } from './status.ts';
import { InvoiceStatus, PaymentStatus } from './types.ts';
import type { BillingContext, Invoice, Payment, PaymentMethod, PaymentResult } from './types.ts';
import {
  assertConsistentInvoice,
  assertPaymentAmount,
  assertPaymentMethod,
  fail,
  isNonEmptyString,
  isRecord,
  isValidDate,
} from './validation.ts';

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

function hasContextFunctions(context: BillingContext): boolean {
  return (
    isRecord(context) && typeof context.now === 'function' && typeof context.newId === 'function'
  );
}

function assertBillingContext(context: BillingContext): void {
  if (!hasContextFunctions(context)) {
    fail({
      code: BillingErrorCode.InvalidContext,
      field: 'context',
      expectation: 'must provide the functions now and newId',
      value: context,
    });
  }
}

function createPaymentId(context: BillingContext): string {
  const id = context.newId();

  if (!isNonEmptyString(id)) {
    fail({
      code: BillingErrorCode.InvalidContext,
      field: 'context.newId()',
      expectation: 'must return a non-empty string',
      value: id,
    });
  }

  return id;
}

function readPaymentDate(context: BillingContext): Date {
  const now = context.now();

  if (!isValidDate(now)) {
    fail({
      code: BillingErrorCode.InvalidContext,
      field: 'context.now()',
      expectation: 'must return a valid date',
      value: now,
    });
  }

  return new Date(now);
}

function createPayment({ invoice, amount, paymentMethod, context }: PaymentDetails): Payment {
  assertBillingContext(context);
  const id = createPaymentId(context);
  const paymentDate = readPaymentDate(context);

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
