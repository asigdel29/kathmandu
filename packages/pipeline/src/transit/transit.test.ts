import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { lonLatToLocal, tileId, tileIndexAt, tileOrigin } from '@ktm/geo';
import { Places, Transit } from '@ktm/schema';
import { fixtureInputs } from '../../test/fixture-tile.ts';
import { buildTile } from '../build/tile.ts';
import { checkActivityFiles } from '../validate/validate.ts';
import { decodeOpl, parseOpl } from './opl.ts';
import { buildPlaces, placeKind } from './places.ts';
import { buildRoutes, chainWays, namePair, type XZ } from './routes.ts';
import { splitByTile } from './split.ts';

/** A tiny extract: a straight street of 7 nodes (0.002 deg apart, near Ratna Park), three ways along it. */
function street(opts: { wayOrder?: string; wayFlip?: boolean; stopMembers?: string; relTags?: string } = {}): string {
  const lines: string[] = [];
  for (let i = 1; i <= 7; i++) lines.push(`n${i} v1 dV c0 t0 i0 u T x${(85.31 + i * 0.002).toFixed(6)} y27.706000`);
  // bus stops beside nodes 1, 3, 5, 7
  const stops: [number, string][] = [[11, 'Alpha'], [13, 'Beta'], [15, 'Gamma'], [17, 'Delta']];
  stops.forEach(([id, name], k) => lines.push(`n${id} v1 dV c0 t0 i0 u Thighway=bus_stop,name=${name},public_transport=platform x${(85.31 + (2 * k + 1) * 0.002).toFixed(6)} y27.706020`));
  lines.push('w101 v1 dV c0 t0 i0 u Thighway=primary Nn1,n2,n3');
  lines.push('w102 v1 dV c0 t0 i0 u Thighway=primary Nn3,n4,n5');
  lines.push('w103 v1 dV c0 t0 i0 u Thighway=primary Nn5,n6,n7');
  const ways = opts.wayOrder ?? 'w101@,w102@,w103@';
  lines.push(`r900 v1 dV c0 t0 i0 u T${opts.relTags ?? 'name=Alpha%20%-%20%Delta,ref=9,route=bus,type=route'} M${opts.stopMembers ? `${opts.stopMembers},` : ''}${ways}`);
  return lines.join('\n');
}

describe('OPL reader', () => {
  it('decodes %hex% escapes, including Devanagari', () => {
    expect(decodeOpl('Ratna%20%Park')).toBe('Ratna Park');
    expect(decodeOpl('%0938%%093f%')).toBe('सि');
    const d = parseOpl('n5 v1 dV c0 t0 i0 u Tname=A%20%B%2c%C,amenity=cafe x85.3 y27.7\nr7 v1 dV c0 t0 i0 u Troute=bus,type=route Mw1@forward,n5@stop');
    expect(d.nodes.get(5)).toMatchObject({ lon: 85.3, lat: 27.7, tags: { name: 'A B,C', amenity: 'cafe' } });
    expect(d.relations.get(7)!.members).toEqual([{ type: 'w', ref: 1, role: 'forward' }, { type: 'n', ref: 5, role: 'stop' }]);
  });
});

