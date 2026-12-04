import { BillingErrorCode } from './errors.ts';
import { fromCents, toCents } from './money.ts';
import { formatDatedReference } from './reference.ts';
import type { Invoice, InvoiceItem, Payment, Receipt, ReceiptItem } from './types.ts';
import {
  assertConsistentInvoice,
  assertPaymentAmount,
  fail,
  isNonEmptyString,
  isRecord,
  isValidDate,
} from './validation.ts';

const RECEIPT_ID_PREFIX = 'receipt-';
const RECEIPT_NUMBER_PREFIX = 'RCP';

interface Allocation {
  items: InvoiceItem[];
  paidBeforeCents: number;
  paymentCents: number;
}

function toLineCents(item: InvoiceItem): number {
  return toCents(item.lineTotal) + toCents(item.taxAmount);
}

function assertPaymentRecord(payment: Payment): void {
  if (!isRecord(payment)) {
    fail({
      code: BillingErrorCode.InvalidPayment,
      field: 'payment',
      expectation: 'must be an object',
      value: payment,
    });
  }

  if (!isNonEmptyString(payment.id)) {
    fail({
      code: BillingErrorCode.InvalidPayment,
      field: 'payment id',
      expectation: 'must be a non-empty string',
      value: payment.id,
    });
  }

  if (!isValidDate(payment.paymentDate)) {
    fail({
      code: BillingErrorCode.InvalidPayment,
      field: 'payment paymentDate',
      expectation: 'must be a valid date',
      value: payment.paymentDate,
    });
  }
}

function assertPaymentBelongsToInvoice(payment: Payment, invoice: Invoice): void {
  if (payment.invoiceId !== invoice.id) {
    fail({
      code: BillingErrorCode.PaymentInvoiceMismatch,
      field: 'payment invoiceId',
      expectation: `must match the invoice id ${invoice.id}`,
      value: payment.invoiceId,
    });
  }
}

function findPaidBeforeCents(payment: Payment, invoice: Invoice): number {
  const totalCents = toCents(invoice.totalAmount);
  const paidBeforeCents = totalCents - toCents(invoice.outstandingAmount) - toCents(payment.amount);

  if (paidBeforeCents < 0 || paidBeforeCents >= totalCents) {
    fail({
      code: BillingErrorCode.PaymentInvoiceMismatch,
      field: 'payment amount',
      expectation: `does not fit the invoice state, the amount paid before it would be ${fromCents(paidBeforeCents)}`,
      value: payment.amount,
    });
  }

  return paidBeforeCents;
}

function allocatePayment({ items, paidBeforeCents, paymentCents }: Allocation): ReceiptItem[] {
  let unassignedPaidBefore = paidBeforeCents;
  let unassignedPayment = paymentCents;

  return items.map((item) => {
    const lineCents = toLineCents(item);
    const receivedBeforeCents = Math.min(lineCents, unassignedPaidBefore);
    unassignedPaidBefore -= receivedBeforeCents;
    const appliedCents = Math.min(lineCents - receivedBeforeCents, unassignedPayment);
    unassignedPayment -= appliedCents;

    return {
      invoiceItemId: item.id,
      description: item.description,
      lineAmount: fromCents(lineCents),
      amountApplied: fromCents(appliedCents),
      lineOutstanding: fromCents(lineCents - receivedBeforeCents - appliedCents),
    };
  });
}

export function generateReceipt(payment: Payment, invoice: Invoice): Receipt {
  assertConsistentInvoice(invoice);
  assertPaymentRecord(payment);
  assertPaymentAmount(payment.amount);
  assertPaymentBelongsToInvoice(payment, invoice);
  const items = allocatePayment({
    items: invoice.items,
    paidBeforeCents: findPaidBeforeCents(payment, invoice),
    paymentCents: toCents(payment.amount),
  });

  return {
    id: `${RECEIPT_ID_PREFIX}${payment.id}`,
    paymentId: payment.id,
    receiptNumber: formatDatedReference({
      prefix: RECEIPT_NUMBER_PREFIX,
      date: payment.paymentDate,
      id: payment.id,
    }),
    receiptDate: new Date(payment.paymentDate),
    totalPaid: payment.amount,
    remainingBalance: invoice.outstandingAmount,
    items,
  };
}
