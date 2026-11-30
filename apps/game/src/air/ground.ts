/**
 * The feeds cover a circle of 45 NM, wider than the valley grid: an aircraft over the Himalaya has no terrain tile
 * and no height. The terrain lookup throws for such a point, so the aircraft code goes through this guard.
 */
import { inGrid, tileIndexAt } from '@ktm/geo';

export type HeightAt = (x: number, z: number) => number | undefined;

/** `heightAt` that answers undefined (never throws) for a point outside the world grid. */
export function guardGrid(heightAt: HeightAt): HeightAt {
  return (x, z) => {
    const c = tileIndexAt(x, z);
    return inGrid(c.i, c.j) ? heightAt(x, z) : undefined;
  };
}
