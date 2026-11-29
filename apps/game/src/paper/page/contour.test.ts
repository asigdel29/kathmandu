import { describe, expect, it } from 'vitest';
import { buildRelief, CONTOUR_STEP_M, padHeights, prominence } from './contour.ts';

const N = 65, CELL = 12.5;

/** A cone of `peak` metres centred at (cx, cz) (metres, tile-local) with the given base radius. */
const cone = (peak: number, cx: number, cz: number, radius: number) => (x: number, z: number) => Math.max(0, peak * (1 - Math.hypot(x - cx, z - cz) / radius));
const grid = (f: (x: number, z: number) => number, ox = 0, oz = 0) => {
  const g = new Float32Array(N * N);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) g[r * N + c] = f(ox + c * CELL, oz + r * CELL);
  return g;
};
const reliefOf = (h: Float32Array, neighbour: (dc: number, dr: number) => Float32Array | undefined = () => undefined) =>
  buildRelief(h, N, prominence(padHeights(h, N, neighbour), N), CELL);

describe('contour relief', () => {
  it('builds a synthetic 40 m hill as 5 card layers, every top on a multiple of the step', () => {
    const rel = reliefOf(grid(cone(40, 400, 400, 300)));
    expect(rel.hasHill).toBe(true);
    expect(rel.layers).toBe(5);
    expect(rel.kHi - rel.kLo + 1).toBe(5);
    const m = rel.mesh;
    let tops = 0;
    for (let i = 0; i < m.kind.length; i++) {
      if (m.kind[i] !== 0) continue;
      tops++;
      const y = m.positions[i * 3 + 1]! / CONTOUR_STEP_M;
      expect(Math.abs(y - Math.round(y))).toBeLessThan(1e-6);
    }
    expect(tops).toBeGreaterThan(0);
    // walls exist, face outwards and stand between the page and the step top
    let walls = 0;
    for (let i = 0; i < m.kind.length; i++) if (m.kind[i] === 1) walls++;
    expect(walls).toBeGreaterThan(0);
    expect(m.indices.length % 3).toBe(0);
  });

  it('lowers the page under the hill and leaves it smooth outside', () => {
    const h = grid(cone(40, 400, 400, 300));
    const rel = reliefOf(h);
    const centre = 32 * N + 32, far = 2 * N + 2;
    expect(rel.pageY[centre]!).toBeLessThan(rel.step * rel.kLo);
    expect(rel.pageY[far]).toBe(h[far]);
  });

  it('snaps to the nearest step top inside the hill only', () => {
    const rel = reliefOf(grid(cone(40, 400, 400, 300)));
    expect(rel.visualY(400, 400)).toBe(40);
    expect(rel.visualY(400 + 100, 400)).toBeDefined();
    expect(rel.visualY(5, 5)).toBeUndefined();
  });

  it('leaves a gentle slope alone: 33 m over a tile is not a hill', () => {
    const rel = reliefOf(grid((x) => (33 * x) / 800));
    expect(rel.hasHill).toBe(false);
    expect(rel.layers).toBe(0);
  });

  it('agrees across a tile border: both tiles build the same steps along the shared edge', () => {
    const f = cone(40, 800, 400, 300); // the peak sits on the border between tile A (x 0..800) and tile B (x 800..1600)
    const A = grid(f, 0, 0), B = grid(f, 800, 0);
    const relA = reliefOf(A, (dc, dr) => (dc === 1 && dr === 0 ? B : undefined));
    const relB = reliefOf(B, (dc, dr) => (dc === -1 && dr === 0 ? A : undefined));
    const edge = (rel: ReturnType<typeof reliefOf>, x: number) => {
      const out: string[] = [];
      for (let i = 0; i < rel.mesh.kind.length; i++) {
        if (Math.abs(rel.mesh.positions[i * 3]! - x) > 1e-6 || rel.mesh.kind[i] !== 0) continue;
        out.push(`${rel.mesh.positions[i * 3 + 2]!.toFixed(3)}:${rel.mesh.positions[i * 3 + 1]!.toFixed(3)}`);
      }
      return [...new Set(out)].sort();
    };
    const a = edge(relA, 800), b = edge(relB, 0);
    expect(a.length).toBeGreaterThan(4);
    expect(b).toEqual(a);
    expect(relA.layers).toBe(5);
    expect(relB.layers).toBe(5);
  });
});
