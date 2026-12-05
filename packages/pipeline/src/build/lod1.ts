/**
 * The LOD-1 variant of a tile: its buildings as block masses. One block per building, the outer footprint simplified,
 * flat lid (a gable is a lid a little above the eaves, printed as tile), no courtyards, no building too small to read at
 * a distance. Nothing but position, normal and style per vertex travels: the game derives the UVs it needs, and the
 * ground page, roads and water come from the full tile's own files (docs/contracts.md section 10).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import polygonClipping from 'polygon-clipping';
import earcut from 'earcut';
import { LOD1_VERSION } from '@ktm/geo';
import { Lod1Meta } from '@ktm/schema';
import { minAreaOBB } from '../geom/obb.ts';
import { MeshBuilder, shoelaceXZ, type MeshData, type V3 } from '../gltf/mesh.ts';
import { writeGlb } from '../gltf/write.ts';
import { ROOF_PITCH, TILE_ROOF_STYLE, type BuildingInput, type XZ } from './buildings.ts';

/** Footprint outline tolerance, metres: a wobble smaller than this is straightened. */
export const LOD1_TOLERANCE_M = 2;
/** Most corners a block keeps; a footprint over it is straightened further until it fits. */
export const LOD1_MAX_RING = 6;
/** A footprint smaller than this (m², after simplifying) is left out. */
export const LOD1_MIN_AREA_M2 = 40;
/** Bits per position axis over the mesh's bounds (12 over an 800 m tile is 20 cm). */
export const LOD1_POSITION_BITS = 12;

/** Path key of a tile's variant: derived from the full tile's inputs hash and the variant's own version, so the full tile's paths never move with it. */
export function lod1Hash(inputsHash: string, version: number = LOD1_VERSION): string {
  return createHash('sha256').update(`lod1:${version}:${inputsHash}`).digest('hex');
}

function openRing(r: XZ[]): XZ[] {
  return r.length > 1 && r[0]![0] === r.at(-1)![0] && r[0]![1] === r.at(-1)![1] ? r.slice(0, -1) : r.slice();
}

function pointToChord(p: XZ, a: XZ, b: XZ): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  if (l2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  return Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / Math.sqrt(l2);
}

/** Douglas-Peucker over the points strictly between `lo` and `hi` of an open chain; marks the ones to keep. */
function dp(pts: XZ[], lo: number, hi: number, tol: number, keep: boolean[]): void {
  let worst = -1, at = -1;
  for (let i = lo + 1; i < hi; i++) { const d = pointToChord(pts[i]!, pts[lo]!, pts[hi]!); if (d > worst) { worst = d; at = i; } }
  if (at < 0 || worst <= tol) return;
  keep[at] = true;
  dp(pts, lo, at, tol, keep); dp(pts, at, hi, tol, keep);
}

/** A closed ring straightened to `tolerance` metres, then loosened until it has at most `maxVertices` corners. Open result, at least 3 points. */
export function simplifyRing(ring: XZ[], tolerance: number = LOD1_TOLERANCE_M, maxVertices: number = LOD1_MAX_RING): XZ[] {
  const pts = openRing(ring);
  if (pts.length <= 3) return pts;
  // split the loop at the point farthest from the first, so both halves are open chains
  let far = 1, fd = -1;
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i]![0] - pts[0]![0], pts[i]![1] - pts[0]![1]); if (d > fd) { fd = d; far = i; } }
  for (let tol = tolerance; ; tol *= 1.6) {
    const keep = new Array<boolean>(pts.length).fill(false);
    keep[0] = true; keep[far] = true;
    dp(pts, 0, far, tol, keep);
    const back = [...pts.slice(far), pts[0]!];
    const keepBack = new Array<boolean>(back.length).fill(false);
    keepBack[0] = true; keepBack[back.length - 1] = true;
    dp(back, 0, back.length - 1, tol, keepBack);
    const out: XZ[] = [];
    pts.forEach((p, i) => { if (i < far && keep[i]) out.push(p); });
    back.forEach((p, i) => { if (i < back.length - 1 && keepBack[i]) out.push(p); });
    if (out.length <= maxVertices || tol > 200) return out.length >= 3 ? out : pts.slice(0, 3);
  }
}

export interface Lod1Meshes { walls: MeshData; roofs: MeshData; buildings: number; dropped: number }

/** Corners a merged block keeps at most (a run of terraced houses is one long block, not eight corners). */
export const LOD1_MAX_BLOCK_RING = 32;

interface Mass { polys: XZ[][]; baseY: number; top: number; style: number; roofStyle: number; count: number }

/**
 * The block masses of a tile's buildings (the same inputs the full tile was extruded from). Buildings that share a style,
 * a lid colour and an eave height to the metre are one mass where they touch: the walls between neighbours are never seen
 * from outside, so a street of terraced houses becomes one long block with the walls of the street alone.
 */
