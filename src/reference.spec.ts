import { describe, expect, it } from 'vitest';
import { formatDatedReference } from './reference.ts';

describe('formatDatedReference', () => {
  it('joins the prefix, the date as yyyymmdd and the first 8 characters of the id', () => {
    const date = new Date('2026-01-05T00:00:00.000Z');

    expect(formatDatedReference({ prefix: 'PAY', date, id: 'xyz98765-more' })).toBe(
      'PAY-20260105-xyz98765',
    );
  });

  it('takes the date in UTC, whatever the local time zone is', () => {
    const lateEvening = new Date('2026-12-31T23:30:00.000Z');

    expect(formatDatedReference({ prefix: 'RCP', date: lateEvening, id: 'abcdef12' })).toBe(
      'RCP-20261231-abcdef12',
    );
  });

  it('keeps an id shorter than 8 characters whole', () => {
    const date = new Date('2026-12-02T09:00:00.000Z');

    expect(formatDatedReference({ prefix: 'PAY', date, id: 'p-1' })).toBe('PAY-20261202-p-1');
  });
});
