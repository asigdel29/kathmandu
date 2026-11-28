import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { mergeBuildings } from './ingest.ts';

const D = 0.0001; // about 10 m
const sq = (lon: number, lat: number, w = D, h = D) => [[lon, lat], [lon + w, lat], [lon + w, lat + h], [lon, lat + h], [lon, lat]];
const feature = (id: string, geometry: object, properties: object) => JSON.stringify({ type: 'Feature', id, geometry, properties });
const osmBuilding = (id: string, lon: number, lat: number, tags: object) => feature(id, { type: 'MultiPolygon', coordinates: [[sq(lon, lat)]] }, { building: 'yes', ...tags });
const wkt = (ring: number[][]) => `"POLYGON((${ring.map(([x, y]) => `${x} ${y}`).join(', ')}))"`;
const obRow = (lon: number, lat: number, area: number, w = D) => `${lat + D / 2},${lon + w / 2},${area},0.8,${wkt(sq(lon, lat, w))},7MV7+${Math.round(lon * 1e4) % 1000}`;

it('merges OpenStreetMap, Overture and Open Buildings: IoU dedupe, filters, grades, heights', async () => {
  const dir = mkdtempSync(`${tmpdir()}/ktm-merge-`);
  const core = [85.3085, 27.7055], farm = [85.43, 27.66];
  // OpenStreetMap: a measured tower in the core, a plain farm house, a road
  writeFileSync(`${dir}/osm.geojsonl`, [
    osmBuilding('w1', core[0]!, core[1]!, { height: '25' }),
    osmBuilding('w2', farm[0]!, farm[1]!, {}),
    feature('w3', { type: 'LineString', coordinates: [[85.3, 27.7], [85.31, 27.7]] }, { highway: 'residential' }),
  ].join('\n') + '\n');
  // Overture: a duplicate of w2 shifted by 2 m (IoU ~0.67), a new house with 2 storeys, a new one with 3.5 m height, a basement, a far-away one outside the grid
  writeFileSync(`${dir}/overture.geojsonl`, [
    feature('dup', { type: 'Polygon', coordinates: [sq(farm[0]! + D * 0.2, farm[1]!)] }, {}),
    feature('two', { type: 'Polygon', coordinates: [sq(farm[0]! + D * 5, farm[1]!)] }, { num_floors: 2 }),
    feature('low', { type: 'Polygon', coordinates: [sq(farm[0]! + D * 10, farm[1]!)] }, { height: 3.5 }),
    feature('cellar', { type: 'Polygon', coordinates: [sq(farm[0]! + D * 15, farm[1]!)] }, { is_underground: true }),
    feature('away', { type: 'Polygon', coordinates: [sq(85.2, 27.9)] }, {}),
    feature('coreHouse', { type: 'Polygon', coordinates: [sq(core[0]! + D * 8, core[1]!)] }, {}),
  ].join('\n') + '\n');
  // Open Buildings: one identical to Overture's 'two' (duplicate), one new, one new in the core, one too small, one huge
  writeFileSync(`${dir}/ob.csv.gz`, gzipSync([
    obRow(farm[0]! + D * 5, farm[1]!, 100),
    obRow(farm[0]! + D * 20, farm[1]!, 100),
    obRow(core[0]! + D * 20, core[1]!, 100),
    obRow(farm[0]! + D * 25, farm[1]!, 5),
    obRow(farm[0]! + D * 30, farm[1]!, 1200),
  ].join('\n') + '\n'));

  const logs: string[] = [];
  const out = `${dir}/out.geojsonl`;
  const stats = await mergeBuildings({ osm: `${dir}/osm.geojsonl`, overture: `${dir}/overture.geojsonl`, openBuildings: `${dir}/ob.csv.gz`, out }, (l) => logs.push(l));

  expect(stats.before).toBe(2);
  expect(stats.overture).toMatchObject({ read: 6, duplicates: 1, added: 3, skipped: { underground: 1, 'outside grid': 1 } });
  expect(stats.openBuildings).toMatchObject({ read: 5, duplicates: 1, added: 2, skipped: { 'area out of range': 2 } });
  expect(stats.after).toBe(2 + 3 + 2);
  expect(stats.byGrade).toEqual({ osm: 1, real: 2, core: 2, tall: 1, detected: 1, infill: 0 });
  expect(logs.join('\n')).toMatch(/before the merge .*: 2$/m);
  expect(logs.join('\n')).toMatch(/after the merge: 7 \(5 added\)/);

  const written = readFileSync(out, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  expect(written).toHaveLength(3 + 5);
  const byId = Object.fromEntries(written.map((f) => [f.id, f.properties]));
  expect(byId.w1).toMatchObject({ grade: 'tall', height: '25' });        // osm properties pass through
  expect(byId.w2).toMatchObject({ grade: 'osm' });
  expect(byId.w3).toEqual({ highway: 'residential' });                    // non-buildings untouched
  expect(byId['ov:two']).toMatchObject({ grade: 'real', 'building:levels': '2', building: 'yes' });
  expect(byId['ov:two'].levelsGuess).toBeUndefined();
  expect(byId['ov:low']).toMatchObject({ grade: 'real', height: '3.5' });
  expect(byId['ov:coreHouse'].grade).toBe('core');
  expect(Number(byId['ov:coreHouse'].levelsGuess)).toBeGreaterThanOrEqual(1);
  expect(Object.keys(byId).filter((k) => k.startsWith('ob:'))).toHaveLength(2);
  const ob = Object.entries(byId).filter(([k]) => k.startsWith('ob:')).map(([, p]) => (p as { grade: string }).grade).sort();
  expect(ob).toEqual(['core', 'detected']);
  for (const k of Object.keys(byId)) expect(['ov:dup', 'ov:cellar', 'ov:away']).not.toContain(k);
  // added footprints are snapped to the 0.5 m grid in the local frame, and closed
  const added = written.find((f) => f.id === 'ov:two')!;
  const ring = added.geometry.coordinates[0] as number[][];
  expect(ring[0]).toEqual(ring.at(-1));
  expect(ring.length).toBe(5);
});
