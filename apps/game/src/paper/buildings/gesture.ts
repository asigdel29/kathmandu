/**
 * What a tile's rise or fold sounds like to the sound engine: where the gesture starts (the first building to move) and
 * how big it is. The engine turns it into at most one flap; this file only says where and how large.
 */
import { RISE_SIZE } from './rise.ts';
import { worldCentres, type BuiltTile } from './bake.ts';

export interface TileGesture { x: number; z: number; size: number }

/**
 * The gesture of a tile that has just been armed to rise (`up`) or to fold: the position of the building that moves
 * first (the one nearest the hero when rising, the one that rose last when folding), and a size from the flap's own
 * (a tile with many buildings is a bigger sheet of motion), 0..1.
 */
export function tileGesture(b: Pick<BuiltTile, 'grouping' | 'originX' | 'originZ' | 'riseDelay' | 'foldDelay'>, up: boolean): TileGesture | undefined {
  const centres = worldCentres(b as BuiltTile);
  if (centres.length === 0) return undefined;
  const delays = up ? b.riseDelay : b.foldDelay;
  let first = 0;
  for (let i = 1; i < centres.length; i++) if ((delays[i] ?? Infinity) < (delays[first] ?? Infinity)) first = i;
  const c = centres[first]!;
  return { x: c.cx, z: c.cz, size: Math.min(1, RISE_SIZE + 0.4 * Math.min(1, centres.length / 150)) };
}
