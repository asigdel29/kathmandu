/**
 * One tile's printed page: the page mesh (the heightfield, lowered under a hill), the stepped contour relief, and the
 * page material with this tile's textures. Roads, river and markings are not meshes: they are drawn into the page.
 */
import * as THREE from 'three';
import { BASE_ELEVATION_M, HEIGHTMAP_N, HEIGHT_STEP } from '@ktm/geo';
import type { Nav } from '@ktm/schema';
import { buildRoadMarkings } from '../../world/roadMarkings.ts';
import type { PaperTextures } from '../lib/paperkit-3d.js';
import { CONTOUR_STEP_M, type Relief } from './contour.ts';
import { computeRelief } from './relief.ts';
import { coverTexturesSliced } from './cover.ts';
import { markingTris, layerOf, trianglesXZ } from './geometry.ts';
import { drawMasks, type MaskImage, type MaskInputs } from './masks.ts';
import { unpackMask } from './maskPack.ts';
import { createPageMaterial } from './pageMaterial.ts';

const N = HEIGHTMAP_N;

/** Mask resolution (px per tile side) by level of detail: full detail prints sharp roads, the ring beyond it needs far less. */
export const MASK_PX = { 0: { roads: 2048, foot: 1024 }, 1: { roads: 1024, foot: 512 }, 2: { roads: 0, foot: 512 } } as const;

export interface PageInput {
  id: string; lod: 0 | 1 | 2; zone: string;
  /** Terrain heights (m above sea level, N x N) of this tile and `neighbour(di, dj)` of the surrounding tiles (grid offsets: j grows north), when known. */
  height: Float32Array;
  neighbour: (di: number, dj: number) => Float32Array | undefined;
  /** terrain.glb vertex tints (N x N rgb triplets, linear). */
  tints: ArrayLike<number>;
  /** Loaded model files, in tile-local space (not yet added to the scene). */
  roads?: THREE.Object3D; water?: THREE.Object3D; buildings?: THREE.Object3D; nav?: Nav;
  paper: PaperTextures;
  /** Tile-local metres (x, z) where the ground is flat by decree (an airfield): no contour hill is printed there. */
  flat?: (x: number, z: number) => boolean;
  /** Called between the phases of the build once a few milliseconds are spent (the loader gives it a frame back); default: build in one go. */
  pause?: () => Promise<void>;
}

/** Milliseconds one frame gives a page build before it lets the frame go. */
const PAGE_SLICE_MS = 4;

export interface PageStats { maskMs: number; buildMs: number; hillLayers: number; roadTris: number; maskPx: number }

