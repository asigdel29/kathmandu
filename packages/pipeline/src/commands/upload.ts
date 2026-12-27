import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import { OVERVIEW, overviewBlocks, parseTileId, RANGE_KEYS } from '@ktm/geo';
import { TileMeta, type Manifest } from '@ktm/schema';
import { PATHS } from '../paths.ts';
import { lod1Dir, readLod1 } from '../build/lod1.ts';

export const BUCKET = 'kathmandu-world';
const IMMUTABLE = 'public, max-age=31536000, immutable';
const MIME: Record<string, string> = { '.glb': 'model/gltf-binary', '.json': 'application/json', '.f32': 'application/octet-stream', '.geojsonl': 'application/octet-stream' };

/** `contentEncoding`: the object is stored encoded and served with that header, so the browser decodes it; the file on disk stays plain. */
export interface UploadItem { file: string; key: string; contentType: string; cacheControl: string; skipIfExists: boolean; contentEncoding?: 'gzip' }

const mime = (f: string): string => MIME[f.slice(f.lastIndexOf('.'))] ?? 'application/octet-stream';

/** Every artifact of a built tile, keyed by its inputs hash so published objects never change. */
export function tileUploads(id: string, tilesDir: string = PATHS.tiles): UploadItem[] {
  parseTileId(id);
  const dir = `${tilesDir}/${id}`;
  if (!existsSync(`${dir}/meta.json`)) throw new Error(`no build for ${id}; run: bun run pipeline build ${id}`);
  const meta = TileMeta.parse(JSON.parse(readFileSync(`${dir}/meta.json`, 'utf8')));
  const full = readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name).sort()
    .map((f) => ({ file: `${dir}/${f}`, key: `tiles/${id}/${meta.inputsHash}/${f}`, contentType: mime(f), cacheControl: IMMUTABLE, skipIfExists: true, contentEncoding: 'gzip' as const }));
  return [...full, ...lod1Uploads(id, tilesDir)];
}

/**
 * The LOD-1 variant of a built tile (docs/contracts.md section 10), under its own hash: a published tile gets it without
 * one of its full files moving. Empty when the tile has no variant made from its current build.
 */
export function lod1Uploads(id: string, tilesDir: string = PATHS.tiles): UploadItem[] {
  parseTileId(id);
  const dir = `${tilesDir}/${id}`;
  if (!existsSync(`${dir}/meta.json`)) throw new Error(`no build for ${id}; run: bun run pipeline build ${id}`);
  const meta = TileMeta.parse(JSON.parse(readFileSync(`${dir}/meta.json`, 'utf8')));
  const lod1 = readLod1(dir, meta.inputsHash);
  if (!lod1) return [];
  return [{ file: `${lod1Dir(dir)}/buildings.glb`, key: `tiles/${id}/${lod1.hash}/lod1/buildings.glb`, contentType: mime('buildings.glb'), cacheControl: IMMUTABLE, skipIfExists: true, contentEncoding: 'gzip' }];
}

export function manifestUpload(distDir: string = PATHS.dist, key: 'manifest.json' | 'manifest.v2.json' = 'manifest.json'): UploadItem {
  const file = `${distDir}/${key}`;
  if (!existsSync(file)) throw new Error(`no dist/${key}; run: bun run pipeline manifest`);
  return { file, key, contentType: 'application/json', cacheControl: 'no-cache', skipIfExists: false, contentEncoding: 'gzip' };
}

const RANGE_CACHE = 'public, max-age=3600';

/** Both files of the far range (`bun run pipeline range`): the height file and the named peaks. */
export function rangeUploads(distDir: string = PATHS.dist): UploadItem[] {
  if (!rangeBuilt(distDir)) throw new Error('no dist/range; run: bun run pipeline range');
  const dir = `${distDir}/range`;
  return [
    { file: `${dir}/range.bin.gz`, key: RANGE_KEYS.heights, contentType: 'application/octet-stream', cacheControl: RANGE_CACHE, skipIfExists: false },
    { file: `${dir}/peaks.json`, key: RANGE_KEYS.peaks, contentType: 'application/json', cacheControl: RANGE_CACHE, skipIfExists: false },
  ];
}

function rangeBuilt(distDir: string): boolean {
  return existsSync(`${distDir}/range/range.bin.gz`) && existsSync(`${distDir}/range/peaks.json`);
}

/** The valley overview the game reads (`bun run pipeline overview`), under its hash: heights, the whole picture and every block. */
export function overviewUploads(distDir: string = PATHS.dist): UploadItem[] {
  const dir = `overview/${OVERVIEW.hash}`;
  return ['heights.bin', 'base.webp', ...overviewBlocks().map((b) => `${b.key}.webp`)].map((f) => {
    if (!existsSync(`${distDir}/${dir}/${f}`)) throw new Error(`${dir}/${f} is missing: run bun run pipeline overview`);
    return { file: `${distDir}/${dir}/${f}`, key: `${dir}/${f}`, contentType: f.endsWith('.webp') ? 'image/webp' : 'application/octet-stream', cacheControl: IMMUTABLE, skipIfExists: true };
  });
}

