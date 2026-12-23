import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { expect, it } from 'vitest';
import { partition } from './partition.ts';
const FIX = new URL('../../test/fixtures/mini.geojsonl', import.meta.url).pathname;

it('writes tile-local features per tile and a summary with neighborhood and kind', async () => {
  const dir = mkdtempSync(`${tmpdir()}/ktm-part-`);
  const out = `${dir}/features`;
  const summary = await partition({ input: FIX, outDir: out });
  const t14 = readFileSync(`${out}/x14_y17.geojsonl`, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const t15 = readFileSync(`${out}/x15_y17.geojsonl`, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  expect(t14.map((f) => f.kind).sort()).toEqual(['building', 'road']);
  expect(t15.map((f) => f.kind)).toEqual(['road']);
  const bld = t14.find((f) => f.kind === 'building')!;
  for (const [x, z] of bld.geometry.coordinates[0]) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(800); expect(z).toBeGreaterThanOrEqual(0); expect(z).toBeLessThan(800); }
  const road14 = t14.find((f) => f.kind === 'road')!;
  expect(road14.properties.borderEnd).toBe(true);
  expect(summary.tiles['x14_y17']).toMatchObject({ buildings: 1, roads: 1, kind: 'terrain', neighborhood: 'Basantapur' });
  expect(summary.tiles['x15_y17']).toMatchObject({ roads: 1 });
  const published = JSON.parse(readFileSync(`${dir}/partition-summary.json`, 'utf8'));
  expect(Object.hasOwn(published, 'input'), 'the public summary must not name the local input').toBe(false);
  expect(published).toEqual(summary);
});

it('carries grades into the tile features and counts them per tile and in total', async () => {
  const dir = mkdtempSync(`${tmpdir()}/ktm-grade-`);
  const input = `${dir}/in.geojsonl`;
  const sq = (lon: number) => [[[lon, 27.7043], [lon + 0.0001, 27.7043], [lon + 0.0001, 27.7044], [lon, 27.7044], [lon, 27.7043]]];
  const f = (id: string, lon: number, properties: Record<string, string>) => JSON.stringify({ type: 'Feature', id, geometry: { type: 'Polygon', coordinates: sq(lon) }, properties });
  writeFileSync(input, [
    f('w1', 85.3070, { building: 'yes', height: '24', grade: 'tall' }),
    f('ov:x', 85.3072, { building: 'yes', grade: 'infill', levelsGuess: '2' }),
    f('ob:y', 85.3074, { building: 'yes', grade: 'detected', levelsGuess: '3' }),
    f('w2', 85.3076, { building: 'yes', 'building:levels': '2' }),          // no grade recorded: derived from tags
    f('w3', 85.3078, { building: 'yes' }),                                   // no grade, old core circle: core
  ].join('\n') + '\n');
  const out = `${dir}/features`;
  const summary = await partition({ input, outDir: out });
  expect(summary.buildings).toBe(5);
  expect(summary.buildingsByGrade).toEqual({ tall: 1, infill: 1, detected: 1, real: 1, core: 1 });
  expect(summary.tiles['x14_y17']!.buildingsByGrade).toEqual(summary.buildingsByGrade);
  const feats = readFileSync(`${out}/x14_y17.geojsonl`, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  expect(feats.map((x) => x.properties.grade)).toEqual(['tall', 'infill', 'detected', 'real', 'core']);
  expect(feats[1].properties.levelsGuess).toBe('2');
});
