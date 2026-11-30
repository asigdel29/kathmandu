import { expect, it } from 'vitest';
import { kathmanduInstant } from './kathmanduTime.ts';
import { KATHMANDU, sunPosition, sunTimes } from './sun.ts';

const { lat, lon, tzOffsetMin } = KATHMANDU;
const noonSun = (year: number, month: number, day: number) => {
  const t = sunTimes({ year, month, day }, lat, lon, tzOffsetMin);
  return sunPosition(new Date(kathmanduInstant({ year, month, day }, t.solarNoon)), lat, lon);
};
const hm = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

// Published reference: noon elevation = 90 - latitude + declination, with the solstice declination 23.44 deg.
it('December solstice noon elevation is within 1 degree of 90 - 27.7172 - 23.44 = 38.84', () => {
  expect(Math.abs(noonSun(2026, 12, 21).elevationDeg - 38.84)).toBeLessThan(1);
});
it('June solstice noon elevation is within 1 degree of 90 - 27.7172 + 23.44 = 85.72', () => {
  expect(Math.abs(noonSun(2026, 6, 21).elevationDeg - 85.72)).toBeLessThan(1);
});
it('equinox noon elevation is about 90 - latitude = 62.3', () => {
  expect(Math.abs(noonSun(2026, 3, 20).elevationDeg - 62.28)).toBeLessThan(1);
});
it('the sun is due south at solar noon in winter and well below the horizon at local midnight', () => {
  expect(Math.abs(noonSun(2026, 12, 21).azimuthDeg - 180)).toBeLessThan(2);
  expect(sunPosition(new Date(kathmanduInstant({ year: 2026, month: 12, day: 21 }, 0)), lat, lon).elevationDeg).toBeLessThan(-30);
});
it('it rises in the east and sets in the west', () => {
  const day = { year: 2026, month: 12, day: 21 };
  const t = sunTimes(day, lat, lon, tzOffsetMin);
  const rise = sunPosition(new Date(kathmanduInstant(day, t.sunrise + 0.5)), lat, lon);
  const set = sunPosition(new Date(kathmanduInstant(day, t.sunset - 0.5)), lat, lon);
  expect(rise.azimuthDeg).toBeGreaterThan(95); expect(rise.azimuthDeg).toBeLessThan(135);
  expect(set.azimuthDeg).toBeGreaterThan(225); expect(set.azimuthDeg).toBeLessThan(265);
});
// Reference: almanac times for Kathmandu, sunrise and sunset about 06:59 / 17:17 in December and 05:16 / 18:57 in
// June; a 10 minute window covers the almanac's rounding and the approximation.
it('sunrise and sunset on the solstices match the almanac within 10 minutes', () => {
  const dec = sunTimes({ year: 2026, month: 12, day: 21 }, lat, lon, tzOffsetMin);
  const jun = sunTimes({ year: 2026, month: 6, day: 21 }, lat, lon, tzOffsetMin);
  expect(Math.abs(dec.sunrise - (6 + 59 / 60)) * 60, hm(dec.sunrise)).toBeLessThan(10);
  expect(Math.abs(dec.sunset - (17 + 17 / 60)) * 60, hm(dec.sunset)).toBeLessThan(10);
  expect(Math.abs(jun.sunrise - (5 + 16 / 60)) * 60, hm(jun.sunrise)).toBeLessThan(10);
  expect(Math.abs(jun.sunset - (18 + 57 / 60)) * 60, hm(jun.sunset)).toBeLessThan(10);
});
it('the day is longer in June than in December and sunset shifts through the year', () => {
  const len = (m: number, d: number) => { const t = sunTimes({ year: 2026, month: m, day: d }, lat, lon, tzOffsetMin); return t.sunset - t.sunrise; };
  expect(len(6, 21)).toBeGreaterThan(len(12, 21) + 2.5);
  expect(sunTimes({ year: 2026, month: 11, day: 30 }, lat, lon, tzOffsetMin).sunset).toBeLessThan(sunTimes({ year: 2026, month: 5, day: 30 }, lat, lon, tzOffsetMin).sunset);
});
it('elevation crosses -0.833 degrees at the computed sunrise', () => {
  const day = { year: 2026, month: 10, day: 15 };
  const t = sunTimes(day, lat, lon, tzOffsetMin);
  expect(Math.abs(sunPosition(new Date(kathmanduInstant(day, t.sunrise)), lat, lon).elevationDeg + 0.833)).toBeLessThan(0.3);
});
