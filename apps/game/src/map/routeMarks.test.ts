import { describe, expect, it } from 'vitest';
import { cumulative, marksAhead } from './routeMarks.ts';

describe('marksAhead', () => {
  // an L: 0,0 -> 100,0 -> 100,100
  const points = [{ x: 0, z: 0 }, { x: 100, z: 0 }, { x: 100, z: 100 }];
  const cum = cumulative(points);

  it('places marks at fixed distances along the route, so they stay put while the player walks', () => {
    const a = marksAhead({ points, next: 1, at: { x: 3, z: 0 } }, cum, 10, 30);
    expect(a.map((m) => [m.x, m.z])).toEqual([[10, 0], [20, 0], [30, 0]]);
    const b = marksAhead({ points, next: 1, at: { x: 7, z: 0 } }, cum, 10, 30);
    expect(b.map((m) => [m.x, m.z])).toEqual([[10, 0], [20, 0], [30, 0]]);
    expect(a[0]!.dx).toBeCloseTo(1); expect(a[0]!.dz).toBeCloseTo(0);
  });

  it('turns the marks with the route at a corner and stops at its end', () => {
    const m = marksAhead({ points, next: 1, at: { x: 85, z: 0 } }, cum, 10, 1000);
    expect(m.map((p) => [p.x, p.z])).toEqual([[90, 0], [100, 0], [100, 10], [100, 20], [100, 30], [100, 40], [100, 50], [100, 60], [100, 70], [100, 80], [100, 90]]);
    expect(m[2]!.dx).toBeCloseTo(0); expect(m[2]!.dz).toBeCloseTo(1);
  });

  it('gives nothing without a route', () => {
    expect(marksAhead({ points: [], next: 1, at: { x: 0, z: 0 } }, [], 10, 100)).toEqual([]);
  });
});
