/**
 * Dressing a tile's buildings in paper: find the buildings in the two merged meshes (walls and roofs), pick each one's
 * print variant (neighbours differ), and write the per-vertex attributes the materials read: the variant, the eave
 * height, the building's base, the way it faces XXa seed, and its rise and fold start times.
 */
import * as THREE from 'three';
import { groupBuildings, type BuildingGroup, type Grouping } from './groups.ts';
import { CURVE_END_S, foldDelays, maxOf, riseDelays, RISE_TAIL_S } from './rise.ts';
import { VARIANTS } from './prints.ts';

/** Fold start of a building that is not folding (far beyond any game time). */
export const NEVER = 1e9;

export interface BuiltTile {
  walls?: THREE.Mesh;
  roofs?: THREE.Mesh;
  grouping: Grouping;
  /** Tile origin in world metres: centres below are tile-local. */
  originX: number; originZ: number;
  variants: Uint8Array;
  seeds: Float32Array;
  /** Delays (seconds after the gesture starts) of the current rise and the fold that undoes it. */
  riseDelay: Float32Array;
  foldDelay: Float32Array;
  /** The latest end of the current gesture, in rise-clock seconds (dispose a folded tile after it). */
  endsAt: number;
  folding: boolean;
}

const hash01 = (a: number, b: number): number => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/**
 * A print variant (0..VARIANTS-1) per building: a hash of its place, then nudged so that no two buildings of the same
 * style within ~30 m share one when another variant is free (twins stay apart).
 */
export function chooseVariants(groups: readonly BuildingGroup[]): { variants: Uint8Array; seeds: Float32Array } {
  const variants = new Uint8Array(groups.length), seeds = new Float32Array(groups.length);
  const CELL = 30;
  const grid = new Map<string, number[]>(); // style|cx|cz -> counts per variant
  const key = (s: number, i: number, j: number) => `${s}|${i}|${j}`;
  groups.forEach((g, id) => {
    const seed = hash01(g.cx, g.cz);
    seeds[id] = seed;
    const ci = Math.floor(g.cx / CELL), cj = Math.floor(g.cz / CELL);
    const counts = new Array<number>(VARIANTS).fill(0);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const c = grid.get(key(g.style, ci + di, cj + dj));
      if (c) for (let v = 0; v < VARIANTS; v++) counts[v]! += c[v]!;
    }
    const start = Math.floor(seed * VARIANTS);
    let best = start;
    for (let k = 0; k < VARIANTS; k++) { const v = (start + k) % VARIANTS; if (counts[v]! < counts[best]!) best = v; }
    variants[id] = best;
    const own = grid.get(key(g.style, ci, cj)) ?? new Array<number>(VARIANTS).fill(0);
    own[best]!++;
    grid.set(key(g.style, ci, cj), own);
  });
  return { variants, seeds };
}

/** Tell walls from roofs: roof triangles face up. */
function classify(meshes: THREE.Mesh[]): { walls?: THREE.Mesh; roofs?: THREE.Mesh } {
  let walls: THREE.Mesh | undefined, roofs: THREE.Mesh | undefined;
  for (const m of meshes) {
    const n = m.geometry.getAttribute('normal');
    if (!n || n.count === 0) continue;
    if (Math.abs(n.getY(0)) > 0.5) roofs ??= m; else walls ??= m;
  }
  return { walls, roofs };
}

