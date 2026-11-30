import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { parseTileId } from '@ktm/geo';
import { PATHS } from '../paths.ts';
import { requireBaseUrl } from './manifest.ts';
import { fetchBuildingSources } from '../buildings/fetch.ts';
import { sh } from '../sh.ts';

export interface FetchResult { features: 'fetched' | 'present' | 'absent'; terrain: 'fetched' | 'present' }

async function download(url: string, dest: string): Promise<boolean> {
  const res = await fetch(url);
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const tmp = `${dest}.part`;
  writeFileSync(tmp, new Uint8Array(await res.arrayBuffer()));
  renameSync(tmp, dest);
  return true;
}

/** Downloads one tile's pipeline inputs from `${baseUrl}data/v1/`. Terrain-only tiles have no features file. */
export async function fetchInputs(id: string, baseUrl: string, dataDir: string = PATHS.data): Promise<FetchResult> {
  parseTileId(id);
  const fDir = `${dataDir}/features`, tDir = `${dataDir}/terrain`;
  mkdirSync(fDir, { recursive: true }); mkdirSync(tDir, { recursive: true });
  const fPath = `${fDir}/${id}.geojsonl`, tPath = `${tDir}/${id}.f32`;
  const features = existsSync(fPath) ? 'present' : (await download(`${baseUrl}data/v1/features/${id}.geojsonl`, fPath)) ? 'fetched' : 'absent';
  let terrain: FetchResult['terrain'] = 'present';
  if (!existsSync(tPath)) {
    if (!(await download(`${baseUrl}data/v1/terrain/${id}.f32`, tPath))) throw new Error(`no heightmap published for ${id} at ${baseUrl}data/v1/terrain/${id}.f32`);
    terrain = 'fetched';
  }
  // Activity data is optional: a tile without routes or named places has no file there, and that is fine.
  for (const kind of ['transit', 'places']) {
    const dir = `${dataDir}/${kind}`;
    mkdirSync(dir, { recursive: true });
    if (!existsSync(`${dir}/${id}.json`)) await download(`${baseUrl}data/v1/${kind}/${id}.json`, `${dir}/${id}.json`);
  }
  return { features, terrain };
}

/** Downloads the tile's printed-words input (`data/v1/signage/<id>.json`) when the world has one; a tile without it builds without printed signage. */
export async function fetchSignage(id: string, baseUrl: string, dataDir: string = PATHS.data): Promise<'fetched' | 'present' | 'absent'> {
  parseTileId(id);
  const dir = `${dataDir}/signage`, path = `${dir}/${id}.json`;
  if (existsSync(path)) return 'present';
  mkdirSync(dir, { recursive: true });
  return (await download(`${baseUrl}data/v1/signage/${id}.json`, path)) ? 'fetched' : 'absent';
}

export async function run(args: string[]): Promise<void> {
  const buildings = args.includes('--buildings');
  const ids = args.filter((a) => a !== '--buildings');
  if (!ids.length && !buildings) throw new Error('usage: bun run pipeline fetch-inputs [--buildings] [<tile> ...]\n  --buildings  download the Overture and Open Buildings footprint sets into data/raw (needed by `ingest`)');
  if (buildings) await fetchBuildingSources(`${PATHS.data}/raw`, (cmd) => sh(cmd));
  if (!ids.length) return;
  const baseUrl = requireBaseUrl(process.env.WORLD_BASE_URL);
  for (const id of ids) {
    const r = await fetchInputs(id, baseUrl);
    const s = await fetchSignage(id, baseUrl);
    console.log(`${id}: features ${r.features}, terrain ${r.terrain}, signage ${s}`);
  }
}