/** Both manifest files (the game reads the compact one first, so one never goes up without the other), with the far range when it was built: a world rebuild that skipped the range still publishes its manifest. */
export function manifestUploads(distDir: string = PATHS.dist): UploadItem[] {
  const items = [manifestUpload(distDir), manifestUpload(distDir, 'manifest.v2.json')];
  // the road mask's files go up before the manifest that names them
  const { roadFlat } = JSON.parse(readFileSync(items[0]!.file, 'utf8')) as { roadFlat?: Manifest['roadFlat'] };
  items.unshift(...(roadFlat ? roadFlat.blocks.split(' ') : []).map((block): UploadItem => {
    const key = `roadflat/${roadFlat!.hash}/${block}.bin`;
    return { file: `${distDir}/${key}`, key, contentType: 'application/octet-stream', cacheControl: IMMUTABLE, skipIfExists: true, contentEncoding: 'gzip' };
  }));
  if (rangeBuilt(distDir)) items.push(...rangeUploads(distDir));
  return items;
}

/** The search index (`bun run pipeline places`): replaced on every publish, never cached. */
export function placesUpload(distDir: string = PATHS.dist): UploadItem {
  const file = `${distDir}/places.json`;
  if (!existsSync(file)) throw new Error('no dist/places.json; run: bun run pipeline places');
  return { file, key: 'places.json', contentType: 'application/json', cacheControl: 'no-cache', skipIfExists: false };
}

/** Pipeline inputs for one tile, so CI and workers can build without the 1 GB OSM extract. */
export function inputUploads(id: string, dataDir: string = PATHS.data): UploadItem[] {
  parseTileId(id);
  const out: UploadItem[] = [];
  const features = `${dataDir}/features/${id}.geojsonl`;
  if (existsSync(features)) out.push({ file: features, key: `data/v1/features/${id}.geojsonl`, contentType: mime(features), cacheControl: IMMUTABLE, skipIfExists: true });
  // Activity data is re-derived whenever the extract is, so it is replaced, never skipped.
  for (const kind of ['transit', 'places'] as const) {
    const file = `${dataDir}/${kind}/${id}.json`;
    if (existsSync(file)) out.push({ file, key: `data/v1/${kind}/${id}.json`, contentType: mime(file), cacheControl: 'no-cache', skipIfExists: false });
  }
  const terrain = `${dataDir}/terrain/${id}.f32`;
  if (!existsSync(terrain)) throw new Error(`no heightmap for ${id}; run: bun run pipeline terrain ${id}`);
  out.push({ file: terrain, key: `data/v1/terrain/${id}.f32`, contentType: mime(terrain), cacheControl: IMMUTABLE, skipIfExists: true });
  // the printed words of the tile (shop names, bus stops, places), when `bun run pipeline signage` has cut them
  const signage = `${dataDir}/signage/${id}.json`;
  if (existsSync(signage)) out.push({ file: signage, key: `data/v1/signage/${id}.json`, contentType: mime(signage), cacheControl: 'no-cache', skipIfExists: false });
  return out;
}

const HERO_SLUG = /^[a-z0-9-]+$/;
export interface HeroModel { sha256: string; triangles: number }

/** A built hero model, keyed by the sha256 of the GLB so published objects never change. */
export function heroUpload(slug: string, dirs: { distDir?: string } = {}): { item: UploadItem; model: HeroModel } {
  if (!HERO_SLUG.test(slug)) throw new Error(`invalid hero slug "${slug}"`);
  const dir = `${dirs.distDir ?? PATHS.dist}/heroes/${slug}`;
  if (!existsSync(`${dir}/model.glb`) || !existsSync(`${dir}/build.json`)) throw new Error(`no build for ${slug}; run: bun run heroes build ${slug}`);
  const build = JSON.parse(readFileSync(`${dir}/build.json`, 'utf8')) as { sha256?: string; triangles?: number };
  const sha256 = createHash('sha256').update(readFileSync(`${dir}/model.glb`)).digest('hex');
  if (build.sha256 !== sha256 || !Number.isInteger(build.triangles)) throw new Error(`dist/heroes/${slug}/build.json does not match model.glb; rebuild: bun run heroes build ${slug}`);
  return {
    item: { file: `${dir}/model.glb`, key: `heroes/${slug}/${sha256}/model.glb`, contentType: 'model/gltf-binary', cacheControl: IMMUTABLE, skipIfExists: true },
    model: { sha256, triangles: build.triangles! },
  };
}

