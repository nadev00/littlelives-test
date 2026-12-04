import { InvoiceStatus } from './types.ts';

export function deriveInvoiceStatus(totalCents: number, outstandingCents: number): InvoiceStatus {
  if (outstandingCents < 0) {
    return InvoiceStatus.Overpaid;
  }

  if (outstandingCents === 0) {
    return InvoiceStatus.Paid;
  }

  if (outstandingCents === totalCents) {
    return InvoiceStatus.Pending;
  }

  return InvoiceStatus.PartiallyPaid;
}
