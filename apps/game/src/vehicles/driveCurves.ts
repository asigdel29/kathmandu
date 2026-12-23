/**
 * The longitudinal drive as plain functions: the engine's push along its torque curve, and what holds a vehicle back (the
 * coast and the air's drag). `VehicleBody.controls` gives these forces to the wheels; `driveCurves.test.ts` runs them on the
 * vehicle's mass. In its own module so that it comes with the physics chunk, not with the first frame.
 */
import type { VehicleTuning } from '@ktm/schema';
import { msToKmh } from './driveMath.ts';

/** The chassis body's linear damping (Rapier, 1/s): part of what slows a vehicle, with the coast and the drag. */
export const BODY_LINEAR_DAMPING = 0.05;
/** Below this forward speed (m/s) S reverses instead of braking. */
export const STOP_MS = 1;
/** Reverse is this share of the engine force, up to this share of the top speed. */
export const REVERSE_FORCE = 0.6;
export const REVERSE_TOP = 0.3;

/** The share of the engine force at a share of the top speed: straight between the curve's points, 1 at or below 0, 0 at or above 1. */
export function torqueAt(curve: readonly (readonly [number, number])[], share: number): number {
  if (!(share > 0)) return curve[0]?.[1] ?? 1;
  for (let i = 1; i < curve.length; i++) {
    const [x1, y1] = curve[i]!, [x0, y0] = curve[i - 1]!;
    if (share <= x1) return y0 + ((y1 - y0) * (share - x0)) / (x1 - x0);
  }
  return 0;
}

/**
 * The engine's push (N, forward positive) for a throttle (-1 to 1) at a forward speed (m/s): the engine force shaped by the
 * torque curve, none past the top speed; in reverse, a share of it up to a share of the top speed. Braking is not here (the
 * wheels' brakes do it): a throttle against the motion gives no push.
 */
export function driveForceN(t: Pick<VehicleTuning, 'engineForce' | 'maxSpeedKmh' | 'torqueCurve'>, throttle: number, v: number): number {
  const kmh = msToKmh(v);
  if (throttle > 0) return v < -STOP_MS ? 0 : t.engineForce * throttle * torqueAt(t.torqueCurve, kmh / t.maxSpeedKmh);
  if (throttle < 0) return v > STOP_MS ? 0 : t.engineForce * REVERSE_FORCE * throttle * torqueAt(t.torqueCurve, -kmh / (t.maxSpeedKmh * REVERSE_TOP));
  return 0;
}

/** What holds a vehicle back (N, always >= 0, against the motion): the rolling resistance (the coast) and the air's drag. */
export function resistanceN(t: Pick<VehicleTuning, 'massKg' | 'coast' | 'drag'>, v: number): number {
  return t.massKg * t.coast + t.drag * v * v;
}
