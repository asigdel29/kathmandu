/** Where the parked vehicles of the start stand. It comes with the driving code: nothing of the first frame needs it. No three.js or Rapier here. */
import type { Prop, VehicleType } from '@ktm/schema';
import { yawTowards, type XZ } from './Garage.ts';

export interface Spawn { type: VehicleType; x: number; z: number; yaw: number }

export const SPAWN_CYCLE: readonly VehicleType[] = ['tempo', 'taxi', 'motorbike'];
export const FALLBACK_DISTANCE_M = 15;
const FALLBACK_SPREAD_M = 4;

/**
 * One vehicle of each type when a tile has no taxi_spawn props: on a 15 m arc behind the spawn
 * (away from the look-at, so a vehicle started at the spawn drives clear of them), a few metres apart, facing the look-at.
 */
export function fallbackSpawns(start: XZ, lookAt: XZ, distance = FALLBACK_DISTANCE_M): Spawn[] {
  const yaw = yawTowards(start, lookAt);
  const back = yaw + Math.PI;
  const da = FALLBACK_SPREAD_M / distance;
  return SPAWN_CYCLE.map((type, i) => {
    const a = back + (i - 1) * da;
    return { type, x: start.x + Math.sin(a) * distance, z: start.z + Math.cos(a) * distance, yaw };
  });
}

/**
 * Every type in one row across the view, `distance` m ahead of the start and facing the look-at, each `gap` m beyond the last
 * vehicle's width: the roster line-up (`?garage=1`). The row is centred on the line from the start to the look-at.
 */
export function lineupSpawns(start: XZ, lookAt: XZ, types: readonly { type: VehicleType; width: number }[], distance = 14, gap = 1.6): Spawn[] {
  const yaw = yawTowards(start, lookAt);
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const rx = fz, rz = -fx; // to the right of the heading
  const total = types.reduce((s, t) => s + t.width + gap, -gap);
  let at = -total / 2;
  return types.map((t) => {
    const off = at + t.width / 2;
    at += t.width + gap;
    return { type: t.type, x: start.x + fx * distance + rx * off, z: start.z + fz * distance + rz * off, yaw };
  });
}

/** taxi_spawn props of the given tiles in world space, nearest first (at most `max`), types cycling tempo, taxi, motorbike. */
export function propSpawns(tiles: readonly { origin: XZ; props: readonly Prop[] }[], near: XZ, max = 24): Spawn[] {
  const pts: { x: number; z: number; yaw: number; d: number }[] = [];
  for (const t of tiles) for (const p of t.props) {
    if (p.type !== 'taxi_spawn') continue;
    const x = t.origin.x + p.x; const z = t.origin.z + p.z;
    pts.push({ x, z, yaw: p.rotY, d: (x - near.x) ** 2 + (z - near.z) ** 2 });
  }
  pts.sort((a, b) => a.d - b.d);
  return pts.slice(0, max).map((p, i) => ({ type: SPAWN_CYCLE[i % SPAWN_CYCLE.length]!, x: p.x, z: p.z, yaw: p.yaw }));
}
