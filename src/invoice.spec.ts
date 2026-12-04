import { describe, expect, it } from 'vitest';
import { BillingErrorCode } from './errors.ts';
import {
  assertConsistentInvoice,
  calculateInvoiceTotal,
  createInvoice,
  deriveInvoiceStatus,
} from './invoice.ts';
import { sumInCents, toCents } from './money.ts';
import { billingErrorWith } from './spec-support.ts';
import { InvoiceStatus } from './types.ts';
import type {
  Invoice,
  InvoiceDetails,
  InvoiceItem,
  InvoiceItemInput,
  InvoiceTotals,
} from './types.ts';

const monthlyFee: InvoiceItemInput = {
  id: 'line-1',
  description: 'Monthly fee',
  quantity: 1,
  unitPrice: 500,
};
const mealPlan: InvoiceItemInput = {
  id: 'line-2',
  description: 'Meal plan',
  quantity: 2,
  unitPrice: 25.5,
};

function lineOf(unitPrice: number, quantity = 1): InvoiceItemInput {
  return { id: 'line', description: 'Line', quantity, unitPrice };
}

function detailsOf(items: InvoiceItemInput[], taxRate: number): InvoiceDetails {
  return {
    id: 'inv-1',
    invoiceNumber: 'INV-2026-0001',
    invoiceDate: new Date('2026-12-01T00:00:00.000Z'),
    items,
    taxRate,
  };
}

