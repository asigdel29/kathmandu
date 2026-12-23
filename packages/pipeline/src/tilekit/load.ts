// Reads from disk what the tile kit needs for one tile: the tile folder, the features of the tile and its neighbours, and the terrain.
import { existsSync, readFileSync } from 'node:fs';
import { HEIGHTMAP_N, TILE_SIZE_M, localToLonLat, neighbors, tileOrigin } from '@ktm/geo';
import { Overrides, TileMeta } from '@ktm/schema';
import { flattenUnderRoads, meshHeightAt } from '../build/flatten.ts';
import { ROAD_LIFT, sampleRoad } from '../build/roads.ts';
import { heroFootprints, tileInputsHash } from '../build/tile.ts';
import { PATHS } from '../paths.ts';
import { zoneAt } from '../style/style.ts';
import type { CheckInput } from './check.ts';
import { parseFeatures, roadLinesOf, type TileFeature } from './features.ts';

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

/** Only a content tile built from the current inputs can have starter files or a pull request body. */
export function currentBuild({ id, heightIsBuilt }: CheckInput): TileMeta {
  const raw = text(`${PATHS.tiles}/${id}/meta.json`);
  const meta = raw && TileMeta.parse(JSON.parse(raw));
  if (!heightIsBuilt || !meta || meta.id !== id || meta.inputsHash !== tileInputsHash(id)) {
    throw new Error(`missing or stale build for ${id}; run: bun run pipeline build ${id}`);
  }
  if (meta.kind !== 'content') throw new Error(`${id} is a terrain tile; only content tiles need curation`);
  return meta;
}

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

/** Geometry overrides for a tile. Invalid edits are reported by the check of their own tile. */
function geometryOverrides(raw: string | undefined): Overrides {
  try {
    return Overrides.parse(JSON.parse(raw ?? '{}'));
  } catch {
    return Overrides.parse({});
  }
}

/** Reproduce the build's surface with the current road widths and removals, without writing a mesh. */
function surface(raw: Float32Array | undefined, features: TileFeature[], roads: Overrides['roads']): Float32Array | undefined {
  if (!raw) return;
  const samples = roadLinesOf(features, roads).filter((r) => r.vehicle).map((r) => ({
    ...sampleRoad(r.line, (x, z) => meshHeightAt(raw, x, z)),
    width: r.widthM,
  }));
  return flattenUnderRoads(raw, samples, ROAD_LIFT);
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
  const rawHeight = (tile: string) => readHeight(`${dirs.terrain ?? PATHS.terrain}/${tile}.f32`);
  const builtHeight = (tile: string) => readHeight(`${dirs.tiles ?? PATHS.tiles}/${tile}/height.f32`);
  const raw = rawHeight(id);
  const built = builtHeight(id);
  const overridesText = text(`${folder}/overrides.json`);
  const features = readFeatures(id, dirs);
  const current = surface(raw, features ?? [], geometryOverrides(overridesText).roads);
  const heightIsBuilt = !!built && (!current || built.every((h, i) => h === current[i]));
  const around: CheckInput['neighbours'] = [];
  const missingNeighbours: string[] = [];
  for (const n of neighbors(id)) {
    const nearby = readFeatures(n, dirs);
    if (!nearby) {
      missingNeighbours.push(n);
      continue;
    }
    const { buildings, roads } = geometryOverrides(text(`${world}/tiles/${n}/overrides.json`));
    around.push({
      id: n,
      features: nearby,
      removed: Object.keys(buildings).filter((key) => buildings[key]!.remove),
      roads,
      heroes: heroFootprints(world, tileOrigin(n)),
      height: surface(rawHeight(n), nearby, roads) ?? builtHeight(n),
    });
  }
  return {
    id,
    overridesText,
    propsText: text(`${folder}/props.extra.json`),
    notesText: text(`${folder}/tile.md`),
    features,
    neighbours: around,
    missingNeighbours,
    heroes: heroFootprints(world, tileOrigin(id)),
    height: heightIsBuilt ? built : current,
    heightIsBuilt,
    // The build takes the zone from the raw terrain; the built heights differ only under roads.
    defaultZone: defaultZone(id, raw ?? built),
  };
}
