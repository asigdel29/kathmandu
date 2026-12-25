/**
 * The road mask of a manifest (`@ktm/geo` roadFlat.ts), made from the nav graphs that the manifest points at: a local
 * build when it is that build, else the file on the world host.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { packRoadFlat, roadSegments, type TileId } from '@ktm/geo';
import { Nav, TileMeta, type Manifest } from '@ktm/schema';
import { fetchRetry, type FetchLike } from '../validate/remote.ts';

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

/** The mask file of `manifest` and the name it is published under (the sha256 of its bytes). */
export async function roadMask(manifest: Manifest, tilesDir: string, fetchFn: FetchLike = (url, init) => fetch(url, init)): Promise<{ bytes: Uint8Array; sha256: string }> {
  const roads = await roadsOf(manifest, tilesDir, fetchFn);
  const bytes = packRoadFlat(Object.keys(manifest.tiles) as TileId[], (id) => roads.get(id));
  return { bytes, sha256: createHash('sha256').update(bytes).digest('hex') };
}

/** Make the mask, write it under `<distDir>/roadflat/` and name it in the manifest. */
export async function addRoadMask(manifest: Manifest, tilesDir: string, distDir: string, fetchFn?: FetchLike): Promise<void> {
  const { bytes, sha256 } = await roadMask(manifest, tilesDir, fetchFn);
  mkdirSync(`${distDir}/roadflat`, { recursive: true });
  writeFileSync(`${distDir}/roadflat/${sha256}.bin`, bytes);
  manifest.roadFlat = sha256;
}
