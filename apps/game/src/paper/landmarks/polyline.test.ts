import { expect, it } from 'vitest';
import { polylineDistance, polylineOf } from './site.ts';
import type { Pt } from './geometry.ts';

/** The distance to a polyline measured segment by segment, the plain way. */
function brute(line: readonly Pt[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i]!, [bx, bz] = line[i + 1]!, dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    best = Math.min(best, Math.hypot(x - (ax + t * dx), z - (az + t * dz)));
  }
  return best;
}

it('measures the distance to a river line as the plain way does, and gives up beyond the cap', () => {
  const line: Pt[] = [[-40, 5], [-10, -12], [8, 3], [30, -2], [55, 25], [70, 24]];
  const poly = polylineOf(line), cap = 13.5;
  let near = 0;
  for (let x = -60; x <= 90; x += 3.7) for (let z = -50; z <= 60; z += 3.1) {
    const d = brute(line, x, z), got = polylineDistance(poly, x, z, cap);
    if (d < cap) { expect(got).toBeCloseTo(d, 9); near++; } else expect(got).toBe(Infinity);
  }
  expect(near).toBeGreaterThan(100);
});

it('copes with a line that is a single point or has no segment', () => {
  expect(polylineDistance(polylineOf([]), 1, 1, 5)).toBe(Infinity);
  expect(polylineDistance(polylineOf([[0, 0]]), 1, 1, 5)).toBe(Infinity);
  expect(polylineDistance(polylineOf([[2, 2], [2, 2]]), 2, 5, 5)).toBeCloseTo(3, 9);
});
