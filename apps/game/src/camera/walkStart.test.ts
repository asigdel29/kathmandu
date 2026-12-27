/** The start chooser on made walls: a lane that hides the player, one that shows him, and the things that block the view. */
import { describe, expect, it } from 'vitest';
import { tileOrigin } from '@ktm/geo';
import { WalkWorld } from '../physics/walker.ts';
import { WallGrid } from '../physics/walls.ts';
import { chooseStart, MAX_MOVE_M, type StartWorld } from './walkStart.ts';

const id = 'x29_y12' as const, o = tileOrigin(id);
/** A wall from (ax, az) to (bx, bz), tile-local, ground to 20 m, in the layout of `WallGrid`. */
const wall = (ax: number, az: number, bx: number, bz: number) => [o.x + ax, o.z + az, o.x + bx, o.z + bz, 0, 20];
/** Two ways that run north: one with a wall across it 3 m south of the start, and an open one 20 m east. */
const nav = {
  nodes: [{ id: 'a', x: 100, z: 100 }, { id: 'b', x: 100, z: 60 }, { id: 'c', x: 120, z: 100 }, { id: 'd', x: 120, z: 60 }],
  edges: [{ from: 'a', to: 'b' }, { from: 'c', to: 'd' }],
};
const world = (walls: number[], props: { type: string; x: number; z: number; scale: number }[] = []): StartWorld => {
  const walk = new WalkWorld();
  if (walls.length) walk.set(id, new WallGrid(Float32Array.from(walls)));
  return { walk, ground: () => 0, covered: () => undefined, tiles: [{ id, nav, props: { props } }], landmarks: [{ x: o.x + 100, z: o.z + 40 }] };
};
const wanted = { x: o.x + 100, z: o.z + 100, heading: 0 };
const across = wall(90, 103, 110, 103);

describe('chooseStart', () => {
  it('keeps a start in open ground', () => {
    expect(chooseStart(world([]), wanted, 14, 38)).toBeUndefined();
  });
  it('turns or moves a start whose camera is behind a wall, not far, to one that the camera sees', () => {
    const w = world(across), at = chooseStart(w, wanted, 14, 38)!;
    expect(at).toBeDefined();
    expect(Math.hypot(at.x - wanted.x, at.z - wanted.z)).toBeLessThanOrEqual(MAX_MOVE_M);
    // good for the chooser: a second ask keeps it
    expect(chooseStart(w, at, 14, 38)).toBeUndefined();
  });
  it('does not look through a roof that rises above its walls', () => {
    const low = Float32Array.from([o.x + 90, o.z + 103, o.x + 110, o.z + 103, 0, 3]);
    const w = world([]);
    w.walk.set(id, new WallGrid(low));
    expect(chooseStart(w, wanted, 14, 38)).toBeDefined();
  });
  it('takes a tree behind the player as it takes a wall', () => {
    expect(chooseStart(world([], [{ type: 'tree', x: 100, z: 104, scale: 1 }]), wanted, 14, 38)).toBeDefined();
  });
  it('keeps the wanted start when no point near is good', () => {
    const box = [wall(99, 99, 101, 99), wall(101, 99, 101, 101), wall(101, 101, 99, 101), wall(99, 101, 99, 99)].flat();
    const w = world(box);
    expect(chooseStart({ ...w, tiles: [] }, wanted, 14, 38)).toBeUndefined();
  });
});
