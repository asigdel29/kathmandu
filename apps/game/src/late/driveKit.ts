/**
 * Everything that drives or parks a vehicle, as one chunk: the vehicles and their paper, the ambient traffic, the people on
 * the street, the Drive interface (mode bar, pickers, activities) and the pins. The first frame needs none of it, so the
 * game loads it once that frame is out (a test or a capture run loads it first); `main.ts` holds it as `drive`.
 */
import driveCss from '../ui/driveUi.css?inline';

// the stylesheet comes inside the chunk's own file: one request, and nothing waits on a second
document.head.append(Object.assign(document.createElement('style'), { textContent: driveCss }));
import { Vector3, type Scene } from 'three';
import { tileOrigin } from '@ktm/geo';
import { VehicleTunings } from '@ktm/schema';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import type { XZ } from '../vehicles/Garage.ts';
import { fallbackSpawns, propSpawns, type Spawn } from '../vehicles/parkSpawns.ts';
import { prepareVehicleType } from '../vehicles/paperVehicle.ts';
import { Vehicle } from '../vehicles/Vehicle.ts';
import type { LoadedTile } from '../world/TileLoader.ts';
import vehiclesJson from '../../../../world/vehicles.json';

export { Vehicle } from '../vehicles/Vehicle.ts';
export { prepareVehicleType, prewarmVehicles, vehiclesPreparing } from '../vehicles/paperVehicle.ts';
export { Traffic, VEHICLE_HEIGHT_M, VEHICLE_REACH_M } from '../traffic/Traffic.ts';
export { Pedestrians } from '../people/Pedestrians.ts';
export { PuppetBatch } from '../people/PuppetBatch.ts';
export { FIGURE_KINDS, FIGURE_POOL_DEFAULT } from '../people/PedFigures.ts';
export { rushHour } from '../activities/rush.ts';
export { vehicleSpots } from '../vehicles/spots.ts';
export { lineupSpawns } from '../vehicles/parkSpawns.ts';
export { DriveUi } from '../activities/Drive.ts';
export { Markers } from '../missions/Markers.ts';
export { seatOffset } from '../vehicles/seats.ts';
export { footTests, getOffSpot } from '../world/getOff.ts';
export { shutIn } from '../physics/shutIn.ts';
export { followArm } from '../camera/cameraArm.ts';

/** The tuning of every vehicle type (world/vehicles.json, checked against its schema). */
export const tunings = VehicleTunings.parse(vehiclesJson);

/** Where the parked vehicles stand: the taxi_spawn props of the full tiles that are in, else one of each type near the start. */
export function parkedSpawns(tiles: Iterable<LoadedTile>, start: XZ, lookAt: XZ): Spawn[] {
  const full = [...tiles].flatMap((t) => (t.lod === 0 && t.props ? [{ origin: tileOrigin(t.id), props: t.props.props }] : []));
  const spawns = propSpawns(full, start);
  return spawns.length > 0 ? spawns : fallbackSpawns(start, lookAt);
}

/** Puts a vehicle at each place, once the cards of their types are printed (in the print worker). */
export async function standVehicles(at: readonly Spawn[], scene: Scene, paper: PaperTextures, groundY: (x: number, z: number) => number): Promise<Vehicle[]> {
  await Promise.all([...new Set(at.map((s) => s.type))].map((type) => prepareVehicleType(type, paper, tunings.vehicles[type])));
  return at.map((s) => new Vehicle(scene, s.type, tunings.vehicles[s.type], new Vector3(s.x, groundY(s.x, s.z), s.z), s.yaw, paper));
}
