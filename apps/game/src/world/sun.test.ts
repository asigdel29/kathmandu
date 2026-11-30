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
// Reference: the published day length at Kathmandu is about 10 h 24 min on the December solstice and 13 h 53 min on the
// June solstice; sunrise and sunset sit symmetrically about solar noon.
it('day length on the solstices matches the published values within 10 minutes, centred on solar noon', () => {
  for (const [month, hours] of [[12, 10 + 24 / 60], [6, 13 + 53 / 60]] as const) {
    const t = sunTimes({ year: 2026, month, day: 21 }, lat, lon, tzOffsetMin);
    expect(Math.abs(t.sunset - t.sunrise - hours) * 60, hm(t.sunset - t.sunrise)).toBeLessThan(10);
    expect(Math.abs((t.sunrise + t.sunset) / 2 - t.solarNoon) * 60).toBeLessThan(0.5);
    expect(Math.abs(t.solarNoon - 12) * 60).toBeLessThan(10); // 85.32 E lies 3.7 min of time west of the zone's 86.25 E; the equation of time moves it a few minutes more
  }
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
