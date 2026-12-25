/**
 * Ground flat by decree under the roads that cars drive on: no contour card is printed there, so such a road lies on the
 * smooth heightfield that cars and traffic use. Footpaths and stairs keep their cards: the walker's feet follow them.
 * It feeds the same decree as the airfield and standing water (tilePage's `flat`). A tile takes the roads of the eight
 * tiles around it too, so that two neighbours give their shared points the same answer.
 */
import { HEIGHTMAP_N, lonLatToLocal, TILE_SIZE_M } from '@ktm/geo';
import type { Manifest, Nav } from '@ktm/schema';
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

/**
 * What a landmark's ground says about the roads (world metres): on and about its footprint the card stays as the landmark
 * was set out on it, whatever road runs there ('card'), unless its data says `ground: "smooth"`, where no card is printed.
 * A landmark without a footprint says nothing. The footprints come with the manifest, so every tile agrees.
 */
export function landmarkGround(heroes: Manifest['heroes']): (x: number, z: number) => 'card' | 'smooth' | undefined {
  // a corner of any ground triangle that touches a footprint lies within a cell's diagonal of it
  const reach = CELL * Math.SQRT2;
  const marks = Object.values(heroes).flatMap((h) => {
    if (!h.footprint) return [];
    // the turn the page under the hero is laid with (heroWater.ts)
    const at = lonLatToLocal(h.lon, h.lat), turn = -(h.rotationDeg ?? 0) * Math.PI / 180, cos = Math.cos(turn), sin = Math.sin(turn);
    const ring = h.footprint.map(([x, z]) => [at.x + x * cos + z * sin, at.z - x * sin + z * cos] as const);
    const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    return [{ ring, smooth: h.ground === 'smooth', x0: Math.min(...xs) - reach, x1: Math.max(...xs) + reach, z0: Math.min(...zs) - reach, z1: Math.max(...zs) + reach }];
  });
  return (x, z) => {
    let found: 'card' | undefined;
    for (const m of marks) {
      if (x < m.x0 || x > m.x1 || z < m.z0 || z > m.z1 || !onOrNear(x, z, m.ring, reach)) continue;
      if (m.smooth) return 'smooth'; // a smooth landmark inside a larger one (a temple on a square) has its way
      found = 'card';
    }
    return found;
  };
}

/** Whether a point is inside a ring or within `reach` of its edge. */
function onOrNear(x: number, z: number, ring: readonly (readonly [number, number])[], reach: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i]!, [bx, bz] = ring[j]!, dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(x - ax - dx * t, z - az - dz * t) <= reach) return true;
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}
