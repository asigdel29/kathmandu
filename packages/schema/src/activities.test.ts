import { describe, expect, it } from 'vitest';
import { Places, Transit } from './activities.ts';

describe('activity artifacts', () => {
  it('accepts a place and a route', () => {
    expect(Places.parse({ places: [{ id: 'n1', name: 'Nice Momo', kind: 'momo', x: 10, z: 20 }] }).places).toHaveLength(1);
    const stop = (n: number) => ({ id: `n${n}`, name: `Stop ${n}`, lon: 85.3, lat: 27.7 });
    const t = Transit.parse({ routes: [{ id: 'r9', name: 'Ratna Park - Sundarijal', kind: 'local', stops: [stop(1), stop(2)], pieces: [[[0, 0], [5, 5]]] }] });
    expect(t.routes[0]!.pieces[0]).toHaveLength(2);
  });
  it('rejects a route with one stop and a place with a bad id', () => {
    expect(Transit.safeParse({ routes: [{ id: 'r9', name: 'x', kind: 'local', stops: [], pieces: [] }] }).success).toBe(false);
    expect(Places.safeParse({ places: [{ id: '12', name: 'x', kind: 'place', x: 0, z: 0 }] }).success).toBe(false);
  });
});
