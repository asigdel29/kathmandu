import { existsSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { readGlb } from '../gltf/io.ts';
import { BASE_ELEVATION_M, HEIGHTMAP_N, TILE_SIZE_M, inGrid, parseTileId, tileBounds, tileId, tileOrigin } from '@ktm/geo';
import { Nav, Places, PropsFile, LabelsFile, ShopsFile, StopsFile, TileMeta, Transit, type ShopBoard } from '@ktm/schema';
import { MAX_PROPS_PER_TILE } from '../build/props.ts';
import { lod1Dir, readLod1 } from '../build/lod1.ts';
import { FRONTAGE_M } from '../signage/boards.ts';

/** A tile draws at most this many printed shop boards (a text atlas holds them). */
export const MAX_BOARDS_PER_TILE = 1_200;

/** Pairs of boards facing the same way closer than the frontage rule allows ("id|id"). */
export function closeBoards(boards: readonly ShopBoard[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < boards.length; i++) for (let j = i + 1; j < boards.length; j++) {
    const a = boards[i]!, b = boards[j]!;
    if (Math.hypot(a.x - b.x, a.z - b.z) >= FRONTAGE_M - 0.02) continue;
    if (Math.sin(a.rotY) * Math.sin(b.rotY) + Math.cos(a.rotY) * Math.cos(b.rotY) > 0.5) out.push(`${a.id}|${b.id}`);
  }
  return out;
}

export interface ValidateResult { ok: boolean; errors: string[]; warnings: string[] }
export interface ValidateOptions { neighborNav?: (id: string) => Nav | undefined }

const REQUIRED = ['meta.json', 'terrain.glb', 'buildings.glb', 'roads.glb', 'props.json', 'nav.json', 'height.f32'] as const;
const TRI_BUDGET = { terrain: 8_192, buildings: 600_000, roads: 120_000 } as const;
const BYTE_BUDGET: Record<string, number> = { 'buildings.glb': 12 * 1024 * 1024, 'roads.glb': 2 * 1024 * 1024 };
/** docs/contracts.md section 8: footprints per tile, and the buildings download (gzip) per tile. */
export const MAX_BUILDINGS_PER_TILE = 8_000;
export const MAX_BUILDINGS_GZIP_BYTES = 3 * 1024 * 1024;
/** The LOD-1 variant's buildings, gzip (docs/contracts.md section 10): a first frame waits for it. */
export const MAX_LOD1_GZIP_BYTES = 400 * 1024;
/** Sanity range for heightmap values (m above sea level); the eastern and southern outskirts dip to about 830 m. */
const HEIGHT_MIN = 500, HEIGHT_MAX = 3000;
/** Prop Y may sit this far below the lowest and above the highest ground sample (roof props, tall buildings). */
const PROP_BELOW_M = 5, PROP_ABOVE_M = 60;
const MAX_LISTED = 5;
/** Distance (m) within which a node counts as lying on a tile edge; corners are excluded from seam checks. */
const EDGE_EPS = 0.01;

const json = (p: string): unknown => JSON.parse(readFileSync(p, 'utf8'));
/** The first three problems of a failed schema parse, as one line. */
export const issues = (zodErr: { issues: { path: PropertyKey[]; message: string }[] }): string =>
  zodErr.issues.slice(0, 3).map((i) => `${i.path.map(String).join('.')}: ${i.message}`).join('; ');

/**
 * Seam check against the four edge neighbours: the border node ids lying on a shared edge must be
 * identical on both sides. Works in world coordinates so it does not depend on which side is which.
 */
export function seamErrors(id: string, nav: Nav, neighborNav: (id: string) => Nav | undefined): string[] {
  const errors: string[] = [];
  const { i, j } = parseTileId(id);
  const b = tileBounds(id);
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    if (!inGrid(i + di, j + dj)) continue;
    const nid = tileId(i + di, j + dj);
    const other = neighborNav(nid);
    if (!other) continue;
    // Shared edge: vertical line x = const for east/west, horizontal z = const for north/south.
    const vertical = di !== 0;
    const line = vertical ? (di > 0 ? b.maxX : b.minX) : (dj > 0 ? b.minZ : b.maxZ); // row j+1 lies north (smaller z)
    const [lo, hi] = vertical ? [b.minZ, b.maxZ] : [b.minX, b.maxX];
    const onEdge = (tile: string, n: Nav['nodes'][number]): boolean => {
      const o = tileOrigin(tile);
      const wx = o.x + n.x, wz = o.z + n.z;
      const across = vertical ? wx : wz, along = vertical ? wz : wx;
      return Math.abs(across - line) <= EDGE_EPS && along > lo + EDGE_EPS && along < hi - EDGE_EPS;
    };
    const mine = new Set(nav.nodes.filter((n) => n.border && onEdge(id, n)).map((n) => n.id));
    const theirs = new Set(other.nodes.filter((n) => n.border && onEdge(nid, n)).map((n) => n.id));
    const diff = [...[...mine].filter((x) => !theirs.has(x)), ...[...theirs].filter((x) => !mine.has(x))].sort();
    if (diff.length) errors.push(`seam ${id}|${nid}: ${diff.length} border node(s) not on both sides: ${diff.slice(0, MAX_LISTED).join(', ')}`);
  }
  return errors;
}

