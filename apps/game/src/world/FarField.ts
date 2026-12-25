/**
 * The far valley page: every tile that is not streamed in as a full page, drawn as one small printed sheet so a camera
 * kilometres up sees the whole valley. A tile costs one `height.f32` fetch (17 KB) and a 17 x 17 mesh; the ground is
 * coloured in paper value steps (a city tile browner, farmland green-ochre, hills in mossy contour bands that get
 * lighter going up). Tiles that have their own page hide theirs.
 */
import * as THREE from 'three';
import { BASE_ELEVATION_M, GRID, HEIGHTMAP_N, parseTileId, tileId, tileIndexAt, tileOrigin, TILE_SIZE_M, type TileId } from '@ktm/geo';
import type { Manifest } from '@ktm/schema';
import { paperMaterial } from '../paper/lib/paperkit-3d.js';
import { PALETTE } from '../paper/palette.ts';
import { RETRY_LATER_MS, tileFile } from './tileFetch.ts';
import { FAR_FROM_M } from './farRange.ts';
export { FAR_FROM_M };
/** Tiles fetched at once. */
const MAX_CONCURRENT = 6;
export const COARSE_STEP = 4;
export const COARSE_N = (HEIGHTMAP_N - 1) / COARSE_STEP + 1;
/** Elevation band height of the paper contour look, metres. */
export const BAND_M = 60;
/** How far a sheet's edge skirt drops, metres (doubled for the 2 x 2 sheets). */
const SKIRT_M = 40;

/** The 65 x 65 height grid kept every `step` samples (edges included): 17 x 17 for the default, so neighbours share their border. */
export function coarseHeights(height: Float32Array, step = COARSE_STEP): Float32Array {
  const n = (HEIGHTMAP_N - 1) / step + 1, out = new Float32Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) out[r * n + c] = height[r * step * HEIGHTMAP_N + c * step]!;
  return out;
}

const hex = (s: string) => new THREE.Color(s);
const PAGE = hex(PALETTE.groundLight), DARK = hex(PALETTE.groundDark), BRICK = hex(PALETTE.brick), FARM = hex(PALETTE.farmland), MOSS = hex(PALETTE.moss), CARD = hex(PALETTE.rcc);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** The index of the elevation band of a height (m above the sea-level datum of the valley floor, 0 = floor). */
export const bandOf = (elevationM: number) => Math.max(0, Math.floor((elevationM - 20) / BAND_M));

/**
 * The page colour of a patch of ground: the dust-ochre page, browner with the number of buildings and in a historic core,
 * green-ochre on the open suburb, and in the hills a moss green that steps lighter with each 60 m band going up.
 * `elevationM` is the height above the valley floor (world Y).
 */
export function farColor(zone: string, buildings: number, elevationM: number, out = new THREE.Color()): THREE.Color {
  const band = bandOf(elevationM);
  const urban = clamp01(buildings / 1200);
  out.copy(PAGE);
  if (zone === 'hills' || band > 0) {
    // the hills: moss green, each 60 m band a value step lighter toward the card grey of the high ridges
    out.copy(MOSS).lerp(FARM, 0.25).lerp(CARD, clamp01(band * 0.12));
  } else {
    // open ground between the towns: farmland green-ochre, browner and darker as the building count grows
    out.lerp(FARM, 0.35 * (1 - urban));
    out.lerp(DARK, urban * 0.5).lerp(BRICK, urban * 0.1);
  }
  if (zone.endsWith('-core')) out.lerp(BRICK, 0.12);
  // value steps, not a gradient: quantise the lightness to 24 steps
  const hsl = { h: 0, s: 0, l: 0 };
  out.getHSL(hsl);
  return out.setHSL(hsl.h, hsl.s, Math.round(hsl.l * 24) / 24);
}

/** From this camera distance the far page is drawn from every second tile (each sheet covering 2 x 2 tiles): a quarter of the data for a view whose pixels are over 10 m wide. */
export const STRIDE_FROM_M = 9000;
/** The key a fetched sheet is remembered by: the tile id, with a star when it covers 2 x 2 tiles. */
export const farKey = (id: string, stride: 1 | 2) => (stride === 2 ? `${id}*` : id);

