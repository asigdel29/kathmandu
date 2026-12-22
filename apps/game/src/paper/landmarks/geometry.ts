/**
 * Pure plan geometry for the landmark kits (no three.js, no canvas): rings in the hero's frame, metres, [x east, z south].
 * Everything here is unit-tested; the kit builders only turn its numbers into cards.
 */
export type Pt = [number, number];

/** Signed area by the shoelace formula in (x, z): negative = the winding the prism fold expects (see `prismRing`). */
export function signedArea(ring: readonly Pt[]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) { const [x0, z0] = ring[i]!, [x1, z1] = ring[(i + 1) % ring.length]!; a += x0 * z1 - x1 * z0; }
  return a / 2;
}

/** The mean of the vertices: the centre `prismFold({ center: true })` puts at its origin (not the area centroid). */
export function vertexMean(ring: readonly Pt[]): Pt {
  let x = 0, z = 0;
  for (const p of ring) { x += p[0]; z += p[1]; }
  return [x / ring.length, z / ring.length];
}

/** The ring wound the way `prismFold` wants it (negative shoelace area in x, z), so the fold keeps the plan's handedness instead of mirroring it. */
export function prismRing(ring: readonly Pt[]): Pt[] {
  return signedArea(ring) > 0 ? ring.slice().reverse() : ring.slice();
}

/**
 * `prismRing`, started on a vertex the fold keeps. `prismFold` lays the first edge along +x and mirrors the plan across
 * it when the mean of the vertices lies in front of that edge. A wound ring that is not convex can have its mean in
 * front of its first edge, and the fold would draw it mirrored. This keeps the start when the fold draws it as given
 * and otherwise starts at the next vertex whose edge has the mean behind it.
 */
export function foldRing(ring: readonly Pt[]): Pt[] {
  const r = prismRing(ring), n = r.length, [mx, mz] = vertexMean(r);
  const keeps = (i: number) => {
    const [ax, az] = r[i]!, [bx, bz] = r[(i + 1) % n]!;
    return (bx - ax) * (mz - az) - (bz - az) * (mx - ax) <= 1e-9;
  };
  for (let k = 0; k < n; k++) if (keeps(k)) return k ? [...r.slice(k), ...r.slice(0, k)] : r;
  return r;
}

/** A regular polygon with `n` sides, circumradius `r`, first vertex at angle `rot` (rad) from +x toward +z. */
export function ngon(n: number, r: number, rot = 0): Pt[] {
  return Array.from({ length: n }, (_, i) => { const a = rot + (i / n) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r] as Pt; });
}

/** A w x d rectangle centred on the origin. */
export function rectRing(w: number, d: number): Pt[] {
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
}

/** Scale a ring about a point. */
export function scaleRing(ring: readonly Pt[], k: number, about: Pt = [0, 0]): Pt[] {
  return ring.map(([x, z]) => [about[0] + (x - about[0]) * k, about[1] + (z - about[1]) * k]);
}

/** Rotate a ring by `deg` (clockwise seen from above: +x turns toward +z) about the origin. */
export function rotateRing(ring: readonly Pt[], deg: number): Pt[] {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return ring.map(([x, z]) => [x * c - z * s, x * s + z * c]);
}

/** Convex hull (monotone chain), counter-clockwise in (x, z) maths terms. */
export function convexHull(points: readonly Pt[]): Pt[] {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Pt[] = [], up: Pt[] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2]!, lo[lo.length - 1]!, q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.slice().reverse()) { while (up.length >= 2 && cross(up[up.length - 2]!, up[up.length - 1]!, q) <= 0) up.pop(); up.push(q); }
  lo.pop(); up.pop();
  return lo.concat(up);
}

export interface Obb { center: Pt; w: number; d: number; angleDeg: number }
/** The smallest oriented rectangle round a ring (tries each hull edge): its centre, size along/across the edge and the edge's angle. */
export function orientedBox(ring: readonly Pt[]): Obb {
  const h = convexHull(ring);
  let best: Obb | null = null, bestA = Infinity;
  for (let i = 0; i < h.length; i++) {
    const a = h[i]!, b = h[(i + 1) % h.length]!, ang = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(-ang), s = Math.sin(-ang);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of h) { const u = x * c - z * s, v = x * s + z * c; x0 = Math.min(x0, u); x1 = Math.max(x1, u); z0 = Math.min(z0, v); z1 = Math.max(z1, v); }
    const area = (x1 - x0) * (z1 - z0);
    if (area < bestA) {
      bestA = area;
      const u = (x0 + x1) / 2, v = (z0 + z1) / 2, cc = Math.cos(ang), ss = Math.sin(ang);
      best = { center: [u * cc - v * ss, u * ss + v * cc], w: x1 - x0, d: z1 - z0, angleDeg: (ang * 180) / Math.PI };
    }
  }
  return best ?? { center: [0, 0], w: 0, d: 0, angleDeg: 0 };
}

