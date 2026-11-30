import { describe, expect, it } from 'vitest';
import { lonLatToLocal, tileOrigin } from '@ktm/geo';
import type { Places, Transit } from '@ktm/schema';
import { ActivityData, collectPlaces, collectRoutes } from './data.ts';

const stop = (n: number, lon: number, lat: number) => ({ id: `n${n}`, name: `Stop ${n}`, lon, lat });
const route = (pieces: [number, number][][]): Transit['routes'][number] => ({ id: 'r1', name: 'A - B', kind: 'local', stops: [stop(1, 85.31, 27.7), stop(2, 85.32, 27.71)], pieces });

describe('activity data of the loaded tiles', () => {
  it('shifts tile-local places by the tile origin', () => {
    const places: Places = { places: [{ id: 'n1', name: 'Nice Momo', nameNe: 'नाइस मोमो', kind: 'momo', x: 10, z: 20 }] };
    const [p] = collectPlaces([{ id: 'x14_y17', places }]);
    const o = tileOrigin('x14_y17');
    expect(p).toMatchObject({ id: 'n1', name: 'Nice Momo', nameNe: 'नाइस मोमो', kind: 'momo', x: o.x + 10, z: o.z + 20 });
  });

  it('merges a route across tiles: one route, stops in world metres, the line pieces of every tile', () => {
    const a: Transit = { routes: [route([[[1, 1], [2, 2]]])] };
    const b: Transit = { routes: [route([[[3, 3], [4, 4]], [[5, 5], [6, 6]]])] };
    const routes = collectRoutes([{ id: 'x15_y17', transit: b }, { id: 'x14_y17', transit: a }]);
    expect(routes).toHaveLength(1);
    const r = routes[0]!;
    expect(r.stops[0]).toMatchObject({ x: lonLatToLocal(85.31, 27.7).x, z: lonLatToLocal(85.31, 27.7).z });
    expect(r.pieces).toHaveLength(3);
    const o = tileOrigin('x14_y17');
    expect(r.pieces[0]![0]).toEqual([o.x + 1, o.z + 1]); // tile id order, so the line runs as the tiles do
  });

  it('rebuilds only when the set of tiles with data changes', () => {
    const d = new ActivityData();
    const tile = { id: 'x14_y17' as const, places: { places: [{ id: 'n1', name: 'A', kind: 'place' as const, x: 0, z: 0 }] } };
    d.sync([tile]);
    const first = d.places();
    d.sync([tile, { id: 'x13_y17' }]); // a tile without data changes nothing
    expect(d.places()).toBe(first);
    d.sync([tile, { id: 'x13_y17', places: { places: [{ id: 'n2', name: 'B', kind: 'place' as const, x: 0, z: 0 }] } }]);
    expect(d.places()).toHaveLength(2);
    d.sync([]);
    expect(d.places()).toHaveLength(0);
  });
});
