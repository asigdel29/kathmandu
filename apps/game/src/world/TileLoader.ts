import { once } from '../boot/once.ts';
import * as THREE from 'three';
import { tileGltfLoader } from './tileGltf.ts';
import { HEIGHTMAP_N, inGrid, parseTileId, TILE_SIZE_M, tileId, tileOrigin, type TileId, type UnderRoad, roadBlock } from '@ktm/geo';
import type { LabelsFile, Manifest, Nav, Places, PropsFile, ShopsFile, StopsFile, TileMeta, Transit } from '@ktm/schema';
import { nextFrame, paceByFrame } from '../frame.ts';
import { buildPage, type BuildingPaper, type BuiltTile, type PageStats, type PaperMaterials, type TilePage } from '../paper/index.ts';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import { waterTriangles } from '../sail/waterTris.ts';
import type { TileWater } from './heroWater.ts';
import { WallGrid } from '../physics/walls.ts';
import { trustedMeta, trustedNav, trustedProps } from './trusted.ts';
import { boundTile, tileSphere } from './tileBounds.ts';
import { readHeight, readOptional } from './tileRead.ts';
import { tileFile } from './tileFetch.ts';
import { propsPlanner } from './propsPlanner.ts';
import type { DressOut } from '../paper/buildings/index.ts';
import type { PropPlan } from '../paper/props/plan.ts';
import { deriveLod1Attributes } from './lod1.ts';

export type Lod = 0 | 1 | 2; // 0 = everything + physics, 1 = terrain+buildings+roads, 2 = terrain only
type TileSchemas = typeof import('./tileSchemas.ts');
const schemasOnce = once((): Promise<TileSchemas> => import('./tileSchemas.ts'));
export interface LoadedTile {
  /** Set when the tile was printed without its road rule, which was late: resolves true when the rule is here (the streamer then prints the tile again). */
  roadLate?: Promise<boolean>;
  id: TileId; lod: Lod;
  /** Drawn from the tile's LOD-1 variant while the full tile is on its way: standing blocks with printed roofs, no props, nav or physics (`lod` is 1). */
  preview?: boolean;
  group: THREE.Group; meta: TileMeta; height: Float32Array; props?: PropsFile; nav?: Nav; buildings?: THREE.Mesh[];
  /** The props dressed and given their variants, worked out in a worker as the tile loaded (absent where there is none: the renderer does it then). */
  propPlan?: PropPlan;
  /** Printed words (shop boards, bus stops, place tags and road names): optional files of a full-detail tile. */
  shops?: ShopsFile; stops?: StopsFile; labels?: LabelsFile;
  /** Optional activity data of a full-detail tile (docs/contracts.md section 14); absent on tiles published without it. */
  places?: Places; transit?: Transit;
  /** The dressed buildings of a full-detail tile (printed, rising). */
  built?: BuiltTile;
  /** The outlines of the tile's buildings as walls in a 2D grid: what the hero on foot is stopped by (full-detail tiles only). */
  walls?: WallGrid;
  /** The printed page (ground, roads, river, contour hills): its meshes are in `group`. */
  page: TilePage;
  /** The tile's water as 9 floats per triangle in world coordinates (the boats' lookup; empty where the tile has no water). */
  waterTris: Float32Array;
}

/** Shared by every tile: the printed building paper and the paper stock the page prints on. */
export interface SurfaceMaterials { buildings: BuildingPaper; paper: PaperTextures }

export function createSurfaceMaterials(mats: PaperMaterials, buildings: BuildingPaper): SurfaceMaterials {
  return { buildings, paper: mats.paper };
}

/** How the body of a binary file is read. */
const bytesOf = (r: Response): Promise<ArrayBuffer> => r.arrayBuffer();

/** Terrain tints (rgb per vertex, row-major N x N) from terrain.glb's COLOR_0; urban where the file has none. */
function tintsOf(terrain: THREE.Group | undefined): Float32Array {
  const out = new Float32Array(HEIGHTMAP_N * HEIGHTMAP_N * 3);
  let found = false;
  terrain?.traverse((m) => {
    if (!(m instanceof THREE.Mesh) || found) return;
    const col = m.geometry.getAttribute('color');
    if (!col || col.count !== HEIGHTMAP_N * HEIGHTMAP_N) return;
    for (let i = 0; i < col.count; i++) { out[i * 3] = col.getX(i); out[i * 3 + 1] = col.getY(i); out[i * 3 + 2] = col.getZ(i); }
    found = true;
  });
  if (!found) for (let i = 0; i < HEIGHTMAP_N * HEIGHTMAP_N; i++) { out[i * 3] = 0.52; out[i * 3 + 1] = 0.48; out[i * 3 + 2] = 0.42; }
  return out;
}

