/**
 * Everything that drives or parks a vehicle, as one chunk: the vehicles and their paper, the ambient traffic, the people on
 * the street, the Drive interface (mode bar, pickers, activities) and the pins. The first frame needs none of it, so the
 * game loads it once that frame is out (a test or a capture run loads it first); `main.ts` holds it as `drive`.
 */
import driveCss from '../ui/driveUi.css?inline';

// the stylesheet comes inside the chunk's own file: one request, and nothing waits on a second
document.head.append(Object.assign(document.createElement('style'), { textContent: driveCss }));
import { VehicleTunings } from '@ktm/schema';
import vehiclesJson from '../../../../world/vehicles.json';

export { Vehicle } from '../vehicles/Vehicle.ts';
export { prepareVehicleType, prewarmVehicles, vehiclesPreparing } from '../vehicles/paperVehicle.ts';
export { Traffic, VEHICLE_HEIGHT_M, VEHICLE_REACH_M } from '../traffic/Traffic.ts';
export { Pedestrians } from '../people/Pedestrians.ts';
export { PuppetBatch } from '../people/PuppetBatch.ts';
export { FIGURE_KINDS, FIGURE_POOL_DEFAULT } from '../people/PedFigures.ts';
export { rushHour } from '../activities/rush.ts';
export { vehicleSpots } from '../vehicles/spots.ts';
export { fallbackSpawns, lineupSpawns, propSpawns } from '../vehicles/parkSpawns.ts';
export { DriveUi } from '../activities/Drive.ts';
export { Markers } from '../missions/Markers.ts';
export { seatOffset } from '../vehicles/seats.ts';
export { footTests, getOffSpot } from '../world/getOff.ts';
export { shutIn } from '../physics/shutIn.ts';
export { followArm } from '../camera/cameraArm.ts';

/** The tuning of every vehicle type (world/vehicles.json, checked against its schema). */
export const tunings = VehicleTunings.parse(vehiclesJson);
