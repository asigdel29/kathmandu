import Flatbush from 'flatbush';
import polygonClipping from 'polygon-clipping';
import { hash01, lonLatToLocal } from '@ktm/geo';
import { BUILDING_GRADES, type BuildingGrade } from '@ktm/schema';
import zones from '../../../../world/style/zones.json';
import styles from '../../../../world/style/building-styles.json';

/**
 * Footprint merge rules. Rings are open (no repeated closing vertex) and stored flat as
 * [x0, z0, x1, z1, ...] in the local metric frame of `@ktm/geo`, so a million of them fit in memory.
 */
export type Ring = Float64Array;

/** A candidate is a duplicate of an existing footprint when their intersection over union reaches this. */
export const IOU_DUPLICATE = 0.3;
/**
 * A candidate is also dropped when at least this share of its own area lies inside one existing footprint.
 * Imagery-detected outlines are often offset by a few metres from a mapped building; offset or small, they
 * would show as a second building poking through the first, yet stay under the IoU limit.
 */
export const COVERED_DUPLICATE = 0.5;
/** Open Buildings polygons outside this area range (m²) are dropped before any comparison. */
export const DETECTED_AREA_M2 = { min: 12, max: 900 } as const;
/** Added footprints are snapped to this grid and simplified to this tolerance (m). */
export const SNAP_M = 0.5;
/** Footprints smaller than this after snapping (m²) are slivers and dropped. */
export const SLIVER_M2 = 8;
/** Heights above this (m) grade as `tall`. */
export const TALL_M = 20;

export { BUILDING_GRADES };
export type { BuildingGrade };

export function ringFromPairs(pairs: readonly (readonly [number, number])[]): Ring {
  const n = pairs.length > 1 && pairs[0]![0] === pairs.at(-1)![0] && pairs[0]![1] === pairs.at(-1)![1] ? pairs.length - 1 : pairs.length;
  const r = new Float64Array(n * 2);
  for (let i = 0; i < n; i++) { r[i * 2] = pairs[i]![0]; r[i * 2 + 1] = pairs[i]![1]; }
  return r;
}

export function ringToPairs(r: Ring): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < r.length; i += 2) out.push([r[i]!, r[i + 1]!]);
  return out;
}

export function ringArea(r: Ring): number {
  let a = 0;
  const n = r.length / 2;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; a += r[i * 2]! * r[j * 2 + 1]! - r[j * 2]! * r[i * 2 + 1]!; }
  return Math.abs(a) / 2;
}

export function ringBox(r: Ring): [number, number, number, number] {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]!); x1 = Math.max(x1, r[i]!); z0 = Math.min(z0, r[i + 1]!); z1 = Math.max(z1, r[i + 1]!); }
  return [x0, z0, x1, z1];
}

export function ringCentroid(r: Ring): [number, number] {
  let x = 0, z = 0; const n = r.length / 2;
  for (let i = 0; i < r.length; i += 2) { x += r[i]!; z += r[i + 1]!; }
  return [x / n, z / n];
}

/** Perpendicular distance from p to the infinite line through a and b (to a when they coincide). */
function lineDist(p: readonly number[], a: readonly number[], b: readonly number[]): number {
  const dx = b[0]! - a[0]!, dz = b[1]! - a[1]!, l = Math.hypot(dx, dz);
  return l < 1e-9 ? Math.hypot(p[0]! - a[0]!, p[1]! - a[1]!) : Math.abs(dx * (a[1]! - p[1]!) - (a[0]! - p[0]!) * dz) / l;
}

/** Douglas-Peucker over pts[lo..hi]; marks kept vertices. Iterative so long rings cannot overflow the stack. */
function douglasPeucker(pts: number[][], lo: number, hi: number, eps: number, keep: boolean[]): void {
  const stack: [number, number][] = [[lo, hi]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let far = -1, best = eps;
    for (let i = a + 1; i < b; i++) { const d = lineDist(pts[i]!, pts[a]!, pts[b]!); if (d > best) { best = d; far = i; } }
    if (far < 0) continue;
    keep[far] = true;
    stack.push([a, far], [far, b]);
  }
}

/**
 * Snaps every vertex to a `step` m grid, drops repeats, then simplifies the closed ring to a tolerance of `step`.
 * Returns null when fewer than three vertices survive or the area is under `minArea` (a sliver).
 */
