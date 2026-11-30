import { describe, expect, it } from 'vitest';
import { keyDirection, MOODS, moodAt } from './moods.ts';

const deg = (r: number) => (r * 180) / Math.PI;

describe('moodAt (the game clock picks the light)', () => {
  it('holds pure moods in their windows', () => {
    expect(moodAt(12)).toEqual({ a: 'day', b: 'day', k: 0 });
    expect(moodAt(17)).toEqual({ a: 'golden', b: 'golden', k: 0 });
    expect(moodAt(16.75)).toEqual({ a: 'golden', b: 'golden', k: 0 });
    expect(moodAt(20.5)).toEqual({ a: 'night', b: 'night', k: 0 });
    expect(moodAt(2)).toEqual({ a: 'night', b: 'night', k: 0 });
  });
  it('blends between neighbours, smoothly and monotonically', () => {
    const m = moodAt(18);
    expect(m.a).toBe('golden'); expect(m.b).toBe('dusk');
    expect(m.k).toBeGreaterThan(0.3); expect(m.k).toBeLessThan(0.7);
    let last = -1;
    for (let t = 18.5; t <= 19.5; t += 0.05) { const { a, b, k } = moodAt(t); expect([a, b]).toEqual(['dusk', 'night']); expect(k).toBeGreaterThanOrEqual(last); last = k; }
  });
  it('wraps any hour into the day', () => {
    expect(moodAt(36)).toEqual(moodAt(12));
    expect(moodAt(-3.5)).toEqual(moodAt(20.5));
  });
});

describe('keyDirection', () => {
  it('puts the day key 55 deg off the camera axis toward its left, 50 deg up', () => {
    const [x, y, z] = keyDirection(MOODS.day.az, MOODS.day.elev);
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 6);
    expect(deg(Math.asin(y))).toBeCloseTo(50, 5);
    expect(x).toBeLessThan(0); // camera's left
    expect(z).toBeGreaterThan(0); // a little toward the camera
    expect(deg(Math.atan2(-x, z))).toBeCloseTo(55, 5);
  });
  it('golden hour keys sit at 28 deg, dusk lower still', () => {
    expect(deg(Math.asin(keyDirection(MOODS.golden.az, MOODS.golden.elev)[1]))).toBeCloseTo(28, 5);
    expect(MOODS.dusk.elev).toBeLessThan(MOODS.golden.elev);
  });
});

describe('MOODS (spec LIGHT line)', () => {
  it('uses the spec colours and ratios', () => {
    expect(MOODS.day.key).toBe('#FFE2B8');
    expect(MOODS.day.fill).toBe('#F3E6D2');
    expect(MOODS.day.fi / MOODS.day.ki).toBeCloseTo(0.3, 5);
    expect(MOODS.day.leak).toBe('#B98753');
    expect(MOODS.golden.key).toBe('#FFB873');
    expect(MOODS.golden.fi / MOODS.golden.ki).toBeCloseTo(0.25, 5);
    expect(MOODS.dusk.key).toBe('#D9A0B8');
    expect(MOODS.dusk.fi / MOODS.dusk.ki).toBeCloseTo(0.33, 5);
    expect(MOODS.dusk.leak).toBe('#9B6E8A');
    expect(MOODS.night.key).toBe('#9FB1D9');
    expect(MOODS.night.leak).toBe('#2B3556');
    expect(MOODS.night.post.haze).toBe('#3A4466');
    expect(MOODS.day.post.haze).toBe('#E6D6BC');
    expect(MOODS.golden.post.haze).toBe('#C9A48C');
  });
  it('lamps and lit panes only come on toward night', () => {
    expect(MOODS.day.lamp).toBe(0);
    expect(MOODS.night.lamp).toBeGreaterThan(MOODS.dusk.lamp);
    expect(MOODS.night.glow).toBeGreaterThan(MOODS.day.glow);
  });
  it('never grains, never splits colour (spec BANNED line)', () => {
    for (const m of Object.values(MOODS)) { expect(m.post.grain ?? 0).toBe(0); expect(m.post.chroma ?? 0).toBe(0); }
  });
});

describe('moodAt follows the sun through the year', () => {
  const dec = { sunrise: 6 + 59 / 60, sunset: 17 + 17 / 60 };
  const jun = { sunrise: 5 + 16 / 60, sunset: 18 + 57 / 60 };
  it('is the authored schedule when no sun is given', () => {
    for (let t = 0; t < 24; t += 0.25) expect(moodAt(t, undefined)).toEqual(moodAt(t));
  });
  it('shifts the evening earlier in December and later in June', () => {
    expect(moodAt(12, dec)).toEqual({ a: 'day', b: 'day', k: 0 });
    const sunsetDec = moodAt(dec.sunset, dec);
    expect(sunsetDec.a).toBe('golden'); expect(sunsetDec.b).toBe('dusk');
    expect(sunsetDec.k).toBeGreaterThan(0.1); expect(sunsetDec.k).toBeLessThan(0.7);
    expect(moodAt(22, dec)).toEqual({ a: 'night', b: 'night', k: 0 });
    // the same clock time is still full day in June, but already dusk-bound in December
    expect(moodAt(16.9, jun)).toEqual({ a: 'day', b: 'day', k: 0 });
    expect(moodAt(16.9, dec).a).toBe('golden');
  });
  it('lights the morning from sunrise', () => {
    const rise = moodAt(dec.sunrise, dec);
    expect(rise.a).toBe('dusk'); expect(rise.b).toBe('golden');
    expect(moodAt(jun.sunrise - 2, jun)).toEqual({ a: 'night', b: 'night', k: 0 });
  });
  it('blends smoothly across 24 h (no jump in k over a minute: the 30 min window is the steepest) in both seasons', () => {
    for (const sun of [dec, jun]) {
      let prev = moodAt(0, sun);
      for (let m = 1; m <= 24 * 60; m++) {
        const cur = moodAt(m / 60, sun);
        if (cur.a === prev.a && cur.b === prev.b) expect(Math.abs(cur.k - prev.k)).toBeLessThan(0.055);
        prev = cur;
      }
    }
  });
});
