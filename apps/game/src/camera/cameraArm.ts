/**
 * Keeps the chase camera out of buildings: it shortens the arm from the player to the camera to what is free, and lifts it
 * over a roof when that is not enough. It comes with the driving code, so the first frame does not carry it.
 */
import * as THREE from 'three';
import type { PhysicsHost } from '../physics/PhysicsHost.ts';
import type { WalkWorld } from '../physics/walker.ts';
import type { FollowCamera } from './FollowCamera.ts';

/** The share (0 to 1) of the way from `from` to `to` that is free of solid things. */
export type FreeShare = (from: THREE.Vector3, to: THREE.Vector3) => number;

/** The arm starts this far above the followed point, m: over the vehicle and the walker's head. */
const EYE_M = 1.2;
/** Kept between the camera and what stops it, m. */
const MARGIN_M = 0.5;
/** The shortest arm, m; while driving it is also not shorter than the vehicle, whose roof would fill the screen. */
const MIN_ARM_M = 2.5;
/** While driving, the most that the arm comes in or lifts in a second, m: a corner is then a movement and not a jump. */
const DRIVE_IN_MS = 16;
/** With less than this share of the arm free, the camera looks for a steeper arm; it comes down when this much is free again. */
const LIFT_BELOW = 0.7, DOWN_ABOVE = 0.9;
/** The angle above the ground of the steepest arm, rad (86 degrees): nearly straight down on the vehicle, where a lane is open. */
const LIFT_RAD = 1.5;
/** Time constants, s: in and up fast, so that nothing is in the way for long; out and down slowly, so that each house corner does not move the view. */
const FAST_S = 0.06, SLOW_S = 0.8;
/** The radius of the ball that keeps the camera off a wall in the physics world, m. */
const BALL_M = 0.3;
/** Spacing of the points tried by `freeOfWalls` and their reach, m: close enough that no wall passes between two. */
const WALL_STEP_M = 0.5, WALL_REACH_M = 0.3;

/**
 * The share of a segment before it meets a wall, by the walkers' walls: what there is without the physics world. It looks for
 * walls near points along the way and not for "inside an outline": a landmark's walls do not close, so that answer is wrong
 * in open places round one.
 */
export function freeOfWalls(walk: Pick<WalkWorld, 'grids'>, from: THREE.Vector3, to: THREE.Vector3): number {
  const n = Math.ceil(from.distanceTo(to) / WALL_STEP_M);
  for (let i = 1; i <= n; i++) {
    const t = i / n, x = from.x + (to.x - from.x) * t, y = from.y + (to.y - from.y) * t, z = from.z + (to.z - from.z) * t;
    for (const g of walk.grids.values()) if (!g.clear(x, z, WALL_REACH_M, y - WALL_REACH_M, y + WALL_REACH_M)) return (i - 1) / n;
  }
  return 1;
}

/**
 * The arm of the game's camera: by the physics world while driving, by the walkers' walls on foot; none while sailing or flying.
 * `vehicleM` answers the length of the driven vehicle, m.
 */
export function followArm(follow: Pick<FollowCamera, 'mode'>, walk: Pick<WalkWorld, 'grids'>, host: Pick<PhysicsHost, 'physics'>, vehicleM: () => number): NonNullable<FollowCamera['clearArm']> {
  const arm = cameraArm((a, b) => (follow.mode === 'drive' && host.physics ? host.physics.free(a, b, BALL_M) : freeOfWalls(walk, a, b)));
  return (camera, target, dt, snap) => (follow.mode === 'drive' || follow.mode === 'foot' ? arm(camera, target, dt, snap, follow.mode === 'drive' ? vehicleM() : undefined) : 1);
}

/**
 * The arm of one camera. The call moves `camera` (where the chase camera put it) clear of what stands between it and
 * `target`; `snap` takes the new place at once (a teleport or a start). `vehicleM` is the length of the driven vehicle, and is
 * absent on foot. The answer is the share of the arm in use (1 all of it).
 */
export function cameraArm(free: FreeShare): (camera: THREE.Vector3, target: THREE.Vector3, dt: number, snap: boolean, vehicleM?: number) => number {
  /** The share of the arm in use, and how far it is lifted (0 none, 1 all the way). */
  let share = 1, lift = 0, wanted = 0;
  const origin = new THREE.Vector3(), arm = new THREE.Vector3(), end = new THREE.Vector3();
  const ease = (from: number, to: number, fast: boolean, dt: number) => from + (to - from) * (1 - Math.exp(-dt / (fast ? FAST_S : SLOW_S)));
  return (camera, target, dt, snap, vehicleM) => {
    origin.copy(target).y += EYE_M;
    arm.copy(camera).sub(origin);
    const length = arm.length();
    if (length <= MIN_ARM_M) return 1;
    const shortest = Math.max(MIN_ARM_M, vehicleM ?? 0), step = vehicleM === undefined ? Infinity : (DRIVE_IN_MS * dt) / length;
    const flat = Math.hypot(arm.x, arm.z), up = Math.atan2(arm.y, flat);
    /** The end of the arm lifted by the share `k`. */
    const lifted = (k: number) => {
      const a = up + Math.max(0, LIFT_RAD - up) * k, h = (length * Math.cos(a)) / (flat || 1);
      return end.set(origin.x + arm.x * h, origin.y + length * Math.sin(a), origin.z + arm.z * h);
    };
    const level = free(origin, lifted(0));
    if (level >= DOWN_ABOVE) wanted = 0;
    else if (level < LIFT_BELOW) {
      // half way up where that is enough (over a low roof), else to the top; level where neither gains anything
      const half = free(origin, lifted(0.5)), top = half >= LIFT_BELOW ? half : free(origin, lifted(1));
      wanted = Math.max(half, top) <= level + 0.1 ? 0 : top > half ? 1 : 0.5;
    }
    lift = snap ? wanted : Math.min(ease(lift, wanted, wanted > lift, dt), lift + step);
    const open = lift < 0.01 ? level : free(origin, lifted(lift));
    const room = open >= 1 ? 1 : Math.min(1, Math.max(shortest, open * length - MARGIN_M) / length);
    share = snap ? room : Math.max(ease(share, room, room < share, dt), share - step);
    camera.copy(origin).lerp(lifted(lift), share);
    return share;
  };
}