describe('route line and stops', () => {
  it('chains ways that face either way into one line, and starts a new piece at a gap', () => {
    const c = (n: number): XZ => [n, 0];
    expect(chainWays([[1, 2, 3], [5, 4, 3], [5, 6]], c)).toEqual([[[1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0]]]);
    expect(chainWays([[3, 2, 1], [3, 4]], c)).toEqual([[[1, 0], [2, 0], [3, 0], [4, 0]]]);
  });

  it('chains disjoint ways into separate pieces', () => {
    const c = (n: number): XZ => [n, 0];
    expect(chainWays([[1, 2, 3], [8, 9, 10]], c)).toHaveLength(2);
  });

  it('with no stops listed, takes the bus stops along the line in the order the line passes them', () => {
    const { kept } = buildRoutes(parseOpl(street()));
    expect(kept).toHaveLength(1);
    expect(kept[0]!.stops.map((s) => s.name)).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta']);
    expect(kept[0]).toMatchObject({ id: 'r900', ref: '9', kind: 'local' });
  });

  it('keeps the listed order of four or more stops, and turns the line to run the way the stops do', () => {
    const members = 'n17@stop,n15@stop,n13@stop,n11@stop';
    const { kept } = buildRoutes(parseOpl(street({ stopMembers: members })));
    expect(kept[0]!.stops.map((s) => s.name)).toEqual(['Delta', 'Gamma', 'Beta', 'Alpha']);
    // the line began at the west end; the stops run east to west, so the line is turned
    const first = kept[0]!.line[0]![0]!, last = kept[0]!.line.at(-1)!.at(-1)!;
    expect(first[0]).toBeGreaterThan(last[0]);
  });

  it('puts stops listed in no useful order in the order the line passes them', () => {
    const members = 'n13@stop,n17@stop,n11@stop,n15@stop';
    const { kept } = buildRoutes(parseOpl(street({ stopMembers: members })));
    expect(kept[0]!.stops.map((s) => s.name)).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta']);
  });

  it('drops a route with no line or fewer than two stops, and marks Sajha routes', () => {
    const none = buildRoutes(parseOpl('r1 v1 dV c0 t0 i0 u Troute=bus,type=route Mn5@'));
    expect(none.kept).toHaveLength(0); expect(none.dropped[0]!.why).toBe('no line');
    const sajha = buildRoutes(parseOpl(street({ relTags: 'name=Lagankhel%20%-%20%Naya%20%Buspark%20%(sajha),route=bus,type=route' })));
    expect(sajha.kept[0]!.kind).toBe('sajha');
    expect(sajha.kept[0]!.name).toContain('Lagankhel');
  });

  it('names a stop in Latin and Devanagari, taking the first of several', () => {
    expect(namePair({ name: 'सिनामंगल' })).toEqual({ name: 'सिनामंगल', nameNe: 'सिनामंगल' });
    expect(namePair({ name: 'Sinamangal', 'name:ne': 'सिनामंगल' })).toEqual({ name: 'Sinamangal', nameNe: 'सिनामंगल' });
    expect(namePair({ name: 'Koteshwor;Koteshwar' }).name).toBe('Koteshwor');
  });
});

describe('places', () => {
  it('sorts named places into kinds, momo by cuisine or by name', () => {
    expect(placeKind({ place: 'suburb' })).toBe('place');
    expect(placeKind({ amenity: 'restaurant', cuisine: 'nepalese;momo' })).toBe('momo');
    expect(placeKind({ amenity: 'fast_food', name: 'Everest Momo' })).toBe('momo');
    expect(placeKind({ amenity: 'restaurant', cuisine: 'italian' })).toBe('restaurant');
    expect(placeKind({ amenity: 'cafe' })).toBeUndefined();
    expect(placeKind({ amenity: 'hospital' })).toBe('landmark');
    expect(placeKind({ shop: 'bakery' })).toBeUndefined();
  });

  it('skips unnamed things, uses way centroids and merges a point and its building', () => {
    const opl = [
      'n1 v1 dV c0 t0 i0 u T x85.310 y27.700', 'n2 v1 dV c0 t0 i0 u T x85.311 y27.700', 'n3 v1 dV c0 t0 i0 u T x85.311 y27.701', 'n4 v1 dV c0 t0 i0 u T x85.310 y27.701',
      'n5 v1 dV c0 t0 i0 u Tamenity=restaurant,name=Nice%20%Momo x85.3105 y27.7005',
      'n6 v1 dV c0 t0 i0 u Tamenity=restaurant x85.32 y27.70',
      'w7 v1 dV c0 t0 i0 u Tamenity=restaurant,name=Nice%20%Momo,cuisine=momo Nn1,n2,n3,n4,n1',
    ].join('\n');
    const places = buildPlaces(parseOpl(opl));
    expect(places).toHaveLength(1);
    expect(places[0]).toMatchObject({ name: 'Nice Momo', kind: 'momo' });
  });
});