/** Tile ids to fetch for a camera: none below FAR_FROM_M, else those within ~2.2 distances (the whole grid at 18 km), nearest first. */
export function planFar(target: { x: number; z: number }, viewDist: number, ids: Iterable<string>, loaded: ReadonlyMap<string, unknown>, have: ReadonlySet<string>, stride: 1 | 2 = 1): { want: string[] } {
  if (viewDist < FAR_FROM_M) return { want: [] };
  const reach = Math.max(viewDist * 2.2, 4000);
  const scored: [string, number][] = [];
  for (const id of ids) {
    if (stride === 2) { const t = parseTileId(id); if (t.i % 2 || t.j % 2) continue; } else if (loaded.has(id)) continue;
    if (have.has(farKey(id, stride))) continue;
    const o = tileOrigin(id), span = stride * TILE_SIZE_M / 2, d = Math.hypot(o.x + span - target.x, o.z + span - target.z);
    if (d <= reach) scored.push([id, d]);
  }
  return { want: scored.sort((a, b) => a[1] - b[1]).map((s) => s[0]) };
}

export class FarField {
  private group = new THREE.Group();
  private groupWide = new THREE.Group();
  private meshes = new Map<string, THREE.Mesh>();
  private wide = new Map<string, THREE.Mesh>();
  private coarse = new Map<string, Float32Array>();
  private failed = new Set<string>();
  /** When the sheets that did not come are asked for again (`performance.now`, ms); 0 while none waits. */
  private retryAt = 0;
  private inflight = new Set<string>();
  private index: THREE.BufferAttribute;
  private material: THREE.Material;
  private ids: string[];
  private lastTarget = new THREE.Vector3(Infinity, 0, 0);
  private lastDist = 0;
  private lastLoaded = -1;
  private shown = false;
  private stride: 1 | 2 = 1;
  private queued = 0;

