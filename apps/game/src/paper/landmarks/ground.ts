/**
 * Ensemble parts fitted to the ground (`ground: "fit"` on a part, see `PartGround` in packages/schema/src/paper.ts).
 * A part's plan is the hull of its cards at its base; the ground is sampled under that plan, the part stands on the level
 * its `fitTo` picks, and where it stands over the lowest ground a stone skirt on the plan reaches down into it.
 * Pure of the scene: the same ground gives the same part, so the print worker lays the cards the main thread draws.
 */
import * as THREE from 'three';
import { prism, countMeshes } from './common.ts';
import { cleanRing, convexHull, foldRing, insideRing, orientedBox, ringBounds, vertexMean, type Pt } from './geometry.ts';
import { pavingLid, stoneWall } from './prints.ts';
import type { KitContext, Landmark } from './types.ts';

export type FitTo = 'low' | 'mid' | 'high';

/** How far the skirt goes into the ground under the lowest sample, m: it hides what the sampling misses between its points. */
export const SKIRT_EMBED_M = 0.3;
/** A part that stands this little over its lowest ground gets no skirt (its own walls meet the ground). */
export const SKIRT_MIN_M = 0.05;
/** Cards at most this high over a piece's base are its base. */
const BASE_BAND_M = 0.25;
/** At most this many ground samples under one part (with a plan of fewer vertices). */
export const MAX_SAMPLES = 600;

/**
 * The plan a piece stands on, in its own frame: the convex hull of its card corners at or under its base (y = 0, the
 * stringers of a stair reach under it). The piece must not be placed yet (its group's parent frame is the piece frame).
 */
export function baseRing(group: THREE.Object3D): Pt[] {
  group.updateMatrixWorld(true);
  const pts: Pt[] = [], v = new THREE.Vector3();
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); if (v.y <= BASE_BAND_M) pts.push([v.x, v.z]); }
  });
  const hull = convexHull(pts);
  return hull.length >= 3 ? hull : [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
}

/** Ground sample points under a ring: its vertices, points along its edges and a grid inside it, at most `MAX_SAMPLES`. */
export function planSamples(ring: readonly Pt[], step = 1): Pt[] {
  const b = ringBounds(ring), area = Math.max(1e-6, (b.x1 - b.x0) * (b.z1 - b.z0));
  let perim = 0;
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]!; perim += Math.hypot(q[0] - p[0], q[1] - p[1]); });
  // the vertices come first; the grid and the outline share the rest of the budget: the step grows until both fit
  const share = Math.max(1, (MAX_SAMPLES - ring.length) / 2);
  const s = Math.max(step, perim / share, Math.sqrt(area / share));
  const out: Pt[] = ring.map((p) => [p[0], p[1]]);
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!, L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.floor(L / s);
    for (let k = 1; k < n; k++) out.push([p[0] + (q[0] - p[0]) * (k / n), p[1] + (q[1] - p[1]) * (k / n)]);
  });
  for (let x = b.x0 + s / 2; x < b.x1; x += s) for (let z = b.z0 + s / 2; z < b.z1; z += s) if (insideRing(ring, x, z)) out.push([x, z]);
  return out;
}

export interface GroundFit { y: number; low: number; high: number }
/** The ground under the samples and the level a part stands at for `to`. */
export function fitGround(samples: readonly Pt[], groundAt: (x: number, z: number) => number, to: FitTo): GroundFit {
  let low = Infinity, high = -Infinity;
  for (const [x, z] of samples) { const g = groundAt(x, z); if (g < low) low = g; if (g > high) high = g; }
  if (!Number.isFinite(low)) low = high = 0;
  return { low, high, y: to === 'low' ? low : to === 'high' ? high : (low + high) / 2 };
}

/**
 * A stone skirt on a piece's plan: a paper tube of stone walls from the piece's base (y = 0) down `depth` m, with a
 * paved lid at the base that is its walk surface. A plan too small to fold stands on its oriented box, at least 1 m a side.
 * `lid: false` leaves the lid card out and keeps the walk surface: where the base lies on a terrace lid, a second paved
 * card in the same plane would z-fight with it.
 */
export function skirt(o: KitContext, ring: readonly Pt[], depth: number, opts: { lid?: boolean } = {}): Landmark {
  let r = cleanRing(convexHull(ring), 0.5);
  if (r.length < 3) {
    const b = orientedBox(ring), w = Math.max(1, b.w) / 2, d = Math.max(1, b.d) / 2, a = b.angleDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    r = ([[-w, -d], [w, -d], [w, d], [-w, d]] as Pt[]).map(([x, z]) => [b.center[0] + x * c - z * s, b.center[1] + x * s + z * c]);
  }
  r = foldRing(r);
  const [x, z] = vertexMean(r);
  const g = prism({ ...o, seed: o.seed + 6000 }, { ring: r, h: depth, roof: opts.lid === false ? 'none' : 'flat', wall: (L) => stoneWall(L, depth, o.accents[1]), lid: () => pavingLid(o.accents[0]), seedOffset: 1, ppu: 24, effects: 0 });
  // as the terrace: the fold lays the first edge along +x, turned back onto the plan
  const [a0, a1] = r as [Pt, Pt];
  g.rotation.y = -Math.atan2(a1[1] - a0[1], a1[0] - a0[0]);
  g.position.set(x, -depth, z);
  const group = new THREE.Group(); group.name = 'skirt'; group.add(g);
  return { group, height: 0, stats: { skirtWalls: r.length }, solids: [], heightAt: (px, pz) => (insideRing(r, px, pz) ? 0 : null) };
}

/** A piece with its skirt: one landmark, the walk surface the higher of the two. */
export function withSkirt(lm: Landmark, sk: Landmark): Landmark {
  const group = new THREE.Group(); group.name = lm.group.name; group.add(sk.group, lm.group);
  const a = lm.heightAt, b = sk.heightAt!;
  return {
    group, height: lm.height, stats: { ...lm.stats, ...sk.stats, cards: countMeshes(group) }, solids: lm.solids ?? [],
    heightAt: (x, z) => { const u = a?.(x, z) ?? null, v = b(x, z); return u === null ? v : v === null ? u : Math.max(u, v); },
  };
}
