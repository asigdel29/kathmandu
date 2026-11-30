/**
 * Where the hero steps ashore: the nearest dry point round the boat, looking along the bow and then to the sides first
 * (a bank is where the boat points, or beside it). Pure over a water query.
 */
import type { WaterQuery, XZ } from './waterField.ts';

/** Angles tried at each radius, relative to the heading: ahead, the two sides, behind, then the diagonals. */
const ANGLES = [0, Math.PI / 2, -Math.PI / 2, Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, -(3 * Math.PI) / 4, Math.PI];

/** The nearest point within `maxM` of (x, z) that is not water and is `margin` m clear of it, or undefined. */
export function findShore(water: Pick<WaterQuery, 'contains'>, x: number, z: number, yaw: number, maxM = 60, margin = 1.2): XZ | undefined {
  for (let r = 2; r <= maxM; r += 2) {
    for (const a of ANGLES) {
      const px = x + Math.sin(yaw + a) * r, pz = z + Math.cos(yaw + a) * r;
      if (water.contains(px, pz)) continue;
      // clear of the edge: a point a margin further on and to both sides is dry as well
      const dx = Math.sin(yaw + a) * margin, dz = Math.cos(yaw + a) * margin;
      if (!water.contains(px + dx, pz + dz) && !water.contains(px - dz, pz + dx) && !water.contains(px + dz, pz - dx)) return { x: px + dx * 0.5, z: pz + dz * 0.5 };
    }
  }
  return undefined;
}
