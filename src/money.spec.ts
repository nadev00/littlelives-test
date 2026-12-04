import { describe, expect, it } from 'vitest';
import { fromCents, toCents } from './money.ts';

describe('toCents', () => {
  it('converts a two-decimal amount to integer cents', () => {
    expect(toCents(25.5)).toBe(2550);
  });

  it('absorbs the floating-point noise of the multiplication', () => {
    expect(0.07 * 100).not.toBe(7);
    expect(toCents(0.07)).toBe(7);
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
