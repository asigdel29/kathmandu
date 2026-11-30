import { inGrid, lonLatToLocal, tileId, tileIndexAt, tileOrigin } from '@ktm/geo';
import type { SignageInput } from '@ktm/schema';
import { anchorOf, isShopTags, placeRank, shopKind, type Tags } from './extract.ts';
import { namesOf } from './names.ts';
import type { OsmFeature } from '../osm/read.ts';

export interface SignageStats { shops: number; shopsUnnamed: number; stops: number; places: number }

/** Nearest-name duplicates closer than this (m) are one place: OpenStreetMap often has the point and the area. */
const PLACE_DEDUPE_M = 160;

const empty = (): SignageInput => ({ shops: [], stops: [], places: [] });

/**
 * Cuts the signage inputs of every tile out of the valley's features (one pass, any order): named shops, bus stops with
 * the route numbers of the routes that call at them (`refs`, by OpenStreetMap node id) and named places. Output is sorted by id so
 * a rebuild writes the same bytes.
 */
export async function cutSignage(features: AsyncIterable<OsmFeature>, refsAt: (id: number, lon: number, lat: number) => string[] = () => []): Promise<{ tiles: Map<string, SignageInput>; stats: SignageStats }> {
  const tiles = new Map<string, SignageInput>();
  const stats: SignageStats = { shops: 0, shopsUnnamed: 0, stops: 0, places: 0 };
  const at = (g: OsmFeature['geometry']): { tile: string; x: number; z: number } | undefined => {
    const a = anchorOf(g); if (!a) return undefined;
    const w = lonLatToLocal(a[0], a[1]);
    const { i, j } = tileIndexAt(w.x, w.z);
    if (!inGrid(i, j)) return undefined;
    const tile = tileId(i, j), o = tileOrigin(tile);
    return { tile, x: Math.round((w.x - o.x) * 100) / 100, z: Math.round((w.z - o.z) * 100) / 100 };
  };
  const of = (tile: string): SignageInput => { let t = tiles.get(tile); if (!t) tiles.set(tile, (t = empty())); return t; };

  for await (const f of features) {
    const p = f.properties as Tags;
    const id = String(f.id ?? p['@id'] ?? '');
    if (!id) continue;
    if (isShopTags(p)) {
      const names = namesOf(p);
      if (!names.name && !names.nameNe) { stats.shopsUnnamed++; continue; }
      const pos = at(f.geometry); if (!pos) continue;
      of(pos.tile).shops.push({ id, x: pos.x, z: pos.z, kind: shopKind(p), ...names });
      stats.shops++;
      continue;
    }
    if (f.geometry.type === 'Point' && (p.highway === 'bus_stop' || (p.public_transport === 'platform' && p.bus === 'yes'))) {
      const pos = at(f.geometry); if (!pos) continue;
      const nodeId = id.startsWith('n') ? Number(id.slice(1)) : NaN;
      of(pos.tile).stops.push({ id, x: pos.x, z: pos.z, ...namesOf(p), refs: f.geometry.type === 'Point' ? refsAt(nodeId, f.geometry.coordinates[0], f.geometry.coordinates[1]) : [] });
      stats.stops++;
      continue;
    }
    const rank = placeRank(p.place);
    if (rank && p.name !== undefined) {
      const names = namesOf(p);
      if (!names.name && !names.nameNe) continue;
      const pos = at(f.geometry); if (!pos) continue;
      of(pos.tile).places.push({ id, x: pos.x, z: pos.z, rank, ...names });
      stats.places++;
    }
  }

  for (const t of tiles.values()) {
    const by = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    t.shops.sort(by); t.stops.sort(by);
    // a place mapped as a point and as an area is one place: the first by id stays
    t.places.sort(by);
    const kept: SignageInput['places'] = [];
    for (const pl of t.places) {
      const twin = kept.findIndex((k) => (k.name ?? '') === (pl.name ?? '') && (k.nameNe ?? '') === (pl.nameNe ?? '') && Math.hypot(k.x - pl.x, k.z - pl.z) < PLACE_DEDUPE_M);
      if (twin < 0) kept.push(pl);
    }
    t.places = kept;
  }
  return { tiles, stats };
}
