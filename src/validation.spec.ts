import { describe, expect, it } from 'vitest';
import { BillingErrorCode } from './errors.ts';
import { billingErrorWith, invoiceOf } from './spec-support.ts';
import { InvoiceStatus, PaymentMethod } from './types.ts';
import type { Invoice, InvoiceItem } from './types.ts';
import {
  assertConsistentInvoice,
  assertInvoiceIdentity,
  assertItem,
  assertItemList,
  assertPaymentAmount,
  assertPaymentMethod,
  assertQuantity,
  assertTaxRate,
  assertUnitPrice,
  assertWithinRange,
  fail,
  isNonEmptyArray,
  isNonEmptyString,
  isRecord,
  isValidDate,
} from './validation.ts';

describe('fail', () => {
  it('names the field, the expectation and the received value', () => {
    const rejection = {
      code: BillingErrorCode.InvalidQuantity,
      field: 'quantity',
      expectation: 'must be big',
      value: 3,
    };

    expect(() => fail(rejection)).toThrow(
      billingErrorWith(BillingErrorCode.InvalidQuantity, 'quantity must be big, received 3'),
    );
  });

  it.each([
    { value: [], shown: '[]' },
    { value: { id: 'line-1' }, shown: "{ id: 'line-1' }" },
    { value: null, shown: 'null' },
    { value: undefined, shown: 'undefined' },
    { value: '300', shown: "'300'" },
    { value: 300, shown: '300' },
    { value: new Date('not a date'), shown: 'Invalid Date' },
    { value: 5n, shown: '5n' },
  ])('shows $shown for a received value of that kind', ({ value, shown }) => {
    const rejection = {
      code: BillingErrorCode.InvalidItems,
      field: 'items',
      expectation: 'must be a list',
      value,
    };

    expect(() => fail(rejection)).toThrow(
      billingErrorWith(BillingErrorCode.InvalidItems, `received ${shown}`),
    );
  });

  it('describes a value that refers to itself without failing', () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    const rejection = {
      code: BillingErrorCode.InvalidItems,
      field: 'items',
      expectation: 'must be a list',
      value: circular,
    };

    expect(() => fail(rejection)).toThrow(
      billingErrorWith(BillingErrorCode.InvalidItems, 'Circular'),
    );
  });
});

describe('isNonEmptyArray', () => {
  it('is true only for an array with at least one element', () => {
    expect(isNonEmptyArray([1])).toBe(true);
    expect(isNonEmptyArray([])).toBe(false);
    expect(isNonEmptyArray(null)).toBe(false);
    expect(isNonEmptyArray('abc')).toBe(false);
  });
});

describe('isRecord', () => {
  it('is true for objects and arrays and false for everything else', () => {
    expect(isRecord({})).toBe(true);
    expect(isRecord([])).toBe(true);
    expect(isRecord(null)).toBe(false);
    expect(isRecord(undefined)).toBe(false);
    expect(isRecord('abc')).toBe(false);
    expect(isRecord(() => 1)).toBe(false);
  });
});

describe('isNonEmptyString', () => {
  it('is true only for a string with at least one character', () => {
    expect(isNonEmptyString('a')).toBe(true);
    expect(isNonEmptyString('')).toBe(false);
    expect(isNonEmptyString(5)).toBe(false);
    expect(isNonEmptyString(null)).toBe(false);
  });
});

describe('isValidDate', () => {
  it('is true only for a Date that holds a real moment', () => {
    expect(isValidDate(new Date('2026-12-01T00:00:00.000Z'))).toBe(true);
    expect(isValidDate(new Date('not a date'))).toBe(false);
    expect(isValidDate('2026-12-01')).toBe(false);
    expect(isValidDate(1796083200000)).toBe(false);
    expect(isValidDate(null)).toBe(false);
  });
});

describe('assertItemList', () => {
  it('accepts a list with one item', () => {
    expect(() => assertItemList([{}])).not.toThrow();
  });

  it.each([[], null, undefined, 'items', {}])('rejects %j with INVALID_ITEMS', (items) => {
    expect(() => assertItemList(items)).toThrow(
      billingErrorWith(BillingErrorCode.InvalidItems, 'items'),
    );
  });
});

describe('assertItem', () => {
  it('accepts an object', () => {
    expect(() => assertItem({ id: 'line-1' })).not.toThrow();
  });

  it.each([null, undefined, 'line', 5])('rejects %j with INVALID_ITEMS', (item) => {
    expect(() => assertItem(item)).toThrow(
      billingErrorWith(BillingErrorCode.InvalidItems, 'items must contain only objects'),
    );
  });
});

describe('assertTaxRate', () => {
  it.each([0, 0.07, 0.0725, 1])('accepts %s', (rate) => {
    expect(() => assertTaxRate(rate)).not.toThrow();
  });

  it.each([
    Number.NaN,
    Number.POSITIVE_INFINITY,
    -0.01,
    1.01,
    0.12345,
    '0.07' as unknown as number,
    null as unknown as number,
  ])('rejects %s with INVALID_TAX_RATE', (rate) => {
    expect(() => assertTaxRate(rate)).toThrow(
      billingErrorWith(BillingErrorCode.InvalidTaxRate, 'taxRate'),
    );
  });
});

