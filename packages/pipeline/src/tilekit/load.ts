// Reads from disk what the tile kit needs for one tile: the tile folder, the features of the tile and its neighbours, and the terrain.
import { existsSync, readFileSync } from 'node:fs';
import { HEIGHTMAP_N, TILE_SIZE_M, localToLonLat, neighbors, tileOrigin } from '@ktm/geo';
import { Overrides } from '@ktm/schema';
import { heroFootprints } from '../build/tile.ts';
import { PATHS } from '../paths.ts';
import { zoneAt } from '../style/style.ts';
import type { CheckInput } from './check.ts';
import { parseFeatures, type TileFeature } from './features.ts';

/** The folders the tile kit reads. Each defaults to the folder of the repository. */
export interface KitDirs {
  /** `world/`: curated tile folders live in `<world>/tiles/<id>/`. */
  world?: string;
  /** `data/features/`: one `<id>.geojsonl` for each tile. */
  features?: string;
  /** `data/terrain/`: one raw `<id>.f32` for each tile. */
  terrain?: string;
  /** `dist/tiles/`: built tiles, each with `height.f32`. */
  tiles?: string;
}

const text = (path: string): string | undefined => (existsSync(path) ? readFileSync(path, 'utf8') : undefined);

/** A 65 x 65 heightmap file, or undefined when the file is absent or has another size. */
export function readHeight(path: string): Float32Array | undefined {
  if (!existsSync(path)) return undefined;
  const bytes = readFileSync(path);
  if (bytes.byteLength !== HEIGHTMAP_N * HEIGHTMAP_N * 4) return undefined;
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

/** The features of a tile, or undefined when the file is absent. */
export function readFeatures(id: string, dirs: KitDirs = {}): TileFeature[] | undefined {
  const raw = text(`${dirs.features ?? PATHS.features}/${id}.geojsonl`);
  return raw === undefined ? undefined : parseFeatures(raw);
}

/** The building ids that a tile's overrides remove; empty when the file is absent or broken. */
function removedBuildings(id: string, world: string): string[] {
  const raw = text(`${world}/tiles/${id}/overrides.json`);
  if (raw === undefined) return [];
  try {
    const parsed = Overrides.safeParse(JSON.parse(raw));
    return parsed.success ? Object.entries(parsed.data.buildings).filter(([, o]) => o.remove).map(([k]) => k) : [];
  } catch {
    return [];
  }
}

/** The zone the build gives a tile with no zone override: by the zone circles, else by the mean terrain height. */
export function defaultZone(id: string, height: Float32Array | undefined): string {
  const origin = tileOrigin(id);
  const centre = localToLonLat(origin.x + TILE_SIZE_M / 2, origin.z + TILE_SIZE_M / 2);
  let sum = 0;
  if (height) for (const h of height) sum += h;
  return zoneAt(centre.lon, centre.lat, height ? sum / height.length : 0);
}

/** Load the input of the mechanical check for one tile. Missing files stay `undefined`; the check reports them. */
export function loadCheckInput(id: string, dirs: KitDirs = {}): CheckInput {
  const world = dirs.world ?? PATHS.world;
  const folder = `${world}/tiles/${id}`;
  const raw = readHeight(`${dirs.terrain ?? PATHS.terrain}/${id}.f32`);
  const built = readHeight(`${dirs.tiles ?? PATHS.tiles}/${id}/height.f32`);
  const around: CheckInput['neighbours'] = [];
  for (const n of neighbors(id)) {
    const features = readFeatures(n, dirs);
    if (features) around.push({ id: n, features, removed: removedBuildings(n, world) });
  }
  return {
    id,
    overridesText: text(`${folder}/overrides.json`),
    propsText: text(`${folder}/props.extra.json`),
    notesText: text(`${folder}/tile.md`),
    features: readFeatures(id, dirs),
    neighbours: around,
    heroes: heroFootprints(world, tileOrigin(id)),
    height: built ?? raw,
    heightIsBuilt: built !== undefined,
    // The build takes the zone from the raw terrain; the built heights differ only under roads.
    defaultZone: defaultZone(id, raw ?? built),
  };
}
