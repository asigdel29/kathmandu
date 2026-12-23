/**
 * `bun run pipeline new-tile <id>`: the start of a tile curation. Fetches the inputs of the tile and its 8 neighbours,
 * builds them, writes `dist/tiles/<id>/facts.json`, prints the facts (`tilekit/facts.ts`) and writes starter files in
 * `world/tiles/<id>/`. It writes no fact into tile.md and asks no service other than the world host.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { neighbors } from '@ktm/geo';
import { Overrides } from '@ktm/schema';
import { buildTile } from '../build/tile.ts';
import { PATHS } from '../paths.ts';
import { tileArgument } from '../tilekit/args.ts';
import { formatFacts, tileFacts, type PlaceLabel, type TileFacts } from '../tilekit/facts.ts';
import { currentBuild, loadCheckInput } from '../tilekit/load.ts';
import { fetchInputs, fetchSignage, politeFetch } from './fetch-inputs.ts';
import { requireBaseUrl } from './manifest.ts';

const USAGE = 'usage: bun run pipeline new-tile <tile> [--no-fetch] [--no-build] [--no-files]\n'
  + '  --no-fetch  use the inputs on disk; ask the world host for nothing\n'
  + '  --no-build  use the builds in dist/tiles\n'
  + '  --no-files  do not write starter files in world/tiles/<tile>/';

/** The arguments of one run. */
export interface NewTileArgs {
  /** The only tile that can receive starter files. */
  id: string;
  /** Download inputs and place labels from the world host. */
  fetch: boolean;
  /** Build the tile and its neighbours. */
  build: boolean;
  /** Write the starter files of the tile folder. */
  files: boolean;
}

/** Read the command line; throws the usage unless it names one tile. */
export function parseArgs(args: readonly string[]): NewTileArgs {
  const out: NewTileArgs = { id: '', fetch: true, build: true, files: true };
  for (const a of args) {
    if (a === '--no-fetch') out.fetch = false;
    else if (a === '--no-build') out.build = false;
    else if (a === '--no-files') out.files = false;
    else if (a.startsWith('--') || out.id) throw new Error(USAGE);
    else out.id = tileArgument(a);
  }
  if (!out.id) throw new Error(USAGE);
  return out;
}

/** The part of the world manifest that `new-tile` reads. */
interface ManifestTiles { tiles: Record<string, { hash: string } | undefined> }

/** The URL of the place labels of a published tile; undefined for a tile that is not in the manifest. */
export function labelUrl(baseUrl: string, manifest: ManifestTiles, id: string): string | undefined {
  const hash = manifest.tiles[id]?.hash;
  return hash ? `${baseUrl}tiles/${id}/${hash}/labels.json` : undefined;
}

/** The place labels of the given tiles: from the published build of each, else from a local build with printed words. */
async function placeLabels(ids: readonly string[], baseUrl: string | undefined): Promise<{ tile: string; places: PlaceLabel[] }[]> {
  let manifest: ManifestTiles | undefined;
  if (baseUrl) {
    const res = await politeFetch(`${baseUrl}manifest.json`);
    if (res.ok) manifest = (await res.json()) as ManifestTiles;
    else console.error(`new-tile: no manifest at ${baseUrl} (HTTP ${res.status}); place labels come from local builds only`);
  }
  const out: { tile: string; places: PlaceLabel[] }[] = [];
  for (const tile of ids) {
    const url = baseUrl && manifest ? labelUrl(baseUrl, manifest, tile) : undefined;
    const res = url ? await politeFetch(url) : undefined;
    const local = `${PATHS.tiles}/${tile}/labels.json`;
    // A tile with no place label has no labels.json: the host answers 404 and that is not an error.
    const text = res?.ok ? await res.text() : existsSync(local) ? readFileSync(local, 'utf8') : undefined;
    if (text) out.push({ tile, places: (JSON.parse(text) as { places?: PlaceLabel[] }).places ?? [] });
  }
  return out;
}

