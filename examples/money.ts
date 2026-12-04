import { fromCents, toCents } from '../src/money.ts';

const floatSum = 0.1 + 0.2;
const centsSum = fromCents(toCents(0.1) + toCents(0.2));

console.log(`0.1 + 0.2 as floats: ${floatSum}`);
console.log(`0.1 + 0.2 in cents:  ${centsSum}`);
