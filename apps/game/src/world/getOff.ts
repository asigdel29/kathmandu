/**
 * Where a player who gets off a vehicle, a boat, a paraglider or a pigeon is put on foot: never inside a landmark's walls.
 * The walls are those of the plan (`landmarkPlan.ts`), so it does not matter whether the landmark is built yet. Courtyards,
 * terraces and the ground under a roof are places to stand.
 */
import { WALKER, type WalkWorld } from '../physics/walker.ts';
import { shutIn } from '../physics/shutIn.ts';
import type { WallGrid } from '../physics/walls.ts';
import type { Cover } from './landmarkPlan.ts';

type Ground = { x: number; z: number };

/** A place to stand. `moved` says that it is none of the places asked for: its height is that of the ground there. */
export interface FootSpot { x: number; z: number; yaw: number; moved: boolean }

/** Whether a walker set down at a place could not leave it: a search on the walls (`shutIn.ts`). */
export type ShutIn = (x: number, z: number) => boolean;

/** Whether a place is taken: indoors, or a wall in the way of the body (with `room`, one nearer than that, m). */
export type Blocked = (x: number, z: number, room?: number) => boolean;

/** The cell size, m, and the floats per segment of `WallGrid`'s index. */
const CELL_M = 6, STRIDE = 6;

/**
 * In how many of the four directions does a ray from (x, z) cross an odd number of the walls of `g` that meet [yLo, yHi]: 4 well
 * inside a drawn building, 0 well outside. One ray (`WallGrid.inside`) is not enough to choose where to put a player: the
 * outlines of a tile's buildings do not all close, and a ray that passes such a gap far away reads an open road as a house.
 * It is here and not in `WallGrid` so that it loads with the vehicles and not before the first frame.
 */
function oddSides(g: WallGrid, x: number, z: number, yLo: number, yHi: number): number {
  if (g.cols === 0 || x < g.minX || x > g.maxX || z < g.minZ || z > g.maxZ) return 0;
  const s = g.segs;
  let sides = 0;
  // the rays along x (`axis` 0) walk the row of cells of z, those along z (`axis` 1) the column of cells of x
  for (const axis of [0, 1]) {
    const other = 1 - axis, u = axis ? z : x, v = axis ? x : z;
    const minU = axis ? g.minZ : g.minX, minV = axis ? g.minX : g.minZ;
    const cells = axis ? g.rows : g.cols, line = Math.min((axis ? g.cols : g.rows) - 1, Math.floor((v - minV) / CELL_M));
    let past = 0, before = 0;
    for (let c = 0; c < cells; c++) {
      const cell = axis ? c * g.cols + line : line * g.cols + c;
      for (let k = g.start[cell]!; k < g.start[cell + 1]!; k++) {
        const o = g.items[k]! * STRIDE;
        if (s[o + 5]! <= yLo || s[o + 4]! >= yHi) continue;
        const av = s[o + other]!, bv = s[o + 2 + other]!;
        if ((av > v) === (bv > v)) continue;
        const at = s[o + axis]! + ((v - av) / (bv - av)) * (s[o + 2 + axis]! - s[o + axis]!);
        // a wall that spans several cells is counted in the one cell its crossing falls in
        if (Math.floor((at - minU) / CELL_M) !== c) continue;
        if (at > u) past ^= 1; else before ^= 1;
      }
    }
    sides += past + before;
  }
  return sides;
}

/**
 * The two questions of `getOffSpot`, asked of the walls as loaded and, for the way out, of the landmarks' plans too.
 */