  constructor(private scene: THREE.Scene, private base: string, private manifest: Manifest, private opts: { maxConcurrent?: number } = {}) {
    this.group.name = 'far-valley';
    this.groupWide.name = 'far-valley-wide';
    scene.add(this.group, this.groupWide);
    this.ids = Object.keys(manifest.tiles);
    this.material = paperMaterial({ vertexColors: true });
    const idx: number[] = [];
    for (let r = 0; r + 1 < COARSE_N; r++) for (let c = 0; c + 1 < COARSE_N; c++) {
      const a = r * COARSE_N + c, b = a + 1, d = a + COARSE_N, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
    this.index = new THREE.BufferAttribute(new Uint16Array(idx), 1);
  }

  get builtCount(): number { return this.meshes.size + this.wide.size; }
  /** Tiles being fetched right now. */
  get inflightCount(): number { return this.inflight.size; }
  /** Sheets still wanted but not yet asked for: zero, with nothing in flight, means the page the camera needs is complete. */
  get queuedCount(): number { return this.queued; }

  /** Ground height (world Y, m) at a point from the coarse pages; undefined where a tile has not arrived. */
  heightAt(x: number, z: number): number | undefined {
    const { i, j } = tileIndexAt(x, z);
    const id = i >= 0 && j >= 0 && i < GRID.cols && j < GRID.rows ? tileId(i, j) : undefined;
    let g = id ? this.coarse.get(id) : undefined, span = TILE_SIZE_M, at = id;
    if (!g && id) { // the sheet of the 2 x 2 block this tile belongs to
      const pid = tileId(i - (i % 2), j - (j % 2));
      g = this.coarse.get(`${pid}*`); span = TILE_SIZE_M * 2; at = pid;
    }
    if (!g || !at) return undefined;
    const o = tileOrigin(at as TileId), step = span / (COARSE_N - 1);
    const fx = Math.min(Math.max((x - o.x) / step, 0), COARSE_N - 1.0001), fz = Math.min(Math.max((z - o.z) / step, 0), COARSE_N - 1.0001);
    const c = Math.floor(fx), r = Math.floor(fz), tx = fx - c, tz = fz - r;
    const h = (rr: number, cc: number) => g![rr * COARSE_N + cc]!;
    const top = h(r, c) * (1 - tx) + h(r, c + 1) * tx, bot = h(r + 1, c) * (1 - tx) + h(r + 1, c + 1) * tx;
    return top * (1 - tz) + bot * tz - BASE_ELEVATION_M;
  }

  /** Once per frame: fetches what the camera now needs and shows or hides each tile's sheet. Cheap when nothing changed. */
  update(target: THREE.Vector3, viewDist: number, loaded: ReadonlyMap<string, unknown>): void {
    const on = viewDist >= FAR_FROM_M;
    // 0 is the Walk camera: the far page is put away. Between 0 and FAR_FROM_M it stays drawn under whatever tiles are not in yet
    // (a zoom that lands before its tiles do shows the sheets it passed, never an empty page) but fetches nothing new.
    if (viewDist <= 0) { if (this.shown) { this.group.visible = false; this.groupWide.visible = false; this.shown = false; } return; }
    if (this.retryAt && performance.now() >= this.retryAt && this.inflight.size === 0) this.retry();
    if (!this.shown && this.meshes.size + this.wide.size === 0) { if (!on) return; }
    const moved = Math.hypot(target.x - this.lastTarget.x, target.z - this.lastTarget.z) > 50 || Math.abs(viewDist / Math.max(this.lastDist, 1) - 1) > 0.05 || loaded.size !== this.lastLoaded;
    if (this.shown && !moved) return;
    this.shown = true;
    this.lastTarget.copy(target); this.lastDist = viewDist; this.lastLoaded = loaded.size;
    // from far out the page is the 2 x 2 sheets; coming back in it hands over to the single-tile ones a little sooner (no flicker at the line)
    this.stride = viewDist > STRIDE_FROM_M * (this.stride === 2 ? 0.85 : 1) ? 2 : 1;
    this.group.visible = this.stride === 1; this.groupWide.visible = true;
    for (const [id, m] of this.meshes) m.visible = !loaded.has(id);
    // a 2 x 2 sheet stays until every tile under it has its own, so coming in from far out never shows an empty page while the closer sheets load
    for (const [id, m] of this.wide) m.visible = this.stride === 2 || !this.covered(id, loaded);
    if (!on) { this.queued = 0; return; }
    const have = new Set<string>([...this.meshes.keys(), ...[...this.wide.keys()].map((k) => farKey(k, 2)), ...this.inflight, ...this.failed]);
    const { want } = planFar(target, viewDist, this.ids, loaded, have, this.stride);
    this.queued = want.length;
    const slots = (this.opts.maxConcurrent ?? MAX_CONCURRENT) - this.inflight.size;
    for (const id of want.slice(0, Math.max(0, slots))) void this.fetch(id, loaded, this.stride);
  }

  /** Ask again for the sheets that did not come, at the next `update`. */
  retry(): void { if (this.retryAt) { this.retryAt = 0; this.failed.clear(); this.lastLoaded = -1; } }

  /** True when every tile of the 2 x 2 block starting at `id` is drawn by its own page or sheet (tiles outside the grid do not count). */
  private covered(id: string, loaded: ReadonlyMap<string, unknown>): boolean {
    const { i, j } = parseTileId(id);
    for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      if (i + di >= GRID.cols || j + dj >= GRID.rows) continue;
      const k = tileId(i + di, j + dj);
      if (!loaded.has(k) && !this.meshes.has(k)) return false;
    }
    return true;
  }

  private async fetch(id: string, loaded: ReadonlyMap<string, unknown>, stride: 1 | 2): Promise<void> {
    const entry = this.manifest.tiles[id as TileId];
    if (!entry) return;
    const key = farKey(id, stride);
    this.inflight.add(key);
    try {
      const body = await tileFile(`${this.base}tiles/${id}/${entry.hash}/height.f32`, (r) => r.arrayBuffer());
      if (!body) throw new Error('height.f32: 404');
      const h = new Float32Array(body);
      if (h.length !== HEIGHTMAP_N * HEIGHTMAP_N) throw new Error('height.f32: wrong size');
      this.build(id, h, entry.zone, entry.buildings, loaded, stride);
    } catch (e) {
      this.failed.add(key);
      this.retryAt ||= performance.now() + RETRY_LATER_MS * (1 + Math.random());
      console.warn(`far tile ${id}:`, e instanceof Error ? e.message : e);
    } finally {
      this.inflight.delete(key);
      this.lastLoaded = -1; // the next update tops the queue up without waiting for the camera to move
    }
  }

