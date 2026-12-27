/** Where a vehicle is put down: with road ahead of it, when that costs only a short move. */
import { describe, expect, it } from 'vitest';
import { tileOrigin, type TileId } from '@ktm/geo';
import type { VehicleTunings } from '@ktm/schema';
import { NavGraph } from '../traffic/NavGraph.ts';
import { WalkWorld } from '../physics/walker.ts';
import { WallBuilder } from '../physics/walls.ts';
import { vehicleSpots } from './spots.ts';

const T: TileId = 'x14_y17';
const O = tileOrigin(T);

/** One two-way road that runs east at z = 400, with walls across it at each x of `walls` (tile metres). */
function spots(...walls: number[]) {
  const node = (x: number) => ({ id: `n_${Math.round((O.x + x) * 100)}_0`, x, y: 0, z: 400, border: false });
  const a = node(100), b = node(500);
  const graph = new NavGraph();
  graph.addTile(T, { nodes: [a, b], edges: [{ from: a.id, to: b.id, lanes: 2, oneway: false, speed: 30, cls: 'residential', width: 8 }] });
  const walk = new WalkWorld(), build = new WallBuilder();
  // two faces to a wall, so that no point beside one reads as indoors
  for (const x of walls) for (const face of [x, x + 0.1]) build.segment(O.x + face, O.z + 390, O.x + face, O.z + 410, 0, 9);
  walk.set(T, build.grid());
  const taxi = { width: 1.7, length: 4, height: 1 };
  return vehicleSpots(graph, walk, () => 0, { taxi } as unknown as VehicleTunings['vehicles']);
}

const at = { x: O.x + 300, z: O.z + 398 };

describe('vehicleSpots near', () => {
  it('turns a vehicle the other way when a wall is a few metres ahead', () => {
    const s = spots(308).near('taxi', at)!;
    expect(s.x).toBeCloseTo(at.x, 5);
    expect(s.z).toBeCloseTo(O.z + 402, 5); // the lane that runs west
  });

  it('keeps the near spot when the road ahead of every spot close by is short', () => {
    const s = spots(293, 307).near('taxi', at)!;
    expect(s.x).toBeCloseTo(at.x, 5);
    expect(s.z).toBeCloseTo(at.z, 5);
  });

  it('moves along the road for more room when that is a short way', () => {
    const s = spots(289, 307).near('taxi', at)!;
    expect(Math.abs(s.x - at.x)).toBeGreaterThan(2);
    expect(Math.abs(s.x - at.x)).toBeLessThanOrEqual(6);
  });

  it('never takes a spot without room to move off for want of a long run', () => {
    const s = spots(289, 304, 315).near('taxi', at)!;
    expect(s.z).toBeCloseTo(O.z + 402, 5); // the nearest spot, in the other lane, has the wall at its nose
  });
});
