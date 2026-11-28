import * as THREE from 'three';
import type { VehicleType } from '@ktm/schema';

/**
 * Where the driver sits per vehicle type, in the vehicle group's local frame (+Z forward, +X left, +Y up, origin on
 * the ground under the footprint centre): the point on the floor under the driver's hips. The driver is on the
 * right-hand side (Nepal drives on the left), which is -X. A seated figure's hips are `SEATED_HIP_M` above this
 * point and its legs reach `SEATED_REACH_M` forward of it (see paper/puppet.ts).
 * Interim values (the old model's) until the paper vehicles set their own.
 */
const SEAT_OFFSETS: Record<VehicleType, THREE.Vector3> = {
  tempo: new THREE.Vector3(-0.25, 0.5, -0.05),
  taxi: new THREE.Vector3(-0.3, 0.4, -0.15),
  // Relative to the vehicle's rider anchor (motorbike), which the motorbike passes as the seat parent (see main.ts).
  motorbike: new THREE.Vector3(0, -0.55, 0.15),
  micro: new THREE.Vector3(-0.4, 0.6, 0.9),
  bus: new THREE.Vector3(-0.6, 0.9, 4.3),
  truck: new THREE.Vector3(-0.45, 0.9, 3.0),
};

/** A copy of the driver's seat offset for a vehicle type. */
export function seatOffset(type: VehicleType): THREE.Vector3 {
  return SEAT_OFFSETS[type].clone();
}