let gate: Promise<void> = Promise.resolve();
/**
 * `task`: behind the loading screen no frame is in the way, so a heavy stage starts on the next task, not on the next frame.
 * `roam`: the player looks round with the free camera and waits for ground, so the stages of several tiles overlap. In play and in
 * a capture run they do not: the outer rings would take the time that the hero, the traffic and the landmarks need.
 */
export const stagePace = { task: false, roam: false };
const nextTask = (): Promise<void> => new Promise<void>((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
/** How much of a frame the tiles' steps may use before the next one waits for another frame, ms. */
const STAGE_SLICE_MS = 6;
const stageTurn = paceByFrame(STAGE_SLICE_MS);
/**
 * The next turn to build on this thread, one caller after another: what the caller does up to its next `await` is over before
 * the next turn is given. A long step has a frame of its own and short ones share one. Nobody holds the turn while a worker
 * draws for it, so the workers of several tiles run side by side. A hidden tab (no frames) goes on after 100 ms.
 */
function turn(): Promise<void> {
  const mine = gate.then(stageTurn);
  gate = mine.then(nextTask);
  return mine;
}
/**
 * A heavy build stage, started on a turn of its own; `fn` awaits the pause it is given between its steps. For the free camera a pause
 * gives the turn away (`turn`). Else one stage is over before the next one starts, each on a new frame. The way is chosen here, once:
 * a stage that holds the turn must never ask for another when the camera changes halfway.
 */
export function stage<T>(fn: (pause: () => Promise<void>) => Promise<T>): Promise<T> {
  // behind the loading screen no frame is waiting: the stages of several tiles overlap (their workers draw side by side), each still starting on a task of its own
  if (stagePace.task) return nextTask().then(() => fn(() => (stagePace.task ? nextTask() : nextFrame())));
  if (stagePace.roam) return turn().then(() => fn(turn));
  const run = gate.then(nextFrame).then(() => fn(nextFrame));
  gate = run.then(() => undefined, () => undefined);
  return run;
}

/** Run `fn` and leave a user-timing measure of how long it took (the perf route sums them by name). */
export async function timed<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const t0 = performance.now();
  try { return await fn(); } finally { performance.measure(`ktm:tile:${name}`, { start: t0, end: performance.now() }); }
}

/** The streets of a nav graph as 4 floats each (ax, az, bx, bz, world metres): the lanes a wall must not stand in. */
function streetsOf(nav: Nav | undefined, o: { x: number; z: number }): number[] {
  const streets: number[] = [];
  if (!nav) return streets;
  const nodes = new Map(nav.nodes.map((n) => [n.id, n]));
  for (const e of nav.edges) { const a = nodes.get(e.from), c = nodes.get(e.to); if (a && c) streets.push(o.x + a.x, o.z + a.z, o.x + c.x, o.z + c.z); }
  return streets;
}

/** The world box of the aerodrome fence (air/aerodrome.json; a test holds the two together): the airfield's flat decree reaches the tiles it meets. */
export const AERODROME_BOX = [-2025.4, -1287.6, -117.9, 2680.3] as const;

/** The grid cells of the heroes with standing water: its decree reaches each and its eight neighbours. */
export function wetTiles(heroes: Manifest['heroes']): { i: number; j: number }[] {
  return Object.values(heroes).filter((h) => (h.paper as { site?: { water?: unknown } } | undefined)?.site?.water).map((h) => parseTileId(h.tile));
}

/** How long a tile that is ready to print waits for its road mask; after that it prints without, and again when the mask comes. */
const ROAD_WAIT_MS = 2_000;
/** The longest that one request for a block of the mask may take, ms. */
const BLOCK_LIMIT_MS = 8_000;

/** Whether ground flat by decree can lie on a tile: it meets the aerodrome box, or it is a water hero's tile or one next to it. */
export function decreeReaches(id: TileId, wet: readonly { i: number; j: number }[]): boolean {
  const o = tileOrigin(id), t = parseTileId(id), [x0, z0, x1, z1] = AERODROME_BOX;
  return (o.x <= x1 && o.x + TILE_SIZE_M >= x0 && o.z <= z1 && o.z + TILE_SIZE_M >= z0) || wet.some((w) => Math.abs(w.i - t.i) <= 1 && Math.abs(w.j - t.j) <= 1);
}

export class TileLoader {
  private gltf = tileGltfLoader();
  private heights = new Map<TileId, Promise<Float32Array | undefined>>();
  /** The heights that have arrived (a preview takes the neighbours' that are here and fetches none: its first frame carries only its own). */
  private heightsIn = new Map<TileId, Float32Array>();
  /** Page stats of the tiles built so far (the capture hook reads them). */
  readonly pageStats = new Map<TileId, PageStats>();
  /**
   * Ground flat by decree (world/groundDecree.ts: the airfield and the heroes' standing water): a chunk of its own,
   * asked for only by a tile that the aerodrome box or a water hero's tile reaches.
   */
  private decree = once((): Promise<TileWater> => this.importDecree().then((k) => k.groundDecree(this.manifest.heroes ?? {})));
  private wet: { i: number; j: number }[];
  /** The road rule of each block of tiles, once asked for (`roadRule`). */
  private roads = new Map<string, Promise<((id: TileId) => UnderRoad) | undefined>>();
  constructor(private base: string, private manifest: Manifest, private surfaces: SurfaceMaterials,
    private importDecree: () => Promise<typeof import('./groundDecree.ts')> = () => import('./groundDecree.ts')) {
    this.wet = wetTiles(manifest.heroes ?? {});
  }
  private ground(id: TileId): Promise<TileWater> | undefined {
    return decreeReaches(id, this.wet) ? this.decree() : undefined;
  }

  /** The priority the files are asked for with: 'high' while the loading screen waits for them, so they come before anything else the page fetches. */
  priority: RequestPriority = 'auto';
  private get init(): RequestInit { return this.priority === 'auto' ? {} : { priority: this.priority }; }

  private url(id: TileId, file: string): string { return `${this.base}tiles/${id}/${this.manifest.tiles[id]!.hash}/${file}`; }
  /** A file of the tile's LOD-1 variant, under the variant's own hash (docs/contracts.md section 10). */
  private lod1Url(id: TileId, file: string): string { return `${this.base}tiles/${id}/${this.manifest.tiles[id]!.lod1}/lod1/${file}`; }
  /** True when the tile has a published LOD-1 variant to draw before (or instead of) its full files. */
  hasVariant(id: TileId): boolean { return Boolean(this.manifest.tiles[id]?.lod1); }
  private async json<T>(id: TileId, file: string, read: (v: unknown) => T, wanted?: () => boolean): Promise<T> {
    const body = await tileFile(this.url(id, file), (r) => r.text(), { init: this.init, wanted });
    if (body === undefined) throw new Error(`${file}: 404`);
    return read(JSON.parse(body));
  }
  /** An optional artifact: undefined when the tile was published without it (404), it does not come or it does not parse; the game goes on. */
  private async optional<T>(id: TileId, file: string, schema: (s: TileSchemas) => { parse(v: unknown): T }, wanted?: () => boolean): Promise<T | undefined> {
    try {
      const body = await tileFile(this.url(id, file), (r) => r.text(), { init: this.init, wanted });
      if (body === undefined) return undefined;
      const s = schema(await schemasOnce()); // the schemas' code loads with the first full tile that has such a file
      return readOptional(`${id} ${file}`, body, (v) => s.parse(v));
    } catch (e) { console.warn(`tile ${id} ${file}:`, e); return undefined; }
  }
  private async glb(id: TileId, file: string, variant = false, wanted?: () => boolean): Promise<THREE.Group | undefined> {
    const buf = await tileFile(variant ? this.lod1Url(id, file) : this.url(id, file), bytesOf, { init: this.init, wanted });
    if (!buf) return undefined;
    return (await timed(`parse ${file}`, () => this.gltf.parseAsync(buf, ''))).scene;
  }
  /**
   * A tile's terrain heights, fetched once and kept: neighbours need them to draw the hill outlines across the border. A file of
   * the wrong length or with a value that is not a number gives none, with a warning. One that did not come is asked for again
   * by the next tile that needs it. Several tiles share the answer, so the end of one of them does not stop the fetch.
   */
  private heightOf(id: TileId): Promise<Float32Array | undefined> {
    let p = this.heights.get(id);
    if (!p) {
      p = this.manifest.tiles[id] ? tileFile(this.url(id, 'height.f32'), bytesOf, { init: this.init }).then(async (buf) => {
        if (!buf) return undefined;
        let h: Float32Array;
        try { h = readHeight(buf); } catch (e) { console.warn(`tile ${id}:`, e); return undefined; }
        const w = await this.ground(id);
        if (w) h = w.cut(id, h);
        this.heightsIn.set(id, h); return h;
      }).catch((e: unknown) => { console.warn(`tile ${id}:`, e); this.heights.delete(id); return undefined; }) : Promise.resolve(undefined);
      this.heights.set(id, p);
    }
    return p;
  }

  /**
   * The road rule of a tile's block (roadFlat.ts), its mask file and its code asked for together by the block's first
   * full tile. Undefined when the map has no mask. Resolves undefined when the file cannot be read; that answer is kept.
   */
  private roadRule(id: TileId): Promise<((id: TileId) => UnderRoad) | undefined> | undefined {
    const mask = this.manifest.roadFlat;
    if (!mask) return undefined;
    const block = roadBlock(id);
    let p = this.roads.get(block);
    if (!p) {
      const file = mask.blocks.split(' ').includes(block)
        ? tileFile(`${this.base}roadflat/${mask.hash}/${block}.bin`, bytesOf, { init: this.init, limitMs: BLOCK_LIMIT_MS }).then((b) => { if (!b) throw new Error(`${block}: HTTP 404`); return b; })
        : Promise.resolve(null);
      p = Promise.all([import('./roadFlat.ts'), file])
        .then(([k, bytes]) => k.blockGround(bytes, this.manifest.heroes ?? {}))
        .catch((e: unknown) => { console.warn('road mask:', e); return undefined; });
      this.roads.set(block, p);
    }
    return p;
  }

  /**
   * Load a tile at a level of detail. `preview` draws the full-detail ring's tile from its LOD-1 variant instead (a first
   * frame that has not waited for the full files); the far ring (lod 1) uses the variant too whenever the tile has one.
   * When `wanted` turns false, no more files are asked for and the load rejects.
   */
  async load(id: TileId, lod: Lod, preview = false, wanted?: () => boolean): Promise<LoadedTile | undefined> {
    if (!this.manifest.tiles[id]) return undefined;
    const variant = (preview || lod === 1) && this.hasVariant(id);
    preview = preview && variant;
    const full = lod === 0 && !preview;
    const o = tileOrigin(id);
    const group = new THREE.Group(); group.name = id; group.position.set(o.x, 0, o.z);
    const here = parseTileId(id);
    const around: [number, number][] = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if ((dr || dc) && inGrid(here.i + dc, here.j + dr)) around.push([dc, dr]);
    // The building and road models are asked for with the first files, not after them: a first frame has no round trip to spare.
    const models = lod <= 1 ? Promise.all([this.glb(id, 'buildings.glb', variant, wanted), this.glb(id, 'roads.glb', false, wanted)]) : undefined;
    models?.catch(() => undefined); // its failure surfaces where it is awaited below
    // The metadata lists the tile's files: an optional one that is not listed is not asked for (a tile with no list is asked for all).
    const metaP = this.json(id, 'meta.json', trustedMeta, wanted);
    const listed = (file: string, m: TileMeta) => !m.bytes || file in m.bytes;
    // Asked for with the tile's files. A preview asks for no mask and no code for it: the first frame carries neither.
    const roadsP = preview ? undefined : this.roadRule(id);
    const [meta, height, terrain, water, ...rest] = await Promise.all([
      metaP, this.heightOf(id), this.glb(id, 'terrain.glb', false, wanted),
      metaP.then((m) => (listed('water.glb', m) ? this.glb(id, 'water.glb', false, wanted) : undefined)),
      ...around.map(([dc, dr]) => { const n = tileId(here.i + dc, here.j + dr); return preview ? Promise.resolve(this.heightsIn.get(n)) : this.heightOf(n); }),
    ]);
    if (!height) throw new Error('height.f32: missing');
    const rule = roadsP && await Promise.race([roadsP, new Promise<'late'>((r) => { setTimeout(r, ROAD_WAIT_MS, 'late'); })]);
    const underRoad = rule === 'late' ? undefined : rule?.(id);
    const near = new Map<string, Float32Array | undefined>(around.map(([dc, dr], k) => [`${dc},${dr}`, rest[k]]));
    const hw = await this.ground(id), wt = waterTriangles(water, o.x, o.z);
    hw?.dry(id, water);
    const tile: LoadedTile = { id, lod: preview ? 1 : lod, ...(preview ? { preview } : {}), group, meta, height, page: undefined as unknown as TilePage, waterTris: hw ? hw.boats(wt) : wt };
    if (rule === 'late') tile.roadLate = roadsP!.then((r) => r !== undefined);
    // every mesh of the tile is culled by this sphere: none scans its vertices for its own when it is first in view
    const sphere = tileSphere(height);
    let roads: THREE.Group | undefined, buildings: THREE.Group | undefined;
    // A full-detail tile's data files arrive alongside its models: the walls the dressing works out stand clear of its nav graph's streets.
    const files = full ? Promise.all([this.json(id, 'props.json', trustedProps, wanted), this.json(id, 'nav.json', trustedNav, wanted)]) : undefined;
    files?.catch(() => undefined);
    const dressed: DressOut = {};
    // the view may have moved on while the files came: what nobody wants is not built
    const stillWanted = (): void => { if (wanted && !wanted()) throw new Error(`${id}: no longer wanted`); };
    stillWanted();
    if (lod <= 1) {
      [buildings, roads] = await models!;
      // A variant the manifest lists but the bucket does not have (an upload still in flight): the far ring takes the full file, a preview waits for its tile.
      const fromVariant = variant && buildings !== undefined;
      if (variant && !buildings && !preview) buildings = await this.glb(id, 'buildings.glb', false, wanted);
      tile.buildings = [];
      buildings?.updateMatrixWorld(true);
      if (buildings) boundTile(buildings, sphere);
      buildings?.traverse((m) => {
        if (!(m instanceof THREE.Mesh)) return;
        m.userData.layer = (m.material as THREE.Material).name; // the page reads the roofs for the footprints
        tile.buildings!.push(m);
      });
      if (fromVariant) deriveLod1Attributes(tile.buildings);
      if (files) [tile.props, tile.nav] = await files;
      // Full-detail tiles get printed, rising buildings; a preview plain walls under printed roofs; the far ring plain card (no print, no rise).
      // The arithmetic is done in a worker; each step that touches the scene starts on a frame of its own.
      tile.built = await this.surfaces.buildings.dress(tile.buildings, o.x, o.z, full ? 0 : preview ? 'preview' : 1, {
        walls: full && tile.buildings.length ? { streets: streetsOf(tile.nav, o) } : undefined, out: dressed,
        light: (fn) => stage(() => timed('dress', async () => fn())),
      });
    }
    if (full) {
      tile.propPlan = await propsPlanner.plan(tile.props!.props);
      const extra = <T>(file: string, schema: (s: TileSchemas) => { parse(v: unknown): T }) => (listed(file, meta) ? this.optional(id, file, schema, wanted) : undefined);
      [tile.places, tile.transit, tile.shops, tile.stops, tile.labels] = await Promise.all([
        extra('places.json', (s) => s.Places), extra('transit.json', (s) => s.Transit),
        extra('shops.json', (s) => s.ShopsFile), extra('stops.json', (s) => s.StopsFile), extra('labels.json', (s) => s.LabelsFile),
      ]);
    }
    stillWanted();
    // The page prints the ground, roads, river and markings from the model files' geometry; those files are not drawn as meshes.
    tile.page = await stage((pause) => timed('page', async () => buildPage({
      id, lod: preview ? 1 : lod, zone: meta.zone, height, neighbour: (dc, dr) => near.get(`${dc},${dr}`), tints: tintsOf(terrain),
      roads, water, buildings, nav: tile.nav, paper: this.surfaces.paper,
      // no card under a car road (roadFlat.ts), on standing water or on the airfield
      flat: underRoad || hw ? (x, z) => (underRoad?.(x, z) ? 'road' : hw?.flat(o.x + x, o.z + z) ?? false) : undefined, pause,
    })));
    this.pageStats.set(id, tile.page.stats);
    boundTile(tile.page.group, sphere);
    group.add(tile.page.group);
    if (buildings) group.add(buildings);
    // The walk's walls come from the same meshes the rigid-body world once took, read once here instead of building colliders.
    if (dressed.outline) {
      const outline = new WallGrid(dressed.outline.segs, undefined, dressed.outline.parts);
      tile.walls = dressed.kept ? new WallGrid(dressed.kept.segs, outline, dressed.kept.parts) : outline;
    }
    return tile;
  }
}
