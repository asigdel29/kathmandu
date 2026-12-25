/**
 * Where the game prints no contour card for the sake of a road: under the roads that cars drive on (the map's road mask,
 * @ktm/geo), except on and about a landmark's footprint; and on a footprint whose landmark asks for smooth ground.
 * It feeds the same decree as the airfield and standing water (tilePage's `flat`). Loaded with the first full tile.
 */
import { HEIGHTMAP_N, lonLatToLocal, readRoadFlat, TILE_SIZE_M, tileOrigin, type TileId, type UnderRoad } from '@ktm/geo';
import type { Manifest } from '@ktm/schema';
import { tileFile } from './tileFetch.ts';

/** The height grid's spacing, m (12.5). */
const CELL = TILE_SIZE_M / (HEIGHTMAP_N - 1);

/**
 * The map's rule for one tile after another: whether a tile-local position gets no card. Rejects when the manifest names
 * a mask that cannot be read; the relief is then as it was without one.
 */
export async function loadRoadGround(base: string, manifest: Pick<Manifest, 'roadFlat' | 'heroes'>): Promise<(id: TileId) => UnderRoad> {
  const bytes = await tileFile(`${base}roadflat/${manifest.roadFlat}.bin`, (r) => r.arrayBuffer());
  if (!bytes) throw new Error('road mask: HTTP 404');
  return roadGround(readRoadFlat(new Uint8Array(bytes)), landmarkGround(manifest.heroes ?? {}));
}

/** The mask and what the landmarks say, put together for each tile. */
export function roadGround(mask: (id: TileId) => UnderRoad, landmarks: ReturnType<typeof landmarkGround>): (id: TileId) => UnderRoad {
  return (id) => {
    const road = mask(id), o = tileOrigin(id);
    return (x, z) => {
      const mark = landmarks(o.x + x, o.z + z);
      return mark === 'smooth' || (!mark && road(x, z));
    };
  };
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
