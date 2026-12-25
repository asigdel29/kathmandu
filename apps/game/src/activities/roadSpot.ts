import { isDrivable, type NavGraph } from '../traffic/NavGraph.ts';
import { laneCentre, type XZ } from '../traffic/lane.ts';
import { pushOutOfBox, type WalkWorld } from '../physics/walker.ts';

export interface RoadSpot { x: number; z: number; yaw: number }

/** Room kept beside a vehicle put down, m. */
const MARGIN_M = 0.25;
/** Road kept free of walls ahead of a vehicle put down, m: it can move off. A longer run moves starts much farther. */
const RUN_M = 3;
/** Another vehicle is in the way when it is this close to the nose or the tail, m. */
const BLOCK_M = 1.5;
/** Spacing of the other places tried along an edge when the nearest one is not free, m. */
const ALONG_M = 3;

/** Whether the circle (x, z, r) meets a vehicle whose top is above `yLo`. */
function vehicleAt(world: Pick<WalkWorld, 'boxes'>, x: number, z: number, r: number, yLo: number): boolean {
  return (world.boxes?.(x, z, r + 0.5) ?? []).some((b) => yLo < b.top && pushOutOfBox({ x, z }, b, r));
}

/**
 * Whether the circle (x, z, r) is free of every wall meeting [yLo, yHi], and with `boxes` of every vehicle. It counts the
 * walls a street runs through, which let a walker pass but stop a vehicle.
 */
export function clear(world: Pick<WalkWorld, 'grids' | 'boxes'>, x: number, z: number, r: number, yLo: number, yHi: number, boxes = true): boolean {
  for (const g of world.grids.values()) if (!g.full.clear(x, z, r, yLo, yHi)) return false;
  return !boxes || !vehicleAt(world, x, z, r, yLo);
}

/**
 * Whether a vehicle of this size can stand at a spot and drive off: the ground it covers is free of walls and of other
 * vehicles, and the `run` metres ahead of it are free of walls. A vehicle ahead does not count, because it moves.
 */
export function spotFits(world: Pick<WalkWorld, 'inside' | 'grids' | 'boxes'>, size: { width: number; length: number; height: number }, groundY: (x: number, z: number) => number, run = RUN_M): (s: RoadSpot) => boolean {
  const r = size.width / 2 + MARGIN_M, half = size.length / 2;
  return (s) => {
    const y = groundY(s.x, s.z), lo = y + 0.4, hi = y + size.height + 0.5; // over the kerbs
    if (world.inside(s.x, s.z, lo, hi)) return false;
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
    for (let d = -half; d < half + run + r / 2; d += r / 2) {
      if (!clear(world, s.x + fx * d, s.z + fz * d, r, lo, hi, d <= half)) return false;
    }
    return true;
  };
}

/** Whether another vehicle touches a vehicle that stands at `s`, or is just ahead of it or behind it. */
export function vehicleNear(world: Pick<WalkWorld, 'boxes'>, size: { width: number; length: number; height: number }, groundY: (x: number, z: number) => number, s: RoadSpot): boolean {
  const r = size.width / 2 + MARGIN_M, reach = size.length / 2 + BLOCK_M - r;
  const y = groundY(s.x, s.z), fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
  for (let d = -reach; d < reach + r / 2; d += r / 2) {
    if (vehicleAt(world, s.x + fx * Math.min(d, reach), s.z + fz * Math.min(d, reach), r, y + 0.4)) return true;
  }
  return false;
}

/**
 * The place on a road nearest to a point: the lane centre (Kathmandu drives on the left) of a drivable edge, facing the
 * way that lane runs. With `fits`, the nearest such place that passes it: the other way along the same road first, then
 * farther along, then the next roads. The plain nearest place when none passes. Undefined when no drivable road is
 * within `maxM`.
 *
 * With `heading`, for a vehicle that is on the road already: only the lane that runs its way (a one-way road has one),
 * first with that heading as it is, then along the lane. It is never turned into the oncoming lane.
 */
export function nearestRoadSpot(graph: NavGraph, at: { x: number; z: number }, maxM = 400, fits?: (s: RoadSpot) => boolean, heading?: number): RoadSpot | undefined {
  const found: { d: number; a: XZ; b: XZ; t: number; width: number; oneway: boolean }[] = [];
  for (const e of graph.edges()) {
    if (!isDrivable(e)) continue;
    const a = graph.node(e.from), b = graph.node(e.to);
    if (!a || !b) continue;
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
    if (l2 < 1) continue;
    const t = Math.max(0.1, Math.min(0.9, ((at.x - a.x) * dx + (at.z - a.z) * dz) / l2)); // away from the junction nodes
    const add = (u: number) => {
      const d = Math.hypot(a.x + dx * u - at.x, a.z + dz * u - at.z);
      if (d <= maxM) found.push({ d, a, b, t: u, width: e.width, oneway: e.oneway });
    };
    add(t);
    if (!fits) continue;
    const step = ALONG_M / Math.sqrt(l2);
    for (let u = t - step; u >= 0.1; u -= step) add(u);
    for (let u = t + step; u <= 0.9; u += step) add(u);
  }
  found.sort((p, q) => p.d - q.d);
  const spot = (a: XZ, b: XZ, t: number, width: number): RoadSpot => {
    const c = laneCentre(a, b, t, width);
    return { x: c.x, z: c.z, yaw: Math.atan2(b.x - a.x, b.z - a.z) };
  };
  let nearest: RoadSpot | undefined;
  for (const { a, b, t, width, oneway } of found) {
    let s = spot(a, b, t, width);
    if (heading !== undefined) {
      if (!oneway && Math.cos(heading - s.yaw) < 0) s = spot(b, a, 1 - t, width);
      nearest ??= s;
      const held = { ...s, yaw: heading };
      if (fits && Math.cos(heading - s.yaw) > 0 && fits(held)) return held;
      if (!fits || fits(s)) return s;
      continue;
    }
    nearest ??= s;
    if (!fits || fits(s)) return s;
    if (oneway) continue;
    const back = spot(b, a, 1 - t, width);
    if (fits(back)) return back;
  }
  return nearest;
}
