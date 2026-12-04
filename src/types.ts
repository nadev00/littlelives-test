export const InvoiceStatus = {
  Pending: 'pending',
  PartiallyPaid: 'partially_paid',
  Paid: 'paid',
  Overpaid: 'overpaid',
} as const;
export type InvoiceStatus = (typeof InvoiceStatus)[keyof typeof InvoiceStatus];

export const PaymentMethod = {
  Cash: 'cash',
  BankTransfer: 'bank_transfer',
} as const;
export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];

export const PaymentStatus = {
  Completed: 'completed',
} as const;
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

export interface Invoice {
  id: string;
  invoiceNumber: string;
  invoiceDate: Date;
  items: InvoiceItem[];
  totalAmount: number;
  totalTax: number;
  outstandingAmount: number;
  status: InvoiceStatus;
}

export interface InvoiceItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  taxRate: number;
  taxAmount: number;
}

export interface Payment {
  id: string;
  invoiceId: string;
  paymentMethod: PaymentMethod;
  amount: number;
  paymentDate: Date;
  referenceNumber: string;
  status: PaymentStatus;
}

export interface Receipt {
  id: string;
  paymentId: string;
  receiptNumber: string;
  receiptDate: Date;
  totalPaid: number;
  remainingBalance: number;
  items: ReceiptItem[];
}

export interface InvoiceTotals {
  items: InvoiceItem[];
  subtotal: number;
  totalTax: number;
  totalAmount: number;
}

export interface PaymentResult {
  payment: Payment;
  invoice: Invoice;
  overpaidAmount: number;
}

export interface ReceiptItem {
  invoiceItemId: string;
  description: string;
  lineAmount: number;
  amountApplied: number;
  lineOutstanding: number;
}

export type InvoiceItemInput = Pick<InvoiceItem, 'id' | 'description' | 'quantity' | 'unitPrice'>;

export interface InvoiceDetails {
  id: string;
  invoiceNumber: string;
  invoiceDate: Date;
  items: InvoiceItemInput[];
  taxRate: number;
}

export interface BillingContext {
  now: () => Date;
  newId: () => string;
}
