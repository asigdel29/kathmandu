import { isDrivable, type NavGraph } from '../traffic/NavGraph.ts';
import { laneCentre } from '../traffic/lane.ts';

export interface RoadSpot { x: number; z: number; yaw: number }

/**
 * The place on a road nearest to a point: the lane centre (Kathmandu drives on the left) of the nearest drivable edge,
 * facing the way that lane runs. Undefined when no drivable road is within `maxM`. This is where a vehicle picked in
 * the Drive picker is put down, so it never starts inside a building.
 */
export function nearestRoadSpot(graph: NavGraph, at: { x: number; z: number }, maxM = 400): RoadSpot | undefined {
  let best: { d: number; a: { x: number; z: number }; b: { x: number; z: number }; t: number; width: number } | undefined;
  for (const e of graph.edges()) {
    if (!isDrivable(e)) continue;
    const a = graph.node(e.from), b = graph.node(e.to);
    if (!a || !b) continue;
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
    if (l2 < 1) continue;
    const t = Math.max(0.1, Math.min(0.9, ((at.x - a.x) * dx + (at.z - a.z) * dz) / l2)); // away from the junction nodes
    const d = Math.hypot(a.x + dx * t - at.x, a.z + dz * t - at.z);
    if (d <= maxM && (!best || d < best.d)) best = { d, a, b, t, width: e.width };
  }
  if (!best) return undefined;
  const c = laneCentre(best.a, best.b, best.t, best.width);
  return { x: c.x, z: c.z, yaw: Math.atan2(best.b.x - best.a.x, best.b.z - best.a.z) };
}
