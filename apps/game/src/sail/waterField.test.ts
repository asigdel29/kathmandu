import { describe, expect, it } from 'vitest';
import { RIVER_SPEED_MS, WaterField } from './waterField.ts';

/** A rectangle x0..x1 by z0..z1 at height y as two triangles. */
const rect = (x0: number, z0: number, x1: number, z1: number, y = 3): number[] => [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z0, x1, y, z1, x0, y, z1];
/** A river of the given width running along the line from (x0, z0) to (x1, z1), cut into segments of 20 m. */
function river(x0: number, z0: number, x1: number, z1: number, width: number): Float32Array {
  const out: number[] = [];
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(len / 20), nx = -(z1 - z0) / len * width / 2, nz = (x1 - x0) / len * width / 2;
  for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n;
    const p = (t: number, s: number) => [x0 + (x1 - x0) * t + nx * s, 3, z0 + (z1 - z0) * t + nz * s];
    out.push(...p(a, -1), ...p(b, -1), ...p(b, 1), ...p(a, -1), ...p(b, 1), ...p(a, 1));
  }
  return new Float32Array(out);
}

describe('WaterField', () => {
  it('knows which points are water, and at what level', () => {
    const w = new WaterField();
    w.setTile('a', new Float32Array(rect(0, 0, 40, 30, 7.5)));
    expect(w.contains(10, 10)).toBe(true);
    expect(w.levelAt(10, 10)).toBeCloseTo(7.5);
    expect(w.contains(41, 10)).toBe(false);
    expect(w.contains(10, -1)).toBe(false);
    expect(w.levelAt(100, 100)).toBeUndefined();
  });

  it('forgets a tile that is replaced or removed, and keeps the others', () => {
    const w = new WaterField();
    w.setTile('a', new Float32Array(rect(0, 0, 40, 30)));
    w.setTile('b', new Float32Array(rect(40, 0, 80, 30)));
    expect(w.tileCount).toBe(2);
    w.setTile('a', new Float32Array(rect(0, 0, 10, 10)));
    expect(w.contains(30, 10)).toBe(false);
    expect(w.contains(60, 10)).toBe(true);
    w.removeTile('b');
    expect(w.contains(60, 10)).toBe(false);
    expect(w.contains(5, 5)).toBe(true);
  });

  it('finds the nearest water within a radius, and none beyond it', () => {
    const w = new WaterField();
    w.setTile('a', new Float32Array(rect(100, 100, 140, 140, 4)));
    const n = w.nearest(90, 120, 60)!;
    expect(n.d).toBeLessThan(40);
    expect(n.y).toBeCloseTo(4);
    expect(w.nearest(0, 0, 60)).toBeUndefined();
  });

  it('gives a river a current along its axis toward the outlet, and a lake none', () => {
    const w = new WaterField();
    // a 300 m river running north-south, 18 m wide
    w.setTile('r', river(0, -150, 0, 150, 18));
    w.outlet = { x: 0, z: 5000 };
    const f = w.flowAt(0, 0);
    expect(Math.hypot(f.x, f.z)).toBeGreaterThan(0.5 * RIVER_SPEED_MS);
    expect(Math.abs(f.x)).toBeLessThan(0.05);
    expect(f.z).toBeGreaterThan(0);
    // the outlet on the other side turns the current round
    w.outlet = { x: 0, z: -5000 };
    expect(w.flowAt(0, 0).z).toBeLessThan(0);
    // a round pond: no current at all
    const pond = new WaterField();
    pond.setTile('p', new Float32Array(rect(-40, -40, 40, 40)));
    expect(pond.flowAt(0, 0)).toEqual({ x: 0, z: 0 });
    // off the water there is no current either
    expect(w.flowAt(100, 0)).toEqual({ x: 0, z: 0 });
  });

  it('reads a river that runs diagonally', () => {
    const w = new WaterField();
    w.setTile('r', river(-200, -200, 200, 200, 16));
    w.outlet = { x: 9000, z: 9000 };
    const f = w.flowAt(0, 0);
    expect(f.x).toBeGreaterThan(0.3);
    expect(f.z).toBeGreaterThan(0.3);
    expect(Math.abs(f.x - f.z)).toBeLessThan(0.1);
  });
});
