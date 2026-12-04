import {
  BillingError,
  PaymentMethod,
  calculateInvoiceTotal,
  createInvoice,
  generateReceipt,
  processPayment,
} from '../src/index.ts';
import type { BillingContext, Invoice, InvoiceItemInput } from '../src/index.ts';

const money = (amount: number): string => amount.toFixed(2);

function fixedContext(): BillingContext {
  const ids = ['pay-0001-aaaa', 'pay-0002-bbbb', 'pay-0003-cccc'];
  let next = 0;

  return {
    now: () => new Date('2026-12-02T09:00:00.000Z'),
    newId: () => ids[next++] ?? 'pay-overflow',
  };
}

function invoiceOf(items: InvoiceItemInput[], taxRate: number): Invoice {
  return createInvoice({
    id: 'inv-1',
    invoiceNumber: 'INV-2026-0001',
    invoiceDate: new Date('2026-12-01T00:00:00.000Z'),
    items,
    taxRate,
  });
}

console.log('Scenario 1: invoice totals at 7%');
const totals = calculateInvoiceTotal(
  [
    { id: 'line-1', description: 'Monthly fee', quantity: 1, unitPrice: 500 },
    { id: 'line-2', description: 'Meal plan', quantity: 2, unitPrice: 25.5 },
  ],
  0.07,
);
console.log(
  `subtotal ${money(totals.subtotal)}, tax ${money(totals.totalTax)}, total ${money(totals.totalAmount)}`,
);

console.log('\nScenario 2: 1000.00 invoice, two payments');
const context = fixedContext();
const invoice = invoiceOf(
  [{ id: 'line-1', description: 'Monthly fee', quantity: 1, unitPrice: 1000 }],
  0,
);
const payments = [
  { amount: 300, method: PaymentMethod.Cash },
  { amount: 750, method: PaymentMethod.BankTransfer },
];
let current = invoice;

for (const { amount, method } of payments) {
  const result = processPayment(current, amount, method, context);
  const receipt = generateReceipt(result.payment, result.invoice);
  console.log(`${receipt.receiptNumber}: paid ${money(receipt.totalPaid)} by ${method}`);
  console.log(
    `  outstanding ${money(result.invoice.outstandingAmount)}, status ${result.invoice.status}`,
  );
  console.log(`  overpaid amount ${money(result.overpaidAmount)}`);
  current = result.invoice;
}

console.log('\nScenario 3: rejected input');

try {
  processPayment(invoice, -5, PaymentMethod.Cash, context);
} catch (error) {
  if (error instanceof BillingError) {
    console.log(`${error.code}: ${error.message}`);
  }
}
