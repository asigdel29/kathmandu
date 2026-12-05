/**
 * Flat printed-page geometry for the airfield: ribbons along centre lines, triangulated polygons and flat quads,
 * all draped on the terrain by sampling a height function at every vertex. Pure functions of their inputs (no
 * renderer), so the tests can count and bound what they make.
 */
import * as THREE from 'three';

export type Pt = [number, number];
/** Terrain height at (x, z) in world y. */
export type HeightFn = (x: number, z: number) => number;

export interface Mesh { pos: number[]; uv: number[]; idx: number[] }
const newMesh = (): Mesh => ({ pos: [], uv: [], idx: [] });

function toGeometry(m: Mesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(m.uv, 2));
  g.setIndex(m.idx);
  flatNormals(g);
  return g;
}

/** A printed sheet is lit as a flat sheet: normals straight up, so the terrain's small tilts never show as streaks. */
function flatNormals(g: THREE.BufferGeometry): void {
  const n = new Float32Array(g.getAttribute('position').count * 3);
  for (let i = 1; i < n.length; i += 3) n[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
}

const vert = (m: Mesh, x: number, z: number, h: HeightFn, lift: number): number => {
  m.pos.push(x, h(x, z) + lift, z); m.uv.push(x, z);
  return m.pos.length / 3 - 1;
};

/** Add a triangle, flipped if needed so that it faces up (+y). */
function tri(m: Mesh, a: number, b: number, c: number): void {
  const p = m.pos;
  const ux = p[b * 3]! - p[a * 3]!, uz = p[b * 3 + 2]! - p[a * 3 + 2]!, vx = p[c * 3]! - p[a * 3]!, vz = p[c * 3 + 2]! - p[a * 3 + 2]!;
  // normal.y = uz * vx - ux * vz (cross product of the two edges, y component)
  if (uz * vx - ux * vz >= 0) m.idx.push(a, b, c); else m.idx.push(a, c, b);
}

/** Points along a polyline, no two further apart than `step`. */
export function densify(line: Pt[], step: number): Pt[] {
  const out: Pt[] = [line[0]!];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!, d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d < 1e-6) continue;   // a repeated point has no direction: it would pinch the ribbon to nothing
    const n = Math.max(1, Math.ceil(d / step));
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

/** A strip `width` wide along a polyline (corners mitred), draped on the terrain. */
export function ribbonGeometry(line: Pt[], width: number, h: HeightFn, lift: number, step = 12): THREE.BufferGeometry { return toGeometry(ribbonMesh(line, width, h, lift, step)); }
export function ribbonMesh(line: Pt[], width: number, h: HeightFn, lift: number, step = 12): Mesh {
  const p = densify(line, step), m = newMesh(), hw = width / 2;
  const dir = (i: number): Pt => {
    const a = p[Math.max(0, i - 1)]!, b = p[Math.min(p.length - 1, i + 1)]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l];
  };
  let prev: [number, number] | undefined;
  for (let i = 0; i < p.length; i++) {
    const [dx, dz] = dir(i), nx = -dz, nz = dx, [x, z] = p[i]!;
    const l = vert(m, x + nx * hw, z + nz * hw, h, lift), r = vert(m, x - nx * hw, z - nz * hw, h, lift);
    if (prev) { tri(m, prev[0], prev[1], l); tri(m, prev[1], r, l); }
    prev = [l, r];
  }
  return m;
}

/** The outline of a ring as a closed ribbon (the printed cut line round a sheet). */
export function outlineGeometry(ring: Pt[], width: number, h: HeightFn, lift: number, step = 12): THREE.BufferGeometry {
  return ribbonGeometry([...ring, ring[0]!], width, h, lift, step);
}
export function outlineMesh(ring: Pt[], width: number, h: HeightFn, lift: number, step = 12): Mesh {
  return ribbonMesh([...ring, ring[0]!], width, h, lift, step);
}

/** A polygon (no holes) triangulated, every triangle split until its edges are under `step`, draped on the terrain. */
export function polygonGeometry(ring: Pt[], h: HeightFn, lift: number, step = 20): THREE.BufferGeometry { return toGeometry(polygonMesh(ring, h, lift, step)); }
export function polygonMesh(ring: Pt[], h: HeightFn, lift: number, step = 20): Mesh {
  const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
  const faces = THREE.ShapeUtils.triangulateShape(contour, []);
  const m = newMesh();
  // Corners are shared between the triangles that meet at them. A long thin triangle (a polygon's triangulation is full of
  // them) is cut across its longest edge, so what it costs follows its area; cutting all three edges into four, as the sheets
  // once were, turned a 3 km sliver into tens of thousands of triangles and the airfield into millions.
  const ids = new Map<string, number>();
  const at = (p: Pt): number => {
    const key = `${p[0]},${p[1]}`;
    let i = ids.get(key);
    if (i === undefined) { i = vert(m, p[0], p[1], h, lift); ids.set(key, i); }
    return i;
  };
  const todo: [Pt, Pt, Pt][] = [];
  for (let f = faces.length - 1; f >= 0; f--) { const [i, j, k] = faces[f]!; todo.push([ring[i!]!, ring[j!]!, ring[k!]!]); }
  while (todo.length) {
    const [a, b, c] = todo.pop()!;
    const lab = Math.hypot(b[0] - a[0], b[1] - a[1]), lbc = Math.hypot(c[0] - b[0], c[1] - b[1]), lca = Math.hypot(a[0] - c[0], a[1] - c[1]);
    const longest = Math.max(lab, lbc, lca);
    if (longest <= step || longest < 1e-6) { tri(m, at(a), at(b), at(c)); continue; }
    // p-q is the longest edge, r the corner opposite it
    const [p, q, r] = longest === lab ? [a, b, c] : longest === lbc ? [b, c, a] : [c, a, b];
    const mid: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    todo.push([mid, q, r], [p, mid, r]);
  }
  return m;
}