export function snapSimplify(r: Ring, step = SNAP_M, minArea = SLIVER_M2): Ring | null {
  const pts: number[][] = [];
  for (let i = 0; i < r.length; i += 2) {
    const p = [Math.round(r[i]! / step) * step, Math.round(r[i + 1]! / step) * step];
    const last = pts.at(-1);
    if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p);
  }
  while (pts.length > 1 && pts[0]![0] === pts.at(-1)![0] && pts[0]![1] === pts.at(-1)![1]) pts.pop();
  if (pts.length < 3) return null;
  // Split the closed ring at vertex 0 and the vertex farthest from it, simplify both chains.
  let split = 1, best = -1;
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i]![0]! - pts[0]![0]!, pts[i]![1]! - pts[0]![1]!); if (d > best) { best = d; split = i; } }
  const keep = new Array<boolean>(pts.length).fill(false);
  keep[0] = true; keep[split] = true;
  douglasPeucker(pts, 0, split, step, keep);
  const second = [...pts.slice(split), pts[0]!];
  const keep2 = new Array<boolean>(second.length).fill(false);
  keep2[0] = true; keep2[second.length - 1] = true;
  douglasPeucker(second, 0, second.length - 1, step, keep2);
  const out: number[][] = [];
  for (let i = 0; i < pts.length; i++) if (keep[i]) out.push(pts[i]!);
  for (let i = 1; i < second.length - 1; i++) if (keep2[i]) out.push(second[i]!);
  if (out.length < 3) return null;
  const flat = new Float64Array(out.length * 2);
  out.forEach((p, i) => { flat[i * 2] = p[0]!; flat[i * 2 + 1] = p[1]!; });
  return ringArea(flat) < minArea ? null : flat;
}

const closed = (r: Ring): [number, number][] => { const p = ringToPairs(r); p.push(p[0]!); return p; };

function multiArea(mp: readonly (readonly (readonly (readonly number[])[])[])[]): number {
  let total = 0;
  for (const poly of mp) poly.forEach((ring, k) => {
    let a = 0;
    for (let i = 0; i + 1 < ring.length; i++) a += ring[i]![0]! * ring[i + 1]![1]! - ring[i + 1]![0]! * ring[i]![1]!;
    total += (k === 0 ? 1 : -1) * Math.abs(a) / 2;
  });
  return total;
}

/** Counts polygon-clipping failures on degenerate input; those pairs are treated as overlapping when their boxes overlap a lot. */
export const clipStats = { failures: 0 };

/** Exact intersection over union of two rings. */
export function iou(a: Ring, b: Ring): number {
  const aa = ringArea(a), ab = ringArea(b);
  let inter = 0;
  try { inter = multiArea(polygonClipping.intersection([closed(a)], [closed(b)])); } catch { clipStats.failures++; inter = bboxOverlap(a, b); }
  const union = aa + ab - inter;
  return union > 0 ? inter / union : 0;
}

function bboxOverlap(a: Ring, b: Ring): number {
  const [ax0, az0, ax1, az1] = ringBox(a), [bx0, bz0, bx1, bz1] = ringBox(b);
  const w = Math.min(ax1, bx1) - Math.max(ax0, bx0), h = Math.min(az1, bz1) - Math.max(az0, bz0);
  return w > 0 && h > 0 ? w * h : 0;
}

/**
 * How a candidate relates to an existing footprint: 'iou' when intersection over union reaches `iouMin`,
 * 'contained' when at least `coverMin` of the candidate's own area lies inside the existing footprint, else undefined.
 * The box overlap bounds the intersection, so most pairs never reach the exact clip.
 */
export function duplicateOf(a: Ring, areaA: number, b: Ring, areaB: number, iouMin = IOU_DUPLICATE, coverMin = COVERED_DUPLICATE): 'iou' | 'contained' | undefined {
  const bound = Math.min(areaA, areaB, bboxOverlap(a, b));
  if (bound / (areaA + areaB - bound) < iouMin && bound / areaA < coverMin) return undefined;
  let inter = 0;
  try { inter = multiArea(polygonClipping.intersection([closed(a)], [closed(b)])); } catch { clipStats.failures++; inter = bound; }
  if (inter / (areaA + areaB - inter) >= iouMin) return 'iou';
  return inter / areaA >= coverMin ? 'contained' : undefined;
}

