import { existsSync, readFileSync } from 'node:fs';
import { parseTileId } from '@ktm/geo';
import { TileMeta } from '@ktm/schema';
import { buildTile, buildTileLod1, tileInputsHash, type BuildOptions } from '../build/tile.ts';
import { readLod1 } from '../build/lod1.ts';
import { PATHS } from '../paths.ts';

export type Lod1Outcome = 'current' | 'variant only' | 'full build';

/**
 * Make sure a tile has its LOD-1 variant. A tile whose full build is current (its files were made from today's inputs)
 * keeps every full file untouched and gets only `lod1/`; a tile with no build or a stale one is built in full, which
 * writes the variant with it.
 */
export async function ensureLod1(id: string, opts: BuildOptions = {}): Promise<Lod1Outcome> {
  const dir = opts.outDir ?? `${PATHS.tiles}/${id}`;
  const inputs = tileInputsHash(id, opts);
  const metaPath = `${dir}/meta.json`;
  const fullCurrent = existsSync(metaPath) && TileMeta.parse(JSON.parse(readFileSync(metaPath, 'utf8'))).inputsHash === inputs;
  if (!fullCurrent) { await buildTile(id, { ...opts, quiet: true }); return 'full build'; }
  if (readLod1(dir, inputs)) return 'current';
  await buildTileLod1(id, opts);
  return 'variant only';
}

export async function run(args: string[]): Promise<void> {
  if (!args.length) throw new Error('usage: bun run pipeline lod1 <tile> [<tile> ...]');
  for (const id of args) {
    parseTileId(id);
    const dir = `${PATHS.tiles}/${id}`;
    const outcome = await ensureLod1(id);
    const meta = readLod1(dir, tileInputsHash(id));
    console.log(`${id}: ${outcome}${meta ? `, ${meta.bytes} B, ${meta.triangles} tris, ${meta.buildings} blocks (${meta.dropped} too small), key ${meta.hash.slice(0, 12)}` : ''}`);
  }
}
