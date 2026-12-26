/**
 * Whether a walker can leave a place: a search on the walls for a way out. A get-off spot must have one, and a walker set down
 * without one goes through walls. It loads with the vehicles, not before the first frame.
 */
import { WALKER, type GroundFn, type WalkWorld } from './walker.ts';

/** A walker who can get this far from a place, past the walls, is not shut in there, m. */
export const WAY_OUT_M = 15;
/** Squares of the search for that way, m: less than twice the body's radius, so it never steps over a wall. */
const SQUARE_M = 0.6;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/**
 * Is a walker at (x, z) shut in: is there no way, past the walls and past what `solid` takes, to a place `WAY_OUT_M` away?
 * This asks what a player needs, where `inside` only reads outlines, which in the mapped city overlap and do not all close.
 * The search goes outwards first, so open ground is answered in a few dozen squares. A caller that asks of many places at one
 * time passes one `shut` set, so that each closed place is searched one time.
 */
export function shutIn(world: WalkWorld, x: number, z: number, feet: number, ground: GroundFn, solid?: (x: number, z: number) => boolean, shut?: Set<number>): boolean {
  // one number for the square of the world a place falls in
  const key = (px: number, pz: number) => Math.round(px / SQUARE_M) * 1e6 + Math.round(pz / SQUARE_M);
  if (shut?.has(key(x, z))) return true;
  const n = Math.ceil(WAY_OUT_M / SQUARE_M), w = 2 * n + 3, seen = new Uint8Array(w * w);
  // a body that overlaps a wall is first pushed to its side of it, as the walker is
  const from = { x, z };
  world.push(x, z, WALKER.radius, feet + WALKER.step, feet + WALKER.height, from);
  const open: [number, number][] = [[0, 0]], all: [number, number][] = [[0, 0]];
  seen[(n + 1) * w + n + 1] = 1;
  while (open.length) {
    const [i, j] = open.pop()!;
    if (i * i + j * j >= n * n) return false;
    // the squares that lead away go on the stack last, so they come off first
    for (const away of [false, true]) for (const [di, dj] of SIDES) {
      if (di * i + dj * j > 0 !== away) continue;
      const a = i + di, b = j + dj, k = (a + n + 1) * w + b + n + 1;
      if (seen[k]) continue;
      seen[k] = 1;
      const px = from.x + a * SQUARE_M, pz = from.z + b * SQUARE_M;
      if (solid?.(px, pz)) continue;
      const y = ground(px, pz) ?? feet;
      if (!world.clear(px, pz, WALKER.radius, y + WALKER.step, y + WALKER.height)) continue;
      open.push([a, b]);
      all.push([a, b]);
    }
  }
  if (shut) for (const [i, j] of all) shut.add(key(from.x + i * SQUARE_M, from.z + j * SQUARE_M));
  return true;
}
