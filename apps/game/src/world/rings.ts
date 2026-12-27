import { inGrid, parseTileId, tileId, type TileId, type TileIndex } from '@ktm/geo';
import type { Lod } from './TileLoader.ts';
/** How far out each level of detail reaches (tiles from the centre; -1 = not at all). */
export type Radii = Record<Lod, number>;
export const RADIUS: Radii = { 0: 1, 1: 3, 2: -1 };

/** Tiles with a landmark reach farther out, as bare ground: a landmark stands only on a tile that is in, and it shows from far. */
export const LANDMARK_RING = 5;

/**
 * The free camera streams less detail the farther out it is: full detail only while the view is close, the plain card
 * city while it is over a few kilometres, and from far out no tile at all. The valley overview (FarField) is drawn past
 * the last ring of every level.
 */
export const RING_LEVELS: readonly Radii[] = [RADIUS, { 0: -1, 1: 3, 2: -1 }, { 0: -1, 1: -1, 2: -1 }];
/** Distances (m) where the level steps up; stepping back down happens 15 % earlier, so a camera resting on the line does not reload. */
export const RING_STEPS_M = [1500, 5000] as const;

/** The tiles of the widest ring, away from the edge of the grid. */
export const ringTiles = (): number => (2 * Math.max(...RING_LEVELS.flatMap((r) => Object.values(r))) + 1) ** 2;

export function ringLevel(dist: number, previous = 0): 0 | 1 | 2 {
  let level = 0;
  for (let i = 0; i < RING_STEPS_M.length; i++) if (dist > RING_STEPS_M[i]! * (previous > i ? 0.85 : 1)) level = i + 1;
  return level as 0 | 1 | 2;
}

export function desiredTiles(c: TileIndex, level = 0, landmarks?: ReadonlySet<TileId>): Map<TileId, Lod> {
  const r = RING_LEVELS[level] ?? RADIUS;
  const reach = Math.max(r[0], r[1], r[2]);
  const out = new Map<TileId, Lod>();
  for (let dj = -reach; dj <= reach; dj++) for (let di = -reach; di <= reach; di++) {
    if (!inGrid(c.i + di, c.j + dj)) continue;
    const d = Math.max(Math.abs(di), Math.abs(dj));
    out.set(tileId(c.i + di, c.j + dj), d <= r[0] ? 0 : d <= r[1] ? 1 : 2);
  }
  if (reach >= 0) for (const id of landmarks ?? []) {
    const t = parseTileId(id);
    if (!out.has(id) && Math.max(Math.abs(t.i - c.i), Math.abs(t.j - c.j)) <= LANDMARK_RING) out.set(id, 2);
  }
  return out;
}
