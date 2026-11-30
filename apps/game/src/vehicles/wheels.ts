import type { VehicleTuning, VehicleType } from '@ktm/schema';

export interface WheelSpec { x: number; z: number; steer: boolean; drive: boolean; }

const BIKE_TRACK = 0.3;

/**
 * Physics wheel mounts of a vehicle, in the chassis frame (+Z forward, +X the vehicle's left, origin at the centre).
 * The index is the ray index the drivable vehicle and the traffic model both use for that wheel.
 */
export function wheelLayout(type: VehicleType, t: VehicleTuning): WheelSpec[] {
  const front = t.frontAxle ?? t.length / 2 - Math.max(0.35, t.wheelRadius * 1.6);
  const rear = -(t.rearAxle ?? front);
  const side = (track: number) => track / 2;
  switch (type) {
    case 'tempo': {
      const x = side(t.width - 0.15);
      return [
        { x: 0, z: front, steer: true, drive: false },
        { x, z: rear, steer: false, drive: true },
        { x: -x, z: rear, steer: false, drive: true },
      ];
    }
    case 'motorbike': {
      const x = side(BIKE_TRACK);
      return [
        { x, z: front, steer: true, drive: false },
        { x: -x, z: front, steer: true, drive: false },
        { x, z: rear, steer: false, drive: true },
        { x: -x, z: rear, steer: false, drive: true },
      ];
    }
    case 'taxi':
    case 'micro':
    case 'bus':
    case 'truck': {
      const x = side(t.width - 0.25);
      return [
        { x, z: front, steer: true, drive: false },
        { x: -x, z: front, steer: true, drive: false },
        { x, z: rear, steer: false, drive: true },
        { x: -x, z: rear, steer: false, drive: true },
      ];
    }
  }
}