export interface TilePage {
  group: THREE.Group;
  relief: Relief;
  stats: PageStats;
  /**
   * Metres from the terrain triangles to `groundY` at tile-local (x, z): what sets the feet of a figure, and a prop's own
   * height (the pipeline takes it from those triangles), on the printed ground. 0 away from the hills.
   */
  stepOffset(x: number, z: number): number;
  /** Height of the printed ground at tile-local (x, z): the higher of the step top there and the page sheet, which slopes down at a hill foot. */
  groundY(x: number, z: number): number;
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

/**
 * A mask as a texture: bilinear + mipmaps (the shader sharpens the edges and reads the blurred levels). A packed mask is
 * unpacked each time the renderer sends it (when its tile first comes into view, and again after a restored context) and
 * nothing of the unpacked texels is kept; a canvas gives its pixels back once on the GPU.
 * Both masks are two bytes a texel on the GPU, half of RGBA8: mask 2 keeps the two channels it draws in, mask 1 keeps its three
 * with five bits of coverage each.
 */
export function maskTexture(img: MaskImage, format: THREE.PixelFormat, type: THREE.TextureDataType = THREE.UnsignedByteType): THREE.Texture {
  let t: THREE.Texture;
  if ('runs' in img) {
    t = new THREE.DataTexture(null, img.size, img.size);
    Object.defineProperty(t.image, 'data', { get: () => {
      const words = unpackMask(img);
      return type === THREE.UnsignedByteType ? new Uint8Array(words.buffer) : words;
    } });
  } else {
    t = new THREE.CanvasTexture(img);
    // a tile's two masks are up to 20 MB: free the CPU side once uploaded
    t.onUpdate = () => { img.width = img.height = 1; t.onUpdate = () => {}; };
  }
  t.format = format; t.type = type;
  t.flipY = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

let hillDepth: THREE.MeshDepthMaterial | undefined;
/**
 * The depth material of the page's shadow pass. Only the hills cast shadows: the page's own triangles are sent outside the
 * clip volume (`aCast` is 0 on them), so the one mesh that holds both draws the same shadows the hills drew when they were a mesh of their own.
 */
function hillDepthMaterial(): THREE.MeshDepthMaterial {
  if (hillDepth) return hillDepth;
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aCast;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nif ( aCast < 0.5 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );');
  };
  m.customProgramCacheKey = () => 'paper-page-hill-depth-v1';
  return (hillDepth = m);
}

export async function buildPage(inp: PageInput): Promise<TilePage> {
  const t0 = performance.now();
  let mark = t0;
  const slice = async (): Promise<void> => { if (inp.pause && performance.now() - mark > PAGE_SLICE_MS) { await inp.pause(); mark = performance.now(); } };
  const h = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) h[i] = inp.height[i]! - BASE_ELEVATION_M;
  // the relief (a tenth of a second of arithmetic) and the masks are drawn in workers, side by side
  let flat: Uint8Array | undefined;
  const F = N + 2; // the tile and one ring of points around it
  if (inp.flat) for (let r = 0; r < F; r++) { for (let c = 0; c < F; c++) if (inp.flat((c - 1) * HEIGHT_STEP, (r - 1) * HEIGHT_STEP)) { flat ??= new Uint8Array(F * F); flat[r * F + c] = 1; } await slice(); }
  const neighbours: (Float32Array | undefined)[] = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) neighbours.push(dr === 0 && dc === 0 ? undefined : inp.neighbour(dc, -dr)); // rows run south, j runs north
  const reliefP = computeRelief({ h, height: inp.height as Float32Array, neighbours, flat, n: N, cellM: HEIGHT_STEP });

  // ---- masks
  const px = MASK_PX[inp.lod];
  const nav = inp.nav;
  const marks: number[] = [];
  await slice();
  if (nav) { const m = buildRoadMarkings(nav, inp.height); marks.push(...markingTris(m.dash), ...markingTris(m.zebra)); }
  await slice();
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
  // After the grid comes a skirt: the border's points once more, one step lower. A tile built before its neighbour's heights
  // arrived can put the shared edge higher than the neighbour does; the skirt closes that slit. Below ground otherwise.
  const rim: number[] = []; // the border's vertices, once round, so every skirt face looks out of the tile
  for (let i = 0; i < N - 1; i++) rim[i] = i, rim[N - 1 + i] = i * N + N - 1, rim[2 * (N - 1) + i] = N * N - 1 - i, rim[3 * (N - 1) + i] = (N - 1 - i) * N;
  const nPage = N * N + rim.length;
  const pos = new Float32Array(nPage * 3), nor = new Float32Array(nPage * 3), uv = new Float32Array(nPage * 2);
  const Y = (r: number, c: number) => relief.pageY[Math.min(Math.max(r, 0), N - 1) * N + Math.min(Math.max(c, 0), N - 1)]!;
  for (let r = 0; r < N; r++) { if (!(r & 15)) await slice(); for (let c = 0; c < N; c++) {
    const i = r * N + c, x = c * HEIGHT_STEP, z = r * HEIGHT_STEP;
    pos[i * 3] = x; pos[i * 3 + 1] = Y(r, c); pos[i * 3 + 2] = z;
    const nx = (Y(r, c - 1) - Y(r, c + 1)) / (2 * HEIGHT_STEP), nz = (Y(r - 1, c) - Y(r + 1, c)) / (2 * HEIGHT_STEP), l = Math.hypot(nx, 1, nz);
    nor[i * 3] = nx / l; nor[i * 3 + 1] = 1 / l; nor[i * 3 + 2] = nz / l;
    uv[i * 2] = x / 10; uv[i * 2 + 1] = z / 10;
  } }
  rim.forEach((v, i) => {
    const s = N * N + i;
    pos.set([pos[v * 3]!, pos[v * 3 + 1]! - CONTOUR_STEP_M, pos[v * 3 + 2]!], s * 3);
    nor.set(nor.subarray(v * 3, v * 3 + 3), s * 3);
    uv.set(uv.subarray(v * 2, v * 2 + 2), s * 2);
  });
  await slice();
  const idx = new Uint32Array((N - 1) * (N - 1) * 6 + rim.length * 6);
  let o = 0;
  for (let r = 0; r + 1 < N; r++) for (let c = 0; c + 1 < N; c++) {
    const a = r * N + c, b = a + 1, d = a + N, e = d + 1;
    idx[o++] = a; idx[o++] = d; idx[o++] = b; idx[o++] = b; idx[o++] = d; idx[o++] = e;
  }
  rim.forEach((a, i) => {
    const j = (i + 1) % rim.length, b = rim[j]!, sa = N * N + i, sb = N * N + j;
    idx[o++] = a; idx[o++] = b; idx[o++] = sa; idx[o++] = b; idx[o++] = sb; idx[o++] = sa;
  });
  // One geometry draws the page and the hills on it (they share the material): the page's vertices first, the hills' after, the
  // hills' marked in `aCast` (only they cast shadows: see the depth material below). One draw call for the whole tile's ground.
  const hill = relief.hasHill ? relief.mesh : undefined;
  const nHill = hill ? hill.positions.length / 3 : 0, total = nPage + nHill;
  const page = new THREE.BufferGeometry();
  const all = (page_: Float32Array, hill_: ArrayLike<number> | undefined, size: number): Float32Array => {
    if (!hill_) return page_;
    const out = new Float32Array(total * size); out.set(page_); out.set(hill_ as ArrayLike<number>, nPage * size); return out;
  };
  const hillUv = hill ? new Float32Array(nHill * 2) : undefined;
  if (hill && hillUv) for (let i = 0; i < nHill; i++) { hillUv[i * 2] = hill.positions[i * 3]! / 10; hillUv[i * 2 + 1] = hill.positions[i * 3 + 2]! / 10; }
  page.setAttribute('position', new THREE.BufferAttribute(all(pos, hill?.positions, 3), 3));
  page.setAttribute('normal', new THREE.BufferAttribute(all(nor, hill?.normals, 3), 3));
  page.setAttribute('uv', new THREE.BufferAttribute(all(uv, hillUv, 2), 2));
  page.setAttribute('aKind', new THREE.BufferAttribute(all(new Float32Array(nPage), hill?.kind, 1), 1));
  page.setAttribute('aLevel', new THREE.BufferAttribute(all(new Float32Array(nPage), hill?.level, 1), 1));
  page.setAttribute('aWallV', new THREE.BufferAttribute(all(new Float32Array(nPage), hill?.wallV, 1), 1));
  if (hill) {
    const cast = new Float32Array(total); cast.fill(1, nPage);
    page.setAttribute('aCast', new THREE.BufferAttribute(cast, 1));
  }
  if (hill) {
    const both = new Uint32Array(idx.length + hill.indices.length);
    both.set(idx);
    for (let i = 0, o2 = idx.length; i < hill.indices.length; i++) both[o2 + i] = hill.indices[i]! + nPage;
    page.setIndex(new THREE.BufferAttribute(both, 1));
  } else page.setIndex(new THREE.BufferAttribute(idx, 1));

  await slice();
  const cover = await coverTexturesSliced(inp.tints, N, slice);
  await slice();
  const tex = [dataTexture(cover.t0), dataTexture(cover.t1)];
  const m1 = drawn.mask1 ? maskTexture(drawn.mask1, THREE.RGBAFormat, THREE.UnsignedShort5551Type) : blankTexture();
  const m2 = drawn.mask2 ? maskTexture(drawn.mask2, THREE.RGFormat) : blankTexture();
  const material = createPageMaterial(inp.paper, {
    mask1: m1, mask2: m2, cover0: tex[0]!, cover1: tex[1]!, core: inp.zone.endsWith('-core') ? 1 : 0,
    hasRoads: drawn.mask1 ? 1 : 0, hasFootprints: masks.roofs!.length ? 1 : 0, hasWater: masks.water!.length ? 1 : 0, mask2Lod: Math.log2(size2 / 1024),
  });

  const group = new THREE.Group(); group.name = 'page';
  group.userData.cover = cover; // for the capture hook's debugging
  const pageMesh = new THREE.Mesh(page, material); pageMesh.name = 'terrain'; pageMesh.receiveShadow = true;
  if (hill) { pageMesh.castShadow = true; pageMesh.customDepthMaterial = hillDepthMaterial(); }
  group.add(pageMesh);

  /** A vertex field on the triangles the page is drawn with (flat where a triangle is flat), at tile-local (x, z), clamped to the tile. */
  const onTriangles = (f: Float32Array, x: number, z: number): number => {
    const fx = Math.min(Math.max(x / HEIGHT_STEP, 0), N - 1), fz = Math.min(Math.max(z / HEIGHT_STEP, 0), N - 1);
    const c = Math.min(Math.floor(fx), N - 2), r = Math.min(Math.floor(fz), N - 2), tx = fx - c, tz = fz - r;
    const A = r * N + c, B = A + 1, D = A + N, E = D + 1;
    return tx + tz <= 1 ? f[A]! + (f[B]! - f[A]!) * tx + (f[D]! - f[A]!) * tz : f[E]! + (f[D]! - f[E]!) * (1 - tx) + (f[B]! - f[E]!) * (1 - tz);
  };
  // the sheet can stand above a step top at a hill's edge, where it still rises to the open ground beside it
  const groundY = (x: number, z: number): number => Math.max(relief.visualY(x, z) ?? -Infinity, onTriangles(relief.pageY, x, z));
  const stats: PageStats = { maskMs: drawn.ms, buildMs: performance.now() - t0, hillLayers: relief.layers, roadTris: (masks.asphalt!.length + masks.dirt!.length) / 6, maskPx: px.roads };
  return {
    group, relief, stats,
    stepOffset: (x, z) => groundY(x, z) - onTriangles(h, x, z),
    groundY,
    dispose() {
      page.dispose(); material.dispose();
      for (const t of tex) t.dispose();
      if (m1 !== blank) m1.dispose();
      if (m2 !== blank) m2.dispose();
    },
  };
}
