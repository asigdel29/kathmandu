import { describe, expect, it } from 'vitest';
import { BASE_ELEVATION_M, type RangeRing } from '@ktm/geo';
import { BLEND_CELLS, ContourBuilder, cubicAt, REFINE, SKIRT_M, snowLine, stepAt, surfaceAt, ZONES, type Contour } from './contour.ts';

const ring = (cols: number, rows: number, spacing: number, f: (i: number, j: number) => number, x0 = 0, z0 = 0): RangeRing => {
  const heights = new Int16Array(cols * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) heights[j * cols + i] = f(i, j);
  return { cols, rows, spacing, x0, z0, heights };
};

/** Plan area (m^2) of the surface triangles (a skirt is vertical, so it has none) and the vertical extent of the skirts. */
function stats(c: Contour) {
  let area = 0, skirt = 0;
  for (let t = 0; t < c.triangles; t++) {
    const v = [0, 1, 2].map((k) => c.indices[t * 3 + k]! * 3);
    const P = v.map((o) => [c.positions[o]!, c.positions[o + 1]!, c.positions[o + 2]!]);
    const a = Math.abs((P[1]![0]! - P[0]![0]!) * (P[2]![2]! - P[0]![2]!) - (P[2]![0]! - P[0]![0]!) * (P[1]![2]! - P[0]![2]!)) / 2;
    if (a > 1e-6) area += a; else skirt = Math.max(skirt, Math.max(...P.map((p) => p[1]!)) - Math.min(...P.map((p) => p[1]!)));
  }
  return { area, skirt };
}

describe('the smooth surface of a ring', () => {
  it('passes through every sample and is a curve between them, never a box', () => {
    const r = ring(9, 9, 1500, (i, j) => 1500 + Math.round(900 * Math.sin(i / 1.7) * Math.cos(j / 2.3)));
    for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) expect(cubicAt(r, i, j)).toBeCloseTo(r.heights[j * 9 + i]!, 6);
    // along a row the height changes at every sub-step: no plateau the width of a DEM cell
    const row = Array.from({ length: 4 * 3 + 1 }, (_, k) => cubicAt(r, 2 + k / 3, 3.4));
    let flat = 0;
    for (let k = 1; k < row.length; k++) if (Math.abs(row[k]! - row[k - 1]!) < 1e-9) flat++;
    expect(flat).toBe(0);
  });
  it('reproduces a plane exactly, so a ramp is a smooth ramp', () => {
    const r = ring(8, 8, 500, (i, j) => 1300 + i * 100 + j * 40);
    expect(cubicAt(r, 3.37, 4.81)).toBeCloseTo(1300 + 3.37 * 100 + 4.81 * 40, 6);
  });
  it('never overshoots a summit or digs under a cliff: it stays between the cell corners', () => {
    const r = ring(7, 7, 1500, (i, j) => (i === 3 && j === 3 ? 7000 : 1400));
    let hi = -Infinity, lo = Infinity;
    for (let k = 0; k <= 60; k++) for (let m = 0; m <= 60; m++) { const h = cubicAt(r, k / 10, m / 10); hi = Math.max(hi, h); lo = Math.min(lo, h); }
    expect(hi).toBeCloseTo(7000, 6); expect(lo).toBeCloseTo(1400, 6);
  });
  it('the surface at a world point comes from the finest ring that holds it', () => {
    const fine = ring(5, 5, 500, () => 1400, -1000, -1000), coarse = ring(5, 5, 1500, () => 1800, -3000, -3000);
    expect(surfaceAt([fine, coarse], 0, 0)).toBe(1400);
    expect(surfaceAt([fine, coarse], 2500, 0)).toBe(1800);
    expect(surfaceAt([fine, coarse], 9000, 0)).toBeUndefined();
  });
});

