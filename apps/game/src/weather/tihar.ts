/**
 * Tihar, the festival of lights: five days around Laxmi Puja (the new-moon night in Oct-Nov). The small table below
 * holds Laxmi Puja's date per year (Gregorian, from the published Nepali calendar); the lights are on from Kaag Tihar
 * (two days before) to Bhai Tika (two days after). Years outside the table have no Tihar strings.
 */
import { dayOfYear } from '../world/kathmanduTime.ts';
import type { LocalDate } from '../world/sun.ts';

/** Laxmi Puja, [month, day] by year. */
export const LAXMI_PUJA: Readonly<Record<number, readonly [number, number]>> = {
  2026: [11, 8],
  2027: [10, 29],
  2028: [10, 17],
  2029: [11, 5],
  2030: [10, 26],
  2031: [11, 14],
  2032: [11, 2],
};
/** Days either side of Laxmi Puja with the strings lit. */
export const TIHAR_SPAN_DAYS = 2;

/** True on the five days of Tihar. */
export function isTihar(d: LocalDate): boolean {
  const lp = LAXMI_PUJA[d.year];
  if (!lp) return false;
  const delta = dayOfYear(d) - dayOfYear({ year: d.year, month: lp[0], day: lp[1] });
  return Math.abs(delta) <= TIHAR_SPAN_DAYS;
}