/** Margin outside the tile square a route piece or a place may sit (a road crossing the edge is cut on it), m. */
const ACTIVITY_MARGIN_M = 2;

/** The parsed optional activity files of a tile; a file the tile does not have is left undefined. */
export interface ActivityFiles { transit?: unknown; places?: unknown }

/** `transit.json` and `places.json` are optional; when present they must parse and stay inside the tile. */
export function activityErrors(files: ActivityFiles): string[] {
  const errors: string[] = [];
  const inside = (x: number, z: number): boolean => x >= -ACTIVITY_MARGIN_M && x <= TILE_SIZE_M + ACTIVITY_MARGIN_M && z >= -ACTIVITY_MARGIN_M && z <= TILE_SIZE_M + ACTIVITY_MARGIN_M;
  if (files.transit !== undefined) {
    const r = Transit.safeParse(files.transit);
    if (!r.success) errors.push(`transit.json: ${issues(r.error)}`);
    else {
      const ids = new Set<string>();
      for (const route of r.data.routes) {
        if (ids.has(route.id)) errors.push(`transit.json: duplicate route ${route.id}`);
        ids.add(route.id);
        if (route.pieces.length === 0) errors.push(`transit.json: route ${route.id} has no line in this tile`);
        const out = route.pieces.flat().filter(([x, z]) => !inside(x, z)).length;
        if (out) errors.push(`transit.json: route ${route.id} has ${out} point(s) outside the tile`);
      }
    }
  }
  if (files.places !== undefined) {
    const r = Places.safeParse(files.places);
    if (!r.success) errors.push(`places.json: ${issues(r.error)}`);
    else {
      const out = r.data.places.filter((p) => !inside(p.x, p.z));
      if (out.length) errors.push(`places.json: ${out.length} place(s) outside the tile: ${out.slice(0, MAX_LISTED).map((p) => p.id).join(', ')}`);
    }
  }
  return errors;
}

/** `activityErrors` for the activity files of a built tile folder. */
export function checkActivityFiles(dir: string): { errors: string[] } {
  const read = (f: string): unknown => (existsSync(`${dir}/${f}`) ? json(`${dir}/${f}`) : undefined);
  return { errors: activityErrors({ transit: read('transit.json'), places: read('places.json') }) };
}

/** Outcome of the heightmap check: its errors and the Y range (m, elevation - 1300) a prop of the tile may sit in. */
export interface HeightCheck { errors: string[]; propMinY: number; propMaxY: number }

