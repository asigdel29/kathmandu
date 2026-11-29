import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { expect, it } from 'vitest';
import { OPEN_BUILDINGS_URL, OVERTURE_CLI, OVERTURE_RELEASE, overtureArgs, sha256File } from './fetch.ts';

it('downloads the pinned Overture release for the valley box', () => {
  const args = overtureArgs('/tmp/out.geojsonl');
  expect(args).toContain(OVERTURE_CLI);
  expect(args).toContain('--bbox=85.18,27.55,85.55,27.85');
  expect(args.slice(args.indexOf('-r'), args.indexOf('-r') + 2)).toEqual(['-r', OVERTURE_RELEASE]);
  expect(args.slice(-2)).toEqual(['-o', '/tmp/out.geojsonl']);
});

it('reads Open Buildings from the S2 level-6 cell that covers the valley', () => {
  expect(OPEN_BUILDINGS_URL).toBe('https://storage.googleapis.com/open-buildings-data/v3/polygons_s2_level_6_gzip_no_header/39eb_buildings.csv.gz');
});

it('hashes files for the manifest', async () => {
  const p = `${mkdtempSync(`${tmpdir()}/ktm-sha-`)}/f.txt`;
  writeFileSync(p, 'abc');
  expect(await sha256File(p)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