describe('calculateInvoiceTotal', () => {
  it('totals 500.00 x 1 and 25.50 x 2 at 7% as subtotal 551.00, tax 38.57, total 589.57', () => {
    const totals = calculateInvoiceTotal([monthlyFee, mealPlan], 0.07);

    expect(totals.subtotal).toBe(551);
    expect(totals.totalTax).toBe(38.57);
    expect(totals.totalAmount).toBe(589.57);
  });

  it('computes each line total as quantity times unit price and taxes each line', () => {
    const totals = calculateInvoiceTotal([monthlyFee, mealPlan], 0.07);

    expect(totals.items).toEqual([
      { ...monthlyFee, lineTotal: 500, taxRate: 0.07, taxAmount: 35 },
      { ...mealPlan, lineTotal: 51, taxRate: 0.07, taxAmount: 3.57 },
    ]);
  });

  it('makes the lines add up to the invoice totals', () => {
    const totals = calculateInvoiceTotal([lineOf(1.1), lineOf(1.1), lineOf(1.1)], 0.07);

    expect(sumInCents(totals.items.map((item) => item.lineTotal))).toBe(toCents(totals.subtotal));
    expect(sumInCents(totals.items.map((item) => item.taxAmount))).toBe(toCents(totals.totalTax));
    expect(totals.totalAmount).toBe(3.54);
  });

  it('rounds tax per line: three lines of 1.10 at 7% give 0.08 each, 0.24 in all', () => {
    const totals = calculateInvoiceTotal([lineOf(1.1), lineOf(1.1), lineOf(1.1)], 0.07);

    expect(totals.items.map((item) => item.taxAmount)).toEqual([0.08, 0.08, 0.08]);
    expect(totals.totalTax).toBe(0.24);
  });

  it('taxes a single line of 3 x 1.10 at 7% as 0.23', () => {
    expect(calculateInvoiceTotal([lineOf(1.1, 3)], 0.07).totalTax).toBe(0.23);
  });

  it.each([
    { unitPrice: 0.5, rate: 0.05, expectedTax: 0.03 },
    { unitPrice: 0.1, rate: 0.05, expectedTax: 0.01 },
    { unitPrice: 0.1, rate: 0.04, expectedTax: 0 },
    { unitPrice: 51, rate: 0.07, expectedTax: 3.57 },
    { unitPrice: 100, rate: 0.09, expectedTax: 9 },
    { unitPrice: 100, rate: 0.0725, expectedTax: 7.25 },
    { unitPrice: 100, rate: 0, expectedTax: 0 },
  ])(
    'taxes a line of $unitPrice at rate $rate as exactly $expectedTax',
    ({ unitPrice, rate, expectedTax }) => {
      expect(calculateInvoiceTotal([lineOf(unitPrice)], rate).totalTax).toBe(expectedTax);
    },
  );

  it('accepts a rate of 0 and leaves the total equal to the subtotal', () => {
    const totals = calculateInvoiceTotal([monthlyFee, mealPlan], 0);

    expect(totals.totalTax).toBe(0);
    expect(totals.totalAmount).toBe(totals.subtotal);
  });

  it('accepts a zero unit price and totals 0', () => {
    const totals = calculateInvoiceTotal([lineOf(0)], 0.07);

    expect(totals.totalAmount).toBe(0);
    expect(totals.items.map((item) => item.lineTotal)).toEqual([0]);
  });

  it('is assignable to the signature of the brief and recomputes every computed field', () => {
    const briefSignature: (items: InvoiceItem[], taxRate: number) => InvoiceTotals =
      calculateInvoiceTotal;
    const fullItem: InvoiceItem = {
      ...monthlyFee,
      lineTotal: 1,
      taxRate: 0.5,
      taxAmount: 99,
    };

    const totals = briefSignature([fullItem], 0.07);

    expect(totals.items).toEqual([{ ...monthlyFee, lineTotal: 500, taxRate: 0.07, taxAmount: 35 }]);
    expect(totals.totalAmount).toBe(535);
  });

  it('builds each output item from the seven known fields only', () => {
    const itemWithExtras = { ...monthlyFee, discount: 10, note: 'free text' };

    const totals = calculateInvoiceTotal([itemWithExtras], 0.07);

    expect(Object.keys(totals.items[0] ?? {}).sort()).toEqual([
      'description',
      'id',
      'lineTotal',
      'quantity',
      'taxAmount',
      'taxRate',
      'unitPrice',
    ]);
  });

  it('does not change its inputs and returns items that share nothing with them', () => {
    const items = [{ ...monthlyFee }, { ...mealPlan }];
    const before = structuredClone(items);

    const totals = calculateInvoiceTotal(items, 0.07);

    expect(items).toEqual(before);
    expect(totals.items[0]).not.toBe(items[0]);
  });

  describe('rejections', () => {
    it.each([null, undefined, 'items', {}, []])(
      'rejects %j as the item list with INVALID_ITEMS',
      (items) => {
        expect(() => calculateInvoiceTotal(items as unknown as InvoiceItemInput[], 0.07)).toThrow(
          billingErrorWith(BillingErrorCode.InvalidItems),
        );
      },
    );

    it('rejects an empty list with a message naming the field and the value', () => {
      expect(() => calculateInvoiceTotal([], 0.07)).toThrow(
        billingErrorWith(
          BillingErrorCode.InvalidItems,
          'items must be a non-empty array, received []',
        ),
      );
    });

    it.each([
      -0.01,
      1.01,
      0.12345,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      '0.07' as unknown as number,
    ])('rejects the tax rate %s with INVALID_TAX_RATE', (rate) => {
      expect(() => calculateInvoiceTotal([monthlyFee], rate)).toThrow(
        billingErrorWith(BillingErrorCode.InvalidTaxRate),
      );
    });

    it.each([0, -2, 1.5, Number.NaN, '1' as unknown as number])(
      'rejects the quantity %s with INVALID_QUANTITY',
      (quantity) => {
        expect(() => calculateInvoiceTotal([lineOf(10, quantity)], 0.07)).toThrow(
          billingErrorWith(BillingErrorCode.InvalidQuantity),
        );
      },
    );

    it('names the quantity and the received value in the message', () => {
      expect(() => calculateInvoiceTotal([lineOf(10, 1.5)], 0.07)).toThrow(
        billingErrorWith(
          BillingErrorCode.InvalidQuantity,
          'quantity must be a positive integer, received 1.5',
        ),
      );
    });

    it.each([-0.01, 10.005, Number.NaN, Number.POSITIVE_INFINITY, '10' as unknown as number])(
      'rejects the unit price %s with INVALID_AMOUNT',
      (unitPrice) => {
        expect(() => calculateInvoiceTotal([lineOf(unitPrice)], 0.07)).toThrow(
          billingErrorWith(BillingErrorCode.InvalidAmount),
        );
      },
    );

    it('rejects a negative unit price with a message naming the field and the value', () => {
      expect(() => calculateInvoiceTotal([lineOf(-5)], 0.07)).toThrow(
        billingErrorWith(BillingErrorCode.InvalidAmount, 'unitPrice must be a non-negative number'),
      );
      expect(() => calculateInvoiceTotal([lineOf(-5)], 0.07)).toThrow(
        billingErrorWith(BillingErrorCode.InvalidAmount, 'received -5'),
      );
    });

    it('checks the item list before the tax rate and the tax rate before the lines', () => {
      expect(() => calculateInvoiceTotal([], 5)).toThrow(
        billingErrorWith(BillingErrorCode.InvalidItems),
      );
      expect(() => calculateInvoiceTotal([lineOf(-1, 0)], 5)).toThrow(
        billingErrorWith(BillingErrorCode.InvalidTaxRate),
      );
      expect(() => calculateInvoiceTotal([lineOf(-1, 0)], 0.07)).toThrow(
        billingErrorWith(BillingErrorCode.InvalidQuantity),
      );
    });
  });

  describe('very large amounts', () => {
    it('accepts exactly 1,000,000,000.00 and keeps it exact', () => {
      const totals = calculateInvoiceTotal([lineOf(1000000000)], 0);

      expect(totals.items.map((item) => item.lineTotal)).toEqual([1000000000]);
      expect(totals.totalAmount).toBe(1000000000);
    });

    it('stays exact to the cent next to the cap', () => {
      const totals = calculateInvoiceTotal([lineOf(999999999.99), lineOf(0.01)], 0);

      expect(totals.subtotal).toBe(1000000000);
      expect(calculateInvoiceTotal([lineOf(999999999.99)], 0).totalAmount).toBe(999999999.99);
    });

    it('rejects a unit price one cent above the cap with AMOUNT_OUT_OF_RANGE', () => {
      expect(() => calculateInvoiceTotal([lineOf(1000000000.01)], 0)).toThrow(
        billingErrorWith(
          BillingErrorCode.AmountOutOfRange,
          'unitPrice must be at most 1000000000.00',
        ),
      );
    });

    it('rejects a line total pushed over the cap by the quantity', () => {
      expect(() => calculateInvoiceTotal([lineOf(500000000, 3)], 0)).toThrow(
        billingErrorWith(BillingErrorCode.AmountOutOfRange, 'lineTotal'),
      );
    });

    it('rejects a total pushed over the cap by the tax', () => {
      expect(() => calculateInvoiceTotal([lineOf(1000000000)], 0.07)).toThrow(
        billingErrorWith(BillingErrorCode.AmountOutOfRange, 'totalAmount'),
      );
    });

    it('rejects a total pushed over the cap by several lines that are each within it', () => {
      expect(() => calculateInvoiceTotal([lineOf(600000000), lineOf(600000000)], 0)).toThrow(
        billingErrorWith(BillingErrorCode.AmountOutOfRange, 'totalAmount'),
      );
    });

    it('rejects a quantity so large that the line total cannot be exact', () => {
      expect(() => calculateInvoiceTotal([lineOf(1000000000, Number.MAX_SAFE_INTEGER)], 0)).toThrow(
        billingErrorWith(BillingErrorCode.AmountOutOfRange),
      );
    });
  });
});

