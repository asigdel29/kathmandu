import { inGrid, tileId, tileIndexAt, tileOrigin, TILE_SIZE_M, type TileId } from '@ktm/geo';
import { exploreFovAt, groundPoint, type View } from '../camera/view.ts';
import type { Lod } from './TileLoader.ts';

/**
 * The start set: the tiles of the ring that the first view can show. The loading screen stays up until every one of them is in,
 * at the detail the ring wants, so nothing in the first view arrives (or rises) after it goes. The rest of the ring streams in
 * afterwards, as it does for a camera that moves.
 */

interface Pt { x: number; z: number }

/** The ground the screen covers, as a convex quad (the four corners of the frame, pushed out by `margin`); undefined when a corner looks above the horizon. */
export function footprint(view: View, aspect: number, margin = 1.08): Pt[] | undefined {
  const fov = exploreFovAt(view.tilt);
  const quad: Pt[] = [];
  for (const [nx, ny] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    const p = groundPoint(view, fov, aspect, nx * margin, ny * margin);
    if (!p) return undefined;
    quad.push(p);
  }
  return quad;
}

/** True when a convex polygon and the axis-aligned square [x0, x0 + s] x [z0, z0 + s] overlap (separating axis test). */
export function quadMeetsSquare(quad: readonly Pt[], x0: number, z0: number, s: number): boolean {
  const sq: Pt[] = [{ x: x0, z: z0 }, { x: x0 + s, z: z0 }, { x: x0 + s, z: z0 + s }, { x: x0, z: z0 + s }];
  const separated = (axisX: number, axisZ: number): boolean => {
    let aMin = Infinity, aMax = -Infinity, bMin = Infinity, bMax = -Infinity;
    for (const p of quad) { const d = p.x * axisX + p.z * axisZ; aMin = Math.min(aMin, d); aMax = Math.max(aMax, d); }
    for (const p of sq) { const d = p.x * axisX + p.z * axisZ; bMin = Math.min(bMin, d); bMax = Math.max(bMax, d); }
    return aMax < bMin || bMax < aMin;
  };
  if (separated(1, 0) || separated(0, 1)) return false;
  for (let i = 0; i < quad.length; i++) {
    const a = quad[i]!, b = quad[(i + 1) % quad.length]!;
    if (separated(-(b.z - a.z), b.x - a.x)) return false;
  }
  return true;
}

/**
 * The tiles of `want` (the ring as `desiredTiles` gives it) that the view shows: those that meet the footprint, and the tile under
 * the view's centre. A view that has no footprint (it looks past the horizon) needs the whole ring.
 */
export function startSetOf(want: ReadonlyMap<TileId, Lod>, view: View, aspect: number): Set<TileId> {
  const quad = footprint(view, aspect);
  if (!quad) return new Set(want.keys());
  const out = new Set<TileId>();
  const c = tileIndexAt(view.x, view.z);
  const here = inGrid(c.i, c.j) ? tileId(c.i, c.j) : undefined;
  for (const id of want.keys()) {
    const o = tileOrigin(id);
    if (id === here || quadMeetsSquare(quad, o.x, o.z, TILE_SIZE_M)) out.add(id);
  }
  return out;
}
