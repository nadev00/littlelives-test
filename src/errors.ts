export const BillingErrorCode = {
  InvalidItems: 'INVALID_ITEMS',
  InvalidQuantity: 'INVALID_QUANTITY',
  InvalidAmount: 'INVALID_AMOUNT',
  InvalidTaxRate: 'INVALID_TAX_RATE',
  AmountOutOfRange: 'AMOUNT_OUT_OF_RANGE',
  InvalidPaymentAmount: 'INVALID_PAYMENT_AMOUNT',
  InvalidPaymentMethod: 'INVALID_PAYMENT_METHOD',
  InvalidInvoice: 'INVALID_INVOICE',
  InvoiceAlreadySettled: 'INVOICE_ALREADY_SETTLED',
  PaymentInvoiceMismatch: 'PAYMENT_INVOICE_MISMATCH',
  InvalidPayment: 'INVALID_PAYMENT',
  InvalidContext: 'INVALID_CONTEXT',
} as const;
export type BillingErrorCode = (typeof BillingErrorCode)[keyof typeof BillingErrorCode];

export class BillingError extends Error {
  readonly code: BillingErrorCode;

  constructor(code: BillingErrorCode, message: string) {
    super(message);
    this.name = 'BillingError';
    this.code = code;
  }
}
