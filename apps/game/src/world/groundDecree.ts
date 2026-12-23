/**
 * Ground flat by decree, for the tiles it reaches: the airfield (no contour hill inside the aerodrome fence) and the
 * heroes' standing water (world/heroWater.ts: the ground cut under it, no contour card on or near it, the tile's own
 * water print left out there, the boats at its level). A chunk of its own: the tile loader asks for it only for a tile
 * the aerodrome box or a water hero's tile reaches, so neither the fence nor the water code is in the first frame's core.
 */
import { inAerodrome } from '../air/aerodrome.ts';
import { tileWater, type TileWater } from './heroWater.ts';

export function groundDecree(heroes: Parameters<typeof tileWater>[0]): TileWater {
  const w = tileWater(heroes);
  return { ...w, flat: (x, z) => inAerodrome(x, z) || w.flat(x, z) };
}
