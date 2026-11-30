import { expect, it } from 'vitest';
import { isTihar, LAXMI_PUJA } from './tihar.ts';

const d = (year: number, month: number, day: number) => ({ year, month, day });

it('Tihar 2026 runs from Kaag Tihar (6 Nov) to Bhai Tika (10 Nov)', () => {
  expect(isTihar(d(2026, 11, 5))).toBe(false);
  for (const day of [6, 7, 8, 9, 10]) expect(isTihar(d(2026, 11, day))).toBe(true);
  expect(isTihar(d(2026, 11, 11))).toBe(false);
});
it('is off the rest of the year and in years the table does not hold', () => {
  expect(isTihar(d(2026, 11, 30))).toBe(false);
  expect(isTihar(d(2026, 6, 21))).toBe(false);
  expect(isTihar(d(2040, 11, 8))).toBe(false);
});
it('follows the table through the October and November window', () => {
  expect(isTihar(d(2027, 10, 29))).toBe(true);
  expect(isTihar(d(2028, 10, 15))).toBe(true);
  for (const [y, [m]] of Object.entries(LAXMI_PUJA)) expect([10, 11], y).toContain(m);
});
it('crosses a month end', () => {
  expect(isTihar(d(2029, 11, 3))).toBe(true);
  expect(isTihar(d(2028, 10, 19))).toBe(true);
  expect(isTihar(d(2028, 10, 20))).toBe(false);
});
