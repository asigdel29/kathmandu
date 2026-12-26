/**
 * The road mask: the points of the 12.5 m height grid under which no contour card is printed, because a road that cars
 * drive on lies there. The pipeline makes it for the whole map from the nav graphs it publishes, one file for each block
 * of tiles; the game reads the blocks about the player. A tile's entry is in its own block and holds its ring of points,
 * made from the roads of all the tiles around it, so two neighbours give their shared points the same answer.
 */
import { parseTileId, type TileId } from './grid.ts';

/** Edge classes that are pedestrian-only: nav.json carries them with lanes 0, and vehicles never use them. */
export const FOOT_CLASSES: ReadonlySet<string> = new Set(['footway', 'path', 'pedestrian', 'steps']);
/** Whether a vehicle may drive on the edge. Driving, traffic and the road mask share this one rule. */
export const isDrivable = (e: { cls: string; lanes: number }): boolean => e.lanes > 0 && !FOOT_CLASSES.has(e.cls);

/** Tiles along one side of a block: the mask is one file for each block, so a start needs only the few kB about it. */
const BLOCK = 8;
/** The block that a tile's entry is in: the name of its file. */
export function roadBlock(id: TileId): string {
  const { i, j } = parseTileId(id);
  return `${Math.floor(i / BLOCK)}_${Math.floor(j / BLOCK)}`;
}

/** Whether the grid point nearest to a tile-local position is under a road. */
export type UnderRoad = (x: number, z: number) => boolean;
