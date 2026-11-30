import Flatbush from 'flatbush';
import type { BusStop, LabelsFile, PlaceLabel, RoadLabel, SignageInput, Transit } from '@ktm/schema';
import { ROAD_LABEL_CLASSES } from '@ktm/schema';
import { pointInRing, type XZ } from '../build/props.ts';
import { namesOf } from './names.ts';
import { routeNumber, sortRefs } from './opl.ts';

export type Seg = [number, number, number, number];
export interface Nearest { x: number; z: number; dx: number; dz: number; d: number }

/** Nearest point on a set of road segments within a reach: the facade, stop and board code all ask the same question. */
export class SegmentIndex {
  private index: Flatbush | null;
  constructor(private segs: Seg[]) {
    this.index = segs.length ? new Flatbush(segs.length) : null;
    if (this.index) { for (const [ax, az, bx, bz] of segs) this.index.add(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz)); this.index.finish(); }
  }
  nearest(x: number, z: number, reach: number): Nearest | undefined {
    if (!this.index) return undefined;
    let best: Nearest | undefined;
    for (const k of this.index.search(x - reach, z - reach, x + reach, z + reach)) {
      const [ax, az, bx, bz] = this.segs[k]!;
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      const t = l2 ? Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / l2, 0), 1) : 0;
      const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
      if (d <= reach && (!best || d < best.d)) { const l = Math.sqrt(l2) || 1; best = { x: px, z: pz, dx: dx / l, dz: dz / l, d }; }
    }
    return best;
  }
}

/** A bus stop is drawn at most this far (m) from a vehicle road, and never inside a building. */
export const STOP_ROAD_REACH_M = 22;

/** The stops of a tile on the page: the disc faces along the nearest road, the pole stands where the stop is mapped. */
export function placeStops(input: SignageInput['stops'], roads: SegmentIndex, yAt: (x: number, z: number) => number, blocked: (x: number, z: number) => boolean): BusStop[] {
  const out: BusStop[] = [];
  for (const s of input) {
    const r = roads.nearest(s.x, s.z, STOP_ROAD_REACH_M);
    if (!r || blocked(s.x, s.z)) continue;
    out.push({
      id: s.id, x: round2(s.x), y: round2(yAt(s.x, s.z)), z: round2(s.z), rotY: Math.round(Math.atan2(r.dx, r.dz) * 1000) / 1000,
      refs: s.refs.slice(0, 12),
      ...(s.name ? { name: s.name } : {}), ...(s.nameNe ? { nameNe: s.nameNe } : {}),
    });
  }
  return out;
}

const round2 = (v: number): number => Math.round(v * 100) / 100;

/** A route stop and a mapped bus stop within this distance (m) are the same pole. */
export const ROUTE_STOP_MERGE_M = 12;

type StopInput = SignageInput['stops'][number];

/**
 * The stops of the Drive activities' bus routes (`transit.json`) that lie in this tile, one entry per route and stop, with
 * the route's printed number (none when the route has no number a disc can hold).
 */
export function routeStopInputs(transit: Transit, toLocal: (lon: number, lat: number) => { x: number; z: number }, size = 800): StopInput[] {
  const out: StopInput[] = [];
  for (const r of transit.routes) {
    const ref = routeNumber(r.ref);
    for (const s of r.stops) {
      const p = toLocal(s.lon, s.lat);
      if (p.x < 0 || p.x >= size || p.z < 0 || p.z >= size) continue;
      out.push({ id: s.id, x: p.x, z: p.z, name: s.name, ...(s.nameNe ? { nameNe: s.nameNe } : {}), refs: ref ? [ref] : [] });
    }
  }
  return out;
}

/**
 * The pole of a route's stop is the printed pole: a route stop within `reach` of a mapped bus stop adds its route number to
 * that stop's disc, and a route stop with no pole beside it gets one (the stops F4's bus runs to are the stops that show
 * a disc). Stops are visited in id order, so the result does not depend on the order the routes are listed in.
 */
export function mergeRouteStops(base: readonly StopInput[], route: readonly StopInput[], reach = ROUTE_STOP_MERGE_M): StopInput[] {
  const out: StopInput[] = base.map((s) => ({ ...s, refs: [...s.refs] }));
  const sorted = [...route].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : (a.refs[0] ?? '') < (b.refs[0] ?? '') ? -1 : 1));
  for (const r of sorted) {
    let best: StopInput | undefined, bd = reach;
    for (const s of out) { const d = Math.hypot(s.x - r.x, s.z - r.z); if (d <= bd) { best = s; bd = d; } }
    if (!best) { out.push({ ...r, refs: [...r.refs] }); continue; }
    best.refs = sortRefs(new Set([...best.refs, ...r.refs])).slice(0, 12);
    if (!best.name && r.name) best.name = r.name;
    if (!best.nameNe && r.nameNe) best.nameNe = r.nameNe;
  }
  return out;
}

/** Road pieces that carry their name on the HUD: trunk, primary and secondary, at least this long (m). */
export const ROAD_LABEL_MIN_M = 40;
/** Points of a road label are thinned to about this spacing (m). */
const ROAD_LABEL_STEP_M = 15;

export function pathLength(pts: XZ[]): number {
  let l = 0;
  for (let i = 0; i + 1 < pts.length; i++) l += Math.hypot(pts[i + 1]![0] - pts[i]![0], pts[i + 1]![1] - pts[i]![1]);
  return l;
}

/** The centreline kept every ~15 m, ends included. */
export function thin(pts: XZ[], step = ROAD_LABEL_STEP_M): XZ[] {
  const out: XZ[] = [pts[0]!];
  let last = pts[0]!;
  for (let i = 1; i < pts.length - 1; i++) { const p = pts[i]!; if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= step) { out.push(p); last = p; } }
  out.push(pts.at(-1)!);
  return out;
}

export function roadLabelOf(id: string, highway: string, tags: Record<string, string | boolean>, pts: XZ[]): RoadLabel | undefined {
  if (!(ROAD_LABEL_CLASSES as readonly string[]).includes(highway) || pts.length < 2 || pathLength(pts) < ROAD_LABEL_MIN_M) return undefined;
  const names = namesOf(tags);
  if (!names.name && !names.nameNe) return undefined;
  return { id, cls: highway as RoadLabel['cls'], ...names, pts: thin(pts).map(([x, z]) => [round2(x), round2(z)] as [number, number]) };
}

/** The tile's place tags: those whose anchor lies in the tile (the input already is). */
export function placeLabels(input: SignageInput['places']): PlaceLabel[] {
  return input.filter((p) => p.x >= 0 && p.x < 800 && p.z >= 0 && p.z < 800).map((p) => ({ ...p, x: round2(p.x), z: round2(p.z) }));
}

export function labelsFile(places: PlaceLabel[], roads: RoadLabel[]): LabelsFile | undefined {
  return places.length || roads.length ? { places, roads } : undefined;
}