/** Group the buildings of a loaded `buildings.glb` (already updateMatrixWorld'ed relative to `root`). */
export function bakeTile(meshes: THREE.Mesh[], originX: number, originZ: number): BuiltTile | undefined {
  const { walls, roofs } = classify(meshes);
  if (!walls && !roofs) return undefined;
  const grouping = groupBuildings(walls && { geometry: walls.geometry, matrix: walls.matrixWorld }, roofs && { geometry: roofs.geometry, matrix: roofs.matrixWorld });
  const { variants, seeds } = chooseVariants(grouping.groups);
  const n = grouping.groups.length;
  const built: BuiltTile = {
    walls, roofs, grouping, originX, originZ, variants, seeds,
    riseDelay: new Float32Array(n), foldDelay: new Float32Array(n), endsAt: 0, folding: false,
  };
  for (const m of [walls, roofs]) {
    if (!m) continue;
    const count = m.geometry.getAttribute('position').count;
    m.geometry.setAttribute('_bld', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
    m.geometry.setAttribute('_bhg', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
    // folded buildings lie outside the flat bounding sphere: pad it so a lying wall is never culled
    m.geometry.computeBoundingSphere();
    const s = m.matrixWorld.getMaxScaleOnAxis() || 1;
    if (m.geometry.boundingSphere) m.geometry.boundingSphere.radius += 60 / s;
    m.userData.paperBuildings = true;
  }
  writeStatic(built);
  return built;
}

/** Variant, eave height, base and seed: the print and the hinge geometry do not change with the focus or the time. */
function writeStatic(b: BuiltTile): void {
  const { groups, wallIds, roofIds } = b.grouping;
  for (const [m, ids] of [[b.walls, wallIds], [b.roofs, roofIds]] as const) {
    if (!m) continue;
    const bld = m.geometry.getAttribute('_bld') as THREE.BufferAttribute, bhg = m.geometry.getAttribute('_bhg') as THREE.BufferAttribute;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i]!, g = groups[id]!;
      bld.array[i * 4] = b.variants[id]!; bld.array[i * 4 + 1] = g.height; bld.array[i * 4 + 2] = NEVER; bld.array[i * 4 + 3] = NEVER;
      bhg.array[i * 4] = g.baseY; bhg.array[i * 4 + 3] = b.seeds[id]!;
    }
    bld.needsUpdate = true; bhg.needsUpdate = true;
  }
}

function writeTimes(b: BuiltTile, riseStart: Float32Array | number[], foldStart: Float32Array | number[]): void {
  const { wallIds, roofIds } = b.grouping;
  for (const [m, ids] of [[b.walls, wallIds], [b.roofs, roofIds]] as const) {
    if (!m) continue;
    const bld = m.geometry.getAttribute('_bld') as THREE.BufferAttribute;
    for (let i = 0; i < ids.length; i++) { const id = ids[i]!; bld.array[i * 4 + 2] = riseStart[id]!; bld.array[i * 4 + 3] = foldStart[id]!; }
    bld.needsUpdate = true;
  }
}

/** World-space footprint centres of a tile's buildings. */
export function worldCentres(b: BuiltTile): { cx: number; cz: number }[] {
  return b.grouping.groups.map((g) => ({ cx: b.originX + g.cx, cz: b.originZ + g.cz }));
}

/**
 * Lay the tile flat and start it rising at `now` (rise-clock seconds): the building nearest (focusX, focusZ) first, the
 * rest in the order of distance, `base` seconds later for a tile that is farther from the hero than the tile he stands on.
 */
export function armRise(b: BuiltTile, focusX: number, focusZ: number, now: number, base = 0): void {
  b.riseDelay = riseDelays(worldCentres(b), focusX, focusZ);
  b.foldDelay = foldDelays(b.riseDelay);
  const start = Float32Array.from(b.riseDelay, (d) => now + base + d);
  writeTimes(b, start, new Float32Array(start.length).fill(NEVER));
  b.endsAt = now + base + maxOf(b.riseDelay) + RISE_TAIL_S;
  b.folding = false;
}

/** Fold the tile away, the building that rose last first; returns the rise-clock time at which the last one has landed. */
export function armFold(b: BuiltTile, now: number): number {
  const n = b.grouping.groups.length;
  const rise = new Float32Array(n).fill(-NEVER);
  const fold = Float32Array.from(b.foldDelay.length === n ? b.foldDelay : new Float32Array(n), (d) => now + d);
  writeTimes(b, rise, fold);
  b.folding = true;
  b.endsAt = now + maxOf(fold.map((f) => f - now)) + CURVE_END_S;
  return b.endsAt;
}

/** Everything upright and still (a tile that is not streamed in: far ring, tests). */
export function armStanding(b: BuiltTile): void {
  const n = b.grouping.groups.length;
  writeTimes(b, new Float32Array(n).fill(-NEVER), new Float32Array(n).fill(NEVER));
  b.folding = false; b.endsAt = 0;
}
