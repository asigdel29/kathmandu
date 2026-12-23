/**
 * Standing water on a hero site (`site.water` in a paper recipe): the terrain under it is cut under the water as each
 * tile's heights arrive (just under it in open water, deeper next to a steep bank so that the shore lands on the
 * outline rather than on the 12.5 m grid), no contour card is printed on it or along its shore, the tile's own water
 * print is left out there (the hero draws it) and the boats float at its level. The hero's level sheet of water
 * (landmarks/water.ts) then lies on a bed under it whatever the ground model under the lake does (the 8 m card layers
 * and the smooth heightfield of a lake among hills both cross the water level otherwise).
 *
 * Pure functions of the manifest and a tile's heights: every consumer of a tile's heights (the page, the contour relief
 * of its neighbours, the walk, the print worker) reads the cut grid. A sample on a tile border is cut by the same rule
 * in both tiles that hold it, so the seam stays closed. A manifest with no water gives the heights back untouched.
 * Only ground inside the outline moves: the tile's buildings and props outside it keep the ground they were built on.
 */
import * as THREE from 'three';
import { BASE_ELEVATION_M, HEIGHTMAP_N, lonLatToLocal, TILE_SIZE_M, tileOrigin, type TileId } from '@ktm/geo';
import type { ManifestHero } from '@ktm/schema';

type Pt = [number, number];
/** The height grid's spacing, m (12.5). */
const HEIGHT_STEP = TILE_SIZE_M / (HEIGHTMAP_N - 1);

/** The cut ground lies this far under the water surface, m. */
export const WATER_BED_M = 0.5;
/** A sample next to a bank is cut at most this far under the water (the bed under the sheet is never seen). */
export const WATER_SHORE_DEPTH_MAX_M = 20;
/** No contour card stands within this distance of the water (a grid cell and a half): the shore is smooth ground. */
export const WATER_FLAT_MARGIN_M = HEIGHT_STEP * 1.5;

export interface HeroWater { slug: string; ring: Pt[]; elevation: number; box: { x0: number; z0: number; x1: number; z1: number } }

interface WaterRecipe { site?: { water?: { elevation?: unknown; ring?: Pt[] } } }

/** A point of the hero's frame (x east, z south, before its rotation) in world metres: the turn the page under the hero is laid with (frameHeightAt). */
function frameToWorld(hero: { lat: number; lon: number; rotationDeg?: number }): (x: number, z: number) => Pt {
  const a = lonLatToLocal(hero.lon, hero.lat), t = -(hero.rotationDeg ?? 0) * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
  return (x, z) => [a.x + x * c + z * s, a.z - x * s + z * c];
}

/** Even-odd point in ring. */
function pointInRing(p: Pt, ring: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/**
 * The tile's water model (water.glb, tile frame) with the triangles whose middle is on a hero water left out of every
 * mesh's index: the page prints the tile's water from it, and the hero draws that water itself.
 */
export function dryWaterModel(id: TileId, root: THREE.Object3D | undefined, waters: readonly HeroWater[]): void {
  if (!root || !waters.length) return;
  const o = tileOrigin(id), v = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute('position'), index = mesh.geometry.getIndex(), n = index ? index.count : pos.count, keep: number[] = [];
    for (let t = 0; t + 2 < n; t += 3) {
      let x = 0, z = 0;
      for (let k = 0; k < 3; k++) { v.fromBufferAttribute(pos, index ? index.getX(t + k) : t + k).applyMatrix4(mesh.matrixWorld); x += v.x / 3; z += v.z / 3; }
      if (!heroWaterAt(waters, o.x + x, o.z + z)) for (let k = 0; k < 3; k++) keep.push(index ? index.getX(t + k) : t + k);
    }
    if (keep.length < n) mesh.geometry.setIndex(keep);
  });
}

/** What the tile loader asks of the heroes' standing water (world metres; tile ids for a tile's own files). */
export interface TileWater {
  cut(id: TileId, h: Float32Array): Float32Array;
  flat(x: number, z: number): boolean;
  dry(id: TileId, root: THREE.Object3D | undefined): void;
  boats(tris: Float32Array): Float32Array;
}

export function tileWater(heroes: Parameters<typeof heroWaters>[0]): TileWater {
  const w = heroWaters(heroes);
  return { cut: (id, h) => cutUnderWater(id, h, w), flat: (x, z) => waterFlat(w, x, z), dry: (id, root) => dryWaterModel(id, root, w), boats: (t) => levelBoatWater(t, w) };
}

/** The heroes' standing water in world metres. The manifest carries recipes as published: a hero without water gives none. */
export function heroWaters(heroes: Readonly<Record<string, Pick<ManifestHero, 'lat' | 'lon' | 'rotationDeg' | 'paper' | 'footprint'>>>): HeroWater[] {
  const out: HeroWater[] = [];
  for (const slug of Object.keys(heroes).sort()) {
    const h = heroes[slug]!, w = (h.paper as WaterRecipe | undefined)?.site?.water;
    if (!w || typeof w.elevation !== 'number') continue;
    const local = w.ring ?? (h.footprint as Pt[] | undefined);
    if (!local || local.length < 3) continue;
    const f = frameToWorld(h), ring = local.map(([x, z]) => f(x, z));
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    out.push({ slug, ring, elevation: w.elevation, box: { x0, z0, x1, z1 } });
  }
  return out;
}

