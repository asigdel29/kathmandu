import { describe, expect, it } from 'vitest';
import { tileOrigin, type TileId } from '@ktm/geo';
import type { Nav } from '@ktm/schema';
import { NavGraph } from '../traffic/NavGraph.ts';
import { pickKerb } from './kerbs.ts';
import { rng } from './rng.ts';

const T: TileId = 'x14_y17';
const O = tileOrigin(T);
const node = (x: number, z: number) => ({ id: `n_${Math.round((O.x + x) * 100)}_${Math.round((O.z + z) * 100)}`, x, y: 0, z, border: false });

function graph(width = 8): NavGraph {
  const a = node(100, 400), b = node(700, 400), c = node(400, 100), foot = node(400, 700);
  const nav: Nav = { nodes: [a, b, c, foot], edges: [
    { from: a.id, to: b.id, lanes: 2, oneway: false, speed: 30, cls: 'primary', width },
    { from: c.id, to: foot.id, lanes: 0, oneway: false, speed: 5, cls: 'footway', width: 2 },
  ] };
  const g = new NavGraph(); g.addTile(T, nav); return g;
}

describe('kerb spots', () => {
  const near = { x: O.x + 400, z: O.z + 400 };
  it('stand just outside a drivable road, within range and not on top of the driver, facing the road', () => {
    const r = rng(3);
    for (let i = 0; i < 40; i++) {
      const k = pickKerb(graph(), near, i, { radius: 300, minDist: 25, minSep: 40, r, avoid: [] })!;
      expect(k).toBeDefined();
      const off = Math.abs(k.z - (O.z + 400)); // the road runs along x at z = 400
      expect(off).toBeCloseTo(8 / 2 + 0.8, 5);
      const d = Math.hypot(k.x - near.x, k.z - near.z);
      expect(d).toBeGreaterThanOrEqual(25); expect(d).toBeLessThanOrEqual(300);
      // facing the road: forward = (sin yaw, cos yaw) points toward z = 400
      expect(Math.cos(k.yaw) * (O.z + 400 - k.z)).toBeGreaterThan(0);
    }
  });

  it('prefers streets a taxi can drive down: an alley is only used when nothing wider is in reach', () => {
    const wideT: TileId = 'x14_y17';
    const a = node(100, 400), b = node(700, 400), c = node(100, 440), d = node(700, 440);
    const nav: Nav = { nodes: [a, b, c, d], edges: [
      { from: a.id, to: b.id, lanes: 2, oneway: false, speed: 30, cls: 'primary', width: 8 },
      { from: c.id, to: d.id, lanes: 1, oneway: false, speed: 10, cls: 'residential', width: 3 },
    ] };
    const g = new NavGraph(); g.addTile(wideT, nav);
    const r = rng(5);
    for (let i = 0; i < 30; i++) {
      const k = pickKerb(g, near, i, { radius: 300, minDist: 25, minSep: 0, r, avoid: [] })!;
      expect(Math.abs(k.z - (O.z + 400))).toBeCloseTo(8 / 2 + 0.8, 5); // beside the 8 m road, never the 3 m alley
    }
    const alleyOnly = new NavGraph(); alleyOnly.addTile(wideT, { nodes: [c, d], edges: [{ from: c.id, to: d.id, lanes: 1, oneway: false, speed: 10, cls: 'residential', width: 3 }] });
    expect(pickKerb(alleyOnly, near, 0, { radius: 300, minDist: 25, minSep: 0, r, avoid: [] })).toBeDefined();
  });

  it('never picks a footway, keeps its distance from others and gives up when nothing fits', () => {
    const r = rng(9);
    const g = graph();
    const avoid: { x: number; z: number }[] = [];
    for (let i = 0; i < 6; i++) {
      const k = pickKerb(g, near, i, { radius: 300, minDist: 25, minSep: 40, r, avoid });
      if (!k) break;
      expect(Math.abs(k.x - (O.x + 400)) < 1e-6 && k.z > O.z + 450).toBe(false);
      for (const p of avoid) expect(Math.hypot(p.x - k.x, p.z - k.z)).toBeGreaterThanOrEqual(40);
      avoid.push(k);
    }
    expect(avoid.length).toBeGreaterThan(2);
    expect(pickKerb(new NavGraph(), near, 0, { radius: 300, minDist: 25, minSep: 40, r, avoid: [] })).toBeUndefined();
  });
});
