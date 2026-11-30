import { expect, it } from 'vitest';
import { dayOfYear, kathmanduInstant, kathmanduNow, parseLocalDate } from './kathmanduTime.ts';

it('adds 5:45 to UTC and rolls the date', () => {
  const t = kathmanduNow(Date.parse('2026-11-30T18:30:00Z'));
  expect(t).toMatchObject({ year: 2026, month: 12, day: 1 });
  expect(t.hours).toBeCloseTo(0.25, 9);
  expect(kathmanduNow(Date.parse('2026-06-21T06:15:00Z')).hours).toBeCloseTo(12, 9);
});
it('parses real calendar dates only', () => {
  expect(parseLocalDate('2026-11-08')).toEqual({ year: 2026, month: 11, day: 8 });
  expect(parseLocalDate('2026-02-30')).toBeUndefined();
  expect(parseLocalDate('11-08-2026')).toBeUndefined();
  expect(parseLocalDate(null)).toBeUndefined();
});
it('numbers days of the year', () => {
  expect(dayOfYear({ year: 2026, month: 1, day: 1 })).toBe(1);
  expect(dayOfYear({ year: 2026, month: 12, day: 31 })).toBe(365);
  expect(dayOfYear({ year: 2028, month: 12, day: 31 })).toBe(366);
});
it('round-trips an instant', () => {
  const l = { year: 2026, month: 10, day: 3 };
  const t = kathmanduNow(kathmanduInstant(l, 14.5));
  expect(t).toMatchObject(l); expect(t.hours).toBeCloseTo(14.5, 9);
});
