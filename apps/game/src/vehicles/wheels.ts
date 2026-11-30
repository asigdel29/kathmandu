import type { VehicleTuning, VehicleType } from '@ktm/schema';

/** One physics wheel mount; `radius` is the drawn disc's radius when it differs from the tuning's wheelRadius (the tractor's small fronts). */
export interface WheelSpec { x: number; z: number; steer: boolean; drive: boolean; radius?: number }

const BIKE_TRACK = 0.3;
/** The tractor's rear axle stands under its own seat, not at the middle of the whole outfit (tractor and trailer). */
export const TRACTOR_AXLES = { front: 2.3, rear: 0.7, trailer: -2.5, frontRadius: 0.32, trailerRadius: 0.4 } as const;

/** Types with a lean pivot and two drawn wheels (front and rear rays 0 and 2 of the four mounts). */
export const TWO_WHEEL_TYPES: readonly VehicleType[] = ['motorbike', 'scooter', 'delivery'];

/**
 * Physics wheel mounts of a vehicle, in the chassis frame (+Z forward, +X the vehicle's left, origin at the centre).
 * The index is the ray index the drivable vehicle and the traffic model both use for that wheel.
 */
export function wheelLayout(type: VehicleType, t: VehicleTuning): WheelSpec[] {
  const front = t.frontAxle ?? t.length / 2 - Math.max(0.35, t.wheelRadius * 1.6);
  const rear = -(t.rearAxle ?? front);
  const side = (track: number) => track / 2;
  switch (type) {
    case 'tempo':
    case 'rickshaw': {
      const x = side(t.width - 0.15);
      return [
        { x: 0, z: front, steer: true, drive: false },
        { x, z: rear, steer: false, drive: true },
        { x: -x, z: rear, steer: false, drive: true },
      ];
    }
    case 'motorbike':
    case 'scooter':
    case 'delivery': {
      const x = side(BIKE_TRACK);
      return [
        { x, z: front, steer: true, drive: false },
        { x: -x, z: front, steer: true, drive: false },
        { x, z: rear, steer: false, drive: true },
        { x: -x, z: rear, steer: false, drive: true },
      ];
    }
    case 'tractor': {
      const A = TRACTOR_AXLES;
      return [
        { x: 0.62, z: A.front, steer: true, drive: false, radius: A.frontRadius },
        { x: -0.62, z: A.front, steer: true, drive: false, radius: A.frontRadius },
        { x: 0.8, z: A.rear, steer: false, drive: true },
        { x: -0.8, z: A.rear, steer: false, drive: true },
        { x: 0.85, z: A.trailer, steer: false, drive: false, radius: A.trailerRadius },
        { x: -0.85, z: A.trailer, steer: false, drive: false, radius: A.trailerRadius },
      ];
    }
    case 'taxi':
    case 'micro':
    case 'bus':
    case 'ebus':
    case 'localbus':
    case 'bolero':
    case 'police':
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
