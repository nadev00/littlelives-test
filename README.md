# Invoice, payment and receipt library

A small TypeScript library for school fee billing. It does three things:

1. `calculateInvoiceTotal` computes line totals, tax and the invoice total.
2. `processPayment` records a payment against an invoice (partial, full or overpaid).
3. `generateReceipt` shows how a payment was allocated across the invoice lines.

There is no framework, no database and no build step. Every function is a pure
calculation: it takes plain objects, returns new plain objects and never
changes its inputs. Storage, HTTP and authentication belong to the caller.

This README is the specification the code and the tests follow.

## Quick start

Requirements: Node.js 22.18 or newer. `nvm use` selects Node 24.

```sh
npm install
npm test            # unit tests
npm run test:cov    # unit tests with coverage for src/
npm run typecheck   # tsc, no output files
npm run lint        # oxlint, warnings fail
npm run example     # runnable example
```

Node runs the `.ts` files directly through its built-in type stripping, so
there is nothing to compile.

`npm run example` walks through the scenarios of the brief and prints:

```
Scenario 1: invoice totals at 7%
subtotal 551.00, tax 38.57, total 589.57

Scenario 2: 1000.00 invoice, two payments
RCP-20261202-pay-0001: paid 300.00 by cash
  outstanding 700.00, status partially_paid
  overpaid amount 0.00
RCP-20261202-pay-0002: paid 750.00 by bank_transfer
  outstanding -50.00, status overpaid
  overpaid amount 50.00

Scenario 3: rejected input
INVALID_PAYMENT_AMOUNT: paymentAmount must be greater than 0 with at most two decimals, received -5
```

## API

```ts
function calculateInvoiceTotal(items: InvoiceItemInput[], taxRate: number): InvoiceTotals;
function createInvoice(details: InvoiceDetails): Invoice;
function processPayment(
  invoice: Invoice,
  paymentAmount: number,
  paymentMethod: PaymentMethod,
  context?: BillingContext,
): PaymentResult;
function generateReceipt(payment: Payment, invoice: Invoice): Receipt;
```

A complete flow:

```ts
const invoice = createInvoice({
  id: 'inv-1',
  invoiceNumber: 'INV-2026-0001',
  invoiceDate: new Date('2026-12-01'),
  taxRate: 0.07,
  items: [
    { id: 'line-1', description: 'Monthly fee', quantity: 1, unitPrice: 500 },
    { id: 'line-2', description: 'Meal plan', quantity: 2, unitPrice: 25.5 },
  ],
});

const first = processPayment(invoice, 300, PaymentMethod.Cash);
const firstReceipt = generateReceipt(first.payment, first.invoice);

const second = processPayment(first.invoice, 289.57, PaymentMethod.BankTransfer);
const secondReceipt = generateReceipt(second.payment, second.invoice);
```

`createInvoice` is not one of the three required functions. It exists because
something has to turn totals into an `Invoice` whose `outstandingAmount` and
`status` are consistent, and that rule should live in one place.

## Types

`Invoice`, `InvoiceItem`, `Payment` and `Receipt` are used exactly as given in
the brief. The brief names six more types without defining them. They are
designed as follows.

```ts
const InvoiceStatus = {
  Pending: 'pending',
  PartiallyPaid: 'partially_paid',
  Paid: 'paid',
  Overpaid: 'overpaid',
} as const;
type InvoiceStatus = (typeof InvoiceStatus)[keyof typeof InvoiceStatus];

const PaymentMethod = {
  Cash: 'cash',
  BankTransfer: 'bank_transfer',
} as const;
type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];

const PaymentStatus = {
  Completed: 'completed',
} as const;
type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

interface InvoiceTotals {
  items: InvoiceItem[];
  subtotal: number;
  totalTax: number;
  totalAmount: number;
}

interface PaymentResult {
  payment: Payment;
  invoice: Invoice;
  overpaidAmount: number;
}

interface ReceiptItem {
  invoiceItemId: string;
  description: string;
  lineAmount: number;
  amountApplied: number;
  lineOutstanding: number;
}
```

Supporting types:

```ts
type InvoiceItemInput = Pick<InvoiceItem, 'id' | 'description' | 'quantity' | 'unitPrice'>;

interface InvoiceDetails {
  id: string;
  invoiceNumber: string;
  invoiceDate: Date;
  items: InvoiceItemInput[];
  taxRate: number;
}

interface BillingContext {
  now: () => Date;
  newId: () => string;
}
```

Notes on these choices:

- Each fixed set of values is a constant object with a type of the same name.
  Code refers to `PaymentMethod.Cash` instead of repeating a string,
  `Object.values(PaymentMethod)` drives the run-time check, and the literal
  `'cash'` from the brief is still accepted. A TypeScript `enum` was not used:
  Node cannot run one without a compile step, and a string `enum` rejects the
  literal values the brief uses.