describe('assertQuantity', () => {
  it.each([1, 2, 1000])('accepts %s', (quantity) => {
    expect(() => assertQuantity(quantity)).not.toThrow();
  });

  it.each([0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 2, '2' as unknown as number])(
    'rejects %s with INVALID_QUANTITY',
    (quantity) => {
      expect(() => assertQuantity(quantity)).toThrow(
        billingErrorWith(BillingErrorCode.InvalidQuantity, 'quantity must be a positive integer'),
      );
    },
  );

  it('reports the received value in the message', () => {
    expect(() => assertQuantity(1.5)).toThrow(
      billingErrorWith(
        BillingErrorCode.InvalidQuantity,
        'quantity must be a positive integer, received 1.5',
      ),
    );
  });
});

describe('assertUnitPrice', () => {
  it.each([0, 0.01, 25.5, 1000000000])('accepts %s', (unitPrice) => {
    expect(() => assertUnitPrice(unitPrice)).not.toThrow();
  });

  it.each([
    -1,
    1.005,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '5' as unknown as number,
    null as unknown as number,
  ])('rejects %s with INVALID_AMOUNT', (unitPrice) => {
    expect(() => assertUnitPrice(unitPrice)).toThrow(
      billingErrorWith(BillingErrorCode.InvalidAmount, 'unitPrice'),
    );
  });

  it('rejects one cent above the cap with AMOUNT_OUT_OF_RANGE', () => {
    expect(() => assertUnitPrice(1000000000.01)).toThrow(
      billingErrorWith(
        BillingErrorCode.AmountOutOfRange,
        'unitPrice must be at most 1000000000.00',
      ),
    );
  });
});

describe('assertPaymentAmount', () => {
  it.each([0.01, 300, 750.5, 1000000000])('accepts %s', (amount) => {
    expect(() => assertPaymentAmount(amount)).not.toThrow();
  });

  it.each([
    0,
    -5,
    10.001,
    Number.NaN,
    Number.NEGATIVE_INFINITY,
    '100' as unknown as number,
    undefined as unknown as number,
  ])('rejects %s with INVALID_PAYMENT_AMOUNT', (amount) => {
    expect(() => assertPaymentAmount(amount)).toThrow(
      billingErrorWith(BillingErrorCode.InvalidPaymentAmount, 'paymentAmount'),
    );
  });

  it('rejects one cent above the cap with AMOUNT_OUT_OF_RANGE', () => {
    expect(() => assertPaymentAmount(1000000000.01)).toThrow(
      billingErrorWith(BillingErrorCode.AmountOutOfRange, 'paymentAmount'),
    );
  });
});

describe('assertWithinRange', () => {
  it('accepts the cap and rejects one cent above it', () => {
    expect(() => assertWithinRange(100_000_000_000, 'lineTotal')).not.toThrow();
    expect(() => assertWithinRange(100_000_000_001, 'lineTotal')).toThrow(
      billingErrorWith(
        BillingErrorCode.AmountOutOfRange,
        'lineTotal must be at most 1000000000.00',
      ),
    );
  });
});

describe('assertPaymentMethod', () => {
  it.each(Object.values(PaymentMethod))('accepts %s', (method) => {
    expect(() => assertPaymentMethod(method)).not.toThrow();
  });

  it.each(['cheque', '', 'CASH', null, 5])('rejects %j with INVALID_PAYMENT_METHOD', (method) => {
    expect(() => assertPaymentMethod(method as PaymentMethod)).toThrow(
      billingErrorWith(BillingErrorCode.InvalidPaymentMethod, 'paymentMethod must be one of'),
    );
  });
});

describe('assertInvoiceIdentity', () => {
  const identity = { id: 'inv-1', invoiceDate: new Date('2026-12-01T00:00:00.000Z') };

  it('accepts an id and a valid date', () => {
    expect(() => assertInvoiceIdentity(identity)).not.toThrow();
  });

  it.each([
    { name: 'null', invoice: null, field: 'invoice must be an object' },
    { name: 'a string', invoice: 'inv-1', field: 'invoice must be an object' },
    { name: 'an empty id', invoice: { ...identity, id: '' }, field: 'id must be' },
    { name: 'a numeric id', invoice: { ...identity, id: 1 }, field: 'id must be' },
    {
      name: 'a date given as text',
      invoice: { ...identity, invoiceDate: '2026-12-01' },
      field: 'invoiceDate must be a valid date',
    },
    {
      name: 'an invalid date',
      invoice: { ...identity, invoiceDate: new Date('not a date') },
      field: 'invoiceDate must be a valid date',
    },
  ])('rejects $name with INVALID_INVOICE', ({ invoice, field }) => {
    expect(() => assertInvoiceIdentity(invoice as unknown as Invoice)).toThrow(
      billingErrorWith(BillingErrorCode.InvalidInvoice, field),
    );
  });
});