describe('the mesh of the range', () => {
  it('covers a ring exactly once, on a grid three times finer than its samples', () => {
    const r = ring(5, 5, 500, () => 1312);
    const c = new ContourBuilder([r]).buildAll();
    expect(REFINE).toBe(3);
    expect(stats(c).area).toBeCloseTo(4 * 500 * 4 * 500, 0);
    expect(c.vertices).toBeGreaterThanOrEqual(13 * 13); // 13 x 13 surface vertices, and the skirts
    expect(c.maxY).toBeCloseTo(1312 - BASE_ELEVATION_M, 3);
  });
  it('stores the true height and the slope of each vertex, and sets the vertex at the height above the datum', () => {
    const r = ring(9, 9, 500, (i) => 1300 + i * 160); // 0.32 up per metre eastward
    const c = new ContourBuilder([r]).buildAll();
    for (let v = 0; v < 25 * 25; v++) {
      const y = c.positions[v * 3 + 1]!, h = c.info[v * 3]!;
      expect(h - BASE_ELEVATION_M).toBeCloseTo(y, 3);
      expect(c.info[v * 3 + 1]!).toBeCloseTo(0.32, 3); // dh/dx
      expect(c.info[v * 3 + 2]!).toBeCloseTo(0, 6);    // dh/dz
    }
  });
  it('is smooth: a ramp has no step at any vertex, however the layers are cut later', () => {
    const r = ring(9, 9, 1500, (i) => 1300 + i * 360);
    const c = new ContourBuilder([r]).buildAll();
    const along: number[] = [];
    for (let i = 0; i < 25; i++) along.push(c.info[i * 3]!); // the first grid row, west to east
    for (let i = 1; i < along.length; i++) expect(along[i]! - along[i - 1]!).toBeCloseTo(360 / 3, 3);
  });
  it('hangs a skirt under every open edge, so no crack shows the sky', () => {
    const r = ring(4, 4, 500, () => 1400);
    const s = stats(new ContourBuilder([r]).buildAll());
    expect(s.skirt).toBeCloseTo(SKIRT_M, 3);
  });
  it('leaves out the cells a finer ring covers and skirts the hole', () => {
    const inner = ring(5, 5, 500, () => 1400, -1000, -1000);
    const outer = ring(5, 5, 1000, () => 1400, -2000, -2000); // covers -2000..2000; the inner ring covers -1000..1000
    const only = stats(new ContourBuilder([outer]).buildAll()).area;
    const both = stats(new ContourBuilder([inner, outer]).buildAll()).area;
    expect(only).toBeCloseTo(4000 * 4000, 0);
    expect(both).toBeCloseTo(4000 * 4000, 0); // 2000 x 2000 inner + the outer without the cells it covers
  });
  it('blends the border of a fine ring into the coarse ring around it, so there is no step at the seam', () => {
    const n = 2 * BLEND_CELLS + 3;
    const fine = ring(n, n, 500, () => 1400, -((n - 1) / 2) * 500, -((n - 1) / 2) * 500);
    const coarse = ring(9, 9, 2000, () => 1700, -8000, -8000);
    const c = new ContourBuilder([fine, coarse]).buildAll();
    const cols = (n - 1) * REFINE + 1;
    expect(c.info[0]!).toBeCloseTo(1700, 3);                                                    // the corner takes the coarse height
    expect(c.info[(Math.floor(cols / 2) * cols + Math.floor(cols / 2)) * 3]!).toBeCloseTo(1400, 3); // the middle keeps its own
  });
  it('works in slices and finishes the same as in one go', () => {
    const r = ring(30, 30, 500, (i, j) => 1300 + Math.round(200 * Math.sin(i / 3) * Math.cos(j / 4)));
    const a = new ContourBuilder([r]).buildAll();
    const b = new ContourBuilder([r]);
    let t = 0, calls = 0;
    let last = 0;
    while (!b.step(1, () => t++)) { calls++; expect(b.progress).toBeGreaterThanOrEqual(last); last = b.progress; }
    expect(calls).toBeGreaterThan(1);
    expect(b.progress).toBe(1);
    const res = b.result();
    expect(res.triangles).toBe(a.triangles);
    expect(res.positions).toEqual(a.positions);
  });
  it('every index points at a vertex', () => {
    const r = ring(40, 40, 500, (i, j) => 1300 + i * j);
    const c = new ContourBuilder([r]).buildAll();
    let max = 0;
    for (const i of c.indices) if (i > max) max = i;
    expect(max).toBeLessThan(c.vertices);
  });
});

describe('contour helpers', () => {
  it('the step grows with distance and each is a multiple of the one before', () => {
    expect(stepAt(1_000)).toBe(8);
    expect(stepAt(60_000)).toBe(160);
    for (let i = 1; i < ZONES.length; i++) expect(ZONES[i]!.step % ZONES[i - 1]!.step).toBe(0);
    expect(ZONES[ZONES.length - 1]!.step).toBeLessThanOrEqual(250);
    expect(ZONES[ZONES.length - 1]!.step).toBeGreaterThanOrEqual(100);
  });
  it('snow lies lower on north faces', () => {
    expect(snowLine(1)).toBeLessThan(snowLine(-1));
    expect(snowLine(1)).toBeGreaterThanOrEqual(4800);
    expect(snowLine(-1)).toBeLessThanOrEqual(5400);
  });
});