- `PaymentStatus` has one value. The library records money that has already
  been received, and an invalid payment throws instead of producing a failed
  record. `pending`, `failed` and `refunded` belong to a payment gateway
  integration, which is out of scope.
- `InvoiceItemInput` is a supertype of `InvoiceItem`. The brief's signature
  takes `InvoiceItem[]`, but `lineTotal`, `taxRate` and `taxAmount` are outputs
  of that very function. Accepting the four input fields means every call the
  brief's signature allows still compiles, and callers do not have to invent
  values that would be overwritten. If computed fields are passed in, they are
  ignored and recalculated.

## Business rules

### Money

- R1. Amounts enter and leave as `number` with at most two decimals, as in the
  brief. Internally every amount is an integer number of cents, so sums and
  comparisons are exact.
- R2. Rounding happens in exactly one place: the tax of a line. It rounds half
  up to the nearest cent, using integer arithmetic.
- R3. No amount, given or computed, may exceed 1,000,000,000.00. Above that
  the functions throw instead of risking a silent loss of precision.

### Invoice totals

- R4. `lineTotal = quantity x unitPrice`.
- R5. `taxAmount = round(lineTotal x taxRate)`, per line.
- R6. `subtotal` is the sum of the line totals, `totalTax` is the sum of the
  line tax amounts, and `totalAmount = subtotal + totalTax`. The lines always
  add up to the invoice.
- R7. The tax rate is a fraction between 0 and 1 with at most four decimals
  (`0.07`, `0.09`, `0.0725`). A rate of 0 is valid.
- R8. An invoice needs at least one line. Quantity is a positive integer and
  unit price is zero or more, so an invoice can total 0.
- R9. A new invoice has `outstandingAmount = totalAmount`.

### Invoice status

The status is always derived from the amounts, never set by hand.

| Condition | Status |
| --- | --- |
| `outstandingAmount = totalAmount` and `totalAmount > 0` | `pending` |
| `0 < outstandingAmount < totalAmount` | `partially_paid` |
| `outstandingAmount = 0` (includes a zero-amount invoice) | `paid` |
| `outstandingAmount < 0` | `overpaid` |

### Payments

- R10. A payment amount is greater than 0 and has at most two decimals.
- R11. The payment method is `cash` or `bank_transfer`. It is checked at run
  time as well, because callers may be plain JavaScript.
- R12. A payment smaller than the outstanding amount leaves the invoice
  `partially_paid`. A payment equal to it makes the invoice `paid`.
- R13. A payment larger than the outstanding amount is accepted. The invoice
  becomes `overpaid`, `outstandingAmount` goes negative and `overpaidAmount`
  reports the excess. Paying 750.00 against 700.00 outstanding gives
  `outstandingAmount = -50.00` and `overpaidAmount = 50.00`.
- R14. An invoice that is `paid` or `overpaid` accepts no further payment.
- R15. The invoice passed in is validated before use: it has an id and a valid
  date, its amounts are valid, its lines add up to `totalAmount`, and its
  status matches its amounts.
- R16. The result carries a new invoice object. Several payments are handled
  by passing each returned invoice into the next call.
- R17. Payment id and date come from `BillingContext` (default: a random UUID
  and the system clock). The reference number is
  `PAY-<yyyymmdd>-<first 8 characters of the id>`.

### Receipts

- R18. One receipt per payment. `generateReceipt` takes the payment and the
  invoice returned by the same `processPayment` call.
- R19. `totalPaid` is the amount of this payment. `remainingBalance` is the
  invoice's outstanding amount after it, negative when overpaid.
- R20. Money is allocated first in, first out by line order. Each line is
  filled up to `lineTotal + taxAmount` before the next line receives anything.
  Earlier payments are taken into account: what was paid before this payment
  is `totalAmount - outstandingAmount - payment.amount`.
- R21. Every invoice line appears on the receipt with `amountApplied` (this
  payment) and `lineOutstanding` (after this payment). The applied amounts add
  up to the payment minus any overpaid excess.
- R22. Receipt id, number and date are derived from the payment, so producing
  the receipt again gives the same receipt. The id is `receipt-<payment id>`,
  the number is `RCP-<yyyymmdd>-<first 8 characters of the payment id>` and the
  date is the payment date.

Allocation example for an invoice with lines of 535.00 and 54.57:

| Payment | To line 1 | To line 2 | Remaining balance |
| --- | --- | --- | --- |
| 300.00 | 300.00 | 0.00 | 289.57 |
| 289.57 | 235.00 | 54.57 | 0.00 |

## Validation and errors

