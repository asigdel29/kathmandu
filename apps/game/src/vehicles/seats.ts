import * as THREE from 'three';
import type { VehicleType } from '@ktm/schema';
import { seatPoint } from './vehicleLayout.ts';

/**
 * Where the driver sits per vehicle type, in the vehicle's ground frame (+Z forward, +X left, +Y up, origin on the
 * ground under the footprint centre): the point on the floor under the driver's hips. The driver is on the right-hand
 * side (Nepal drives on the left), which is -X. A seated figure's hips are `SEATED_HIP_M` above this point and its legs
 * reach `SEATED_REACH_M` forward of it (see paper/puppet.ts). The numbers live with the layouts in vehicleLayout.ts;
 * for the motorbike the point is relative to the bike's seat node (its rider hip), so it is the origin.
 */
export function seatOffset(type: VehicleType): THREE.Vector3 {
  const s = seatPoint(type);
  return new THREE.Vector3(s.x, s.y, s.z);
}
