import { isDrivable, type NavGraph } from '../traffic/NavGraph.ts';
import { dist, type XZ } from './common.ts';

/** A spot at the kerb where a person stands waving, facing the road. */
export interface Kerb { id: string; x: number; z: number; yaw: number; variant: number }

export interface KerbOptions {
  /** Spots must lie between minDist and radius from `near`, m. */
  radius: number; minDist: number;
  /** Spots keep this far apart, and from `avoid`, m. */
  minSep: number;
  r: () => number;
  avoid: readonly XZ[];
  /** How many tries before giving up. */
  attempts?: number;
}

/** Metres from the kerb line to where the person stands: just outside the carriageway edge. */
const OUTSIDE_M = 0.8;
const MIN_EDGE_M = 14;

/** Taxis are hailed on streets a car can drive down, not in the lanes: kerbs sit beside carriageways at least this wide when any are in reach. */
const MIN_WIDTH_M = 5;

/**
 * One kerb spot beside a drivable road near `near`: a point along a random edge (longer roads likelier), on a random
 * side, just outside the carriageway, facing the road. Undefined when nothing fits.
 */
export function pickKerb(graph: NavGraph, near: XZ, serial: number, o: KerbOptions): Kerb | undefined {
  const edges: { e: ReturnType<NavGraph['edges']> extends IterableIterator<infer E> ? E : never; a: XZ; b: XZ }[] = [];
  let wide = 0;
  for (const e of graph.edges()) {
    if (!isDrivable(e) || e.length < MIN_EDGE_M) continue;
    const a = graph.node(e.from), b = graph.node(e.to);
    if (!a || !b) continue;
    // the nearest point of the edge must be within reach
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((near.x - a.x) * dx + (near.z - a.z) * dz) / l2)) : 0;
    if (Math.hypot(a.x + dx * t - near.x, a.z + dz * t - near.z) > o.radius) continue;
    edges.push({ e, a, b });
    if (e.width >= MIN_WIDTH_M) wide++;
  }
  // wide streets when there are any in reach (an alley has a stall in it and a taxi cannot get through)
  const use = wide > 0 ? edges.filter((x) => x.e.width >= MIN_WIDTH_M) : edges;
  let total = 0;
  const cum: number[] = [];
  for (const x of use) { total += x.e.length; cum.push(total); }
  if (use.length === 0) return undefined;
  for (let k = 0; k < (o.attempts ?? 24); k++) {
    const pickAt = o.r() * total;
    let lo = 0, hi = cum.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid]! < pickAt) lo = mid + 1; else hi = mid; }
    const { e, a, b } = use[lo]!;
    const t = (4 + o.r() * (e.length - 8)) / e.length;
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
    const side = o.r() < 0.5 ? 1 : -1;
    const off = e.width / 2 + OUTSIDE_M;
    // (-dz, dx) is the right-hand perpendicular of the edge direction
    const x = a.x + dx * t - (dz / len) * off * side, z = a.z + dz * t + (dx / len) * off * side;
    const d = dist({ x, z }, near);
    if (d > o.radius || d < o.minDist) continue;
    if (o.avoid.some((p) => dist(p, { x, z }) < o.minSep)) continue;
    return { id: `kerb${serial}`, x, z, yaw: Math.atan2((dz / len) * side, -(dx / len) * side), variant: Math.floor(o.r() * 4) };
  }
  return undefined;
}