/** `height.f32` must hold 65 x 65 plausible heights; `baseY` gives the prop range when the heightmap is unusable. */
export function heightCheck(hb: Uint8Array, baseY: number): HeightCheck {
  const errors: string[] = [];
  let propMinY = baseY - PROP_BELOW_M, propMaxY = baseY + 300; // fallback when the heightmap is unusable
  if (hb.byteLength !== HEIGHTMAP_N * HEIGHTMAP_N * 4) errors.push(`height.f32: ${hb.byteLength} bytes, expected ${HEIGHTMAP_N * HEIGHTMAP_N * 4}`);
  else {
    const hm = new Float32Array(hb.buffer.slice(hb.byteOffset, hb.byteOffset + hb.byteLength));
    let bad = 0, first = -1, lo = Infinity, hi = -Infinity;
    hm.forEach((h, k) => {
      if (!(h >= HEIGHT_MIN && h <= HEIGHT_MAX)) { bad++; if (first < 0) first = k; return; }
      if (h < lo) lo = h;
      if (h > hi) hi = h;
    });
    if (hi >= lo) { propMinY = lo - BASE_ELEVATION_M - PROP_BELOW_M; propMaxY = hi - BASE_ELEVATION_M + PROP_ABOVE_M; }
    if (bad) errors.push(`height.f32: ${bad} value(s) NaN or outside [${HEIGHT_MIN}, ${HEIGHT_MAX}], first at ${first} = ${hm[first]}`);
  }
  return { errors, propMinY, propMaxY };
}

/** The sizes the budget check reads: bytes of a tile file before compression, and the gzip bytes of `buildings.glb`. */
export interface TileSizes { raw: (file: string) => number | undefined; buildingsGzip: number | undefined }

/** Triangle, byte and footprint budgets of a tile (docs/contracts.md sections 5 and 8); an unknown size is not checked. */
export function budgetErrors(meta: TileMeta, sizes: TileSizes): string[] {
  const errors: string[] = [];
  for (const [k, max] of Object.entries(TRI_BUDGET)) {
    const n = meta.triangles[k as keyof typeof TRI_BUDGET];
    if (n > max) errors.push(`triangles.${k} ${n} > ${max}`);
  }
  for (const [f, max] of Object.entries(BYTE_BUDGET)) {
    const n = sizes.raw(f);
    if (n !== undefined && n > max) errors.push(`${f} ${n} B > ${max} B`);
  }
  if (meta.counts.buildings > MAX_BUILDINGS_PER_TILE) errors.push(`buildings: ${meta.counts.buildings} footprints > ${MAX_BUILDINGS_PER_TILE}`);
  const gz = sizes.buildingsGzip;
  if (gz !== undefined && gz > MAX_BUILDINGS_GZIP_BYTES) errors.push(`buildings.glb ${gz} B gzipped > ${MAX_BUILDINGS_GZIP_BYTES} B`);
  return errors;
}

/** The prop count budget, and every prop inside the tile square and the Y range of `heightCheck`. */
export function propErrors(props: PropsFile['props'], propMinY: number, propMaxY: number): string[] {
  const errors: string[] = [];
  if (props.length >= MAX_PROPS_PER_TILE) errors.push(`props: ${props.length} props, the budget is under ${MAX_PROPS_PER_TILE}`);
  const badProps: string[] = [];
  props.forEach((p, k) => {
    const inXZ = p.x >= -5 && p.x <= TILE_SIZE_M + 5 && p.z >= -5 && p.z <= TILE_SIZE_M + 5;
    const inY = p.y >= propMinY && p.y <= propMaxY;
    if (!inXZ || !inY) badProps.push(`props[${k}] ${p.type} at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}) outside tile bounds`);
  });
  errors.push(...badProps.slice(0, MAX_LISTED));
  if (badProps.length > MAX_LISTED) errors.push(`props: ${badProps.length - MAX_LISTED} more out-of-bounds prop(s)`);
  return errors;
}

/** The parsed optional printed-word files of a tile; a file the tile does not have is left undefined. */
export interface WordFiles { shops?: unknown; stops?: unknown; labels?: unknown }

