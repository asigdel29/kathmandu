/**
 * The valley overview: one picture of the whole grid (roofs, roads, water, relief) laid over a coarse terrain, drawn wherever a
 * tile is not in. It is what the free camera sees of ground that has not arrived yet and of everything beyond the rings, so the
 * page is never empty. The files are painted by `bun run pipeline overview` (docs/contracts.md section 16): the heights and one
 * picture of the whole valley come first and stay, and the sharper pictures of the blocks near the view come and go.
 */
import * as THREE from 'three';
import { BASE_ELEVATION_M, decodeOverviewHeights, GRID, OVERVIEW, OVERVIEW_COLS, OVERVIEW_ROWS, OVERVIEW_SAMPLE_M, overviewBlocks, parseTileId, TILE_SIZE_M, type OverviewBlock } from '@ktm/geo';
import { paperMaterial } from '../paper/lib/paperkit-3d.js';
import { PALETTE } from '../paper/palette.ts';
import { RETRY_LATER_MS, tileFile } from './tileFetch.ts';
import { FAR_FROM_M } from './FarGate.ts';
export { FAR_FROM_M };

/** From this camera distance the picture of the whole valley is as sharp as the screen, and no block's own is asked for. */
export const BASE_FROM_M = 14_000;
/** Block pictures asked for at one time. */
const MAX_CONCURRENT = 3;
/** The wanted blocks are worked out this often, ms. */
const LOOK_MS = 200;
/** Half the height that one tile's ground may span, for the test of what the camera sees. */
const RELIEF_M = 250;
/** The overview lies this much under the tiles' ground, so that a tile's edge is never cut by it. */
const DROP_M = 1.5;
/** What the overview reads of a tile that is in. */
export interface FarTile { lod: number; group: THREE.Object3D }
/** Past the edge of the grid the ground goes on this far as a mirror image that fades to plain paper, so a view across the edge has no hole. */
const MARGIN_M = 12_000;
/** The print is gone this far past the edge: soon, so that the mirror image is never seen as one. */
const FADE_M = 900;

const Z_MIN = GRID.zMax - GRID.rows * TILE_SIZE_M;
const PER_TILE = TILE_SIZE_M / OVERVIEW_SAMPLE_M;
const WIDE_M = GRID.cols * TILE_SIZE_M, DEEP_M = GRID.rows * TILE_SIZE_M;

interface Block extends OverviewBlock { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>; base: THREE.Texture; x: number; z: number; sharp?: THREE.Texture; used: number; /** When it is asked for again after a failure (`performance.now`, ms). */ notBefore: number }

/**
 * The blocks whose own picture the view wants, nearest first and `max` at most: those with a tile's place that `bare` says shows the
 * overview, within reach of the point the camera looks at.
 */
export function wantedBlocks<T extends { x: number; z: number; cols: number; rows: number }>(blocks: readonly T[], at: { x: number; z: number }, dist: number, max: number, bare: (x: number, z: number) => boolean): T[] {
  if (dist <= 0 || dist > BASE_FROM_M) return [];
  const reach = Math.max(1500, dist * 1.5), out: { b: T; d: number }[] = [];
  const off = (x: number, z: number, w: number, h: number) => Math.hypot(Math.max(x - at.x, 0, at.x - x - w), Math.max(z - at.z, 0, at.z - z - h));
  for (const b of blocks) {
    if (off(b.x, b.z, b.cols * TILE_SIZE_M, b.rows * TILE_SIZE_M) > reach) continue;
    let d = Infinity;
    for (let r = 0; r < b.rows; r++) for (let c = 0; c < b.cols; c++) {
      const x = b.x + c * TILE_SIZE_M, z = b.z + r * TILE_SIZE_M, o = off(x, z, TILE_SIZE_M, TILE_SIZE_M);
      if (o <= reach && o < d && bare(x, z)) d = o;
    }
    if (d < Infinity) out.push({ b, d });
  }
  return out.sort((p, q) => p.d - q.d).slice(0, max).map(({ b }) => b);
}

