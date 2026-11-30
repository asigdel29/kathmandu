import { inGrid, tileId, tileIndexAt, tileOrigin, type TileId } from '@ktm/geo';
import { Places, Transit, type TransitRoute } from '@ktm/schema';
import { splitPolylineByGrid } from '../geom/split.ts';
import type { WorldPlaceOut } from './places.ts';
import type { WorldRouteLine } from './routes.ts';

export interface TileActivityFiles { transit: Map<TileId, Transit>; places: Map<TileId, Places> }

const r1 = (v: number): number => Math.round(v * 10) / 10;

/**
 * Cut the world's routes and places into per-tile files: a place goes to the tile it stands in; a route goes to every
 * tile its line passes, with the line pieces inside that tile (in driving order, cut at the tile edge) and the whole
 * stop list. Coordinates become tile-local, rounded to 0.1 m.
 */
export function splitByTile(routes: readonly WorldRouteLine[], places: readonly WorldPlaceOut[]): TileActivityFiles {
  const transit = new Map<TileId, TransitRoute[]>();
  for (const route of routes) {
    const perTile = new Map<TileId, [number, number][][]>();
    for (const piece of route.line) {
      for (const cut of splitPolylineByGrid(piece)) {
        const o = tileOrigin(cut.tile);
        const pts = cut.pts.map(([x, z]): [number, number] => [r1(x - o.x), r1(z - o.z)]);
        const list = perTile.get(cut.tile) ?? [];
        list.push(pts); perTile.set(cut.tile, list);
      }
    }
    for (const [tile, pieces] of perTile) {
      const { line: _line, ...rest } = route;
      const list = transit.get(tile) ?? [];
      list.push({ ...rest, pieces });
      transit.set(tile, list);
    }
  }
  const byTile = new Map<TileId, Places['places']>();
  for (const p of places) {
    const { i, j } = tileIndexAt(p.x, p.z);
    if (!inGrid(i, j)) continue;
    const id = tileId(i, j), o = tileOrigin(id);
    const list = byTile.get(id) ?? [];
    list.push({ id: p.id, name: p.name, ...(p.nameNe ? { nameNe: p.nameNe } : {}), kind: p.kind, x: r1(p.x - o.x), z: r1(p.z - o.z) });
    byTile.set(id, list);
  }
  return {
    transit: new Map([...transit].map(([k, v]) => [k, Transit.parse({ routes: v })])),
    places: new Map([...byTile].map(([k, v]) => [k, Places.parse({ places: v })])),
  };
}