/** The neighbourhood name that the partition summary gives a tile; the summary is downloaded once into `data/`. */
async function partitionName(id: string, baseUrl: string | undefined): Promise<string | undefined> {
  const path = `${PATHS.data}/partition-summary.json`;
  if (!existsSync(path) && baseUrl) {
    const res = await politeFetch(`${baseUrl}data/v1/partition-summary.json`);
    if (res.ok) { mkdirSync(PATHS.data, { recursive: true }); writeFileSync(path, await res.text()); }
  }
  if (!existsSync(path)) return undefined;
  const summary = JSON.parse(readFileSync(path, 'utf8')) as { tiles?: Record<string, { neighborhood?: string } | undefined> };
  return summary.tiles?.[id]?.neighborhood || undefined;
}

/** The three starter files of a tile folder: empty overrides, the suggested spawns, and notes with headings only. */
export function starterFiles(facts: TileFacts): Record<'overrides.json' | 'props.extra.json' | 'tile.md', string> {
  const props = [...facts.spawns.taxi, ...facts.spawns.ped];
  return {
    'overrides.json': '{\n  "buildings": {}\n}\n',
    'props.extra.json': `{ "props": [\n${props.map((p) => `  ${JSON.stringify(p)}`).join(',\n')}\n] }\n`,
    'tile.md': `# ${facts.id} - \n\n## POIs\n\n## Mission hooks\n`,
  };
}

/** Write each starter file that the folder does not have; returns the names written. */
export function writeStarterFiles(dir: string, facts: TileFacts): string[] {
  mkdirSync(dir, { recursive: true });
  const written: string[] = [];
  for (const [name, text] of Object.entries(starterFiles(facts))) {
    if (existsSync(`${dir}/${name}`)) continue;
    writeFileSync(`${dir}/${name}`, text);
    written.push(name);
  }
  return written;
}

/** Prepare the review block, then write facts and optional starters only for a built content tile. */
export async function run(args: string[]): Promise<void> {
  const a = parseArgs(args);
  const block = [a.id, ...neighbors(a.id)];
  const baseUrl = a.fetch ? requireBaseUrl(process.env.WORLD_BASE_URL) : undefined;
  if (baseUrl) {
    for (const id of block) {
      const r = await fetchInputs(id, baseUrl);
      const s = await fetchSignage(id, baseUrl);
      console.log(`${id}: features ${r.features}, terrain ${r.terrain}, signage ${s}`);
    }
  }
  if (a.build) {
    mkdirSync(PATHS.tiles, { recursive: true });
    // Neighbours first, so that the seams of the tile are checked against current builds by `validate`.
    for (const id of [...block.slice(1), a.id]) {
      const built = await buildTile(id, { quiet: true });
      console.log(`built ${id}: ${built.meta.kind}, ${built.meta.counts.buildings} buildings, ${built.meta.counts.roadSegments} roads`);
    }
  }
  const input = loadCheckInput(a.id);
  const meta = currentBuild(input);
  const { features, neighbours, height, overridesText, heroes } = input;
  if (!features || !height?.every(Number.isFinite)) throw new Error(`missing features or built terrain for ${a.id}; run: bun run pipeline build ${a.id}`);
  const facts = tileFacts({
    id: a.id,
    features,
    neighbours,
    heroes,
    overrides: Overrides.parse(JSON.parse(overridesText ?? '{}')),
    height,
    zone: meta.zone,
    places: await placeLabels(block, baseUrl),
    partitionName: await partitionName(a.id, baseUrl),
  });
  writeFileSync(`${PATHS.tiles}/${a.id}/facts.json`, `${JSON.stringify(facts, null, 2)}\n`);
  for (const line of formatFacts(facts)) console.log(line);
  console.log(`facts: dist/tiles/${a.id}/facts.json`);
  if (a.files) {
    const dir = `world/tiles/${a.id}`;
    const written = writeStarterFiles(`${PATHS.root}/${dir}`, facts);
    console.log(written.length ? `starter files in ${dir}: ${written.join(', ')}` : `no starter file written: ${dir} has all three`);
  }
}
