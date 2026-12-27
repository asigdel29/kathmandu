/**
 * The valley overview: one picture of the whole grid (roofs, roads, water, relief) laid over a coarse terrain, drawn wherever a
 * tile is not in. It is what the free camera sees of ground that has not arrived yet and of everything beyond the rings, so the
 * page is never empty. The files are painted by `bun run pipeline overview` (docs/contracts.md section 11): the heights and one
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
/** The overview lies this much under the tiles' ground, so that a tile's edge is never cut by it. */
const DROP_M = 1.5;
/** Past the edge of the grid the ground goes on this far as a mirror image that fades to plain paper, so a view across the edge has no hole. */
const MARGIN_M = 12_000;
/** The print is gone this far past the edge: soon, so that the mirror image is never seen as one. */
const FADE_M = 900;

const Z_MIN = GRID.zMax - GRID.rows * TILE_SIZE_M;
const PER_TILE = TILE_SIZE_M / OVERVIEW_SAMPLE_M;
const WIDE_M = GRID.cols * TILE_SIZE_M, DEEP_M = GRID.rows * TILE_SIZE_M;

interface Block extends OverviewBlock { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>; base: THREE.Texture; x: number; z: number; sharp?: THREE.Texture; used: number }

/** The blocks whose own picture the view wants, nearest first: those within reach of the point it looks at, `max` at most. */
export function wantedBlocks<T extends { x: number; z: number; cols: number; rows: number }>(blocks: readonly T[], at: { x: number; z: number }, dist: number, max: number): T[] {
  if (dist <= 0 || dist > BASE_FROM_M) return [];
  const reach = Math.max(1500, dist * 1.1);
  const off = (b: T) => Math.hypot(Math.max(b.x - at.x, 0, at.x - b.x - b.cols * TILE_SIZE_M), Math.max(b.z - at.z, 0, at.z - b.z - b.rows * TILE_SIZE_M));
  return blocks.map((b) => [b, off(b)] as const).filter(([, d]) => d <= reach).sort((a, b) => a[1] - b[1]).slice(0, max).map(([b]) => b);
}

async function picture(url: string): Promise<THREE.Texture> {
  const bitmap = await tileFile(url, async (r) => createImageBitmap(await r.blob(), { imageOrientation: 'flipY' }));
  if (!bitmap) throw new Error(`${url}: 404`);
  const t = new THREE.Texture(bitmap);
  t.flipY = false; // the bitmap is turned already: a turn at the upload is slow
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export class FarField {
  private group = new THREE.Group();
  /** The mirror images past the edge: for the free camera only, so on foot they never stand before the mountains of the backdrop. */
  private margin = new THREE.Group();
  private blocks: Block[] = [];
  private heights?: Float32Array;
  /** One texel per tile: 255 where the tile's own ground is drawn. */
  private mask = new THREE.DataTexture(new Uint8Array(GRID.cols * GRID.rows), GRID.cols, GRID.rows, THREE.RedFormat);
  private masked = new Set<string>();
  private starting = false;
  private asking = new Set<string>();
  /** When what did not come is asked for again (`performance.now`, ms). */
  private notBefore = 0;
  private tick = 0;
  private readonly dir: string;

  /** `maxSharp`: block pictures held at once (about 5 MB of graphics memory each). */
  constructor(scene: THREE.Scene, base: string, private opts: { maxSharp: number }) {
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
      const [bytes, base] = await Promise.all([
        tileFile(`${this.dir}heights.bin`, (r) => new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()),
        picture(`${this.dir}base.webp`),
      ]);
      if (!bytes) throw new Error('heights.bin: 404');
      this.heights = decodeOverviewHeights(bytes);
      for (const b of overviewBlocks()) this.blocks.push(this.build(b, this.heights, base));
    } catch (e) { this.lost('valley overview', e); } finally { this.starting = false; }
  }

  private lost(what: string, e: unknown): void {
    this.notBefore = performance.now() + RETRY_LATER_MS * (1 + Math.random());
    console.warn(`${what}:`, e instanceof Error ? e.message : e);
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
    return { ...b, mesh, base, x, z, used: 0 };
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

  /** Once per frame: cuts the picture out under the tiles that are in, and fetches the sharper blocks near the view. `viewDist` 0 is the Walk camera, which asks for none. */
  update(target: THREE.Vector3, viewDist: number, loaded: ReadonlyMap<string, unknown>): void {
    this.margin.visible = viewDist > 0;
    let same = loaded.size === this.masked.size;
    if (same) for (const id of loaded.keys()) if (!this.masked.has(id)) { same = false; break; }
    if (!same) {
      const px = this.mask.image.data as Uint8Array;
      px.fill(0);
      this.masked = new Set(loaded.keys());
      for (const id of this.masked) { const { i, j } = parseTileId(id); px[(GRID.rows - 1 - j) * GRID.cols + i] = 255; }
      this.mask.needsUpdate = true;
    }
    if (performance.now() < this.notBefore) return;
    if (!this.blocks.length) { void this.start(); return; }
    const want = wantedBlocks(this.blocks, target, viewDist, this.opts.maxSharp);
    this.tick++;
    for (const b of want) b.used = this.tick;
    for (const b of want) if (!b.sharp && !this.asking.has(b.key) && this.asking.size < MAX_CONCURRENT) void this.sharpen(b);
  }

  private async sharpen(b: Block): Promise<void> {
    this.asking.add(b.key);
    try {
      const t = await picture(`${this.dir}${b.key}.webp`);
      b.sharp = t; b.mesh.material.map = t;
      // the block that was looked at longest ago gives its picture up
      const held = this.blocks.filter((o) => o.sharp).sort((p, q) => p.used - q.used);
      while (held.length > this.opts.maxSharp) this.blur(held.shift()!);
    } catch (e) { this.lost(`valley overview ${b.key}`, e); } finally { this.asking.delete(b.key); }
  }

  private blur(b: Block): void {
    b.mesh.material.map = b.base;
    (b.sharp!.image as ImageBitmap).close(); b.sharp!.dispose(); b.sharp = undefined;
  }

  /** Ask again for what did not come, at the next `update`. */
  retry(): void { this.notBefore = 0; }

  dispose(): void {
    for (const b of this.blocks) { if (b.sharp) this.blur(b); b.base.dispose(); b.mesh.geometry.dispose(); b.mesh.material.dispose(); }
    this.blocks = [];
    this.margin.clear();
    this.mask.dispose();
    this.group.removeFromParent();
  }
}
