/**
 * One tile's printed page: the page mesh (the heightfield, lowered under a hill), the stepped contour relief, and the
 * page material with this tile's textures. Roads, river and markings are not meshes: they are drawn into the page.
 */
import * as THREE from 'three';
import { BASE_ELEVATION_M, HEIGHTMAP_N, HEIGHT_STEP } from '@ktm/geo';
import type { Nav } from '@ktm/schema';
import { buildRoadMarkings } from '../../world/roadMarkings.ts';
import type { PaperTextures } from '../lib/paperkit-3d.js';
import { type Relief } from './contour.ts';
import { computeRelief } from './relief.ts';
import { coverTextures } from './cover.ts';
import { markingTris, layerOf, trianglesXZ } from './geometry.ts';
import { drawMasks, type MaskImage, type MaskInputs } from './masks.ts';
import { createPageMaterial } from './pageMaterial.ts';

const N = HEIGHTMAP_N;

/** Mask resolution (px per tile side) by level of detail: full detail prints sharp roads, the ring beyond it needs far less. */
export const MASK_PX = { 0: { roads: 2048, foot: 1024 }, 1: { roads: 1024, foot: 512 }, 2: { roads: 0, foot: 512 } } as const;

export interface PageInput {
  id: string; lod: 0 | 1 | 2; zone: string;
  /** Terrain heights (m above sea level, N x N) of this tile and `neighbour(dc, dr)` of the surrounding tiles, when known. */
  height: Float32Array;
  neighbour: (dc: number, dr: number) => Float32Array | undefined;
  /** terrain.glb vertex tints (N x N rgb triplets, linear). */
  tints: ArrayLike<number>;
  /** Loaded model files, in tile-local space (not yet added to the scene). */
  roads?: THREE.Object3D; water?: THREE.Object3D; buildings?: THREE.Object3D; nav?: Nav;
  paper: PaperTextures;
  /** Tile-local metres (x, z) where the ground is flat by decree (an airfield): no contour hill is printed there. */
  flat?: (x: number, z: number) => boolean;
}

export interface PageStats { maskMs: number; buildMs: number; hillLayers: number; roadTris: number; maskPx: number }

export interface TilePage {
  group: THREE.Group;
  relief: Relief;
  stats: PageStats;
  /** Metres to add to the smooth surface height at tile-local (x, z) to stand on the printed step there (0 off the hills). */
  stepOffset(x: number, z: number): number;
  dispose(): void;
}


let blank: THREE.DataTexture | undefined;
/** One black texel, shared by every tile that has nothing to draw in a mask. */
function blankTexture(): THREE.DataTexture {
  if (!blank) { blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true; }
  return blank;
}