/** Static spatial index over a set of footprints. */
export class FootprintIndex {
  private tree: Flatbush;
  private areas: number[];
  constructor(private rings: Ring[]) {
    this.areas = rings.map(ringArea);
    this.tree = new Flatbush(Math.max(1, rings.length));
    if (!rings.length) this.tree.add(1e9, 1e9, 1e9, 1e9);
    for (const r of rings) { const [x0, z0, x1, z1] = ringBox(r); this.tree.add(x0, z0, x1, z1); }
    this.tree.finish();
  }
  get size(): number { return this.rings.length; }
  /** Why the ring duplicates an indexed footprint ('iou' wins over 'contained' when both apply), or undefined when it does not. */
  duplicate(ring: Ring, iouMin = IOU_DUPLICATE, coverMin = COVERED_DUPLICATE): 'iou' | 'contained' | undefined {
    if (!this.rings.length) return undefined;
    const [x0, z0, x1, z1] = ringBox(ring);
    const area = ringArea(ring);
    let found: 'contained' | undefined;
    for (const k of this.tree.search(x0, z0, x1, z1)) {
      const d = duplicateOf(ring, area, this.rings[k]!, this.areas[k]!, iouMin, coverMin);
      if (d === 'iou') return 'iou';
      if (d) found = d;
    }
    return found;
  }
}

/** Zone default levels by position: the circles of `world/style/zones.json`; elevation is unknown here so no `hills`. */
const circles = zones.circles.map((c) => ({ ...lonLatToLocal(c.lon, c.lat), r: c.radiusM, id: c.id as keyof typeof styles.defaultLevels }));
export function zoneAtLocal(x: number, z: number): keyof typeof styles.defaultLevels {
  for (const c of circles) if (Math.hypot(x - c.x, z - c.z) <= c.r) return c.id;
  return 'suburb';
}
export const isCoreZone = (zone: string): boolean => zone.endsWith('-core');

/** Zone default storeys, +1 or -1 for a quarter of the buildings each (seeded by id), clamped to 1-4. */
export function guessLevels(zone: keyof typeof styles.defaultLevels, id: string): number {
  const h = hash01(`${id}:levels`);
  const base = styles.defaultLevels[zone];
  return Math.min(4, Math.max(1, base + (h < 0.25 ? -1 : h >= 0.75 ? 1 : 0)));
}

export interface GradeInput {
  src: 'osm' | 'overture' | 'openbuildings';
  /** Measured height in metres, when a source states one. */
  heightM?: number;
  /** Storey count, when a source states one. */
  levels?: number;
  /** Position is inside a historic-core zone circle. */
  core: boolean;
}

/** Storey count to metres, as the building extrusion does. */
export const levelsToHeight = (levels: number): number => levels * styles.levelHeightM + styles.parapetM;

/**
 * One grade per footprint, first match wins: tall (known height over 20 m), real (height or storeys known),
 * core (historic-core zone), detected (Open Buildings), infill (second set only), else osm.
 */
export function assignGrade(g: GradeInput): BuildingGrade {
  const known = g.heightM ?? (g.levels !== undefined ? levelsToHeight(g.levels) : undefined);
  if (known !== undefined && known > TALL_M) return 'tall';
  if (known !== undefined) return 'real';
  if (g.core) return 'core';
  if (g.src === 'openbuildings') return 'detected';
  if (g.src === 'overture') return 'infill';
  return 'osm';
}

/** Parses an OpenStreetMap or Overture height value ("12", "12.5", "12 m"); undefined when absent or not positive. */
export function parseHeight(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export function parseLevels(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export interface Candidate { id: string; ring: Ring; heightM?: number; levels?: number }
export interface DedupeStats { read: number; slivers: number; duplicates: number; contained: number; added: number }

/**
 * Keeps the candidates that are not duplicates of anything in `existing`: intersection over union under
 * IOU_DUPLICATE with every footprint there, and under COVERED_DUPLICATE of the candidate's own area inside any one.
 * Candidates are snapped and simplified first; those under SLIVER_M2 are dropped. Candidates are not compared
 * with each other, each source set is already free of overlaps.
 */
export class Deduper {
  readonly kept: Candidate[] = [];
  readonly stats: DedupeStats = { read: 0, slivers: 0, duplicates: 0, contained: 0, added: 0 };
  constructor(private existing: FootprintIndex, private snap = true) {}
  offer(c: Candidate): 'added' | 'sliver' | 'duplicate' | 'contained' {
    this.stats.read++;
    const ring = this.snap ? snapSimplify(c.ring) : c.ring;
    if (!ring) { this.stats.slivers++; return 'sliver'; }
    const why = this.existing.duplicate(ring);
    if (why === 'iou') { this.stats.duplicates++; return 'duplicate'; }
    if (why === 'contained') { this.stats.contained++; return 'contained'; }
    this.kept.push({ ...c, ring });
    this.stats.added++;
    return 'added';
  }
}

export function dedupe(candidates: Iterable<Candidate>, existing: FootprintIndex, opts: { snap?: boolean } = {}): { kept: Candidate[]; stats: DedupeStats } {
  const d = new Deduper(existing, opts.snap !== false);
  for (const c of candidates) d.offer(c);
  return { kept: d.kept, stats: d.stats };
}
