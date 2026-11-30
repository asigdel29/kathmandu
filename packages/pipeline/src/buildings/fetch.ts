import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { FETCH_BBOX } from './ingest.ts';

/**
 * Raw building footprint sets besides OpenStreetMap, cached under `data/raw/` (gitignored) with a sha256 manifest.
 *  - Overture Maps `building` theme, a pinned release, read with the `overturemaps` command line tool.
 *  - Google Open Buildings v3 polygons (CC BY 4.0): the gzip CSV of the S2 level-6 cell that covers the whole valley.
 *    Cell 39eb holds the level-6 cell id of every corner and of a 20 x 20 sample grid of FETCH_BBOX.
 */
export const OVERTURE_RELEASE = '2026-11-18.0';
export const OVERTURE_CLI = 'overturemaps==2.1.1';
export const OPEN_BUILDINGS_CELL = '39eb';
export const OPEN_BUILDINGS_URL = `https://storage.googleapis.com/open-buildings-data/v3/polygons_s2_level_6_gzip_no_header/${OPEN_BUILDINGS_CELL}_buildings.csv.gz`;

export const RAW_FILES = {
  overture: 'overture-buildings.geojsonl',
  openBuildings: `open-buildings-s2-${OPEN_BUILDINGS_CELL}.csv.gz`,
  manifest: 'buildings-manifest.json',
} as const;

export interface ManifestEntry { file: string; bytes: number; sha256: string; source: string; license: string; version: string }
export interface BuildingsManifest { bbox: typeof FETCH_BBOX; files: Record<'overture' | 'openBuildings', ManifestEntry> }

export async function sha256File(path: string): Promise<string> {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(path) as AsyncIterable<Uint8Array>) h.update(chunk);
  return h.digest('hex');
}

export const overtureArgs = (out: string): string[] => [
  'uv', 'run', '--with', OVERTURE_CLI, 'overturemaps', 'download',
  `--bbox=${FETCH_BBOX.west},${FETCH_BBOX.south},${FETCH_BBOX.east},${FETCH_BBOX.north}`,
  '-f', 'geojsonseq', '-t', 'building', '-r', OVERTURE_RELEASE, '-o', out,
];

async function downloadTo(url: string, dest: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} for ${url}`);
  const tmp = `${dest}.part`;
  await pipeline(Readable.fromWeb(res.body as never), createWriteStream(tmp));
  renameSync(tmp, dest);
}

const readManifest = (path: string): BuildingsManifest | undefined => (existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as BuildingsManifest) : undefined);

/** True when the file exists and matches the sha256 recorded in the manifest. */
async function cached(dir: string, entry: ManifestEntry | undefined): Promise<boolean> {
  if (!entry) return false;
  const p = `${dir}/${entry.file}`;
  return existsSync(p) && statSync(p).size === entry.bytes && (await sha256File(p)) === entry.sha256;
}

/** Downloads (or verifies) both sets into `rawDir`, writes the manifest and returns it. */
export async function fetchBuildingSources(rawDir: string, run: (cmd: string[]) => void, log: (line: string) => void = console.log): Promise<BuildingsManifest> {
  mkdirSync(rawDir, { recursive: true });
  const manifestPath = `${rawDir}/${RAW_FILES.manifest}`;
  const prev = readManifest(manifestPath);
  const overturePath = `${rawDir}/${RAW_FILES.overture}`, obPath = `${rawDir}/${RAW_FILES.openBuildings}`;

  if (await cached(rawDir, prev?.files.overture)) log(`overture: present (${RAW_FILES.overture})`);
  else {
    log(`overture: downloading release ${OVERTURE_RELEASE}`);
    const tmp = `${overturePath}.part`;
    rmSync(tmp, { force: true });
    run(overtureArgs(tmp));
    rmSync(`${tmp}.state`, { force: true });
    renameSync(tmp, overturePath);
  }
  if (await cached(rawDir, prev?.files.openBuildings)) log(`open buildings: present (${RAW_FILES.openBuildings})`);
  else {
    log(`open buildings: downloading ${OPEN_BUILDINGS_URL}`);
    await downloadTo(OPEN_BUILDINGS_URL, obPath);
  }

  const entry = async (file: string, source: string, license: string, version: string): Promise<ManifestEntry> =>
    ({ file, bytes: statSync(`${rawDir}/${file}`).size, sha256: await sha256File(`${rawDir}/${file}`), source, license, version });
  const manifest: BuildingsManifest = {
    bbox: FETCH_BBOX,
    files: {
      overture: await entry(RAW_FILES.overture, 'https://overturemaps.org/ (buildings theme)', 'ODbL-1.0 and CDLA-Permissive-2.0, per record', OVERTURE_RELEASE),
      openBuildings: await entry(RAW_FILES.openBuildings, OPEN_BUILDINGS_URL, 'CC-BY-4.0', 'v3'),
    },
  };
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  for (const [k, e] of Object.entries(manifest.files)) log(`${k}: ${e.bytes.toLocaleString('en-US')} B sha256 ${e.sha256}`);
  return manifest;
}