async function picture(url: string): Promise<THREE.Texture> {
  const bitmap = await tileFile(url, async (r) => createImageBitmap(await r.blob(), { imageOrientation: 'flipY' }));
  if (!bitmap) throw new Error(`${url}: 404`);
  const t = new THREE.Texture(bitmap);
  t.flipY = false; // the bitmap is turned already: a turn at the upload is slow
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.onUpdate = () => { bitmap.close(); t.onUpdate = () => {}; }; // on the graphics chip now: the copy in memory is let go
  t.needsUpdate = true;
  return t;
}

export class FarField {
  private group = new THREE.Group();
  /** The mirror images past the edge: for the free camera only, so on foot they never stand before the mountains of the backdrop. */
  private margin = new THREE.Group();
  private blocks: Block[] = [];
  private heights?: Float32Array;
  /** The picture of the whole valley, kept from a start whose heights did not come. */
  private whole?: THREE.Texture;
  /** One texel per tile: 255 where the tile's own ground is drawn. */
  private mask = new THREE.DataTexture(new Uint8Array(GRID.cols * GRID.rows), GRID.cols, GRID.rows, THREE.RedFormat);
  private masked = new Set<string>();
  private starting = false;
  private asking = new Set<string>();
  /** When a start that failed is tried again (`performance.now`, ms). */
  private startAt = 0;
  private tick = 0;
  /** When the wanted blocks are worked out next (`performance.now`, ms). */
  private nextLook = 0;
  private want: Block[] = [];
  private readonly dir: string;

  /** `maxSharp`: block pictures held at once (about 5 MB of graphics memory each). `camera`: only what it sees is worth a block's own picture. */
  constructor(scene: THREE.Scene, base: string, private opts: { maxSharp: number; camera: THREE.Camera }) {
    this.dir = `${base}overview/${OVERVIEW.hash}/`;
    this.group.name = 'valley-overview';
    this.mask.unpackAlignment = 1;
    this.mask.needsUpdate = true;
    this.group.add(this.margin);
    scene.add(this.group);
    void this.start();
  }

  /** Block meshes standing: zero until the heights and the whole picture are in. */
  get builtCount(): number { return this.blocks.length; }
  /** Files being fetched right now. */
  get inflightCount(): number { return this.asking.size + (this.starting ? 1 : 0); }

  private async start(): Promise<void> {
    if (this.starting || this.blocks.length) return;
    this.starting = true;
    try {
      // each is kept when the other fails, so a second try asks only for what is missing
      const [a, b] = await Promise.allSettled([this.heights ?? this.loadHeights(), this.whole ?? picture(`${this.dir}base.webp`)]);
      if (a.status === 'fulfilled') this.heights = a.value;
      if (b.status === 'fulfilled') this.whole = b.value;
      if (a.status === 'rejected') throw a.reason;
      if (b.status === 'rejected') throw b.reason;
      for (const block of overviewBlocks()) this.blocks.push(this.build(block, a.value, b.value));
    } catch (e) { this.startAt = this.lost('valley overview', e); } finally { this.starting = false; }
  }

