/**
 * Everything a full-detail tile's building meshes need worked out before it can stand in the scene, as one pure job over
 * plain arrays: which buildings the walls and roofs make up and their print variants (paper/buildings/bake.ts), and the
 * walls the hero on foot is stopped by (physics/walls.ts). It runs in a worker (`tileWorker.ts`) so a tile that arrives
 * costs the frame loop a copy of its arrays and the placing of what comes back; with no worker `dressInline` runs the
 * same job on the spot.
 */
import * as THREE from 'three';
import { bakeStatic, classifyBuildings, type StaticBake } from '../paper/buildings/bake.ts';
import type { Part } from '../paper/buildings/groups.ts';
import { addMeshWalls } from '../physics/meshWalls.ts';
import { WallBuilder, type GridParts } from '../physics/walls.ts';

type TypedArray = Float32Array | Int32Array | Uint32Array | Int16Array | Uint16Array | Int8Array | Uint8Array;

export interface AttrData { array: TypedArray; itemSize: number; normalized: boolean }
/** One mesh of the tile's buildings as arrays: `matrix` takes it into tile space (where the buildings are grouped), `world` into the world's (where the walls stand). */
export interface MeshData { position: AttrData; index: TypedArray | null; style?: AttrData; uv?: AttrData; matrix: number[]; world: number[] }

export interface DressRequest {
  meshes: MeshData[];
  /** Which of `meshes` are the walls and the roofs of the buildings (-1: none). */
  wallsAt: number; roofsAt: number;
  /** Present when the walls are wanted: the streets of the tile's nav graph (ax, az, bx, bz in world metres, none if the tile has no nav), through which no wall stands. */
  walls?: { streets: ArrayLike<number> };
}

export interface WallParts { segs: Float32Array; parts: GridParts }
export interface DressResult {
  bake?: StaticBake;
  /** The walls (all of them), and those that remain once the streets are cut through (absent when no wall was in a lane). */
  outline?: WallParts; kept?: WallParts;
}

const geometryOf = (m: MeshData): THREE.BufferGeometry => {
  const g = new THREE.BufferGeometry();
  const attr = (a: AttrData) => new THREE.BufferAttribute(a.array, a.itemSize, a.normalized);
  g.setAttribute('position', attr(m.position));
  if (m.style) g.setAttribute('_style', attr(m.style));
  if (m.uv) g.setAttribute('uv', attr(m.uv));
  if (m.index) g.setIndex(new THREE.BufferAttribute(m.index, 1));
  return g;
};

export function runDress(req: DressRequest): DressResult {
  const geos = req.meshes.map(geometryOf);
  const part = (at: number): Part | undefined => (at >= 0 ? { geometry: geos[at]!, matrix: new THREE.Matrix4().fromArray(req.meshes[at]!.matrix) } : undefined);
  const out: DressResult = {};
  if (req.wallsAt >= 0 || req.roofsAt >= 0) out.bake = bakeStatic(part(req.wallsAt), part(req.roofsAt));
  if (req.walls) {
    const b = new WallBuilder();
    req.meshes.forEach((m, i) => addMeshWalls(b, { geometry: geos[i]!, matrixWorld: new THREE.Matrix4().fromArray(m.world) } as unknown as THREE.Mesh));
    const outline = b.grid(), kept = outline.without(req.walls.streets);
    out.outline = { segs: outline.segs, parts: outline.parts() };
    if (kept !== outline) out.kept = { segs: kept.segs, parts: kept.parts() };
  }
  return out;
}

/** The arrays a result owns, for a transfer. */
export function dressBuffers(r: DressResult): ArrayBuffer[] {
  const out: ArrayBuffer[] = [];
  const b = r.bake;
  if (b) {
    out.push(b.grouping.wallIds.buffer as ArrayBuffer, b.grouping.roofIds.buffer as ArrayBuffer, b.variants.buffer as ArrayBuffer, b.seeds.buffer as ArrayBuffer);
    for (const a of [b.walls, b.roofs]) if (a) out.push(a.bld.buffer as ArrayBuffer, a.bhg.buffer as ArrayBuffer);
  }
  for (const w of [r.outline, r.kept]) if (w) out.push(w.segs.buffer as ArrayBuffer, w.parts.start.buffer as ArrayBuffer, w.parts.items.buffer as ArrayBuffer);
  return out;
}

const attrData = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): AttrData => {
  if ((a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) {
    // an interleaved attribute shares its buffer with others: its own values are copied out
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = [a.getX, a.getY, a.getZ, a.getW][k]!.call(a, i);
    return { array: out, itemSize: a.itemSize, normalized: false };
  }
  return { array: (a as THREE.BufferAttribute).array as TypedArray, itemSize: a.itemSize, normalized: a.normalized };
};

/**
 * The job for a tile's building meshes (already laid out relative to their root: `matrixWorld` is tile space). `origin` is
 * the tile's place in the world. `copy`: take the arrays out of the geometry (to send them to a worker, which then owns
 * them); without it they are the geometry's own.
 */
export function dressRequest(meshes: THREE.Mesh[], origin: { x: number; z: number }, wantWalls: { streets: ArrayLike<number> } | undefined, copy: boolean): DressRequest {
  const { walls, roofs } = classifyBuildings(meshes);
  const own = (a: AttrData): AttrData => (copy ? { ...a, array: a.array.slice() as TypedArray } : a);
  const world = new THREE.Matrix4();
  const data = meshes.map((m): MeshData => {
    const g = m.geometry, pos = g.getAttribute('position'), idx = g.index;
    const style = g.getAttribute('_style'), uv = g.getAttribute('uv');
    world.makeTranslation(origin.x, 0, origin.z).multiply(m.matrixWorld);
    return {
      position: own(attrData(pos)), index: idx ? (copy ? (idx.array as TypedArray).slice() as TypedArray : (idx.array as TypedArray)) : null,
      ...(style && (m === walls || m === roofs) ? { style: own(attrData(style)) } : {}), ...(uv && m === walls ? { uv: own(attrData(uv)) } : {}),
      matrix: m.matrixWorld.toArray(), world: world.toArray(),
    };
  });
  return { meshes: data, wallsAt: walls ? meshes.indexOf(walls) : -1, roofsAt: roofs ? meshes.indexOf(roofs) : -1, ...(wantWalls ? { walls: wantWalls } : {}) };
}

/** The buffers of a request made with `copy`, for a transfer. */
export function requestBuffers(r: DressRequest): ArrayBuffer[] {
  const out: ArrayBuffer[] = [];
  for (const m of r.meshes) {
    out.push(m.position.array.buffer as ArrayBuffer);
    if (m.index) out.push(m.index.buffer as ArrayBuffer);
    if (m.style) out.push(m.style.array.buffer as ArrayBuffer);
    if (m.uv) out.push(m.uv.array.buffer as ArrayBuffer);
  }
  return out;
}
