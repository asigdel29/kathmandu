import { describe, expect, it } from 'vitest';
import { cutCorners, tornRect, tornRing } from './paperEdge.ts';

describe('tornRing', () => {
  it('is deterministic per seed and differs between seeds', () => {
    expect(tornRing(3, 0, 0, 100)).toEqual(tornRing(3, 0, 0, 100));
    expect(tornRing(3, 0, 0, 100)).not.toEqual(tornRing(4, 0, 0, 100));
  });
  it('only ever takes paper away: every point is inside the radius, and not by a lot', () => {
    const r = 100;
    for (const p of tornRing(7, 50, 60, r)) {
      const d = Math.hypot(p[0] - 50, p[1] - 60);
      expect(d).toBeLessThanOrEqual(r + 1e-9);
      expect(d).toBeGreaterThan(r * 0.9);
    }
  });
  it('winds once around the centre (a simple outline: no loops or spikes)', () => {
    const pts = tornRing(11, 0, 0, 80);
    let turn = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = Math.atan2(pts[i]![1], pts[i]![0]); const b = Math.atan2(pts[(i + 1) % pts.length]![1], pts[(i + 1) % pts.length]![0]);
      let d = b - a; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
      expect(d).toBeGreaterThan(0);
      turn += d;
    }
    expect(turn).toBeCloseTo(2 * Math.PI, 6);
  });
  it('has a point every few pixels', () => {
    expect(tornRing(1, 0, 0, 100, { step: 5 }).length).toBeGreaterThan(100);
  });
});

describe('tornRect', () => {
  it('stays inside the rectangle and covers all four sides', () => {
    const pts = tornRect(5, 10, 20, 210, 120);
    for (const [x, y] of pts) { expect(x).toBeGreaterThanOrEqual(10); expect(x).toBeLessThanOrEqual(210); expect(y).toBeGreaterThanOrEqual(20); expect(y).toBeLessThanOrEqual(120); }
    expect(Math.min(...pts.map((p) => p[0]))).toBeLessThan(12);
    expect(Math.max(...pts.map((p) => p[0]))).toBeGreaterThan(208);
    expect(Math.min(...pts.map((p) => p[1]))).toBeLessThan(22);
    expect(Math.max(...pts.map((p) => p[1]))).toBeGreaterThan(118);
  });
  it('is deterministic per seed', () => { expect(tornRect(2, 0, 0, 50, 50)).toEqual(tornRect(2, 0, 0, 50, 50)); });
});

describe('cutCorners', () => {
  it('gives four slightly different radii around the base', () => {
    const c = cutCorners(9, 5);
    expect(c).toHaveLength(4);
    for (const r of c) { expect(r).toBeGreaterThanOrEqual(3.4); expect(r).toBeLessThanOrEqual(7.1); }
    expect(new Set(c).size).toBeGreaterThan(1);
  });
});
