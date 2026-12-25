/**
 * Where a player who gets off a vehicle, a boat, a paraglider or a pigeon is put on foot: never inside a landmark's walls.
 * The walls are those of the plan (`landmarkPlan.ts`), so it does not matter whether the landmark is built yet. Courtyards,
 * terraces and the ground under a roof are places to stand.
 */
import type { Cover } from './landmarkPlan.ts';

type Ground = { x: number; z: number };

/** A place to stand. `moved` says that it is none of the places asked for: its height is that of the ground there. */
export interface FootSpot { x: number; z: number; yaw: number; moved: boolean }

/**
 * The first of `places` that is outside the walls, facing `yaw`. With all of them inside, the street `street` finds for
 * the first one, turned the way it says (degrees clockwise from north).
 */
export function getOffSpot(covered: Cover, street: (x: number, z: number) => Ground & { heading: number }, yaw: number, ...places: [Ground, ...Ground[]]): FootSpot {
  const free = places.find((p) => !covered(p.x, p.z, true));
  if (free) return { x: free.x, z: free.z, yaw, moved: free !== places[0] };
  const at = street(places[0].x, places[0].z);
  return { x: at.x, z: at.z, yaw: Math.PI - (at.heading * Math.PI) / 180, moved: true };
}
