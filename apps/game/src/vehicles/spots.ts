/**
 * Where the game puts a vehicle down: at a start, and when a driven one cannot get on. It comes with the driving code,
 * so the first frame does not carry it.
 */
import type { VehicleType, VehicleTunings } from '@ktm/schema';
import { nearestRoadSpot, type RoadSpot, spotFits, vehicleNear } from '../activities/roadSpot.ts';
import type { WalkWorld } from '../physics/walker.ts';
import type { NavGraph } from '../traffic/NavGraph.ts';
import { StuckWatch } from './stuck.ts';
import type { Vehicle } from './Vehicle.ts';

/** The vehicle places of one world: its roads, its walls and its ground. */
export function vehicleSpots(graph: NavGraph, walk: WalkWorld, groundY: (x: number, z: number) => number, tunings: VehicleTunings['vehicles']) {
  /** Watches the driven vehicle for a place it cannot get out of. */
  const stuck = new StuckWatch();
  /** The road spot nearest a point where a vehicle of this type has room to stand and drive off; `heading` is the one it has on the road. */
  const near = (type: VehicleType, at: { x: number; z: number }, heading?: number): RoadSpot | undefined =>
    nearestRoadSpot(graph, at, undefined, spotFits(walk, tunings[type], groundY), heading);
  return {
    near,
    /** The place for a vehicle that a link or a saved game names: its own, when nothing is under it there. */
    named: (type: VehicleType, at: RoadSpot): RoadSpot => (spotFits(walk, tunings[type], groundY, 0)(at) ? at : near(type, at) ?? at),
    /** One physics step of the driven vehicle: true when it lay on its side, or went neither forward nor back, and was stood upright where there is room. */
    recover(dt: number, v: Vehicle, throttle: number): boolean {
      const blocked = () => vehicleNear(walk, v.tuning, groundY, { x: v.position.x, z: v.position.z, yaw: v.yaw });
      if (!stuck.step(dt, v.position, v.yaw, v.upY, throttle, blocked)) return false;
      const s = near(v.type, v.position, v.yaw);
      if (s) v.standAt(s.x, groundY(s.x, s.z), s.z, s.yaw);
      return s !== undefined;
    },
  };
}
