/**
 * Which triangles belong to which building. A tile's buildings arrive as two merged meshes (walls and roofs) with no
 * building id, so the buildings are recovered by welding vertices that sit at the same place (a wall's top corner is
 * its roof's corner) and taking connected components. Every vertex then knows its building: the print variant, the
 * storey count and the base the building rises from all come from it.
 */
import type * as THREE from 'three';

export interface BuildingGroup {
  id: number;
  /** Centre of the footprint (tile-local metres). */
  cx: number; cz: number;
  /** Lowest vertex: where the building meets the page. */
  baseY: number;
  /** Half the larger footprint side. */
  radius: number;
  /** Height of the eaves above the base (the top of the wall quads; gables rise above it). */
  height: number;
  /** `_style` of the walls. */
  style: number;
  /** The roof is two sloped sheets (a gable) rather than a flat lid. */
  pitched: boolean;
  vertices: number;
}

/** A mesh's geometry and its matrix into the space the groups are reported in (the file's dequantising node transform). */
export interface Part { geometry: THREE.BufferGeometry; matrix?: THREE.Matrix4 }
export interface Grouping { wallIds: Int32Array; roofIds: Int32Array; groups: BuildingGroup[] }

const SNAP = 20; // 5 cm cells

/** Welding key of a position: exact for tile-local metres (|x|, |z| < 1600, |y| < 400). */
function weldKey(x: number, y: number, z: number): number {
  const qx = Math.round(x * SNAP) + 32768, qz = Math.round(z * SNAP) + 32768, qy = Math.round(y * SNAP) + 8192;
  return (qx * 65536 + qz) * 16384 + qy;
}

class DSU {
  parent: Int32Array;
  constructor(n: number) { this.parent = new Int32Array(n); for (let i = 0; i < n; i++) this.parent[i] = i; }
  find(a: number): number { let r = a; while (this.parent[r] !== r) r = this.parent[r]!; while (this.parent[a] !== r) { const n = this.parent[a]!; this.parent[a] = r; a = n; } return r; }
  union(a: number, b: number): void { const ra = this.find(a), rb = this.find(b); if (ra !== rb) this.parent[Math.max(ra, rb)] = Math.min(ra, rb); }
}

/** Positions in metres (x, y, z per vertex) after the part's matrix. */
export function worldPositions(part: Part): Float64Array {
  const pos = part.geometry.getAttribute('position');
  const out = new Float64Array(pos.count * 3);
  const e = part.matrix?.elements;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (e) {
      out[i * 3] = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
      out[i * 3 + 1] = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
      out[i * 3 + 2] = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
    } else { out[i * 3] = x; out[i * 3 + 1] = y; out[i * 3 + 2] = z; }
  }
  return out;
}

export function groupBuildings(walls: Part | undefined, roofs: Part | undefined): Grouping {
  const wpos = walls ? worldPositions(walls) : new Float64Array(0), rpos = roofs ? worldPositions(roofs) : new Float64Array(0);
  const nw = wpos.length / 3, nr = rpos.length / 3, n = nw + nr;
  const dsu = new DSU(n);
  const at = (i: number, c: number) => (i < nw ? wpos[i * 3 + c]! : rpos[(i - nw) * 3 + c]!);
  const seen = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const k = weldKey(at(i, 0), at(i, 1), at(i, 2));
    const j = seen.get(k);
    if (j === undefined) seen.set(k, i); else dsu.union(i, j);
  }
  // triangles tie the corners of one wall quad together (and the roof's own triangles)
  for (const [part, off] of [[walls, 0], [roofs, nw]] as const) {
    const idx = part?.geometry.index;
    if (!idx) continue;
    for (let t = 0; t < idx.count; t += 3) { const a = idx.getX(t) + off; dsu.union(a, idx.getX(t + 1) + off); dsu.union(a, idx.getX(t + 2) + off); }
  }
  const wStyle = walls?.geometry.getAttribute('_style'), rStyle = roofs?.geometry.getAttribute('_style'), wuv = walls?.geometry.getAttribute('uv');
  interface Acc { minX: number; maxX: number; minZ: number; maxZ: number; minY: number; wallStyle: number; roofStyle: number; hMin: number; verts: number }
  const acc = new Map<number, Acc>();
  for (let i = 0; i < n; i++) {
    const r = dsu.find(i);
    let a = acc.get(r);
    if (!a) acc.set(r, a = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, minY: Infinity, wallStyle: -1, roofStyle: -1, hMin: Infinity, verts: 0 });
    const x = at(i, 0), y = at(i, 1), z = at(i, 2);
    if (x < a.minX) a.minX = x;
    if (x > a.maxX) a.maxX = x;
    if (z < a.minZ) a.minZ = z;
    if (z > a.maxZ) a.maxZ = z;
    if (y < a.minY) a.minY = y;
    a.verts++;
    if (i < nw) {
      a.wallStyle = wStyle?.getX(i) ?? 0;
      const v = wuv?.getY(i) ?? 0;
      if (v > 0.5 && v < a.hMin) a.hMin = v; // the lowest top corner: the eaves (gable corners sit above it)
    } else a.roofStyle = rStyle?.getX(i - nw) ?? 0;
  }
  const groups: BuildingGroup[] = [];
  const index = new Map<number, number>();
  for (const [r, a] of acc) {
    const id = groups.length; index.set(r, id);
    groups.push({
      id, cx: (a.minX + a.maxX) / 2, cz: (a.minZ + a.maxZ) / 2, baseY: a.minY, radius: Math.max(a.maxX - a.minX, a.maxZ - a.minZ) / 2,
      height: Number.isFinite(a.hMin) ? a.hMin : 3.7, style: a.wallStyle >= 0 ? a.wallStyle : a.roofStyle, pitched: a.roofStyle >= 0 && a.wallStyle >= 0 && a.roofStyle !== a.wallStyle, vertices: a.verts,
    });
  }
  const wallIds = new Int32Array(nw), roofIds = new Int32Array(nr);
  for (let i = 0; i < nw; i++) wallIds[i] = index.get(dsu.find(i))!;
  for (let i = 0; i < nr; i++) roofIds[i] = index.get(dsu.find(nw + i))!;
  return { wallIds, roofIds, groups };
}
