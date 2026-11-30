import { expect, it } from 'vitest';
import { Clock, createClock, DAY_ELEVATION_DEG, NIGHT_ELEVATION_DEG, nightAmount, sunElevation } from './Clock.ts';

const deg = (r: number) => (r * 180) / Math.PI;
const rad = (d: number) => (d * Math.PI) / 180;

it('night is 0 at noon, 1 at 22:00, 0.5 at the dusk midpoint crossing', () => {
  expect(nightAmount(12)).toBe(0);
  expect(nightAmount(22)).toBe(1);
  const mid = (DAY_ELEVATION_DEG + NIGHT_ELEVATION_DEG) / 2;
  const t = 12 + (12 * Math.acos((rad(mid) + 0.2) / 1.2)) / Math.PI;
  expect(deg(sunElevation(t))).toBeCloseTo(mid, 9);
  expect(nightAmount(t)).toBeCloseTo(0.5, 6);
});

it('night is 0 while the sun is high and never decreases from noon to 22:00', () => {
  expect(deg(sunElevation(15))).toBeGreaterThanOrEqual(DAY_ELEVATION_DEG);
  expect(nightAmount(15)).toBe(0);
  let prev = nightAmount(12);
  for (let i = 1; i <= 100; i++) {
    const n = nightAmount(12 + i * 0.1);
    expect(n).toBeGreaterThanOrEqual(prev);
    prev = n;
  }
});

it('advances one game hour per 120 real seconds', () => {
  expect(new Clock(10).advance(120)).toBe(11);
  const c = new Clock(10);
  for (let i = 0; i < 7200; i++) c.advance(1 / 60);
  expect(c.time).toBeCloseTo(11, 9);
});

it('wraps past midnight', () => {
  expect(new Clock(23.5).advance(120)).toBeCloseTo(0.5);
  expect(new Clock(25).time).toBe(1);
});

it('does not advance while paused and resumes after toggling again', () => {
  const c = new Clock(8);
  c.togglePause();
  expect(c.paused).toBe(true);
  expect(c.advance(600)).toBe(8);
  expect(c.time).toBe(8);
  c.togglePause();
  expect(c.paused).toBe(false);
  expect(c.advance(120)).toBe(9);
});

it('a frozen clock never advances, even after togglePause', () => {
  const c = new Clock(16.5, { frozen: true });
  expect(c.frozen).toBe(true);
  expect(c.paused).toBe(true);
  expect(c.advance(600)).toBe(16.5);
  c.togglePause();
  expect(c.paused).toBe(true);
  expect(c.advance(600)).toBe(16.5);
  c.togglePause();
  expect(c.advance(600)).toBe(16.5);
});

it('setTime jumps to a wrapped hour, frozen or not', () => {
  const c = new Clock(10, { frozen: true });
  c.setTime(26.5);
  expect(c.time).toBe(2.5);
  expect(c.advance(600)).toBe(2.5);
});

const NOON_KTM = Date.parse('2026-12-21T06:15:00Z'); // 12:00 in Kathmandu

it('a live clock starts at Kathmandu real time and runs at real speed', () => {
  const c = Clock.live(NOON_KTM);
  expect(c.mode).toBe('live');
  expect(c.time).toBeCloseTo(12, 9);
  expect(c.date).toEqual({ year: 2026, month: 12, day: 21 });
  c.advance(3600);
  expect(c.time).toBeCloseTo(13, 9);
});

it('syncLive follows the real instant, play mode and frozen clocks ignore it', () => {
  const c = Clock.live(NOON_KTM);
  c.syncLive(NOON_KTM + 90 * 60_000);
  expect(c.time).toBeCloseTo(13.5, 9);
  c.playDay();
  expect(c.mode).toBe('play');
  c.syncLive(NOON_KTM);
  expect(c.time).toBeCloseTo(13.5, 9);
  c.advance(120);
  expect(c.time).toBeCloseTo(14.5, 9);
  c.goLive(NOON_KTM);
  expect(c.mode).toBe('live');
  expect(c.time).toBeCloseTo(12, 9);
  const f = Clock.live(NOON_KTM, { frozen: true });
  f.syncLive(NOON_KTM + 3_600_000);
  expect(f.time).toBeCloseTo(12, 9);
});

it('a plain clock stays in play mode (the ?t= start)', () => {
  expect(new Clock(10).mode).toBe('play');
});

it('syncLive rolls the date at Kathmandu midnight', () => {
  const c = Clock.live(Date.parse('2026-11-30T18:00:00Z')); // 23:45 on 11-30
  expect(c.date).toEqual({ year: 2026, month: 11, day: 30 });
  c.syncLive(Date.parse('2026-11-30T18:30:00Z'));
  expect(c.date).toEqual({ year: 2026, month: 12, day: 1 });
  expect(c.time).toBeCloseTo(0.25, 9);
});

it('sunTimes follow the clock date through the year', () => {
  const c = new Clock(12, { date: { year: 2026, month: 12, day: 21 } });
  const dec = c.sunTimes();
  c.setDate({ year: 2026, month: 6, day: 21 });
  const jun = c.sunTimes();
  expect(jun.sunset - jun.sunrise).toBeGreaterThan(dec.sunset - dec.sunrise + 2.5);
});

it('createClock: live by default, play when ?t=, a played save or ?date= says so', () => {
  const base = { timeOfDay: 16.5, frozen: false, nowMs: NOON_KTM };
  expect(createClock({ ...base, timeGiven: false }).mode).toBe('live');
  const t = createClock({ ...base, timeGiven: true, timeOfDay: 9 });
  expect(t.mode).toBe('play'); expect(t.time).toBe(9);
  const r = createClock({ ...base, timeGiven: false, resumeTime: 7.5 });
  expect(r.mode).toBe('play'); expect(r.time).toBe(7.5);
  const d = createClock({ ...base, timeGiven: false, date: { year: 2026, month: 11, day: 8 } });
  expect(d.mode).toBe('play'); expect(d.time).toBeCloseTo(12, 9); expect(d.date).toEqual({ year: 2026, month: 11, day: 8 });
  expect(createClock({ ...base, timeGiven: true, date: { year: 2026, month: 6, day: 21 } }).date.month).toBe(6);
});

it('nightAmount follows the day\'s sunset when given the sun times', () => {
  const dec = { sunrise: 6.83, sunset: 17.22 }, jun = { sunrise: 5.13, sunset: 19.03 };
  expect(nightAmount(17)).toBeLessThan(0.5); // the authored curve: still light at 17:00
  expect(nightAmount(17, dec)).toBeGreaterThan(nightAmount(17)); // December: darker at the same clock time
  expect(nightAmount(17, jun)).toBeLessThan(nightAmount(17)); // June: still light
  expect(nightAmount(12, dec)).toBe(0); expect(nightAmount(23, jun)).toBe(1);
  let prev = nightAmount(12, dec);
  for (let t = 12.1; t <= 22; t += 0.1) { const n = nightAmount(t, dec); expect(n).toBeGreaterThanOrEqual(prev - 1e-9); prev = n; }
});
