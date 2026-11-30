/** Kathmandu local time (Asia/Kathmandu, UTC+5:45, no daylight saving) from a real instant, without Intl. */
import { KATHMANDU, type LocalDate } from './sun.ts';

export interface LocalTime extends LocalDate { hours: number }

const MS_PER_MIN = 60_000;

/** The local decimal hour (0..24) and calendar date in Kathmandu for an instant in milliseconds. */
export function kathmanduNow(ms: number): LocalTime {
  const d = new Date(ms + KATHMANDU.tzOffsetMin * MS_PER_MIN);
  return {
    hours: d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600 + d.getUTCMilliseconds() / 3_600_000,
    year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(),
  };
}

/** `YYYY-MM-DD` as a real calendar date, or undefined. */
export function parseLocalDate(s: string | null | undefined): LocalDate | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? '');
  if (!m) return undefined;
  const year = Number(m[1]), month = Number(m[2]), day = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day ? { year, month, day } : undefined;
}

/** 1-based day of the year of a local date. */
export function dayOfYear(l: LocalDate): number {
  return Math.round((Date.UTC(l.year, l.month - 1, l.day) - Date.UTC(l.year, 0, 1)) / 86_400_000) + 1;
}

/** The instant (ms) of a local date and decimal hour in Kathmandu. */
export function kathmanduInstant(l: LocalDate, hours: number): number {
  return Date.UTC(l.year, l.month - 1, l.day) + hours * 3_600_000 - KATHMANDU.tzOffsetMin * MS_PER_MIN;
}