function dataTexture(data: Uint8Array): THREE.DataTexture {
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

/** A mask as a texture: bilinear + mipmaps (the shader sharpens the edges and reads the blurred levels), pixels given back once on the GPU. */
function maskTexture(img: MaskImage): THREE.Texture {
  const t = img instanceof HTMLCanvasElement ? new THREE.CanvasTexture(img) : new THREE.Texture(img);
  t.flipY = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  // a tile's two masks are up to 20 MB: free the CPU side once uploaded
  t.onUpdate = () => { if (img instanceof HTMLCanvasElement) img.width = img.height = 1; else img.close(); t.onUpdate = () => {}; };
  t.needsUpdate = true;
  return t;
}

export async function buildPage(inp: PageInput): Promise<TilePage> {
  const t0 = performance.now();
  const h = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) h[i] = inp.height[i]! - BASE_ELEVATION_M;
  // the relief (a tenth of a second of arithmetic) and the masks are drawn in workers, side by side
  let flat: Uint8Array | undefined;
  if (inp.flat) for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (inp.flat(c * HEIGHT_STEP, r * HEIGHT_STEP)) { flat ??= new Uint8Array(N * N); flat[r * N + c] = 1; }
  const neighbours: (Float32Array | undefined)[] = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) neighbours.push(dr === 0 && dc === 0 ? undefined : inp.neighbour(dc, dr));
  const reliefP = computeRelief({ h, height: inp.height as Float32Array, neighbours, flat, n: N, cellM: HEIGHT_STEP });

  // ---- masks
  const px = MASK_PX[inp.lod];
  const nav = inp.nav;
  const marks: number[] = [];
  if (nav) { const m = buildRoadMarkings(nav, inp.height); marks.push(...markingTris(m.dash), ...markingTris(m.zebra)); }
  const masks: MaskInputs = {
    asphalt: trianglesXZ(inp.roads, (m) => layerOf(m) === 'asphalt'),
    dirt: trianglesXZ(inp.roads, (m) => layerOf(m) === 'unpaved' || layerOf(m) === 'path'),
    marks: Float32Array.from(marks),
    water: trianglesXZ(inp.water, () => true),
    roofs: trianglesXZ(inp.buildings, (m) => layerOf(m) === 'roofs'),
  };
  // water edges are seen close up: a tile with water draws mask 2 at the roads' resolution, else at the footprints' (a blur only)
  const size2 = masks.water!.length ? Math.max(px.foot, px.roads) : px.foot;
  const [relief, drawn] = await Promise.all([reliefP, drawMasks(px.roads ? masks : { ...masks, asphalt: undefined, dirt: undefined, marks: undefined }, px.roads || 1, size2)]);

  // ---- the page mesh: the heightfield (lowered under a hill), the pipeline's triangles
  const pos = new Float32Array(N * N * 3), nor = new Float32Array(N * N * 3), uv = new Float32Array(N * N * 2);
  const Y = (r: number, c: number) => relief.pageY[Math.min(Math.max(r, 0), N - 1) * N + Math.min(Math.max(c, 0), N - 1)]!;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const i = r * N + c, x = c * HEIGHT_STEP, z = r * HEIGHT_STEP;
    pos[i * 3] = x; pos[i * 3 + 1] = Y(r, c); pos[i * 3 + 2] = z;
    const nx = (Y(r, c - 1) - Y(r, c + 1)) / (2 * HEIGHT_STEP), nz = (Y(r - 1, c) - Y(r + 1, c)) / (2 * HEIGHT_STEP), l = Math.hypot(nx, 1, nz);
    nor[i * 3] = nx / l; nor[i * 3 + 1] = 1 / l; nor[i * 3 + 2] = nz / l;
    uv[i * 2] = x / 10; uv[i * 2 + 1] = z / 10;
  }
  const idx = new Uint32Array((N - 1) * (N - 1) * 6);
  let o = 0;
  for (let r = 0; r + 1 < N; r++) for (let c = 0; c + 1 < N; c++) {
    const a = r * N + c, b = a + 1, d = a + N, e = d + 1;
    idx[o++] = a; idx[o++] = d; idx[o++] = b; idx[o++] = b; idx[o++] = d; idx[o++] = e;
  }
  const page = new THREE.BufferGeometry();
  page.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  page.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  page.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  for (const name of ['aKind', 'aLevel', 'aWallV']) page.setAttribute(name, new THREE.BufferAttribute(new Float32Array(N * N), 1));
  page.setIndex(new THREE.BufferAttribute(idx, 1));

  const cover = coverTextures(inp.tints, N);
  const tex = [dataTexture(cover.t0), dataTexture(cover.t1)];
  const m1 = drawn.mask1 ? maskTexture(drawn.mask1) : blankTexture();
  const m2 = drawn.mask2 ? maskTexture(drawn.mask2) : blankTexture();
  const material = createPageMaterial(inp.paper, {
    mask1: m1, mask2: m2, cover0: tex[0]!, cover1: tex[1]!, core: inp.zone.endsWith('-core') ? 1 : 0,
    hasRoads: drawn.mask1 ? 1 : 0, hasFootprints: masks.roofs!.length ? 1 : 0, hasWater: masks.water!.length ? 1 : 0, mask2Lod: Math.log2(size2 / 1024),
  });

  const group = new THREE.Group(); group.name = 'page';
  group.userData.cover = cover; // for the capture hook's debugging
  const pageMesh = new THREE.Mesh(page, material); pageMesh.name = 'terrain'; pageMesh.receiveShadow = true;
  group.add(pageMesh);
  let reliefGeo: THREE.BufferGeometry | undefined;
  if (relief.hasHill) {
    const m = relief.mesh;
    reliefGeo = new THREE.BufferGeometry();
    reliefGeo.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
    reliefGeo.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
    const ruv = new Float32Array((m.positions.length / 3) * 2);
    for (let i = 0; i < m.positions.length / 3; i++) { ruv[i * 2] = m.positions[i * 3]! / 10; ruv[i * 2 + 1] = m.positions[i * 3 + 2]! / 10; }
    reliefGeo.setAttribute('uv', new THREE.BufferAttribute(ruv, 2));
    reliefGeo.setAttribute('aKind', new THREE.BufferAttribute(m.kind, 1));
    reliefGeo.setAttribute('aLevel', new THREE.BufferAttribute(m.level, 1));
    reliefGeo.setAttribute('aWallV', new THREE.BufferAttribute(m.wallV, 1));
    reliefGeo.setIndex(new THREE.BufferAttribute(m.indices, 1));
    const rm = new THREE.Mesh(reliefGeo, material); rm.name = 'relief'; rm.castShadow = true; rm.receiveShadow = true;
    group.add(rm);
  }

  const stats: PageStats = { maskMs: drawn.ms, buildMs: performance.now() - t0, hillLayers: relief.layers, roadTris: (masks.asphalt!.length + masks.dirt!.length) / 6, maskPx: px.roads };
  return {
    group, relief, stats,
    stepOffset(x, z) {
      const y = relief.visualY(x, z);
      if (y === undefined) return 0;
      const fx = Math.min(Math.max(x / HEIGHT_STEP, 0), N - 1), fz = Math.min(Math.max(z / HEIGHT_STEP, 0), N - 1);
      const c = Math.min(Math.floor(fx), N - 2), r = Math.min(Math.floor(fz), N - 2), tx = fx - c, tz = fz - r;
      const A = r * N + c, B = A + 1, D = A + N, E = D + 1;
      const hh = tx + tz <= 1 ? h[A]! + (h[B]! - h[A]!) * tx + (h[D]! - h[A]!) * tz : h[E]! + (h[D]! - h[E]!) * (1 - tx) + (h[B]! - h[E]!) * (1 - tz);
      return y - hh;
    },
    dispose() {
      page.dispose(); reliefGeo?.dispose(); material.dispose();
      for (const t of tex) t.dispose();
      if (m1 !== blank) m1.dispose();
      if (m2 !== blank) m2.dispose();
    },
  };
}