export interface Quad { cx: number; cz: number; /** unit direction of the long side */ dx: number; dz: number; len: number; wid: number }

/** Flat quads (marking bars, dashes), each draped on the terrain by its own four corners. */
export function quadsGeometry(quads: Quad[], h: HeightFn, lift: number): THREE.BufferGeometry { return toGeometry(quadsMesh(quads, h, lift)); }
export function quadsMesh(quads: Quad[], h: HeightFn, lift: number): Mesh {
  const m = newMesh();
  for (const q of quads) {
    const nx = -q.dz, nz = q.dx, hl = q.len / 2, hw = q.wid / 2;
    const c: Pt[] = [[q.cx - q.dx * hl + nx * hw, q.cz - q.dz * hl + nz * hw], [q.cx + q.dx * hl + nx * hw, q.cz + q.dz * hl + nz * hw], [q.cx + q.dx * hl - nx * hw, q.cz + q.dz * hl - nz * hw], [q.cx - q.dx * hl - nx * hw, q.cz - q.dz * hl - nz * hw]];
    const v = c.map(([x, z]) => vert(m, x, z, h, lift));
    tri(m, v[0]!, v[1]!, v[2]!); tri(m, v[0]!, v[2]!, v[3]!);
  }
  return m;
}

/** A textured quad for lettering: its image's up is along `t` (the direction of travel), draped by its corners. */
export function lettersGeometry(cx: number, cz: number, tx: number, tz: number, width: number, height: number, h: HeightFn, lift: number): THREE.BufferGeometry {
  return toGeometry(lettersMesh(cx, cz, tx, tz, width, height, h, lift));
}
export function lettersMesh(cx: number, cz: number, tx: number, tz: number, width: number, height: number, h: HeightFn, lift: number): Mesh {
  const rx = -tz, rz = tx;   // right of the direction of travel, seen from above
  const corner = (sx: number, st: number): Pt => [cx + rx * sx * width / 2 + tx * st * height / 2, cz + rz * sx * width / 2 + tz * st * height / 2];
  const cs: [Pt, number, number][] = [[corner(-1, -1), 0, 0], [corner(1, -1), 1, 0], [corner(1, 1), 1, 1], [corner(-1, 1), 0, 1]];
  const m = newMesh();
  const ids = cs.map(([[x, z], u, v]) => { m.pos.push(x, h(x, z) + lift, z); m.uv.push(u, v); return m.pos.length / 3 - 1; });
  tri(m, ids[0]!, ids[1]!, ids[2]!); tri(m, ids[0]!, ids[2]!, ids[3]!);
  return m;
}

export interface RunwayFrame { a: Pt; b: Pt; width: number }

/** Marking quads of a runway between its two ends: edge dashes, centre dashes, threshold bars, aiming and zone bars. */
export function runwayMarkings(r: RunwayFrame): { centre: Quad[]; edges: Quad[]; bars: Quad[] } {
  const len = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]);
  const tx = (r.b[0] - r.a[0]) / len, tz = (r.b[1] - r.a[1]) / len, nx = -tz, nz = tx;
  const at = (u: number, v: number): Pt => [r.a[0] + tx * u + nx * v, r.a[1] + tz * u + nz * v];
  const quad = (u: number, v: number, l: number, w: number, along = true): Quad => { const [cx, cz] = at(u, v); return along ? { cx, cz, dx: tx, dz: tz, len: l, wid: w } : { cx, cz, dx: nx, dz: nz, len: l, wid: w }; };
  const centre: Quad[] = [], edges: Quad[] = [], bars: Quad[] = [];
  const hw = r.width / 2;
  for (let u = 80; u + 30 <= len - 80; u += 50) centre.push(quad(u + 15, 0, 30, 1.0));
  for (const s of [1, -1]) for (let u = 40; u + 100 <= len - 40; u += 100) edges.push(quad(u + 50, s * (hw - 1.6), 100, 0.8));
  for (const end of [0, 1]) {
    const sign = end === 0 ? 1 : -1, base = end === 0 ? 0 : len;
    const u0 = (d: number) => base + sign * d;
    // threshold: bars across the runway's end, either side of the centre
    for (let k = 0; k < 6; k++) for (const s of [1, -1]) bars.push(quad(u0(18), s * (3 + k * 3.4), 30, 1.5));
    // aiming point at 300 m, touchdown pairs at 450 m and 600 m
    for (const s of [1, -1]) bars.push(quad(u0(300), s * 9, 30, 3.6));
    for (const d of [450, 600]) for (const s of [1, -1]) bars.push(quad(u0(d), s * 9, 22, 1.8));
  }
  return { centre, edges, bars };
}
