import { describe, expect, it } from 'vitest';
import { BASE_ELEVATION_M, type RangeRing } from '@ktm/geo';
import { TOP_AUX, clipH, ContourBuilder, levelSegment, snowLine, SKIRT_M, stepAt, ZONES, type ContourOptions } from './contour.ts';

const ring = (cols: number, rows: number, spacing: number, f: (i: number, j: number) => number, x0 = 0, z0 = 0): RangeRing => {
  const heights = new Int16Array(cols * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) heights[j * cols + i] = f(i, j);
  return { cols, rows, spacing, x0, z0, heights };
};
const opts: ContourOptions = { color: () => [0.5, 0.5, 0.5], zones: [{ to: Infinity, step: 100 }] };

/** Area (m^2) of the top faces and the list of wall heights of a built contour. */
function stats(c: ReturnType<ContourBuilder['buildAll']>) {
  let area = 0; const walls: number[] = []; const topYs = new Set<number>();
  for (let t = 0; t < c.triangles; t++) {
    const v = [0, 1, 2].map((k) => (t * 3 + k) * 3), a = [0, 1, 2].map((k) => c.aux[(t * 3 + k) * 2]!);
    const P = v.map((o) => [c.positions[o]!, c.positions[o + 1]!, c.positions[o + 2]!]);
    if (a.every((x) => x === TOP_AUX)) {
      area += Math.abs((P[1]![0]! - P[0]![0]!) * (P[2]![2]! - P[0]![2]!) - (P[2]![0]! - P[0]![0]!) * (P[1]![2]! - P[0]![2]!)) / 2;
      expect(P[0]![1]).toBeCloseTo(P[1]![1]!, 3); expect(P[0]![1]).toBeCloseTo(P[2]![1]!, 3); // a top is flat
      topYs.add(Math.round(P[0]![1]! * 100) / 100);
    } else walls.push(Math.max(...P.map((p) => p[1]!)) - Math.min(...P.map((p) => p[1]!)));
  }
  return { area, walls, topYs };
}