export function lod1Meshes(buildings: readonly BuildingInput[]): Lod1Meshes {
  const walls = new MeshBuilder(), roofs = new MeshBuilder();
  const masses = new Map<string, Mass>();
  for (const b of buildings) {
    const outer = b.rings[0];
    if (!outer || outer.length < 3) continue;
    const ring = openRing(outer);
    // a gabled building is a flat lid halfway up its roof, printed as tile
    const pitched = b.roof === 'pitched';
    const rise = pitched ? 0.5 * ROOF_PITCH * minAreaOBB(ring).width : 0;
    const top = b.baseY + b.height + rise, roofStyle = pitched ? (b.roofStyle ?? TILE_ROOF_STYLE) : b.style;
    const key = `${b.style}|${roofStyle}|${Math.round(top)}`;
    const m = masses.get(key);
    if (m) { m.polys.push(ring); m.baseY = Math.min(m.baseY, b.baseY); m.top = Math.max(m.top, top); m.count++; }
    else masses.set(key, { polys: [ring], baseY: b.baseY, top, style: b.style, roofStyle, count: 1 });
  }
  let kept = 0, dropped = 0;
  for (const m of masses.values()) {
    // one building stays itself; touching ones are united (courtyards filled), each piece is an outline of its own
    const outlines: XZ[][] = m.polys.length === 1 ? [m.polys[0]!] : unionOutlines(m.polys);
    for (const outline of outlines) {
      const ring = simplifyRing(outline, LOD1_TOLERANCE_M, m.polys.length === 1 ? LOD1_MAX_RING : LOD1_MAX_BLOCK_RING);
      if (Math.abs(shoelaceXZ(ring)) / 2 < LOD1_MIN_AREA_M2) { dropped++; continue; }
      extrudeBlock(ring, m, walls, roofs);
      kept++;
    }
  }
  return { walls: walls.finish(), roofs: roofs.finish(), buildings: kept, dropped };
}

/**
 * One block: a flat-shaded wall quad per side, and a lid whose corners are shared between its triangles (the full tile
 * writes three vertices per lid triangle; at this level of detail the bytes matter more than the winding convenience).
 */
function extrudeBlock(outline: XZ[], m: Mass, walls: MeshBuilder, roofs: MeshBuilder): void {
  const ring = shoelaceXZ(outline) > 0 ? outline : outline.slice().reverse();
  const top = m.top;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
    const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;
    const n: V3 = [dz / len, 0, -dx / len];
    const b0 = walls.vertex([p[0], m.baseY, p[1]], n, [0, 0], m.style), t0 = walls.vertex([p[0], top, p[1]], n, [0, 0], m.style);
    const t1 = walls.vertex([q[0], top, q[1]], n, [0, 0], m.style), b1 = walls.vertex([q[0], m.baseY, q[1]], n, [0, 0], m.style);
    walls.tri(b0, t0, t1); walls.tri(b0, t1, b1);
  }
  const first = roofs.vertexCount;
  for (const [x, z] of ring) roofs.vertex([x, top, z], [0, 1, 0], [0, 0], m.roofStyle);
  const tris = earcut(ring.flat(), undefined, 2);
  for (let t = 0; t < tris.length; t += 3) roofs.triUp(first + tris[t]!, first + tris[t + 1]!, first + tris[t + 2]!);
}

/** The outer outlines of the union of some footprints (holes are left out). */
function unionOutlines(rings: XZ[][]): XZ[][] {
  let united: XZ[][][];
  try {
    const [first, ...rest] = rings.map((r) => [r] as [XZ[]]);
    united = polygonClipping.union(first as never, ...(rest as never[]));
  } catch {
    // a degenerate footprint that the clipper cannot take: each stays a block of its own
    return rings;
  }
  return united.map((poly) => openRing(poly[0] as XZ[])).filter((r) => r.length >= 3);
}

/** Where a built tile keeps its variant: `<tile dir>/lod1/buildings.glb` and `lod1.json`. */
export const lod1Dir = (tileDir: string): string => `${tileDir}/lod1`;

/**
 * Write the variant of a tile built from `inputsHash`: the block masses as `lod1/buildings.glb` (walls then roofs, position,
 * normal and style only) and `lod1/lod1.json` with its own hash.
 */
export async function writeLod1(tileDir: string, inputsHash: string, buildings: readonly BuildingInput[]): Promise<Lod1Meta> {
  const m = lod1Meshes(buildings);
  const dir = lod1Dir(tileDir);
  mkdirSync(dir, { recursive: true });
  const glb = await writeGlb(`${dir}/buildings.glb`, [
    { name: 'walls', data: m.walls, baseColor: [0.8, 0.75, 0.7, 1], withStyle: true, withUv: false, withGrade: false },
    { name: 'roofs', data: m.roofs, baseColor: [0.55, 0.5, 0.45, 1], withStyle: true, withUv: false, withGrade: false },
  ], { positionBits: LOD1_POSITION_BITS });
  const meta = Lod1Meta.parse({ version: LOD1_VERSION, hash: lod1Hash(inputsHash), inputsHash, buildings: m.buildings, dropped: m.dropped, triangles: glb.triangles, bytes: glb.bytes, builtAt: new Date().toISOString() });
  writeFileSync(`${dir}/lod1.json`, JSON.stringify(meta, null, 2));
  return meta;
}

/** The variant built beside a tile, when it was made from the tile's current inputs and this version of the variant; undefined otherwise. */
export function readLod1(tileDir: string, inputsHash: string): Lod1Meta | undefined {
  const file = `${lod1Dir(tileDir)}/lod1.json`;
  if (!existsSync(file) || !existsSync(`${lod1Dir(tileDir)}/buildings.glb`)) return undefined;
  const parsed = Lod1Meta.safeParse(JSON.parse(readFileSync(file, 'utf8')));
  if (!parsed.success) return undefined;
  const m = parsed.data;
  return m.inputsHash === inputsHash && m.version === LOD1_VERSION && m.hash === lod1Hash(inputsHash) ? m : undefined;
}
