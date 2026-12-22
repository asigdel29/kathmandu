import type { VehicleTuning } from '@ktm/schema';

const DEG = Math.PI / 180;

export function msToKmh(ms: number): number { return ms * 3.6; }
export function kmhToMs(kmh: number): number { return kmh / 3.6; }

/** Steering lock in radians at a given speed: full lock up to the fade start, smoothstep down to 0 at the fade end. */
export function steerLimit(kmh: number, tuning: Pick<VehicleTuning, 'maxSteerDeg' | 'steerFadeStartKmh' | 'steerFadeEndKmh'>): number {
  const max = tuning.maxSteerDeg * DEG;
  const s = Math.abs(kmh);
  const a = tuning.steerFadeStartKmh; const b = tuning.steerFadeEndKmh;
  if (s <= a) return max;
  if (s >= b) return 0;
  const t = (s - a) / (b - a);
  return max * (1 - t * t * (3 - 2 * t));
}

/** Move current toward target by at most rate * dt, never overshooting. */
export function approach(current: number, target: number, rate: number, dt: number): number {
  const step = Math.abs(rate * dt);
  const d = target - current;
  return Math.abs(d) <= step ? target : current + Math.sign(d) * step;
}

export interface DriveInput {
  /** -1..1; negative brakes, then reverses once nearly stopped. */
  throttle: number;
  /** -1..1; positive steers left. */
  steer: number;
  handbrake: boolean;
}

/** The response of the analog throttle (the pad's triggers): a little finer near rest. Keys, at full travel, are unchanged. */
export const THROTTLE_RESPONSE = 1.6;
/** The response of the analog steering (the stick): finer near the centre, so a small push makes a small turn at speed. */
export const STEER_RESPONSE = 1.5;
/** An analog value (-1 to 1) through a response curve: |x| to the power `exp`, its sign kept, held to full travel. */
export function responseCurve(x: number, exp: number): number {
  const a = Math.min(1, Math.abs(x));
  return a === 0 || !Number.isFinite(a) ? 0 : Math.sign(x) * a ** exp;
}
