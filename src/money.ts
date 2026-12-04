const CENTS_PER_UNIT = 100;
const RATE_SCALE = 10_000;
const HALF_RATE_SCALE = RATE_SCALE / 2;

export const MAX_AMOUNT_CENTS = 100_000_000_000;

export function toCents(amount: number): number {
  return Math.round(amount * CENTS_PER_UNIT);
}

export function fromCents(cents: number): number {
  return cents / CENTS_PER_UNIT;
}

export function sumInCents(amounts: number[]): number {
  return amounts.reduce((sum, amount) => sum + toCents(amount), 0);
}

export function hasAtMostTwoDecimals(amount: number): boolean {
  return Number(amount.toFixed(2)) === amount;
}

export function hasAtMostFourDecimals(rate: number): boolean {
  return Number(rate.toFixed(4)) === rate;
}

export function isWithinCap(cents: number): boolean {
  return Math.abs(cents) <= MAX_AMOUNT_CENTS;
}

export function calculateTaxCents(lineCents: number, taxRate: number): number {
  const product = lineCents * Math.round(taxRate * RATE_SCALE);
  const remainder = product % RATE_SCALE;
  const roundedDown = (product - remainder) / RATE_SCALE;

  return remainder >= HALF_RATE_SCALE ? roundedDown + 1 : roundedDown;
}