describe('deriveInvoiceStatus', () => {
  it.each([
    { total: 100000, outstanding: 100000, expected: InvoiceStatus.Pending },
    { total: 100000, outstanding: 70000, expected: InvoiceStatus.PartiallyPaid },
    { total: 100000, outstanding: 1, expected: InvoiceStatus.PartiallyPaid },
    { total: 100000, outstanding: 0, expected: InvoiceStatus.Paid },
    { total: 0, outstanding: 0, expected: InvoiceStatus.Paid },
    { total: 100000, outstanding: -5000, expected: InvoiceStatus.Overpaid },
    { total: 0, outstanding: -1, expected: InvoiceStatus.Overpaid },
  ])(
    'gives $expected for total $total and outstanding $outstanding cents',
    ({ total, outstanding, expected }) => {
      expect(deriveInvoiceStatus(total, outstanding)).toBe(expected);
    },
  );
});

describe('createInvoice', () => {
  it('builds a pending invoice whose outstanding amount equals the total', () => {
    const invoice = createInvoice(detailsOf([monthlyFee, mealPlan], 0.07));

    expect(invoice.id).toBe('inv-1');
    expect(invoice.invoiceNumber).toBe('INV-2026-0001');
    expect(invoice.invoiceDate).toEqual(new Date('2026-12-01T00:00:00.000Z'));
    expect(invoice.totalAmount).toBe(589.57);
    expect(invoice.totalTax).toBe(38.57);
    expect(invoice.outstandingAmount).toBe(589.57);
    expect(invoice.status).toBe(InvoiceStatus.Pending);
    expect(invoice.items).toHaveLength(2);
  });

  it('creates a zero-amount invoice that is paid from the start', () => {
    const invoice = createInvoice(detailsOf([lineOf(0)], 0.07));

    expect(invoice.totalAmount).toBe(0);
    expect(invoice.outstandingAmount).toBe(0);
    expect(invoice.status).toBe(InvoiceStatus.Paid);
  });

  it('copies the invoice date and does not change its input', () => {
    const details = detailsOf([monthlyFee], 0.07);
    const before = structuredClone(details);

    const invoice = createInvoice(details);

    expect(details).toEqual(before);
    expect(invoice.invoiceDate).not.toBe(details.invoiceDate);
  });

  it('propagates the validation errors of calculateInvoiceTotal', () => {
    expect(() => createInvoice(detailsOf([], 0.07))).toThrow(
      billingErrorWith(BillingErrorCode.InvalidItems),
    );
  });
});

describe('assertConsistentInvoice', () => {
  const invoice: Invoice = createInvoice(detailsOf([monthlyFee, mealPlan], 0.07));

  function withChanges(changes: Partial<Invoice>): Invoice {
    return { ...invoice, ...changes };
  }

  function withLineChanges(changes: Partial<InvoiceItem>): Invoice {
    return withChanges({
      items: invoice.items.map((item, index) => (index === 0 ? { ...item, ...changes } : item)),
    });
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
      name: 'the total amount is a string',
      tampered: () => withChanges({ totalAmount: '589.57' as unknown as number }),
      field: 'totalAmount',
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
        `status must be ${InvoiceStatus.Pending}, received ${InvoiceStatus.Paid}`,
      ),
    );
  });
});
