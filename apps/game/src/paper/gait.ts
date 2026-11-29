/**
 * The paper puppet's gait, as pure functions: every limb angle is a function of the DISTANCE walked, never of time, so
 * a planted foot stays put on the page and a figure that stands still stands still. Time enters in one place only: the
 * walking amount `gait` eases toward the speed (16 /s), so a start and a stop do not snap the limbs.
 */

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (u: number) => u * u * (3 - 2 * u);

/** Metres of ground per footfall at a walking speed: short steps at a stroll, long ones at a run. */
export function strideLength(speed: number, legLen: number): number {
  const k = legLen / 0.62;
  return clamp(0.45 + 0.17 * Math.max(0, speed), 0.5, 1.05) * k;
}

export interface GaitState {
  /** Radians; one footfall is pi. Advances by moved / stride x pi. */
  phase: number;
  /** Walking amount 0 (standing) .. 1 (walking), eased toward the speed. */
  gait: number;
}

export const newGait = (phase = 0): GaitState => ({ phase, gait: 0 });

/** Walking speed (m/s) at which the amount reaches 1. */
export const FULL_GAIT_SPEED = 1.0;
const GAIT_EASE = 16;

/**
 * Advance by `moved` metres really covered (after collision) in `dt` seconds at `speed` m/s. The phase takes the
 * distance only; `dt` just eases the walking amount.
 */
export function advanceGait(s: GaitState, moved: number, speed: number, dt: number, legLen: number): GaitState {
  if (moved > 0 && Number.isFinite(moved)) s.phase += (moved / strideLength(speed, legLen)) * Math.PI;
  const target = clamp(speed / FULL_GAIT_SPEED, 0, 1);
  const k = 1 - Math.exp(-GAIT_EASE * Math.max(0, dt));
  s.gait += (target - s.gait) * k;
  return s;
}

/**
 * Leg angle (radians, + = foot forward) for a gait phase: the stance is linear in distance (the foot holds still on
 * the ground while the hip travels one step), the swing eases from back to front. `ratio` = stride / (2 x leg length)
 * is the sine of the swing's half-angle.
 */
export function legAngle(phase: number, gait: number, stride: number, legLen: number): number {
  const R = clamp((gait * stride) / (2 * legLen), 0, 0.9);
  if (R === 0) return 0;
  const u = (((phase / Math.PI) % 2) + 2) % 2;
  if (u >= 1) return Math.asin(R * (3 - 2 * u));
  return Math.asin(R) * (2 * smooth(u) - 1);
}

export interface Swing { legL: number; legR: number; armL: number; armR: number; bob: number; lean: number }

/** All the limb angles of a walking puppet at a phase: arms opposite the legs, a bob twice per stride, a small lean. */
export function swing(phase: number, gait: number, stride: number, legLen: number, armGain = 0.7): Swing {
  const legL = legAngle(phase, gait, stride, legLen);
  const legR = legAngle(phase + Math.PI, gait, stride, legLen);
  return { legL, legR, armL: -legL * armGain, armR: -legR * armGain, bob: Math.abs(Math.sin(phase)) * gait, lean: gait };
}