Invalid input throws a `BillingError`. It extends `Error` and adds a stable
`code` for programs and a message for people that names the field and the
value received, printed the way Node prints it, so the text `'300'` can be told
from the number `300`. The codes are the values of the `BillingErrorCode`
constant object, so `BillingErrorCode.InvalidAmount` is `'INVALID_AMOUNT'`.

Malformed input is covered too. A missing object, a date that is not a valid
`Date`, a number passed as text or a context without its functions is rejected
with a `BillingError`, never with a native `TypeError` or `RangeError`.

Each function stops at the first problem, in a fixed order:

- `calculateInvoiceTotal`: the item list, the tax rate, then each line in turn
  (object, quantity, unit price, line total), then the invoice total.
- `createInvoice`: the id and the date, then everything
  `calculateInvoiceTotal` checks.
- `processPayment`: the invoice, the payment amount, the payment method,
  whether the invoice is settled, then the context.
- `generateReceipt`: the invoice, the payment record, its amount, the invoice
  it belongs to, then whether it fits the invoice state.

| Code | Raised when |
| --- | --- |
| `INVALID_ITEMS` | the item list is not an array, is empty, or holds something that is not an object |
| `INVALID_QUANTITY` | a quantity is not a positive integer |
| `INVALID_AMOUNT` | an amount is not a finite number, is negative, or has more than two decimals |
| `INVALID_TAX_RATE` | the rate is not a finite number, is outside 0 to 1, or has more than four decimals |
| `AMOUNT_OUT_OF_RANGE` | an amount, given or computed, exceeds 1,000,000,000.00 |
| `INVALID_PAYMENT_AMOUNT` | the payment is zero, negative, not finite, or has more than two decimals |
| `INVALID_PAYMENT_METHOD` | the method is not `cash` or `bank_transfer` |
| `INVALID_INVOICE` | the invoice is not an object, has no id or no valid date, or its amounts, lines and status do not agree |
| `INVOICE_ALREADY_SETTLED` | the invoice is `paid` or `overpaid` |
| `PAYMENT_INVOICE_MISMATCH` | the payment belongs to another invoice or does not fit the invoice state |
| `INVALID_PAYMENT` | the payment given to `generateReceipt` is not an object, has no id or no valid date |
| `INVALID_CONTEXT` | the context lacks `now` or `newId`, or they return something other than a valid date and a non-empty string |

## Design decisions and trade-offs

| Decision | Alternative | Why this one, and what it costs |
| --- | --- | --- |
| Integer cents inside, `number` at the edges | A decimal library such as dinero.js or decimal.js | `51 * 0.07` is `3.5700000000000003` in floating point. Cents as integers remove the problem with about twenty lines and no dependency. Cost: one fixed scale of two decimals, and an upper limit on amounts. |
| Tax rounded per line | Tax on the subtotal, rounded once | `InvoiceItem` has its own `taxAmount`, so lines must add up to the invoice. The two methods can differ by a cent: three lines of 1.10 at 7% carry 0.08 of tax each, 0.24 in all, while 7% of their 3.30 subtotal is 0.23. |
| Accept the payment that crosses zero, refuse the next one | Reject any overpayment, or accept every payment | The brief's second scenario expects `-50.00 (overpayment)`, so it must be accepted. A further payment on a settled invoice is almost always a mistake, so it is refused. |
| First in, first out allocation by line | Proportional allocation across lines | Deterministic, easy to explain to a parent, and exact without splitting cents. Cost: the school cannot choose which line is settled first. |
| Constant objects for fixed value sets | TypeScript `enum`, or bare string unions | Named members instead of repeated strings, the brief's literal values still type-check, and Node runs the code as it is. Cost: one extra line per set to derive the type. |
| Throw `BillingError` | Return a success or failure object | One way to fail, impossible to ignore, and the success types stay simple. Cost: callers need `try` and `catch`. |
| New objects, inputs untouched | Update the invoice in place | An issued invoice is a record. Returning a new one keeps history intact and makes the functions safe to test and to retry. |
| Clock and id generator injected | Call `new Date()` and `randomUUID()` inline | Tests are deterministic and the caller can plug in its own numbering. |

## Assumptions

- One currency with two decimals. The examples read as Singapore dollars.
- One tax rate per invoice, as in the brief's signature.
- Prices are tax exclusive. Tax is added on top.
- Quantities are whole numbers.
- The caller stores invoices, payments and receipts, and passes the latest
  invoice to the next call.
- A payment is recorded after the money was actually received.
- Every value the functions compute with or link records by is checked:
  amounts, rates, quantities, methods, dates, the invoice id and the payment
  id. Fields that are only carried along (descriptions, the invoice number,
  line ids) are copied as given.
- `totalPaid` on a receipt means the amount of that payment, not the running
  total paid on the invoice.

## Limitations

