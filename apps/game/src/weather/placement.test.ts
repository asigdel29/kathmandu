import { expect, it } from 'vitest';
import { hash01, mistCellsNear, MIST_RADIUS_M, RAIN_BOX, RAIN_FALL_MS, rainStroke } from './placement.ts';

it('hash01 is deterministic and spread over [0,1)', () => {
  expect(hash01(3, 4, 5)).toBe(hash01(3, 4, 5));
  let lo = 1, hi = 0, sum = 0;
  for (let i = 0; i < 2000; i++) { const v = hash01(i, i * 7, 1); lo = Math.min(lo, v); hi = Math.max(hi, v); sum += v; }
  expect(lo).toBeGreaterThanOrEqual(0); expect(hi).toBeLessThan(1);
  expect(sum / 2000).toBeGreaterThan(0.45); expect(sum / 2000).toBeLessThan(0.55);
});

it('rain falls at paper speed, stays in the box around the focus and wraps', () => {
  const fx = 500, fz = -300;
  for (let i = 0; i < 300; i++) {
    for (const t of [0, 0.7, 3.3, 41]) {
      const s = rainStroke(i, t, fx, fz);
      expect(Math.abs(s.x - fx)).toBeLessThanOrEqual(RAIN_BOX.w / 2 + 1e-9);
      expect(Math.abs(s.z - fz)).toBeLessThanOrEqual(RAIN_BOX.d / 2 + 1e-9);
      expect(s.y).toBeGreaterThan(0); expect(s.y).toBeLessThanOrEqual(RAIN_BOX.h);
    }
  }
  const a = rainStroke(7, 1, fx, fz), b = rainStroke(7, 1.1, fx, fz);
  const fall = a.y - b.y;
  if (fall > 0) expect(fall / 0.1).toBeGreaterThan(RAIN_FALL_MS * 0.8), expect(fall / 0.1).toBeLessThan(RAIN_FALL_MS * 1.2);
  expect(rainStroke(7, 1, fx, fz)).toEqual(a);
});

it('rain follows the focus: the same stroke is always within the box of the new focus', () => {
  const s = rainStroke(5, 2, 0, 0), s2 = rainStroke(5, 2, 1000, 0);
  expect(Math.abs(s2.x - 1000)).toBeLessThanOrEqual(RAIN_BOX.w / 2);
  expect(s.y).toBeCloseTo(s2.y, 9);
});

it('mist sails: none in clear air, more as it thickens, never moving', () => {
  expect(mistCellsNear(0, 0, 0.02)).toEqual([]);
  const thin = mistCellsNear(100, 100, 0.3), thick = mistCellsNear(100, 100, 1);
  expect(thick.length).toBeGreaterThan(thin.length);
  expect(thin.length).toBeGreaterThan(0);
  expect(thick.length).toBeLessThan(70);
  for (const c of thin) expect(thick.find((t) => t.key === c.key)).toEqual(c);
  for (const c of thick) { expect(Math.hypot(c.x - 100, c.z - 100)).toBeLessThanOrEqual(MIST_RADIUS_M); expect(c.height).toBeGreaterThan(2.5); expect(c.height).toBeLessThan(4.3); }
});

it('mist sails stay put as the focus moves', () => {
  const a = mistCellsNear(0, 0, 0.8), b = mistCellsNear(10, 0, 0.8);
  const shared = a.filter((c) => b.some((d) => d.key === c.key));
  expect(shared.length).toBeGreaterThan(a.length / 2);
  for (const c of shared) expect(b.find((d) => d.key === c.key)).toEqual(c);
});