/** A tile's heights with the ground inside each water outline cut under the water (never raised); `h` itself where no water reaches the tile. */
export function cutUnderWater(id: TileId, h: Float32Array, waters: readonly HeroWater[]): Float32Array {
  if (!waters.length) return h;
  const o = tileOrigin(id), N = HEIGHTMAP_N, M = N - 1, span = M * HEIGHT_STEP;
  let out: Float32Array | undefined;
  for (const w of waters) {
    const b = w.box;
    if (b.x1 < o.x || b.z1 < o.z || b.x0 > o.x + span || b.z0 > o.z + span) continue;
    const E = w.elevation, at = (c: number, r: number): Pt => [o.x + c * HEIGHT_STEP, o.z + r * HEIGHT_STEP];
    const dist = (p: Pt) => { let d2 = Infinity; for (let i = 0; i < w.ring.length; i++) d2 = Math.min(d2, seg2(p[0], p[1], w.ring[i]!, w.ring[(i + 1) % w.ring.length]!)); return Math.sqrt(d2); };
    const c0 = Math.max(0, Math.ceil((b.x0 - o.x) / HEIGHT_STEP)), c1 = Math.min(M, Math.floor((b.x1 - o.x) / HEIGHT_STEP));
    const r0 = Math.max(0, Math.ceil((b.z0 - o.z) / HEIGHT_STEP)), r1 = Math.min(M, Math.floor((b.z1 - o.z) / HEIGHT_STEP));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const k = r * N + c, p = at(c, r);
      if (!pointInRing(p, w.ring)) continue;
      // Just under the water; a sample next to a bank deeper, so that the ground between them meets the water level
      // on the outline and not up to a grid cell inside it. A sample on the tile border only knows the neighbours on
      // its own side: it keeps the plain depth, in both tiles that hold it.
      let depth = WATER_BED_M;
      if (c > 0 && c < M && r > 0 && r < M) {
        const a = dist(p);
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          const q = at(c + dc, r + dr), bank = h[(r + dr) * N + c + dc]! - E;
          if ((dr || dc) && bank > 0 && !pointInRing(q, w.ring)) depth = Math.max(depth, bank * a / Math.max(dist(q), 0.5));
        }
      }
      const bed = E - Math.min(depth, WATER_SHORE_DEPTH_MAX_M);
      if (h[k]! <= bed) continue;
      out ??= h.slice();
      out[k] = Math.min(out[k]!, bed);
    }
  }
  return out ?? h;
}

/** The hero water a world point is on, if any. */
export function heroWaterAt(waters: readonly HeroWater[], x: number, z: number): HeroWater | undefined {
  for (const w of waters) {
    const b = w.box;
    if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && pointInRing([x, z], w.ring)) return w;
  }
  return undefined;
}

/**
 * The tile's water triangles (9 floats each, world x, y, z: what the boats float on) with every triangle whose middle is
 * on a hero water set to that water's surface (world y); `tris` itself where none is.
 */
export function levelBoatWater(tris: Float32Array, waters: readonly HeroWater[]): Float32Array {
  if (!waters.length) return tris;
  let out: Float32Array | undefined;
  for (let i = 0; i + 8 < tris.length; i += 9) {
    const w = heroWaterAt(waters, (tris[i]! + tris[i + 3]! + tris[i + 6]!) / 3, (tris[i + 2]! + tris[i + 5]! + tris[i + 8]!) / 3);
    if (!w) continue;
    out ??= tris.slice();
    out[i + 1] = out[i + 4] = out[i + 7] = w.elevation - BASE_ELEVATION_M;
  }
  return out ?? tris;
}

/** Squared distance from a point to a segment. */
function seg2(x: number, z: number, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2));
  const ex = x - (a[0] + t * dx), ez = z - (a[1] + t * dz);
  return ex * ex + ez * ez;
}

/** On standing water or within WATER_FLAT_MARGIN_M of its edge (world metres): the page prints no contour hill there. */
export function waterFlat(waters: readonly HeroWater[], x: number, z: number): boolean {
  const m = WATER_FLAT_MARGIN_M, m2 = m * m;
  for (const w of waters) {
    const b = w.box;
    if (x < b.x0 - m || x > b.x1 + m || z < b.z0 - m || z > b.z1 + m) continue;
    if (pointInRing([x, z], w.ring)) return true;
    for (let i = 0; i < w.ring.length; i++) if (seg2(x, z, w.ring[i]!, w.ring[(i + 1) % w.ring.length]!) <= m2) return true;
  }
  return false;
}