describe('per-tile files', () => {
  const at = (lon: number, lat: number): XZ => { const p = lonLatToLocal(lon, lat); return [p.x, p.z]; };

  it('gives every tile a route touches the whole stop list and the line pieces inside it, tile-local and in order', () => {
    const { kept } = buildRoutes(parseOpl(street()));
    // stretch the line across a tile border: a straight west-east line through the border of two tiles
    const a = at(85.30, 27.706);
    const i0 = tileIndexAt(a[0], a[1]).i;
    const border = tileOrigin(tileId(i0 + 1, tileIndexAt(a[0], a[1]).j)).x;
    const long = { ...kept[0]!, line: [[[border - 300, a[1]], [border + 300, a[1]]] as XZ[]] };
    const { transit } = splitByTile([long], []);
    expect(transit.size).toBe(2);
    for (const t of transit.values()) {
      Transit.parse(t);
      expect(t.routes[0]!.stops).toHaveLength(4);
      expect(t.routes[0]!.pieces).toHaveLength(1);
      for (const [x, z] of t.routes[0]!.pieces[0]!) { expect(x).toBeGreaterThanOrEqual(-0.1); expect(x).toBeLessThanOrEqual(800.1); expect(z).toBeGreaterThanOrEqual(-0.1); expect(z).toBeLessThanOrEqual(800.1); }
    }
  });

  it('files a place in the tile it stands in, in tile-local metres', () => {
    const [x, z] = at(85.3141, 27.7068);
    const { places } = splitByTile([], [{ id: 'n1', name: 'Ratna Park', kind: 'place', x, z }]);
    const id = tileId(tileIndexAt(x, z).i, tileIndexAt(x, z).j);
    const o = tileOrigin(id);
    const p = Places.parse(places.get(id)).places[0]!;
    expect(p.x).toBeCloseTo(x - o.x, 0); expect(p.z).toBeCloseTo(z - o.z, 0);
  });
});

describe('tile build and validate', () => {
  it('writes transit.json and places.json only when the inputs exist, and they change the hash', async () => {
    const inp = fixtureInputs();
    const plain = await buildTile('x14_y17', { ...inp, outDir: `${inp.outRoot}/plain`, quiet: true });
    expect(existsSync(`${plain.dir}/transit.json`)).toBe(false);
    expect(plain.meta.bytes['transit.json']).toBeUndefined();

    const root = mkdtempSync(`${tmpdir()}/ktm-activity-`);
    mkdirSync(`${root}/transit`); mkdirSync(`${root}/places`);
    const route = { id: 'r1', name: 'A - B', kind: 'local', stops: [{ id: 'n1', name: 'A', lon: 85.3, lat: 27.7 }, { id: 'n2', name: 'B', lon: 85.31, lat: 27.71 }], pieces: [[[10, 10], [200, 200]]] };
    writeFileSync(`${root}/transit/x14_y17.json`, JSON.stringify({ routes: [route] }));
    writeFileSync(`${root}/places/x14_y17.json`, JSON.stringify({ places: [{ id: 'n3', name: 'Nice Momo', kind: 'momo', x: 50, z: 60 }] }));
    const withData = await buildTile('x14_y17', { ...inp, transitDir: `${root}/transit`, placesDir: `${root}/places`, outDir: `${inp.outRoot}/with`, quiet: true });
    expect(withData.meta.inputsHash).not.toBe(plain.meta.inputsHash);
    expect(Transit.parse(JSON.parse(readFileSync(`${withData.dir}/transit.json`, 'utf8'))).routes[0]!.id).toBe('r1');
    expect(Places.parse(JSON.parse(readFileSync(`${withData.dir}/places.json`, 'utf8'))).places[0]!.kind).toBe('momo');
    expect(withData.meta.bytes['places.json']).toBeGreaterThan(0);
    expect(checkActivityFiles(withData.dir).errors).toEqual([]);

    // a malformed file fails the build, and a place outside the tile fails validation
    writeFileSync(`${root}/places/x14_y17.json`, JSON.stringify({ places: [{ id: 'n3', name: 'Far', kind: 'place', x: 5000, z: 0 }] }));
    const far = await buildTile('x14_y17', { ...inp, transitDir: `${root}/transit`, placesDir: `${root}/places`, outDir: `${inp.outRoot}/far`, quiet: true });
    expect(checkActivityFiles(far.dir).errors.join(' ')).toMatch(/places.json: 1 place\(s\) outside/);
    writeFileSync(`${root}/transit/x14_y17.json`, '{"routes":[{"id":"x"}]}');
    await expect(buildTile('x14_y17', { ...inp, transitDir: `${root}/transit`, placesDir: `${root}/places`, outDir: `${inp.outRoot}/bad`, quiet: true })).rejects.toThrow();
  });
});