- No persistence, so no concurrency control. Two payments computed from the
  same invoice snapshot both succeed. The caller needs a lock or a version
  check.
- No idempotency key. Retrying `processPayment` creates a second payment.
- Receipt numbers are unique but not a gap-free series. A serial sequence
  needs a persistent counter, which the caller can supply through
  `BillingContext`.
- No credit notes, refunds, voids or invoice amendments. An overpaid balance
  is reported, not refunded or carried forward.
- No mixed tax rates, tax-inclusive prices, discounts or negative lines.
- No subsidies or deposits, which real preschool bills have.
- No rounding of cash totals to the nearest five cents.
- Currencies without two decimals, such as VND, are not supported.

## Regulatory context

The library is not a tax engine, but its defaults were checked against the
rules a school billing system in Singapore meets.

| Topic | What the source says | Effect on the design |
| --- | --- | --- |
| GST rate | 9% since 1 January 2024. The 7% in the brief is an earlier rate. Operators that are not GST-registered charge none. | The rate is a parameter and 0 is valid. ([IRAS: current GST rates][gst-rates]) |
| Rounding | GST may be computed per item or on the subtotal. "Both methods are acceptable and you must apply the chosen method consistently." | Per line, always. ([IRAS: invoicing customers][invoicing]) |
| Receipts | A receipt is serially numbered and shows the date of issue and the total payable. | One receipt per payment with its own number. See the limitation on serial numbering. ([IRAS: invoicing customers][invoicing]) |
| Corrections | An issued invoice is corrected with a credit note that refers to the original, not by editing it. | Functions never modify an invoice in place. |
| Time of supply | Tax is accounted for at the earlier of the invoice date and the payment date. | `paymentDate` is recorded on every payment. ([IRAS: when to report supplies][time-of-supply]) |

Vietnamese rules were read for comparison and lead to the same choices:
teaching services are outside VAT, so a rate of 0 must work, an issued invoice
can only be adjusted or replaced, and a customer account may carry a credit
balance for money received in excess.

[gst-rates]: https://www.iras.gov.sg/taxes/goods-services-tax-(gst)/basics-of-gst/current-gst-rates
[invoicing]: https://www.iras.gov.sg/taxes/goods-services-tax-(gst)/basics-of-gst/invoicing-price-display-and-record-keeping/invoicing-customers
[time-of-supply]: https://www.iras.gov.sg/taxes/goods-services-tax-(gst)/charging-gst-(output-tax)/when-to-report-supplies-in-gst-returns

## Testing

Tests sit beside the code as `*.spec.ts` and run with Vitest. Each rule above
has at least one test, and the scenarios from the brief are covered by name.
`npm run test:cov` reports 100% statement and branch coverage of the modules
that hold logic.

| Scenario | Expected |
| --- | --- |
| 500.00 x 1 and 25.50 x 2 at 7% | subtotal 551.00, tax 38.57, total 589.57 |
| 1000.00 outstanding, pay 300.00 cash | 700.00 outstanding, `partially_paid` |
| then pay 750.00 by bank transfer | -50.00 outstanding, `overpaid`, 50.00 excess |
| Zero-amount invoice | valid, `paid` from the start, accepts no payment |
| Negative amounts | rejected with `INVALID_AMOUNT` or `INVALID_PAYMENT_AMOUNT` |
| Very large amounts | exact up to the limit, `AMOUNT_OUT_OF_RANGE` above it |
| Several payments on one invoice | each receipt continues the allocation where the last one stopped |

## Project layout

```
src/
  types.ts         interfaces from the brief, the designed types and value sets
  errors.ts        BillingError and BillingErrorCode
  money.ts         cents conversion, limits and tax rounding
  status.ts        invoice status derived from the amounts
  validation.ts    checks on input values and on the consistency of an invoice
  invoice.ts       calculateInvoiceTotal, createInvoice
  payment.ts       processPayment
  receipt.ts       generateReceipt
  reference.ts     payment reference and receipt number format
  index.ts         public exports
  spec-support.ts  helpers shared by the tests
  *.spec.ts        tests beside the code
examples/
  payment-flow.ts  runnable walk through of the scenarios
```

## Conventions

- Strict TypeScript, no `any`.
- No comments in code. Names, types and test titles carry the explanation, and
  the reasoning lives in this document.
- Small functions with one purpose each.
- Every `if`, `for` and `try` body is in braces. A blank line sets off each
  such block, and one stands above every `return` and `throw`.
- A function with three or more parameters takes one object, destructured in
  the signature, so arguments are named at the call. `processPayment` keeps the
  positional signature the brief gives it.
- A condition with four or more clauses gets a name of its own.
- A fixed set of values is declared once as a constant object. String values
  are not repeated across the code.
- Commits follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/).