export function footTests(walk: WalkWorld, ground: (x: number, z: number) => number, covered: Cover): { blocked: Blocked; shutIn: ShutIn } {
  const seen = new Set<number>();
  return {
    blocked: (x, z, room) => {
      const y = ground(x, z), lo = y + WALKER.step, hi = y + WALKER.height;
      // A place asked for is kept unless three sides say indoors, so that a driver stays with the car. A place beside is one of
      // many, so two sides refuse it. Only the tiles are asked: a landmark's meshes do not close, and its plan is `covered`.
      const sides = room === undefined ? 3 : 2;
      return !walk.clear(x, z, room ?? WALKER.radius, lo, hi) || [...walk.grids].some(([id, g]) => !id.startsWith('hero:') && oddSides(g.full, x, z, lo, hi) >= sides);
    },
    shutIn: (x, z) => shutIn(walk, x, z, ground(x, z), ground, (a, b) => covered(a, b, true) !== undefined, seen),
  };
}

/** How far from a building's wall a place beside the landmarks is, m: the body and a little. */
const CLEAR_M = 0.5;
/**
 * A place beside the walls is looked for on rings this far apart, out to this far, m. From inside the walls of the 45
 * landmarks the nearest such place is 50 m away at the most.
 */
const RING_M = 1;
export const RING_MAX_M = 60;
/** A way that leads this far from a place leads out; a court with no way out is smaller, m. */
const OUT_M = 80;

/**
 * Whether a walker can leave (x, z) past the walls: a search of 1 m squares that goes outwards first. `shut` keeps the squares
 * of the courts already found closed, so that one is searched one time.
 */
function wayOut(covered: Cover, shut: Set<string>, x: number, z: number): boolean {
  const key = (i: number, j: number) => `${Math.round(x + i)},${Math.round(z + j)}`;
  if (shut.has(key(0, 0))) return false;
  const seen = new Set(['0,0']), open: [number, number][] = [[0, 0]];
  while (open.length) {
    const [i, j] = open.pop()!;
    if (Math.hypot(i, j) > OUT_M) return true;
    // the farthest goes on last, so it comes off first
    const next: [number, number][] = [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]];
    for (const [a, b] of next.sort((p, q) => Math.hypot(...p) - Math.hypot(...q))) {
      if (seen.has(`${a},${b}`) || covered(x + a, z + b, true)) continue;
      seen.add(`${a},${b}`);
      open.push([a, b]);
    }
  }
  for (const s of seen) shut.add(key(...(s.split(',').map(Number) as [number, number])));
  return false;
}

/**
 * The nearest place to `at`, ring by ring, clear of the buildings, out from the walls and from under the eaves (a camera
 * beside an eave is pulled in until the roof hides the player), and with a way out.
 */
function beside(covered: Cover, blocked: Blocked, shutIn: ShutIn, at: Ground): Ground | undefined {
  const shut = new Set<string>();
  for (let r = RING_M; r <= RING_MAX_M; r += RING_M) {
    const n = Math.max(16, Math.ceil(2 * Math.PI * r));
    for (let k = 0; k < n; k++) {
      const x = at.x + r * Math.sin((k / n) * 2 * Math.PI), z = at.z + r * Math.cos((k / n) * 2 * Math.PI);
      if (!covered(x, z) && !blocked(x, z, CLEAR_M) && !shutIn(x, z) && wayOut(covered, shut, x, z)) return { x, z };
    }
  }
  return undefined;
}

/**
 * The first of `places` that is outside the landmarks' walls, not `blocked` (indoors or in a wall, as loaded) and not `shutIn`,
 * facing `yaw`. With none, the nearest such place beside the first one. With none in reach, the street `street` finds, turned the way it
 * says (degrees clockwise from north).
 */
export function getOffSpot(covered: Cover, blocked: Blocked, shutIn: ShutIn, street: (x: number, z: number) => Ground & { heading: number }, yaw: number, ...places: [Ground, ...Ground[]]): FootSpot {
  const free = places.find((p) => !covered(p.x, p.z, true) && !blocked(p.x, p.z) && !shutIn(p.x, p.z));
  if (free) return { x: free.x, z: free.z, yaw, moved: free !== places[0] };
  const near = beside(covered, blocked, shutIn, places[0]);
  if (near) return { ...near, yaw, moved: true };
  const at = street(places[0].x, places[0].z);
  return { x: at.x, z: at.z, yaw: Math.PI - (at.heading * Math.PI) / 180, moved: true };
}
