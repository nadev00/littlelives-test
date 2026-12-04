import { describe, expect, it } from 'vitest';
import {
  MAX_AMOUNT_CENTS,
  calculateTaxCents,
  fromCents,
  hasAtMostFourDecimals,
  hasAtMostTwoDecimals,
  isWithinCap,
  sumInCents,
  toCents,
} from './money.ts';

describe('toCents', () => {
  it('converts a two-decimal amount to integer cents', () => {
    expect(toCents(25.5)).toBe(2550);
  });

  it('absorbs floating-point noise above the exact value', () => {
    expect(0.07 * 100).toBeGreaterThan(7);
    expect(toCents(0.07)).toBe(7);
  });

  it('absorbs floating-point noise below the exact value', () => {
    expect(0.29 * 100).toBeLessThan(29);
    expect(toCents(0.29)).toBe(29);
  });
});

describe('fromCents', () => {
  it('converts integer cents back to a two-decimal amount', () => {
    expect(fromCents(58957)).toBe(589.57);
  });

  it('gives an exact sum when the addition is done in cents', () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(fromCents(toCents(0.1) + toCents(0.2))).toBe(0.3);
  });
});

describe('sumInCents', () => {
  it('adds amounts as integer cents without floating-point drift', () => {
    expect(sumInCents([0.1, 0.2])).toBe(30);
  });

  it('returns 0 for no amounts', () => {
    expect(sumInCents([])).toBe(0);
  });
});

describe('hasAtMostTwoDecimals', () => {
  it.each([0, 1, 25.5, 0.07, 999999999.99, 1000000000])('accepts %s', (amount) => {
    expect(hasAtMostTwoDecimals(amount)).toBe(true);
  });

  it.each([1.005, 0.001, 10.999, Number.NaN])('rejects %s', (amount) => {
    expect(hasAtMostTwoDecimals(amount)).toBe(false);
  });
});

describe('hasAtMostFourDecimals', () => {
  it.each([0, 0.07, 0.0725, 1])('accepts %s', (rate) => {
    expect(hasAtMostFourDecimals(rate)).toBe(true);
  });

  it.each([0.12345, 0.00001, Number.NaN])('rejects %s', (rate) => {
    expect(hasAtMostFourDecimals(rate)).toBe(false);
  });
});

describe('isWithinCap', () => {
  it('accepts exactly 1,000,000,000.00 in either direction', () => {
    expect(MAX_AMOUNT_CENTS).toBe(100_000_000_000);
    expect(isWithinCap(MAX_AMOUNT_CENTS)).toBe(true);
    expect(isWithinCap(-MAX_AMOUNT_CENTS)).toBe(true);
  });

  it('rejects one cent above the cap in either direction', () => {
    expect(isWithinCap(MAX_AMOUNT_CENTS + 1)).toBe(false);
    expect(isWithinCap(-MAX_AMOUNT_CENTS - 1)).toBe(false);
  });
});

describe('calculateTaxCents', () => {
  it.each([
    { lineCents: 50, rate: 0.05, expected: 3 },
    { lineCents: 10, rate: 0.05, expected: 1 },
    { lineCents: 10, rate: 0.04, expected: 0 },
    { lineCents: 5100, rate: 0.07, expected: 357 },
    { lineCents: 330, rate: 0.07, expected: 23 },
    { lineCents: 110, rate: 0.07, expected: 8 },
    { lineCents: 10000, rate: 0.09, expected: 900 },
    { lineCents: 10000, rate: 0.0725, expected: 725 },
    { lineCents: 12345, rate: 0, expected: 0 },
    { lineCents: 12345, rate: 1, expected: 12345 },
  ])(
    'taxes $lineCents cents at rate $rate as $expected cents, half up',
    ({ lineCents, rate, expected }) => {
      expect(calculateTaxCents(lineCents, rate)).toBe(expected);
    },
  );

  it('stays exact for a line at the cap taxed at the highest rate', () => {
    expect(calculateTaxCents(MAX_AMOUNT_CENTS, 1)).toBe(MAX_AMOUNT_CENTS);
    expect(calculateTaxCents(MAX_AMOUNT_CENTS, 0.0001)).toBe(10_000_000);
  });
});
