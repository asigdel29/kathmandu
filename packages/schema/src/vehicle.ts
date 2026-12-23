import { z } from 'zod';
import { VEHICLE_TYPES } from './vehicleTypes.ts';

export const VehicleType = z.enum(VEHICLE_TYPES);
export type VehicleType = z.infer<typeof VehicleType>;

/** Per-type driving and suspension tuning. Units: metres, kg, N, km/h, degrees. */
export const VehicleTuning = z.object({
  /** Visual wheel count. */
  wheels: z.union([z.literal(2), z.literal(3), z.literal(4)]),
  maxSpeedKmh: z.number().positive(),
  /** Chassis box, metres. */
  width: z.number().positive(),
  length: z.number().positive(),
  height: z.number().positive(),
  massKg: z.number().positive(),
  /** Total engine force (N) at rest, split over the driven rear wheels; `torqueCurve` shapes it with the speed. */
  engineForce: z.number().positive(),
  /**
   * The share of the engine force at each share of the top speed, as [speed share, force share] points: from [0, 1] (the
   * full force at rest) to [1, 0] (none at the top speed), the speed shares rising, the force shares never rising. Straight between the points.
   */
  torqueCurve: z.array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)])).min(2),
  /** Rolling resistance with the throttle released, as a deceleration, m/s^2. */
  coast: z.number().nonnegative(),
  /** Air drag, N per (m/s)^2: the force grows with the square of the speed. */
  drag: z.number().nonnegative(),
  /** Per wheel. */
  brakeForce: z.number().positive(),
  /** Rear wheels only. */
  handbrakeForce: z.number().positive(),
  maxSteerDeg: z.number().positive().max(45),
  /** Steering limit starts easing toward 0 above this speed. */
  steerFadeStartKmh: z.number().nonnegative(),
  /** Steering limit reaches 0 at this speed; must exceed steerFadeStartKmh. */
  steerFadeEndKmh: z.number().positive(),
  wheelRadius: z.number().positive(),
  suspensionRestLength: z.number().positive(),
  suspensionStiffness: z.number().positive(),
  suspensionCompression: z.number().positive(),
  suspensionRelaxation: z.number().positive(),
  frictionSlip: z.number().positive(),
  /** Front axle distance ahead of the chassis centre, m; default length / 2 - max(0.35, 1.6 wheelRadius). */
  frontAxle: z.number().positive().optional(),
  /** Rear axle distance behind the chassis centre, m; defaults to the front axle distance. */
  rearAxle: z.number().positive().optional(),
  /** Visual lean into turns; 0 for everything but the motorbike. */
  leanMaxDeg: z.number().nonnegative().max(45),
}).strict().refine((t) => t.steerFadeEndKmh > t.steerFadeStartKmh, {
  message: 'steerFadeEndKmh must be greater than steerFadeStartKmh',
  path: ['steerFadeEndKmh'],
}).refine((t) => {
  const c = t.torqueCurve;
  if (c[0]![0] !== 0 || c[0]![1] !== 1 || c.at(-1)![0] !== 1 || c.at(-1)![1] !== 0) return false;
  for (let i = 1; i < c.length; i++) if (!(c[i]![0] > c[i - 1]![0]) || c[i]![1] > c[i - 1]![1]) return false;
  return true;
}, { message: 'torqueCurve must run from [0, 1] to [1, 0], the speed shares rising and the force shares never rising', path: ['torqueCurve'] });
export type VehicleTuning = z.infer<typeof VehicleTuning>;

/** world/vehicles.json */
export const VehicleTunings = z.object({
  version: z.literal(1),
  vehicles: z.object({
    tempo: VehicleTuning, taxi: VehicleTuning, motorbike: VehicleTuning, micro: VehicleTuning, bus: VehicleTuning, truck: VehicleTuning,
    scooter: VehicleTuning, rickshaw: VehicleTuning, bolero: VehicleTuning, police: VehicleTuning, localbus: VehicleTuning, ebus: VehicleTuning, delivery: VehicleTuning, tractor: VehicleTuning,
  }).strict(),
}).strict();
export type VehicleTunings = z.infer<typeof VehicleTunings>;
