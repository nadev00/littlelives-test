import { calculateTaxCents, fromCents, sumInCents, toCents } from './money.ts';
import { deriveInvoiceStatus } from './status.ts';
import type {
  Invoice,
  InvoiceDetails,
  InvoiceItem,
  InvoiceItemInput,
  InvoiceTotals,
} from './types.ts';
import {
  assertInvoiceIdentity,
  assertItem,
  assertItemList,
  assertQuantity,
  assertTaxRate,
  assertUnitPrice,
  assertWithinRange,
} from './validation.ts';

function buildInvoiceItem(item: InvoiceItemInput, taxRate: number): InvoiceItem {
  assertItem(item);
  assertQuantity(item.quantity);
  assertUnitPrice(item.unitPrice);
  const lineCents = item.quantity * toCents(item.unitPrice);
  assertWithinRange(lineCents, 'lineTotal');

  return {
    id: item.id,
    description: item.description,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    lineTotal: fromCents(lineCents),
    taxRate,
    taxAmount: fromCents(calculateTaxCents(lineCents, taxRate)),
  };
}

export function calculateInvoiceTotal(items: InvoiceItemInput[], taxRate: number): InvoiceTotals {
  assertItemList(items);
  assertTaxRate(taxRate);
  const lines = Array.from(items, (item) => buildInvoiceItem(item, taxRate));
  const subtotalCents = sumInCents(lines.map((line) => line.lineTotal));
  const totalTaxCents = sumInCents(lines.map((line) => line.taxAmount));
  assertWithinRange(subtotalCents + totalTaxCents, 'totalAmount');

  return {
    items: lines,
    subtotal: fromCents(subtotalCents),
    totalTax: fromCents(totalTaxCents),
    totalAmount: fromCents(subtotalCents + totalTaxCents),
  };
}

export function createInvoice(details: InvoiceDetails): Invoice {
  assertInvoiceIdentity(details);
  const totals = calculateInvoiceTotal(details.items, details.taxRate);
  const totalCents = toCents(totals.totalAmount);

  return {
    id: details.id,
    invoiceNumber: details.invoiceNumber,
    invoiceDate: new Date(details.invoiceDate),
    items: totals.items,
    totalAmount: totals.totalAmount,
    totalTax: totals.totalTax,
    outstandingAmount: totals.totalAmount,
    status: deriveInvoiceStatus(totalCents, totalCents),
  };
}
