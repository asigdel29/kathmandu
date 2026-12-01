import { describe, expect, it } from 'vitest';
import { MOODS } from '../paper/moods.ts';
import { hexRgb, layerColor, linear, mixRgb, needsBackdrop, RANGE_ALTITUDE_M, RANGE_EXAGGERATION, RANGE_TILT_DEG, rangeExaggeration, resolveSky, SKY, snowColor, topRayDeg } from './skyMoods.ts';

describe('the sky per mood', () => {
  it('has the four moods of the world, each with the spec haze', () => {
    expect(Object.keys(SKY).sort()).toEqual(Object.keys(MOODS).sort());
    expect(SKY.day.haze).toBe('#E6D6BC');
    expect(SKY.golden.haze).toBe('#C9A48C');
    expect(SKY.night.haze).toBe('#3A4466');
  });
  it('day is a pale warm blue over cream, golden hour peach, dusk lilac, night navy', () => {
    const [dr, dg, db] = hexRgb(SKY.day.zenith), [hr, hg, hb] = hexRgb(SKY.day.horizon);
    expect(db).toBeGreaterThan(dr); // blue overhead
    expect(hr).toBeGreaterThan(hb); // cream (warm) at the horizon
    expect(hr + hg + hb).toBeGreaterThan(dr + dg + db); // lighter toward the horizon
    const peach = hexRgb(SKY.golden.horizon); expect(peach[0]).toBeGreaterThan(peach[2] + 0.2);
    const lilac = hexRgb(SKY.dusk.mid); expect(lilac[2]).toBeGreaterThan(lilac[1]); expect(lilac[0]).toBeGreaterThan(lilac[1]);
    const navy = hexRgb(SKY.night.zenith); expect(navy[2]).toBeGreaterThan(navy[0] * 2); expect(navy[2]).toBeLessThan(0.35);
  });
  it('blends two moods in display space and ends exactly on each', () => {
    hexRgb(SKY.day.zenith).forEach((v, i) => expect(resolveSky('day', 'night', 0).zenith[i]).toBeCloseTo(v, 12));
    hexRgb(SKY.night.zenith).forEach((v, i) => expect(resolveSky('day', 'night', 1).zenith[i]).toBeCloseTo(v, 12));
    const mid = resolveSky('day', 'night', 0.5).haze, want = mixRgb(hexRgb(SKY.day.haze), hexRgb(SKY.night.haze), 0.5);
    expect(mid[0]).toBeCloseTo(want[0], 12);
  });
  it('the linear value of a display colour', () => {
    expect(linear([1, 1, 1])).toEqual([1, 1, 1]);
    expect(linear([0, 0, 0])).toEqual([0, 0, 0]);
    expect(linear([0.5, 0.5, 0.5])[0]).toBeCloseTo(0.2140, 3);
  });
});

describe('the cards of the range', () => {
  const lum = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  it('steps lighter going up the hills', () => {
    expect(lum(layerColor(3000, 0, 0))).toBeGreaterThan(lum(layerColor(1900, 0, 0)));
  });
  it('is cooler and darker on a north face', () => {
    const s = layerColor(3500, -1, 0), n = layerColor(3500, 1, 0);
    expect(n[2]! / n[0]!).toBeGreaterThan(s[2]! / s[0]!);
  });
  it('snow is cream card, never pure white', () => {
    const c = snowColor(5200, 0);
    expect(Math.max(...c)).toBeLessThan(1);
    expect(c[0]).toBeGreaterThan(c[2]); // warm
    expect(lum(c)).toBeGreaterThan(lum(layerColor(4400, 0, 0)) * 1.5);
  });
});

describe('when the backdrop is needed', () => {
  it('loads below about 40 degrees of tilt or above about 3 km of altitude, never otherwise', () => {
    expect(RANGE_TILT_DEG).toBe(40); expect(RANGE_ALTITUDE_M).toBe(3000);
    expect(needsBackdrop(20, 120)).toBe(true);
    expect(needsBackdrop(40, 500)).toBe(true);
    expect(needsBackdrop(41, 500)).toBe(false);
    expect(needsBackdrop(70, 9000)).toBe(true);
    expect(needsBackdrop(60, 2999)).toBe(false);
  });
  it('the top ray of the frame is tilt minus half the lens', () => {
    expect(topRayDeg(20, 40)).toBe(0);
    expect(topRayDeg(10, 56)).toBe(-18);
  });
});

describe('the far range stands taller than true', () => {
  it('is 1 in the valley and up to 1 + RANGE_EXAGGERATION from 90 km, growing smoothly', () => {
    expect(rangeExaggeration(0)).toBe(1);
    expect(rangeExaggeration(25_000)).toBe(1);
    expect(rangeExaggeration(120_000)).toBeCloseTo(1 + RANGE_EXAGGERATION, 12);
    let prev = 1;
    for (let d = 25_000; d <= 90_000; d += 5_000) { const e = rangeExaggeration(d); expect(e).toBeGreaterThanOrEqual(prev); prev = e; }
  });
});
