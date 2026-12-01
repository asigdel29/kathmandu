import { lonLatToLocal, tileOrigin, type TileId } from '@ktm/geo';
import type { Places, Transit } from '@ktm/schema';
import type { WorldPlace, WorldRoute } from './types.ts';

/** What the activities read from a loaded tile: the optional `places.json` and `transit.json` of a full-detail tile. */
export interface ActivityTile { id: TileId; places?: Places; transit?: Transit }

/** Places of the loaded tiles in world metres (tile-local positions shifted by the tile origin), in tile id order. */
export function collectPlaces(tiles: Iterable<ActivityTile>): WorldPlace[] {
  const out: WorldPlace[] = [];
  for (const t of [...tiles].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (!t.places) continue;
    const o = tileOrigin(t.id);
    for (const p of t.places.places) out.push({ id: p.id, name: p.name, ...(p.nameNe ? { nameNe: p.nameNe } : {}), kind: p.kind, x: o.x + p.x, z: o.z + p.z });
  }
  return out;
}

/**
 * Routes of the loaded tiles, one per route id: the stop list (the same in every tile, so the first seen is used) converted
 * to world metres, and the line pieces of every loaded tile the route touches (gaps where a tile is not loaded).
 */
export function collectRoutes(tiles: Iterable<ActivityTile>): WorldRoute[] {
  const byId = new Map<string, WorldRoute>();
  for (const t of [...tiles].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (!t.transit) continue;
    const o = tileOrigin(t.id);
    for (const r of t.transit.routes) {
      let route = byId.get(r.id);
      if (!route) {
        route = {
          id: r.id, ...(r.ref ? { ref: r.ref } : {}), name: r.name, ...(r.nameNe ? { nameNe: r.nameNe } : {}), ...(r.operator ? { operator: r.operator } : {}), kind: r.kind,
          stops: r.stops.map((s) => { const p = lonLatToLocal(s.lon, s.lat); return { id: s.id, name: s.name, ...(s.nameNe ? { nameNe: s.nameNe } : {}), x: p.x, z: p.z }; }),
          pieces: [],
        };
        byId.set(r.id, route);
      }
      for (const piece of r.pieces) route.pieces.push(piece.map(([x, z]): [number, number] => [o.x + x, o.z + z]));
    }
  }
  return [...byId.values()];
}

/**
 * The activities' view of the world's data, rebuilt only when the set of loaded tiles that carry any of it changes, so
 * asking every frame is cheap.
 */
export class ActivityData {
  private key = '';
  private _places: WorldPlace[] = [];
  private _routes: WorldRoute[] = [];

  sync(tiles: Iterable<ActivityTile>): void {
    const list = [...tiles].filter((t) => t.places || t.transit);
    const key = list.map((t) => `${t.id}${t.places ? 'p' : ''}${t.transit ? 't' : ''}`).sort().join(',');
    if (key === this.key) return;
    this.key = key;
    this._places = collectPlaces(list);
    this._routes = collectRoutes(list);
  }

  places(): readonly WorldPlace[] { return this._places; }
  routes(): readonly WorldRoute[] { return this._routes; }
}
