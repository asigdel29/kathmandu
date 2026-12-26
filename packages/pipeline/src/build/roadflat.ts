/**
 * The road mask of a manifest (`@ktm/geo` roadFlat.ts), made from the nav graphs that the manifest points at: a local
 * build when it is that build, else the file on the world host.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { type TileId } from '@ktm/geo';
import { packRoadBlocks, roadSegments } from '@ktm/geo/road-mask';
import { Nav, TileMeta, type Manifest } from '@ktm/schema';
import { fetchRetry, maskName, type FetchLike } from '../validate/remote.ts';

/** Nav files asked of the host at one time: the host refuses a fast loop of requests. */
const AT_ONCE = 8;

/** The nav graph of each tile of the manifest, from `tilesDir` or the host. Throws when one cannot be read: a mask without it would be wrong. */
async function roadsOf(manifest: Manifest, tilesDir: string, fetchFn: FetchLike): Promise<Map<TileId, Float32Array>> {
  const out = new Map<TileId, Float32Array>();
  const read = async (id: TileId): Promise<unknown> => {
    const dir = `${tilesDir}/${id}`, hash = manifest.tiles[id]!.hash;
    if (existsSync(`${dir}/meta.json`) && TileMeta.parse(JSON.parse(readFileSync(`${dir}/meta.json`, 'utf8'))).inputsHash === hash) return JSON.parse(readFileSync(`${dir}/nav.json`, 'utf8'));
    const res = await fetchRetry(fetchFn, `${manifest.baseUrl}tiles/${id}/${hash}/nav.json`);
    if (!res.ok) throw new Error(`road mask: ${id}/nav.json: HTTP ${res.status}`);
    return res.json();
  };
  const ids = Object.keys(manifest.tiles) as TileId[];
  let next = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (next < ids.length) { const id = ids[next++]!; out.set(id, roadSegments(Nav.parse(await read(id)))); }
  }));
  return out;
}

/** The mask's files of `manifest` by block name, and the name they are published under. */
export async function roadMask(manifest: Manifest, tilesDir: string, fetchFn: FetchLike = (url, init) => fetch(url, init)): Promise<{ files: Map<string, Uint8Array>; hash: string }> {
  const roads = await roadsOf(manifest, tilesDir, fetchFn);
  const files = packRoadBlocks(Object.keys(manifest.tiles) as TileId[], (id) => roads.get(id));
  return { files, hash: maskName(files) };
}

/** Make the mask, write it under `<distDir>/roadflat/<hash>/` and name it in the manifest. */
export async function addRoadMask(manifest: Manifest, tilesDir: string, distDir: string, fetchFn?: FetchLike): Promise<void> {
  const { files, hash } = await roadMask(manifest, tilesDir, fetchFn);
  mkdirSync(`${distDir}/roadflat/${hash}`, { recursive: true });
  for (const [name, bytes] of files) writeFileSync(`${distDir}/roadflat/${hash}/${name}.bin`, bytes);
  manifest.roadFlat = { hash, blocks: [...files.keys()].join(' ') };
}