/** Printed words (optional files): schema, bounds, and the frontage rule for the boards. */
export function wordErrors(files: WordFiles): string[] {
  const errors: string[] = [];
  if (files.shops !== undefined) {
    const r = ShopsFile.safeParse(files.shops);
    if (!r.success) errors.push(`shops.json: ${issues(r.error)}`);
    else {
      if (r.data.boards.length > MAX_BOARDS_PER_TILE) errors.push(`shops.json: ${r.data.boards.length} boards > ${MAX_BOARDS_PER_TILE}`);
      const out = r.data.boards.filter((b) => b.x < -1 || b.x > TILE_SIZE_M + 1 || b.z < -1 || b.z > TILE_SIZE_M + 1);
      if (out.length) errors.push(`shops.json: ${out.length} board(s) outside the tile: ${out.slice(0, MAX_LISTED).map((b) => b.id).join(', ')}`);
      const near = closeBoards(r.data.boards);
      if (near.length) errors.push(`shops.json: ${near.length} pair(s) of boards closer than ${FRONTAGE_M} m on one frontage: ${near.slice(0, MAX_LISTED).join(', ')}`);
    }
  }
  if (files.stops !== undefined) {
    const r = StopsFile.safeParse(files.stops);
    if (!r.success) errors.push(`stops.json: ${issues(r.error)}`);
    else {
      const out = r.data.stops.filter((s) => s.x < -1 || s.x > TILE_SIZE_M + 1 || s.z < -1 || s.z > TILE_SIZE_M + 1);
      if (out.length) errors.push(`stops.json: ${out.length} stop(s) outside the tile: ${out.slice(0, MAX_LISTED).map((s) => s.id).join(', ')}`);
    }
  }
  if (files.labels !== undefined) {
    const r = LabelsFile.safeParse(files.labels);
    if (!r.success) errors.push(`labels.json: ${issues(r.error)}`);
  }
  return errors;
}

/** The nav graph of one tile: edges between known nodes, no lonely node, nodes inside the tile, unique ids. */
export function navErrors(nav: Nav): string[] {
  const errors: string[] = [];
  const ids = new Set(nav.nodes.map((n) => n.id));
  const used = new Set<string>();
  const badEdges = nav.edges.filter((e) => { used.add(e.from); used.add(e.to); return !ids.has(e.from) || !ids.has(e.to); });
  if (badEdges.length) errors.push(`nav: ${badEdges.length} edge(s) reference missing nodes: ${badEdges.slice(0, MAX_LISTED).map((e) => `${e.from}->${e.to}`).join(', ')}`);
  const lonely = nav.nodes.filter((n) => !used.has(n.id));
  if (lonely.length) errors.push(`nav: ${lonely.length} node(s) without edges: ${lonely.slice(0, MAX_LISTED).map((n) => n.id).join(', ')}`);
  const outside = nav.nodes.filter((n) => n.x < -1 || n.x > TILE_SIZE_M + 1 || n.z < -1 || n.z > TILE_SIZE_M + 1);
  if (outside.length) errors.push(`nav: ${outside.length} node(s) outside tile: ${outside.slice(0, MAX_LISTED).map((n) => n.id).join(', ')}`);
  if (ids.size !== nav.nodes.length) errors.push(`nav: ${nav.nodes.length - ids.size} duplicate node id(s)`);
  return errors;
}

/** A content tile must have a building or a road segment. */
export function kindErrors(meta: TileMeta): string[] {
  return meta.kind === 'content' && meta.counts.buildings === 0 && meta.counts.roadSegments === 0 ? ['meta: kind content but no buildings and no road segments'] : [];
}

/** The geometry layers a tile must have, each with the triangle count `meta.json` reports; water only when the tile has any. */
export function tileLayers(meta: TileMeta, hasWater: boolean): [file: string, triangles: number][] {
  const layers: [string, number][] = [['terrain.glb', meta.triangles.terrain], ['buildings.glb', meta.triangles.buildings], ['roads.glb', meta.triangles.roads]];
  if (hasWater || meta.triangles.water > 0) layers.push(['water.glb', meta.triangles.water]);
  return layers;
}

async function primitiveCount(path: string): Promise<number> {
  const doc = await readGlb(path);
  return doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().length, 0);
}

