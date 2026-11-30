import { describe, expect, it } from 'vitest';
import { tileOrigin, type TileId } from '@ktm/geo';
import type { Nav } from '@ktm/schema';
import { NavGraph } from '../traffic/NavGraph.ts';
import { nearestRoadSpot } from './roadSpot.ts';

const T: TileId = 'x14_y17';
const O = tileOrigin(T);
const node = (x: number, z: number) => ({ id: `n_${Math.round((O.x + x) * 100)}_${Math.round((O.z + z) * 100)}`, x, y: 0, z, border: false });

function graph(): NavGraph {
  const a = node(100, 400), b = node(500, 400), c = node(300, 100), d = node(300, 700);
  const nav: Nav = { nodes: [a, b, c, d], edges: [
    { from: a.id, to: b.id, lanes: 2, oneway: false, speed: 30, cls: 'primary', width: 8 },
    { from: c.id, to: d.id, lanes: 0, oneway: false, speed: 5, cls: 'footway', width: 2 },
  ] };
  const g = new NavGraph(); g.addTile(T, nav); return g;
}

describe('nearestRoadSpot', () => {
  it('puts a vehicle in the left-hand lane of the nearest drivable road, facing along it', () => {
    const s = nearestRoadSpot(graph(), { x: O.x + 300, z: O.z + 380 })!;
    expect(s.x).toBeCloseTo(O.x + 300, 5);
    // eastbound along +x: the left-hand side is north (smaller z), a quarter of the 8 m width off the centreline
    expect(s.z).toBeCloseTo(O.z + 400 - 2, 5);
    expect(s.yaw).toBeCloseTo(Math.PI / 2, 6);
  });

  it('never picks a footway, and stays off the junction nodes', () => {
    const s = nearestRoadSpot(graph(), { x: O.x + 300, z: O.z + 150 })!; // right beside the footway
    expect(Math.abs(s.z - (O.z + 398))).toBeLessThan(1e-6);
    const near = nearestRoadSpot(graph(), { x: O.x + 100, z: O.z + 400 })!;
    expect(near.x).toBeGreaterThan(O.x + 100 + 30);
  });

  it('gives up when no road is within reach', () => {
    expect(nearestRoadSpot(graph(), { x: O.x + 300, z: O.z + 400 }, 0.01)).toBeDefined();
    expect(nearestRoadSpot(graph(), { x: O.x + 3000, z: O.z + 400 }, 400)).toBeUndefined();
    expect(nearestRoadSpot(new NavGraph(), { x: 0, z: 0 })).toBeUndefined();
  });
});