describe('assertConsistentInvoice', () => {
  const invoice = invoiceOf(
    [
      { id: 'line-1', description: 'Monthly fee', quantity: 1, unitPrice: 500 },
      { id: 'line-2', description: 'Meal plan', quantity: 2, unitPrice: 25.5 },
    ],
    0.07,
  );

  function withChanges(changes: Partial<Invoice>): Invoice {
    return { ...invoice, ...changes };
  }

  function withLineChanges(changes: Partial<InvoiceItem>): Invoice {
    return withChanges({
      items: invoice.items.map((item, index) => (index === 0 ? { ...item, ...changes } : item)),
    });
  }

  function withEmptyLineSlot(): Invoice {
    const items = [...invoice.items];
    delete items[1];

    return withChanges({ items });
  }

  it('accepts an untouched invoice, a partly paid one and an overpaid one', () => {
    expect(() => assertConsistentInvoice(invoice)).not.toThrow();
    expect(() =>
      assertConsistentInvoice(
        withChanges({ outstandingAmount: 289.57, status: InvoiceStatus.PartiallyPaid }),
      ),
    ).not.toThrow();
    expect(() =>
      assertConsistentInvoice(
        withChanges({ outstandingAmount: -50, status: InvoiceStatus.Overpaid }),
      ),
    ).not.toThrow();
  });

  it.each([
    {
      name: 'the status does not match the amounts',
      tampered: () => withChanges({ status: InvoiceStatus.Paid }),
      field: 'status',
    },
    {
      name: 'the lines do not add up to the total amount',
      tampered: () => withChanges({ totalAmount: 590.57, outstandingAmount: 590.57 }),
      field: 'totalAmount',
    },
    {
      name: 'the line taxes do not add up to the total tax',
      tampered: () => withChanges({ totalTax: 38 }),
      field: 'totalTax',
    },
    {
      name: 'the outstanding amount is above the total',
      tampered: () => withChanges({ outstandingAmount: 600 }),
      field: 'outstandingAmount',
    },
    {
      name: 'the total amount is NaN',
      tampered: () => withChanges({ totalAmount: Number.NaN }),
      field: 'totalAmount',
    },
    {
      name: 'the outstanding amount is NaN',
      tampered: () => withChanges({ outstandingAmount: Number.NaN }),
      field: 'outstandingAmount',
    },
    {
      name: 'the outstanding amount has three decimals',
      tampered: () => withChanges({ outstandingAmount: 100.001 }),
      field: 'outstandingAmount',
    },
    {
      name: 'the outstanding amount is below the negative cap',
      tampered: () =>
        withChanges({ outstandingAmount: -1000000000.01, status: InvoiceStatus.Overpaid }),
      field: 'outstandingAmount',
    },
    {
      name: 'the total tax is negative',
      tampered: () => withChanges({ totalTax: -1 }),
      field: 'totalTax',
    },
    {
      name: 'a line total is negative',
      tampered: () => withLineChanges({ lineTotal: -500 }),
      field: 'items[0].lineTotal',
    },
    {
      name: 'a line total has three decimals',
      tampered: () => withLineChanges({ lineTotal: 500.001 }),
      field: 'items[0].lineTotal',
    },
    {
      name: 'a line total is above the cap',
      tampered: () => withLineChanges({ lineTotal: 1000000000.01 }),
      field: 'items[0].lineTotal',
    },
    {
      name: 'a line tax is NaN',
      tampered: () => withLineChanges({ taxAmount: Number.NaN }),
      field: 'items[0].taxAmount',
    },
    {
      name: 'the items are missing',
      tampered: () => withChanges({ items: null as unknown as InvoiceItem[] }),
      field: 'items',
    },
    { name: 'the items are empty', tampered: () => withChanges({ items: [] }), field: 'items' },
    {
      name: 'a line is not an object',
      tampered: () => withChanges({ items: [null as unknown as InvoiceItem] }),
      field: 'items[0] must be an object',
    },
    {
      name: 'the lines have an empty slot',
      tampered: withEmptyLineSlot,
      field: 'items[1] must be an object',
    },
    {
      name: 'the total amount is a string',
      tampered: () => withChanges({ totalAmount: '589.57' as unknown as number }),
      field: 'totalAmount',
    },
    {
      name: 'the invoice is missing',
      tampered: () => null as unknown as Invoice,
      field: 'invoice must be an object',
    },
    { name: 'the id is empty', tampered: () => withChanges({ id: '' }), field: 'id' },
    {
      name: 'the invoice date is invalid',
      tampered: () => withChanges({ invoiceDate: new Date('not a date') }),
      field: 'invoiceDate',
    },
  ])('rejects the invoice with INVALID_INVOICE when $name', ({ tampered, field }) => {
    expect(() => assertConsistentInvoice(tampered())).toThrow(
      billingErrorWith(BillingErrorCode.InvalidInvoice, field),
    );
  });

  it('names the expected status and the received one', () => {
    expect(() => assertConsistentInvoice(withChanges({ status: InvoiceStatus.Paid }))).toThrow(
      billingErrorWith(
        BillingErrorCode.InvalidInvoice,
        `status must be ${InvoiceStatus.Pending}, received '${InvoiceStatus.Paid}'`,
      ),
    );
  });
});
