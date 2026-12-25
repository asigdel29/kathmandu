/**
 * Ground flat by decree under the roads that cars drive on: no contour card is printed there, so such a road lies on the
 * smooth heightfield that cars and traffic use. Footpaths and stairs keep their cards: the walker's feet follow them. It feeds the same decree as the airfield and standing water (tilePage's `flat`). A tile takes the
 * roads of the eight tiles around it too, so that two neighbours give their shared points the same answer.
 */
import { HEIGHTMAP_N, TILE_SIZE_M } from '@ktm/geo';
import type { Nav } from '@ktm/schema';
import { isDrivable } from '../traffic/NavGraph.ts';

/** The height grid's spacing, m (12.5). */
const CELL = TILE_SIZE_M / (HEIGHTMAP_N - 1);
/** The grid points asked for: the tile's own and one ring around it. */
const F = HEIGHTMAP_N + 2;
/** Added to half a road's width, m. */
const MARGIN_M = 0.5;
/** Spacing of the points a road strip is tried at, m: small beside a grid cell. */
const STEP_M = 1.5;

/** A tile's car roads (the traffic's own rule) as five numbers each (ax, az, bx, bz, width), tile-local metres. */
export function roadSegments(nav: Nav): Float32Array {
  const nodes = new Map(nav.nodes.map((n) => [n.id, n]));
  const out: number[] = [];
  for (const e of nav.edges) { const a = nodes.get(e.from), b = nodes.get(e.to); if (a && b && isDrivable(e)) out.push(a.x, a.z, b.x, b.z, e.width); }
  return Float32Array.from(out);
}

/** The roads of one tile of the block: `dc` tiles east and `dr` tiles south of the tile asked about. */
export interface NearRoads { dc: number; dr: number; roads: Float32Array }

/**
 * Whether a grid point (tile-local metres) is a corner of a ground triangle that a road lies on. A card can stand only
 * in a triangle with a corner on a hill, so with all three corners flat none reaches the road.
 */
export function roadFlat(near: readonly NearRoads[]): (x: number, z: number) => boolean {
  const flat = new Uint8Array(F * F);
  const set = (c: number, r: number) => { if (c >= -1 && r >= -1 && c < F - 1 && r < F - 1) flat[(r + 1) * F + c + 1] = 1; };
  for (const { dc, dr, roads } of near) {
    for (let i = 0; i < roads.length; i += 5) {
      const ax = roads[i]! + dc * TILE_SIZE_M, az = roads[i + 1]! + dr * TILE_SIZE_M, bx = roads[i + 2]! + dc * TILE_SIZE_M, bz = roads[i + 3]! + dr * TILE_SIZE_M;
      const half = roads[i + 4]! / 2 + MARGIN_M, reach = half + 2 * CELL;
      // most roads of the tiles around are nowhere near this one
      if (Math.max(ax, bx) < -reach || Math.min(ax, bx) > TILE_SIZE_M + reach || Math.max(az, bz) < -reach || Math.min(az, bz) > TILE_SIZE_M + reach) continue;
      const len = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / len, uz = (bz - az) / len;
      const along = Math.ceil(len / STEP_M), across = Math.ceil((2 * half) / STEP_M);
      for (let s = 0; s <= along; s++) for (let t = 0; t <= across; t++) {
        const d = (len * s) / along, o = half * ((2 * t) / across - 1);
        const fx = (ax + ux * d - uz * o) / CELL, fz = (az + uz * d + ux * o) / CELL, c = Math.floor(fx), r = Math.floor(fz);
        // the pipeline's two triangles of a cell, split on its (c + 1, r) to (c, r + 1) diagonal
        set(c + 1, r); set(c, r + 1);
        if (fx - c + (fz - r) <= 1) set(c, r); else set(c + 1, r + 1);
      }
    }
  }
  return (x, z) => flat[(Math.round(z / CELL) + 1) * F + Math.round(x / CELL) + 1] === 1;
}