/** Records the published model in hero.json, touching nothing else in the file. */
export function writeHeroModel(slug: string, model: HeroModel, worldDir: string = PATHS.world): void {
  const path = `${worldDir}/heroes/${slug}/hero.json`;
  if (!existsSync(path)) throw new Error(`no world/heroes/${slug}/hero.json`);
  const text = readFileSync(path, 'utf8');
  JSON.parse(text);
  const block = `{\n    "sha256": "${model.sha256}",\n    "triangles": ${model.triangles}\n  }`;
  const existing = /("model"\s*:\s*)\{[^{}]*\}/;
  const next = existing.test(text)
    ? text.replace(existing, (_m, key: string) => key + block)
    : text.replace(/\s*\}(\s*)$/, (_m, tail: string) => `,\n  "model": ${block}\n}${tail}`);
  JSON.parse(next);
  writeFileSync(path, next);
}

/** wrangler 4 defaults to local (miniflare) storage; --remote targets the real bucket. */
export function putCommand(it: UploadItem, wrangler: string[] = ['wrangler'], file: string = it.file): string[] {
  const cmd = [...wrangler, 'r2', 'object', 'put', `${BUCKET}/${it.key}`, '--remote', '--file', file, '--content-type', it.contentType, '--cache-control', it.cacheControl];
  if (it.contentEncoding) cmd.push('--content-encoding', it.contentEncoding);
  return cmd;
}

/** The bytes that are stored for an item: the file itself, or its gzip when the item carries `Content-Encoding: gzip`. */
export function payload(it: UploadItem): Uint8Array {
  const raw = readFileSync(it.file);
  return it.contentEncoding === 'gzip' ? gzipSync(raw, { level: 9 }) : raw;
}

function wranglerCmd(): string[] { return (process.env.WRANGLER ?? 'wrangler').split(' ').filter(Boolean); }

function exists(key: string): boolean {
  const p = Bun.spawnSync([...wranglerCmd(), 'r2', 'object', 'get', `${BUCKET}/${key}`, '--remote', '--pipe'], { stdout: 'ignore', stderr: 'ignore' });
  return p.exitCode === 0;
}

function upload(items: UploadItem[]): void {
  let put = 0, skipped = 0;
  for (const it of items) {
    if (it.skipIfExists && exists(it.key)) { skipped++; console.log(`skip ${it.key}`); continue; }
    let file = it.file, scratch: string | undefined;
    if (it.contentEncoding) { scratch = mkdtempSync(`${tmpdir()}/ktm-put-`); file = `${scratch}/object`; writeFileSync(file, payload(it)); }
    const p = Bun.spawnSync(putCommand(it, wranglerCmd(), file), { stdout: 'ignore', stderr: 'inherit' });
    if (scratch) rmSync(scratch, { recursive: true, force: true });
    if (p.exitCode !== 0) throw new Error(`upload failed: ${it.key}`);
    put++; console.log(`put ${it.key}`);
  }
  console.log(`upload: ${put} put, ${skipped} already present`);
}

export async function run(args: string[]): Promise<void> {
  const a = args[0];
  if (a === '--manifest') return upload(manifestUploads());
  if (a === '--range') {
    if (args.length !== 1) throw new Error('usage: bun run pipeline upload --range');
    return upload(rangeUploads());
  }
  if (a === '--places') return upload([placesUpload()]);
  if (a === '--overview') return upload(overviewUploads());
  if (a === '--lod1') {
    const ids = args.slice(1);
    if (!ids.length) throw new Error('usage: bun run pipeline upload --lod1 <tile> [<tile> ...]');
    return upload(ids.flatMap((id) => { const items = lod1Uploads(id); if (!items.length) throw new Error(`no LOD-1 variant for ${id}; run: bun run pipeline lod1 ${id}`); return items; }));
  }
  if (a === '--inputs') {
    const ids = args.slice(1);
    if (!ids.length) throw new Error('usage: bun run pipeline upload --inputs <tile> [<tile> ...]');
    return upload(ids.flatMap((id) => inputUploads(id)));
  }
  if (a === '--hero') {
    const slug = args[1];
    if (!slug || args.length !== 2) throw new Error('usage: bun run pipeline upload --hero <slug>');
    const { item, model } = heroUpload(slug);
    upload([item]);
    writeHeroModel(slug, model);
    console.log(`${slug}: model ${model.sha256}, ${model.triangles} triangles recorded in hero.json`);
    return;
  }
  if (!a || a.startsWith('--')) throw new Error('usage: bun run pipeline upload <tile> [<tile> ...] | --lod1 <tile> [<tile> ...] | --manifest | --range | --overview | --places | --inputs <tile> | --hero <slug>');
  return upload(args.flatMap((id) => tileUploads(id)));
}
