import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { PATHS } from '../paths.ts';
import { tileArgument } from '../tilekit/args.ts';
import { requireBaseUrl } from './manifest.ts';
import { fetchBuildingSources } from '../buildings/fetch.ts';
import { sh } from '../sh.ts';

/** Whether the world host or the local cache supplied the two tile inputs. */
export interface FetchResult {
  /** A terrain tile may have no features on the host. */
  features: 'fetched' | 'present' | 'absent';
  /** Every tile needs a heightmap. */
  terrain: 'fetched' | 'present';
}

/** Waits before the second and the third request of a URL that answers HTTP 429 (too many requests), in milliseconds. */
export const RETRY_WAITS_MS: readonly number[] = [20_000, 40_000];

/** The parts of the runtime that `politeFetch` uses; a test replaces them. */
export interface FetchDeps {
  /** One request to the world host. */
  fetch(url: string): Promise<Response>;
  /** The delay before another attempt. */
  sleep(ms: number): Promise<void>;
}
const REAL: FetchDeps = { fetch: (url) => fetch(url), sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) };

/** GET a URL; on HTTP 429 wait 20 s, then 40 s, and ask again. The last answer is returned as it is. */
export async function politeFetch(url: string, deps: FetchDeps = REAL): Promise<Response> {
  let res = await deps.fetch(url);
  for (const wait of RETRY_WAITS_MS) {
    if (res.status !== 429) break;
    console.error(`HTTP 429 for ${url}; next request in ${wait / 1000} s`);
    await deps.sleep(wait);
    res = await deps.fetch(url);
  }
  return res;
}

/** Keep partial downloads out of the cache. A missing optional input returns false. */
async function download(url: string, dest: string): Promise<boolean> {
  const res = await politeFetch(url);
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const tmp = `${dest}.part`;
  writeFileSync(tmp, new Uint8Array(await res.arrayBuffer()));
  renameSync(tmp, dest);
  return true;
}

/** Downloads one tile's pipeline inputs from `${baseUrl}data/v1/`. Terrain-only tiles have no features file. */
export async function fetchInputs(id: string, baseUrl: string, dataDir: string = PATHS.data): Promise<FetchResult> {
  const features = await fetchFeatures(id, baseUrl, dataDir);
  const terrain = await fetchTerrain(id, baseUrl, dataDir);
  // Activity data is optional: a tile without routes or named places has no file there, and that is fine.
  for (const kind of ['transit', 'places']) {
    const dir = `${dataDir}/${kind}`;
    mkdirSync(dir, { recursive: true });
    if (!existsSync(`${dir}/${id}.json`)) await download(`${baseUrl}data/v1/${kind}/${id}.json`, `${dir}/${id}.json`);
  }
  return { features, terrain };
}

/** Downloads only the features file of a tile; `absent` for a tile with no features. */
export async function fetchFeatures(id: string, baseUrl: string, dataDir: string = PATHS.data): Promise<FetchResult['features']> {
  tileArgument(id);
  const dir = `${dataDir}/features`, path = `${dir}/${id}.geojsonl`;
  if (existsSync(path)) return 'present';
  mkdirSync(dir, { recursive: true });
  return (await download(`${baseUrl}data/v1/features/${id}.geojsonl`, path)) ? 'fetched' : 'absent';
}

/** Fetch only the heightmap so the check can place a facade without a full neighbour build. */
export async function fetchTerrain(id: string, baseUrl: string, dataDir: string = PATHS.data): Promise<FetchResult['terrain']> {
  tileArgument(id);
  const dir = `${dataDir}/terrain`;
  const path = `${dir}/${id}.f32`;
  if (existsSync(path)) return 'present';
  mkdirSync(dir, { recursive: true });
  const url = `${baseUrl}data/v1/terrain/${id}.f32`;
  if (!(await download(url, path))) throw new Error(`no heightmap published for ${id} at ${url}`);
  return 'fetched';
}

/** Downloads the tile's printed-words input (`data/v1/signage/<id>.json`) when the world has one; a tile without it builds without printed signage. */
export async function fetchSignage(id: string, baseUrl: string, dataDir: string = PATHS.data): Promise<'fetched' | 'present' | 'absent'> {
  tileArgument(id);
  const dir = `${dataDir}/signage`, path = `${dir}/${id}.json`;
  if (existsSync(path)) return 'present';
  mkdirSync(dir, { recursive: true });
  return (await download(`${baseUrl}data/v1/signage/${id}.json`, path)) ? 'fetched' : 'absent';
}

/** Retrieve the inputs for the requested tiles, with building source sets only on explicit request. */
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
