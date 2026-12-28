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

/** Road a driver gets ahead of a vehicle put down, where a spot that has it is at most `DETOUR_M` farther than one that only lets it move off, m. */
const LONG_RUN_M = 10;
const DETOUR_M = 6;

/** The vehicle places of one world: its roads, its walls and its ground. */
export function vehicleSpots(graph: NavGraph, walk: WalkWorld, groundY: (x: number, z: number) => number, tunings: VehicleTunings['vehicles']) {
  /** Watches the driven vehicle for a place it cannot get out of. */
  const stuck = new StuckWatch();
  /** The road spot nearest a point where a vehicle of this type has room to stand and drive off; `heading` is the one it has on the road. */
  const near = (type: VehicleType, at: { x: number; z: number }, heading?: number): RoadSpot | undefined => {
    const short = nearestRoadSpot(graph, at, undefined, spotFits(walk, tunings[type], groundY), heading);
    if (!short) return undefined;
    const fits = spotFits(walk, tunings[type], groundY, LONG_RUN_M);
    // with none that fits within the detour, the search gives the nearest spot as it is: it is asked again
    const long = nearestRoadSpot(graph, at, Math.hypot(short.x - at.x, short.z - at.z) + DETOUR_M, fits, heading);
    return long && fits(long) ? long : short;
  };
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