describe('contour of a ring', () => {
  it('a flat sheet is one layer: its tops cover the ring exactly and there is no wall but the skirt', () => {
    const r = ring(5, 5, 500, () => 1300 + 12);
    const c = new ContourBuilder([r], opts).buildAll();
    const s = stats(c);
    expect(s.area).toBeCloseTo(4 * 500 * 4 * 500, 0);
    expect(s.topYs.size).toBe(1);
    expect([...s.topYs][0]).toBeCloseTo(12 - 12 + 0, 0); // level 1300 -> y 0
    expect(Math.max(...s.walls)).toBeCloseTo(SKIRT_M, 3); // only the open edges
    expect(Math.min(...s.walls)).toBeCloseTo(SKIRT_M, 3);
  });

  it('a slope is stepped cards: tops tile the ring, every top is flat at a multiple of the step, every contour wall is one step high', () => {
    const r = ring(9, 9, 500, (i) => 1300 + i * 160); // rises 160 m per cell eastward: crosses several 100 m levels
    const c = new ContourBuilder([r], opts).buildAll();
    const s = stats(c);
    expect(s.area).toBeCloseTo(8 * 500 * 8 * 500, 0);
    for (const y of s.topYs) expect(Math.abs(((y + BASE_ELEVATION_M) / 100) - Math.round((y + BASE_ELEVATION_M) / 100))).toBeLessThan(1e-3);
    const inner = s.walls.filter((h) => h < SKIRT_M - 1);
    expect(inner.length).toBeGreaterThan(0);
    for (const h of inner) expect(h).toBeCloseTo(100, 3);
  });

  it('layers climb: the tallest top is the highest level the field reaches', () => {
    const r = ring(5, 5, 500, (i, j) => 1300 + i * 400 + j * 40);
    const c = new ContourBuilder([r], opts).buildAll();
    const top = 1300 + 4 * 400 + 4 * 40; // 2900
    expect(c.maxY).toBeCloseTo(Math.floor(top / 100) * 100 - BASE_ELEVATION_M, 3);
  });

  it('leaves out the cells a finer ring covers and skirts the hole', () => {
    const inner = ring(5, 5, 500, () => 1400, -1000, -1000);
    const outer = ring(5, 5, 1000, () => 1400, -2000, -2000); // covers -2000..2000; the inner ring covers -1000..1000, four of its cells
    const only = stats(new ContourBuilder([outer], opts).buildAll()).area;
    const both = stats(new ContourBuilder([inner, outer], opts).buildAll()).area;
    expect(only).toBeCloseTo(4000 * 4000, 0);
    expect(both).toBeCloseTo(4000 * 4000, 0); // 2000 x 2000 inner + the outer without the four cells it covers
  });

  it('closes a step between zones with a wall, so no crack shows', () => {
    const zones = [{ to: 600, step: 20 }, { to: Infinity, step: 100 }];
    const r = ring(5, 3, 500, () => 1350, 0, 0);
    const c = new ContourBuilder([r], { color: () => [1, 1, 1], zones }).buildAll();
    // cells with centres 250 (fine, top 1340) and 750 (coarse, top 1300): the fine cell drops a 40 m wall over the gap
    let gap = 0;
    for (let t = 0; t < c.triangles; t++) {
      const o = t * 9, ys = [c.positions[o + 1]!, c.positions[o + 4]!, c.positions[o + 7]!];
      const h = Math.max(...ys) - Math.min(...ys);
      if (Math.abs(h - 40) < 1e-3) gap++;
    }
    expect(gap).toBeGreaterThan(0);
  });

  it('works in slices and finishes the same as in one go', () => {
    const r = ring(30, 30, 500, (i, j) => 1300 + Math.round(200 * Math.sin(i / 3) * Math.cos(j / 4)));
    const a = new ContourBuilder([r], opts).buildAll();
    const b = new ContourBuilder([r], opts);
    let t = 0, calls = 0;
    while (!b.step(1, () => t++)) calls++;
    expect(calls).toBeGreaterThan(1);
    expect(b.progress).toBe(1);
    expect(b.result().triangles).toBe(a.triangles);
  });
});

describe('contour helpers', () => {
  it('the step grows with distance and each is a multiple of the one before', () => {
    expect(stepAt(1_000)).toBe(8);
    expect(stepAt(60_000)).toBe(240);
    for (let i = 1; i < ZONES.length; i++) expect(ZONES[i]!.step % ZONES[i - 1]!.step).toBe(0);
    expect(ZONES[ZONES.length - 1]!.step).toBeLessThanOrEqual(250);
    expect(ZONES[ZONES.length - 2]!.step).toBeGreaterThanOrEqual(100);
  });
  it('snow lies lower on north faces', () => {
    expect(snowLine(1)).toBeLessThan(snowLine(-1));
    expect(snowLine(1)).toBeGreaterThanOrEqual(4800);
    expect(snowLine(-1)).toBeLessThanOrEqual(5400);
  });
  it('clips a triangle to a band and finds the contour segment', () => {
    const a = { x: 0, z: 0, h: 0 }, b = { x: 100, z: 0, h: 100 }, c = { x: 0, z: 100, h: 0 };
    const band = clipH(clipH([a, b, c], 25, true), 75, false);
    expect(band.length).toBeGreaterThanOrEqual(3);
    for (const v of band) { expect(v.h).toBeGreaterThanOrEqual(25 - 1e-9); expect(v.h).toBeLessThanOrEqual(75 + 1e-9); }
    const seg = levelSegment(a, b, c, 50)!;
    expect(seg[0]).toBeCloseTo(50); expect(seg[2]).toBeCloseTo(50);
    expect(levelSegment(a, b, c, 150)).toBeUndefined();
  });
});
