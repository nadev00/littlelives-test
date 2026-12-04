import { BillingErrorCode } from './errors.ts';
import { assertConsistentInvoice } from './invoice.ts';
import { fromCents, toCents } from './money.ts';
import { formatDatedReference } from './reference.ts';
import type { Invoice, InvoiceItem, Payment, Receipt, ReceiptItem } from './types.ts';
import { assertPaymentAmount, fail } from './validation.ts';

const RECEIPT_ID_PREFIX = 'receipt-';
const RECEIPT_NUMBER_PREFIX = 'RCP';

function toLineCents(item: InvoiceItem): number {
  return toCents(item.lineTotal) + toCents(item.taxAmount);
}

function assertPaymentBelongsToInvoice(payment: Payment, invoice: Invoice): void {
  if (payment.invoiceId !== invoice.id) {
    fail(
      BillingErrorCode.PaymentInvoiceMismatch,
      'payment invoiceId',
      `must match the invoice id ${invoice.id}`,
      payment.invoiceId,
    );
  }
}

function findPaidBeforeCents(payment: Payment, invoice: Invoice): number {
  const totalCents = toCents(invoice.totalAmount);
  const paidBeforeCents = totalCents - toCents(invoice.outstandingAmount) - toCents(payment.amount);
  if (paidBeforeCents < 0 || paidBeforeCents >= totalCents) {
    fail(
      BillingErrorCode.PaymentInvoiceMismatch,
      'payment amount',
      `does not fit the invoice state, the amount paid before it would be ${fromCents(paidBeforeCents)}`,
      payment.amount,
    );
  }
  return paidBeforeCents;
}

function allocatePayment(
  items: InvoiceItem[],
  paidBeforeCents: number,
  paymentCents: number,
): ReceiptItem[] {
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
  assertPaymentAmount(payment.amount);
  assertPaymentBelongsToInvoice(payment, invoice);
  const items = allocatePayment(
    invoice.items,
    findPaidBeforeCents(payment, invoice),
    toCents(payment.amount),
  );
  return {
    id: `${RECEIPT_ID_PREFIX}${payment.id}`,
    paymentId: payment.id,
    receiptNumber: formatDatedReference(RECEIPT_NUMBER_PREFIX, payment.paymentDate, payment.id),
    receiptDate: new Date(payment.paymentDate),
    totalPaid: payment.amount,
    remainingBalance: invoice.outstandingAmount,
    items,
  };
}