/** The mean distance of the ring's vertices from its vertex mean: the radius of a circle that stands in for it. */
export function meanRadius(ring: readonly Pt[]): number {
  const [cx, cz] = vertexMean(ring);
  return ring.reduce((s, [x, z]) => s + Math.hypot(x - cx, z - cz), 0) / ring.length;
}

/** The geometry of a stepped plan for a pagoda: plan size, storey height, eave size and base height of every tier. */
export interface TierPlan { index: number; w: number; d: number; storeyH: number; eaveW: number; eaveD: number; baseY: number; roofY: number; topY: number }

/**
 * Tiers of a pagoda from the bottom: each plan `taper` x the one below, each storey `shrink` x as high; a roof tier
 * (the roof flat's eave skirt and its inner step) of `eaveH` over every storey; the next storey stands on the top of
 * the roof below.
 */
export function pagodaTiers(width: number, depth: number, tiers: number, storeyHeight: number, taper: number, shrink: number, overhang: number): TierPlan[] {
  const out: TierPlan[] = [];
  let y = 0;
  for (let i = 0; i < tiers; i++) {
    const k = taper ** i, w = width * k, d = depth * k, h = storeyHeight * shrink ** i, eaveH = roofHeight(h);
    const oh = overhang * (0.55 + 0.45 * k);
    out.push({ index: i, w, d, storeyH: h, eaveW: w + 2 * oh, eaveD: d + 2 * oh, baseY: y, roofY: y + h, topY: y + h + eaveH });
    y += h + eaveH;
  }
  return out;
}
/** Height of one roof tier (the eave skirt plus the stepped lid above it) over a storey of height `h`. */
export const roofHeight = (h: number): number => Math.max(0.5, h * 0.42);

/** Treads of a stair: thin treads on stepped stringers. Local frame: the stair climbs toward -z from its foot at z = 0. */
export interface Tread { index: number; z0: number; z1: number; y: number }
export function stairTreads(steps: number, run: number, rise: number): Tread[] {
  return Array.from({ length: steps }, (_, i) => ({ index: i, z0: -i * run, z1: -(i + 1) * run, y: (i + 1) * rise }));
}
/** The surface height of a stair at local (x, z): the top of the tread under it, null off the stair. */
export function stairHeightAt(steps: number, width: number, run: number, rise: number, x: number, z: number): number | null {
  if (Math.abs(x) > width / 2 || z > 0 || z < -steps * run) return null;
  return (Math.min(steps - 1, Math.floor(-z / run)) + 1) * rise;
}

/** One level of a stepped base (a podium, a stupa plinth): a rectangle about the base's own middle and the height of its lid. */
export interface BaseLevel { halfW: number; halfD: number; top: number }
/**
 * The walk surface of a stepped base at local (x, z): the lid of the highest level under the point (an edge counts as on the
 * level), null off the base. The walker stands on a level through this; without it he stands on the paving inside the base.
 */
export function steppedSurfaceAt(levels: readonly BaseLevel[], x: number, z: number): number | null {
  let best: number | null = null;
  for (const l of levels) if (Math.abs(x) <= l.halfW && Math.abs(z) <= l.halfD && (best === null || l.top > best)) best = l.top;
  return best;
}

/** Mulberry32: the seeded random every variant choice uses (the kit's `rng` lives in the vendored JS and needs no canvas, but tests of pure plans use this). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** A ring cleaned for folding: the closing duplicate point dropped, vertices closer than `minEdge` m to the previous one merged. */
export function cleanRing(ring: readonly Pt[], minEdge = 1): Pt[] {
  let pts = ring.slice();
  if (pts.length > 1 && Math.hypot(pts[0]![0] - pts[pts.length - 1]![0], pts[0]![1] - pts[pts.length - 1]![1]) < 1e-6) pts.pop();
  const out: Pt[] = [];
  for (const p of pts) { const q = out[out.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) >= minEdge) out.push(p); }
  while (out.length > 3 && Math.hypot(out[0]![0] - out[out.length - 1]![0], out[0]![1] - out[out.length - 1]![1]) < minEdge) out.pop();
  pts = out;
  return pts;
}

/** Point in polygon (even-odd), in x, z. */
export function insideRing(ring: readonly Pt[], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

export function ringBounds(ring: readonly Pt[]): { x0: number; z0: number; x1: number; z1: number } {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  return { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
}