export async function validateTile(dir: string, opts: ValidateOptions = {}): Promise<ValidateResult> {
  const errors: string[] = [], warnings: string[] = [];
  const done = (): ValidateResult => ({ ok: errors.length === 0, errors, warnings });

  for (const f of REQUIRED) if (!existsSync(`${dir}/${f}`)) errors.push(`missing ${f}`);
  if (errors.length) return done();

  const metaR = TileMeta.safeParse(json(`${dir}/meta.json`));
  const propsR = PropsFile.safeParse(json(`${dir}/props.json`));
  const navR = Nav.safeParse(json(`${dir}/nav.json`));
  if (!metaR.success) errors.push(`meta.json: ${issues(metaR.error)}`);
  if (!propsR.success) errors.push(`props.json: ${issues(propsR.error)}`);
  if (!navR.success) errors.push(`nav.json: ${issues(navR.error)}`);
  if (!metaR.success || !propsR.success || !navR.success) return done();
  const meta = metaR.data, props = propsR.data.props, nav = navR.data;

  // heightmap
  const heights = heightCheck(readFileSync(`${dir}/height.f32`), meta.baseY);
  errors.push(...heights.errors);

  // budgets
  errors.push(...budgetErrors(meta, { raw: (f) => statSync(`${dir}/${f}`).size, buildingsGzip: gzipSync(readFileSync(`${dir}/buildings.glb`)).byteLength }));

  // props
  errors.push(...propErrors(props, heights.propMinY, heights.propMaxY));

  // printed words (optional files): schema, bounds, and the frontage rule for the boards
  const optional = (f: string): unknown => (existsSync(`${dir}/${f}`) ? json(`${dir}/${f}`) : undefined);
  errors.push(...wordErrors({ shops: optional('shops.json'), stops: optional('stops.json'), labels: optional('labels.json') }));

  // nav
  errors.push(...navErrors(nav));

  // activity data (optional artifacts, docs/contracts.md section 14)
  const activity = checkActivityFiles(dir);
  errors.push(...activity.errors);

  // seams
  if (opts.neighborNav) errors.push(...seamErrors(meta.id, nav, opts.neighborNav));

  // kind
  errors.push(...kindErrors(meta));

  // glb sanity
  const layers = tileLayers(meta, existsSync(`${dir}/water.glb`));
  for (const [f, tris] of layers) {
    if (!existsSync(`${dir}/${f}`)) { errors.push(`missing ${f} (meta.triangles reports ${tris})`); continue; }
    try {
      const prims = await primitiveCount(`${dir}/${f}`);
      if (f === 'terrain.glb' && prims < 1) errors.push(`${f}: no primitives`);
      else if (tris > 0 && prims < 1) errors.push(`${f}: no primitives but meta reports ${tris} triangles`);
      else if (tris === 0 && f !== 'terrain.glb') warnings.push(`${f}: empty layer`);
    } catch (e) {
      errors.push(`${f}: unreadable (${(e as Error).message})`);
    }
  }

  // the LOD-1 variant (docs/contracts.md section 10): made from this build, light, and readable
  const lod1File = `${lod1Dir(dir)}/buildings.glb`;
  if (!existsSync(`${lod1Dir(dir)}/lod1.json`)) warnings.push(`no LOD-1 variant; run: bun run pipeline lod1 ${meta.id}`);
  else if (!readLod1(dir, meta.inputsHash)) errors.push(`lod1: not made from this build (its inputs or its version differ); run: bun run pipeline lod1 ${meta.id}`);
  else {
    const lod1Gz = gzipSync(readFileSync(lod1File)).byteLength;
    if (lod1Gz > MAX_LOD1_GZIP_BYTES) errors.push(`lod1/buildings.glb ${lod1Gz} B gzipped > ${MAX_LOD1_GZIP_BYTES} B`);
    try {
      const names = (await readGlb(lod1File)).getRoot().listMaterials().map((m) => m.getName());
      if (names.some((n) => n !== 'walls' && n !== 'roofs')) errors.push(`lod1/buildings.glb: layers ${names.join(', ')}, expected walls and roofs`);
    } catch (e) {
      errors.push(`lod1/buildings.glb: unreadable (${(e as Error).message})`);
    }
  }
  return done();
}