  private async loadHeights(): Promise<Float32Array> {
    const bytes = await tileFile(`${this.dir}heights.bin`, (r) => new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    if (!bytes) throw new Error('heights.bin: 404');
    return decodeOverviewHeights(bytes);
  }

  /** Says what did not come, and when to ask for it again. */
  private lost(what: string, e: unknown): number {
    console.warn(`${what}:`, e instanceof Error ? e.message : e);
    return performance.now() + RETRY_LATER_MS * (1 + Math.random());
  }

  private build(b: OverviewBlock, h: Float32Array, whole: THREE.Texture): Block {
    const n = b.cols * PER_TILE + 1, m = b.rows * PER_TILE + 1, pos = new Float32Array(n * m * 3), uv = new Float32Array(n * m * 2), idx: number[] = [];
    for (let r = 0; r < m; r++) for (let c = 0; c < n; c++) {
      const k = r * n + c;
      pos[k * 3] = c * OVERVIEW_SAMPLE_M;
      pos[k * 3 + 1] = h[(b.row * PER_TILE + r) * OVERVIEW_COLS + b.i * PER_TILE + c]! - BASE_ELEVATION_M - DROP_M;
      pos[k * 3 + 2] = r * OVERVIEW_SAMPLE_M;
      uv[k * 2] = c / (n - 1); uv[k * 2 + 1] = 1 - r / (m - 1);
      if (r + 1 < m && c + 1 < n) idx.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // the block's window on the picture of the whole valley: the copies share one upload
    const base = whole.clone();
    base.repeat.set(b.cols / GRID.cols, b.rows / GRID.rows);
    base.offset.set(b.i / GRID.cols, 1 - (b.row + b.rows) / GRID.rows);
    base.needsUpdate = true;
    base.onUpdate = () => whole.onUpdate!(whole); // a copy does not take it over, and only the copies are drawn: the first upload is the one for all
    const mesh = new THREE.Mesh(geo, this.material(base));
    const x = GRID.xMin + b.i * TILE_SIZE_M, z = Z_MIN + b.row * TILE_SIZE_M;
    mesh.position.set(x, 0, z);
    mesh.name = `overview ${b.key}`;
    mesh.updateMatrixWorld(); mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    const { cols, rows } = b, flipX = [x - GRID.xMin < MARGIN_M && GRID.xMin, GRID.xMin + WIDE_M - x - cols * TILE_SIZE_M < MARGIN_M && GRID.xMin + WIDE_M], flipZ = [z - Z_MIN < MARGIN_M && Z_MIN, Z_MIN + DEEP_M - z - rows * TILE_SIZE_M < MARGIN_M && Z_MIN + DEEP_M];
    for (const ex of [undefined, ...flipX]) for (const ez of [undefined, ...flipZ]) {
      if (ex === false || ez === false || (ex === undefined && ez === undefined)) continue;
      const twin = new THREE.Mesh(geo, mesh.material); // the same shape and picture, so it is sharp when its original is
      twin.position.set(ex === undefined ? x : 2 * ex - x, 0, ez === undefined ? z : 2 * ez - z);
      twin.scale.set(ex === undefined ? 1 : -1, 1, ez === undefined ? 1 : -1);
      twin.updateMatrixWorld(); twin.matrixAutoUpdate = false;
      this.margin.add(twin);
    }
    return { ...b, mesh, base, x, z, used: 0, notBefore: 0 };
  }

  /** The paper material, cut out where a tile stands. */
  private material(map: THREE.Texture): THREE.MeshLambertMaterial {
    const m = paperMaterial({ map }) as THREE.MeshLambertMaterial, paper = m.onBeforeCompile;
    m.onBeforeCompile = (shader, renderer) => {
      paper.call(m, shader, renderer);
      shader.uniforms.uTiles = { value: this.mask };
      shader.uniforms.uPlain = { value: new THREE.Color(PALETTE.groundLight) };
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTile;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvTile = ( ( modelMatrix * vec4( position, 1.0 ) ).xz - vec2( ${GRID.xMin.toFixed(1)}, ${Z_MIN.toFixed(1)} ) ) / vec2( ${WIDE_M.toFixed(1)}, ${DEEP_M.toFixed(1)} );`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vTile;\nuniform sampler2D uTiles;\nuniform vec3 uPlain;')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nvec2 past = max( max( -vTile, vTile - 1.0 ), 0.0 );\nif ( past.x + past.y == 0.0 && texture2D( uTiles, vTile ).r > 0.5 ) discard;')
        .replace('#include <map_fragment>', `#include <map_fragment>\ndiffuseColor.rgb = mix( diffuseColor.rgb, uPlain, smoothstep( 0.0, ${FADE_M.toFixed(1)}, length( past * vec2( ${WIDE_M.toFixed(1)}, ${DEEP_M.toFixed(1)} ) ) ) );`);
    };
    m.customProgramCacheKey = () => 'valley-overview';
    m.userData.paper = true; // the game's paper sweep replaces a material without this mark, and the cut-out with it
    return m;
  }

  /** Ground height (world Y, m) at a point of the grid; undefined outside it and until the heights are in. */
  heightAt(x: number, z: number): number | undefined {
    const h = this.heights, fx = (x - GRID.xMin) / OVERVIEW_SAMPLE_M, fz = (z - Z_MIN) / OVERVIEW_SAMPLE_M;
    if (!h || fx < 0 || fz < 0 || fx > OVERVIEW_COLS - 1 || fz > OVERVIEW_ROWS - 1) return undefined;
    const c = Math.min(Math.floor(fx), OVERVIEW_COLS - 2), r = Math.min(Math.floor(fz), OVERVIEW_ROWS - 2), u = fx - c, v = fz - r, k = r * OVERVIEW_COLS + c;
    return (h[k]! * (1 - u) + h[k + 1]! * u) * (1 - v) + (h[k + OVERVIEW_COLS]! * (1 - u) + h[k + OVERVIEW_COLS + 1]! * u) * v - BASE_ELEVATION_M;
  }

  /**
   * Says if a tile takes the overview's place, and shows or hides it. A tile that is in for its landmark alone (lod 2) is bare ground: from the
   * free camera the overview, with the roofs, is the better ground, and the landmark stands on that.
   */
  private covers(t: FarTile, viewDist: number): boolean {
    return t.group.visible = t.lod < 2 || viewDist === 0 || !this.blocks.length;
  }

  /** Once per frame: cuts the picture out under the tiles that are in, and fetches the sharper blocks near the view. `viewDist` 0 is the Walk camera, which asks for none. */
  update(target: THREE.Vector3, viewDist: number, loaded: ReadonlyMap<string, FarTile>): void {
    this.margin.visible = viewDist > 0;
    let n = 0, same = true;
    for (const [id, t] of loaded) if (this.covers(t, viewDist)) { n++; same &&= this.masked.has(id); }
    same &&= n === this.masked.size;
    if (!same) {
      const px = this.mask.image.data as Uint8Array;
      px.fill(0);
      this.masked = new Set([...loaded].filter(([, t]) => t.group.visible).map(([id]) => id));
      for (const id of this.masked) { const { i, j } = parseTileId(id); px[(GRID.rows - 1 - j) * GRID.cols + i] = 255; }
      this.mask.needsUpdate = true;
    }
    const now = performance.now();
    if (!this.blocks.length) { if (now >= this.startAt) void this.start(); return; }
    if (now >= this.nextLook) { this.nextLook = now + LOOK_MS; this.want = wantedBlocks(this.blocks, target, viewDist, this.opts.maxSharp, this.bare()); }
    this.tick++;
    for (const b of this.want) b.used = this.tick;
    for (const b of this.want) if (now >= b.notBefore && !b.sharp && !this.asking.has(b.key) && this.asking.size < MAX_CONCURRENT) void this.sharpen(b);
  }

  /** Says if the overview itself shows in the picture on a tile's place: the tile is not in, and the camera sees the ground there. */
  private bare(): (x: number, z: number) => boolean {
    const { camera } = this.opts;
    camera.updateMatrixWorld();
    const sees = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)), box = new THREE.Box3();
    const mask = this.mask.image.data as Uint8Array;
    return (x, z) => {
      if (mask[Math.round((z - Z_MIN) / TILE_SIZE_M) * GRID.cols + Math.round((x - GRID.xMin) / TILE_SIZE_M)]) return false;
      const y = this.heightAt(x + TILE_SIZE_M / 2, z + TILE_SIZE_M / 2) ?? 0;
      box.min.set(x, y - RELIEF_M, z); box.max.set(x + TILE_SIZE_M, y + RELIEF_M, z + TILE_SIZE_M);
      return sees.intersectsBox(box);
    };
  }

  private async sharpen(b: Block): Promise<void> {
    this.asking.add(b.key);
    try {
      const t = await picture(`${this.dir}${b.key}.webp`);
      b.sharp = t; b.mesh.material.map = t;
      // the block that was looked at longest ago gives its picture up
      const held = this.blocks.filter((o) => o.sharp).sort((p, q) => p.used - q.used);
      while (held.length > this.opts.maxSharp) this.blur(held.shift()!);
    } catch (e) { b.notBefore = this.lost(`valley overview ${b.key}`, e); } finally { this.asking.delete(b.key); }
  }

  private blur(b: Block): void {
    b.mesh.material.map = b.base;
    b.sharp!.dispose(); b.sharp = undefined;
  }

  /** Ask again for what did not come, at the next `update`. */
  retry(): void { this.startAt = 0; for (const b of this.blocks) b.notBefore = 0; }

  dispose(): void {
    for (const b of this.blocks) { if (b.sharp) this.blur(b); b.base.dispose(); b.mesh.geometry.dispose(); b.mesh.material.dispose(); }
    this.blocks = [];
    this.margin.clear();
    this.mask.dispose();
    this.group.removeFromParent();
  }
}
