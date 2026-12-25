// The road mask: which grid points a road takes, that two neighbours agree, and that a broken file is refused.
import { describe, expect, it } from 'vitest';
import { isDrivable, packRoadFlat, readRoadFlat, roadSegments, type RoadNav } from './roadFlat.ts';
import { GRID, tileId, type TileId } from './grid.ts';

const edge = (cls: string, lanes: number) => ({ from: 'a', to: 'b', cls, lanes, width: 4 });

describe('road mask', () => {
  it('takes the roads that cars drive on, and no footpath or stair', () => {
    const nav: RoadNav = { nodes: [{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 10, z: 0 }], edges: [edge('residential', 1), edge('footway', 1), edge('steps', 0), edge('service', 0)] };
    expect([...roadSegments(nav)]).toEqual([0, 0, 10, 0, 4]);
    expect(isDrivable(edge('path', 1))).toBe(false);
  });

  it('gives two neighbours the same border from a road that only one of them holds', () => {
    // just east of the border, along it: none of its points is in the west tile
    const roads = (id: TileId) => (id === 'x11_y10' ? Float32Array.from([5, 0, 5, 800, 8]) : undefined);
    const of = readRoadFlat(packRoadFlat(['x10_y10', 'x11_y10'], roads));
    const west = of('x10_y10'), east = of('x11_y10');
    for (let z = 0; z <= 800; z += 12.5) {
      expect(west(800, z), `z ${z}`).toBe(true);
      expect(east(0, z)).toBe(true);
      // the ring of each tile is the other's first column
      expect(west(812.5, z)).toBe(east(12.5, z));
    }
    expect(west(400, 400)).toBe(false);
  });

  it('takes the tiles at the edges of the grid', () => {
    const roads = () => Float32Array.from([0, 400, 800, 400, 6]);
    expect(() => packRoadFlat(['x00_y00', tileId(GRID.cols - 1, GRID.rows - 1)], roads)).not.toThrow();
  });

  it('has no entry for a tile without roads, and refuses a file that is not a mask', () => {
    const bytes = packRoadFlat(['x10_y10'], () => undefined);
    expect(bytes.length).toBe(6);
    expect(readRoadFlat(bytes)('x10_y10')(0, 0)).toBe(false);
    expect(() => readRoadFlat(new Uint8Array([1, 2, 3, 4]))).toThrow(/road mask/);
    expect(() => readRoadFlat(new Uint8Array([...bytes, 9]))).toThrow(/road mask/);
    // cut after a whole entry
    const two = packRoadFlat(['x10_y10', 'x11_y10'], () => Float32Array.from([0, 400, 800, 400, 6]));
    expect(() => readRoadFlat(two.subarray(0, 6 + (two.length - 6) / 2))).toThrow(/road mask/);
  });
});