  private build(id: string, height: Float32Array, zone: string, buildings: number, loaded: ReadonlyMap<string, unknown>, stride: 1 | 2): void {
    const g = coarseHeights(height);
    this.coarse.set(farKey(id, stride), g);
    const n = COARSE_N, step = TILE_SIZE_M / (n - 1);
    const pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), c = new THREE.Color();
    let minY = Infinity, maxY = -Infinity;
    for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) {
      const i = r * n + q, y = g[i]! - BASE_ELEVATION_M;
      pos[i * 3] = q * step; pos[i * 3 + 1] = y; pos[i * 3 + 2] = r * step;
      farColor(zone, buildings, y, c); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(this.index);
    geo.computeVertexNormals();
    // a skirt down every edge so two neighbouring sheets that meet at different heights leave no gap to the page behind
    const skirt = stride === 2 ? SKIRT_M * 2 : SKIRT_M, edge: number[] = [];
    for (let k = 0; k < n; k++) edge.push(k, (n - 1) * n + k, k * n, k * n + n - 1); // north, south, west, east samples
    const total = n * n + edge.length * 2;
    const P = new Float32Array(total * 3), C = new Float32Array(total * 3), N = new Float32Array(total * 3);
    P.set(pos); C.set(col); N.set(geo.getAttribute('normal').array as Float32Array);
    const skirtIdx: number[] = [];
    let v = n * n;
    const rowOf = (side: number) => Array.from({ length: n }, (_, k) => edge[k * 4 + side]!);
    for (const side of [0, 1, 2, 3]) {
      const top = rowOf(side), first = v;
      for (const s of top) {
        for (const drop of [0, skirt]) {
          P[v * 3] = pos[s * 3]!; P[v * 3 + 1] = pos[s * 3 + 1]! - drop; P[v * 3 + 2] = pos[s * 3 + 2]!;
          C[v * 3] = col[s * 3]!; C[v * 3 + 1] = col[s * 3 + 1]!; C[v * 3 + 2] = col[s * 3 + 2]!;
          N[v * 3 + 1] = 1; v++;
        }
      }
      for (let k = 0; k + 1 < n; k++) { // two-sided: the skirt shows from outside whichever way the camera looks
        const a = first + k * 2, b = a + 1, c2 = a + 2, d = a + 3;
        skirtIdx.push(a, b, c2, c2, b, d, a, c2, b, c2, d, b);
      }
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(P, 3));
    merged.setAttribute('color', new THREE.BufferAttribute(C, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    merged.setIndex([...Array.from(this.index.array as Uint16Array), ...skirtIdx]);
    geo.dispose();
    merged.boundingSphere = new THREE.Sphere(new THREE.Vector3(TILE_SIZE_M / 2, (minY + maxY - skirt) / 2, TILE_SIZE_M / 2), Math.hypot(TILE_SIZE_M / 2, TILE_SIZE_M / 2, (maxY - minY + skirt) / 2) + 1);
    const mesh = new THREE.Mesh(merged, this.material);
    const o = tileOrigin(id as TileId);
    mesh.position.set(o.x, 0, o.z);
    mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.name = `far ${farKey(id, stride)}`;
    if (stride === 2) {
      // one sheet over 2 x 2 tiles: the same 17 x 17 samples, twice as far apart, standing twice as wide and long (the relief keeps its height)
      mesh.scale.set(2, 1, 2); // the frustum test scales the bounding sphere with the mesh
      this.wide.set(id, mesh); this.groupWide.add(mesh);
    } else {
      mesh.visible = !loaded.has(id);
      this.meshes.set(id, mesh); this.group.add(mesh);
    }
  }

  dispose(): void {
    for (const m of [...this.meshes.values(), ...this.wide.values()]) m.geometry.dispose();
    this.material.dispose();
    this.group.removeFromParent(); this.groupWide.removeFromParent();
    this.meshes.clear(); this.wide.clear(); this.coarse.clear();
  }
}
