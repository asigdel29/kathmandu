import { existsSync, mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Lod1Meta, Manifest } from '@ktm/schema';
import { fixtureInputs } from '../../test/fixture-tile.ts';
import { lod1Hash, readLod1 } from '../build/lod1.ts';
import { buildTile, buildTileLod1, tileInputsHash } from '../build/tile.ts';
import { readGlb } from '../gltf/io.ts';
import { ensureLod1 } from './lod1.ts';
import { buildManifest } from './manifest.ts';
import { lod1Uploads, tileUploads } from './upload.ts';

const BASE = 'http://localhost:5173/world/';

async function built() {
  const inp = fixtureInputs();
  const dir = `${inp.outRoot}/x14_y17`;
  const opts = { ...inp, outDir: dir, quiet: true };
  const res = await buildTile('x14_y17', opts);
  return { ...inp, dir, opts, meta: res.meta };
}

it('a full build writes the variant beside the tile: block masses with position, normal and style, no UVs or grades', async () => {
  const f = await built();
  const lod1 = readLod1(f.dir, f.meta.inputsHash)!;
  expect(lod1).toBeDefined();
  expect(Lod1Meta.parse(JSON.parse(readFileSync(`${f.dir}/lod1/lod1.json`, 'utf8'))).hash).toBe(lod1Hash(f.meta.inputsHash));
  expect(lod1.hash).not.toBe(f.meta.inputsHash);
  expect(lod1.buildings).toBe(1);
  const doc = await readGlb(`${f.dir}/lod1/buildings.glb`);
  const [walls, roofs] = doc.getRoot().listMeshes()[0]!.listPrimitives();
  expect(walls!.listSemantics().sort()).toEqual(['NORMAL', 'POSITION', '_STYLE']);
  expect(roofs!.listSemantics().sort()).toEqual(['NORMAL', 'POSITION', '_STYLE']);
  expect(doc.getRoot().listMaterials().map((m) => m.getName())).toEqual(['walls', 'roofs']);
  // the full tile still reads as before
  expect(f.meta.counts.buildings).toBe(1);
  expect(statSync(`${f.dir}/lod1/buildings.glb`).size).toBeLessThan(statSync(`${f.dir}/buildings.glb`).size * 4);
});

it('the variant pass leaves every full file untouched and the full hash where it was', async () => {
  const f = await built();
  const before = ['terrain.glb', 'buildings.glb', 'roads.glb', 'height.f32', 'props.json', 'nav.json', 'meta.json'].map((n) => [n, readFileSync(`${f.dir}/${n}`)] as const);
  rmSync(`${f.dir}/lod1`, { recursive: true });
  // an old stamp on every file: a rewrite would show as a newer one
  const old = new Date('2020-01-01T00:00:00Z');
  for (const [n] of before) utimesSync(`${f.dir}/${n}`, old, old);
  const lod1 = await buildTileLod1('x14_y17', f.opts);
  expect(lod1.hash).toBe(lod1Hash(f.meta.inputsHash));
  for (const [n, bytes] of before) {
    expect(statSync(`${f.dir}/${n}`).mtimeMs, n).toBe(old.getTime());
    expect(readFileSync(`${f.dir}/${n}`).equals(bytes), n).toBe(true);
  }
  expect(existsSync(`${f.dir}/lod1/buildings.glb`)).toBe(true);
});

it('ensureLod1 builds only the variant for a current tile, everything for a stale or missing one, and nothing twice', async () => {
  const f = await built();
  expect(await ensureLod1('x14_y17', f.opts)).toBe('current');
  rmSync(`${f.dir}/lod1`, { recursive: true });
  expect(await ensureLod1('x14_y17', f.opts)).toBe('variant only');
  // the inputs change (a curated override): the build is stale, so the full tile is built again, under a new hash
  const stale = f.meta.inputsHash;
  mkdirSync(`${f.worldDir}/tiles/x14_y17`, { recursive: true });
  writeFileSync(`${f.worldDir}/tiles/x14_y17/overrides.json`, JSON.stringify({ zone: 'suburb' }));
  expect(tileInputsHash('x14_y17', f.opts)).not.toBe(stale);
  expect(await ensureLod1('x14_y17', f.opts)).toBe('full build');
  expect(readLod1(f.dir, tileInputsHash('x14_y17', f.opts))).toBeDefined();
  expect(readLod1(f.dir, stale)).toBeUndefined();
});

it('the manifest names the variant of a tile and drops one that was made from older inputs', async () => {
  const f = await built();
  const m = Manifest.parse(buildManifest({ tilesDir: f.outRoot, worldDir: f.worldDir, baseUrl: BASE }));
  expect(m.tiles.x14_y17).toEqual({ hash: f.meta.inputsHash, kind: 'terrain', zone: f.meta.zone, buildings: 1, lod1: lod1Hash(f.meta.inputsHash) });
  // a variant left over from another build of the tile is not advertised
  const j = JSON.parse(readFileSync(`${f.dir}/lod1/lod1.json`, 'utf8'));
  writeFileSync(`${f.dir}/lod1/lod1.json`, JSON.stringify({ ...j, inputsHash: 'b'.repeat(64) }));
  const stale = Manifest.parse(buildManifest({ tilesDir: f.outRoot, worldDir: f.worldDir, baseUrl: BASE }));
  expect(stale.tiles.x14_y17!.lod1).toBeUndefined();
  // and a manifest written before variants existed still parses
  expect(Manifest.parse({ ...m, tiles: { x14_y17: { hash: f.meta.inputsHash, kind: 'terrain', zone: f.meta.zone, buildings: 1 } } }).tiles.x14_y17!.lod1).toBeUndefined();
});

it('uploads the variant under its own hash, apart from the full files, whose keys do not move', async () => {
  const f = await built();
  const items = tileUploads('x14_y17', f.outRoot);
  const full = items.filter((i) => i.key.includes(`/${f.meta.inputsHash}/`));
  const lod1 = items.filter((i) => !i.key.includes(`/${f.meta.inputsHash}/`));
  expect(full.every((i) => /^tiles\/x14_y17\/[0-9a-f]{64}\/[a-z0-9.]+$/.test(i.key))).toBe(true);
  expect(full.map((i) => i.key.split('/').at(-1))).not.toContain('lod1');
  expect(lod1).toHaveLength(1);
  expect(lod1[0]!.key).toBe(`tiles/x14_y17/${lod1Hash(f.meta.inputsHash)}/lod1/buildings.glb`);
  expect(lod1[0]).toMatchObject({ contentType: 'model/gltf-binary', contentEncoding: 'gzip', skipIfExists: true });
  expect(lod1Uploads('x14_y17', f.outRoot)).toEqual(lod1);
  rmSync(`${f.dir}/lod1`, { recursive: true });
  expect(lod1Uploads('x14_y17', f.outRoot)).toEqual([]);
});
