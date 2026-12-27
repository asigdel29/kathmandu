/** The start chooser on made walls: a lane that hides the player, one that shows him, and the things that block the view. */
import { describe, expect, it } from 'vitest';
import { BASE_ELEVATION_M, tileOrigin } from '@ktm/geo';
import { WalkWorld } from '../physics/walker.ts';
import { WallGrid } from '../physics/walls.ts';
import { lazyStart } from './lazyStart.ts';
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

  /** A short wall along the way, 0.4 m beside the wanted start: it is in the body's way and not in the camera's. */
  const beside = wall(100.4, 99, 100.4, 101);
  const stands = (w: StartWorld, at: { x: number; z: number }) => w.walk.clear(at.x, at.z, 0.5, 0.45, 1.8);

  it('moves a start that is in a wall, to the nearest point that is not', () => {
    const w = world(beside), at = chooseStart(w, wanted, 14, 38)!;
    expect(at).toBeDefined();
    expect(stands(w, at)).toBe(true);
    expect(Math.hypot(at.x - wanted.x, at.z - wanted.z)).toBeLessThanOrEqual(4.5);
  });
  it('faces the landmark from the new point, and the way asked for when there is none', () => {
    const w = world(beside), south = { x: o.x + 100, z: o.z + 160 };
    expect(chooseStart({ ...w, landmarks: [south] }, wanted, 14, 38)!.heading).toBeCloseTo(180, 0);
    expect(chooseStart({ ...w, landmarks: [] }, { ...wanted, heading: 180 }, 14, 38)!.heading).toBeCloseTo(180, 0);
    expect(chooseStart({ ...w, landmarks: [] }, wanted, 14, 38)!.heading).toBeCloseTo(0, 0);
  });
  it('counts an eave on the sight line, where no wall stands', () => {
    const eave: StartWorld['covered'] = (x, z, walls) => (!walls && Math.abs(x - wanted.x) < 2 && z > o.z + 103 && z < o.z + 105 ? { x, z } : undefined);
    expect(chooseStart({ ...world([]), covered: eave }, wanted, 14, 38)).toBeDefined();
  });
  it('does not look through a passage: its walls are open to a walker, and its roof still hides him', () => {
    const w = world([]);
    w.walk.set(id, new WallGrid(new Float32Array(), new WallGrid(Float32Array.from(across))));
    expect(chooseStart(w, wanted, 14, 38)).toBeDefined();
  });
  const [x0, z0, x1, z1] = [wanted.x - 3, wanted.z - 3, wanted.x + 3, wanted.z + 3];
  const lake = { slug: 't', elevation: BASE_ELEVATION_M + 1, ring: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as [number, number][], box: { x0, z0, x1, z1 } };

  it('refuses the bed of a lake', () => {
    const at = chooseStart({ ...world([]), waters: [lake] }, wanted, 14, 38)!;
    expect(at).toBeDefined();
    expect(at.x > x1 || at.x < x0 || at.z > z1 || at.z < z0).toBe(true);
  });
  it('takes no bank that the printed ground buries, and asks a dry start no such thing', () => {
    const buried = () => 1000;
    expect(chooseStart({ ...world([]), waters: [lake], printed: buried }, wanted, 14, 38)).toBeUndefined();
    // a dry start behind a wall still moves: its points are not asked about the printed ground
    expect(chooseStart({ ...world(across), printed: buried }, wanted, 14, 38)).toBeDefined();
    expect(chooseStart({ ...world([]), waters: [lake], printed: () => 0 }, wanted, 14, 38)).toBeDefined();
  });
  it('keeps the start, and says nothing, when the file of the chooser does not come', async () => {
    const lost = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
    await expect(lazyStart(lost, () => world(across), wanted, 14, 38)).resolves.toBeUndefined();
  });
});
