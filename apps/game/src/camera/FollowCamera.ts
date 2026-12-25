import * as THREE from 'three';
import type { View } from '../config.ts';
import type { Input } from '../input/Input.ts';
import { clamp, WALK_MIN_TILT_DEG, WALK_DEFAULT_DIST_M, WALK_DEFAULT_TILT_DEG, WALK_MAX_DIST_M, WALK_MAX_TILT_DEG, WALK_MIN_DIST_M, wrapDeg } from './view.ts';

export type CameraMode = 'foot' | 'drive' | 'sail' | 'fly';

/** The diorama lens (docs/paper-spec.md, LENS line): a long lens looking down into the world. */
export const DIORAMA_FOV_DEG = 28;
/** The test card's macro view (the material check), not the chase camera. */
export const PITCH_DEFAULT_DEG = 46;
/** Camera to look-at distance, metres: the 1.7 m hero is ~9.5 % of the frame height at this distance and FOV (spec: 6-10 %). */
export const DIORAMA_DIST_M = 36;
/** The chase camera tilts within WALK_MIN_TILT_DEG..60 deg below the horizon (view.ts); `view=iso` starts it at ISO_PITCH_DEG. */
export const PITCH_MIN_DEG = WALK_MIN_TILT_DEG;
export const PITCH_MAX_DEG = WALK_MAX_TILT_DEG;
export const ISO_PITCH_DEG = 54;
/** The chase camera never sits lower than this above the ground under it (m): at the 10 deg floor of Walk a slope behind the hero would otherwise swallow it. */
export const MIN_CAMERA_ABOVE_GROUND_M = 1.8;
/** A steady walk trails the look-at point by this much time (critically damped spring, omega = 2 / lag). */
export const SPRING_LAG_S = 0.4;
/** The lead time of a ride, s: the look-at point settles this far ahead of the vehicle in time, so the road in front fills the frame. */
export const LEAD_TIME_S = 0.35;
/** The longest lead, m: past this speed (about 60 km/h) the view does not move farther ahead. */
export const LEAD_MAX_M = 6;
/** The longest lead as a part of the camera distance: zoomed in, a lead in metres would put the vehicle at the edge of the frame. */
export const LEAD_MAX_VIEW_FRACTION = 0.15;
/** The measured velocity of the followed point eases toward each new reading with this time constant, so a step of the physics is not a step of the view. */
const LEAD_VELOCITY_TAU_S = 0.12;
/** A reading above this speed (m/s) is a move of the followed point to a new place, not travel: it gives no lead. */
const LEAD_MAX_SPEED_MS = 120;
/** While driving the view swings round behind the vehicle with this time constant. */
const DRIVE_YAW_TAU_S = 1.2;
/** The look-at point sits this far above the followed point (the capsule centre is ~0.9 m above the feet). */
const LOOK_HEIGHT_M = 0.1;
/** On a short arm the view turns to the followed point by at most this much of the way back to the look-at point, so that the vehicle does not leave the screen at the bottom. */
const SHORT_ARM_AIM_MIN = 0.6;
/** The aim point stays within this share of the camera's distance over the ground from the followed point: past the point under the camera the view would turn round. */
const SHORT_ARM_AIM_REACH = 0.8;
/** The aim of a short arm is this far ahead, m: from straight above, the view then still has its heading. */
const SHORT_ARM_AHEAD_M = 0.01;
const LOOK_RAD_PER_PX = 0.0025;
const PITCH_DEG_PER_PX = 0.035;
/** The wheel zooms the chase camera: a notch of 100 px is about 10 %. */
const ZOOM_PER_WHEEL_PX = 0.001;
/** Near and far planes of the chase camera: the steepest-up ray is still >= 16 deg below the horizon, so nothing past ~170 m is in view on flat ground. */
export const NEAR_M = 0.5;
export const FAR_M = 600;

const DEG = Math.PI / 180;

/** Trauma 1 falls to nothing in this long (s): a crash shakes the view for about half a second. */
export const SHAKE_DECAY_S = 0.5;
/** The most the shake moves the camera, m (at trauma 1). */
export const SHAKE_MAX_OFFSET_M = 0.25;
/** The most the shake turns the camera, degrees (at trauma 1). */
export const SHAKE_MAX_ANGLE_DEG = 1.2;
/** How fast the shake's noise changes, Hz. */
const SHAKE_HZ = 17;

/** Seeded smooth noise, -1 to 1: one channel `k` of the seed at time `t` (s). The same seed and time give the same value. */
export function shakeNoise(seed: number, k: number, t: number): number {
  const x = t * SHAKE_HZ, i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return hash01(seed, k, i) * (1 - u) + hash01(seed, k, i + 1) * u;
}
function hash01(seed: number, k: number, i: number): number {
  let h = Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca77) ^ Math.imul(i | 0, 0xc2b2ae3d);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d); h = Math.imul(h ^ (h >>> 15), 0x846ca68b); h ^= h >>> 16;
  return ((h >>> 0) / 4294967295) * 2 - 1;
}
const _right = new THREE.Vector3(), _up = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

/** Camera position for a look-at point: yaw is the direction from the look-at point to the camera (x = sin, z = cos). */
export function dioramaPosition(look: THREE.Vector3, yaw: number, pitchDeg: number, dist: number, out = new THREE.Vector3()): THREE.Vector3 {
  const p = pitchDeg * DEG, cp = Math.cos(p);
  return out.set(Math.sin(yaw) * cp, Math.sin(p), Math.cos(yaw) * cp).multiplyScalar(dist).add(look);
}

/** Angle (deg) below the horizon of the frame's top edge: the sky is never in view while this is above zero. */
export function topEdgeBelowHorizonDeg(pitchDeg: number, fovDeg = DIORAMA_FOV_DEG): number {
  return pitchDeg - fovDeg / 2;
}

/** How far ahead of a ride the look-at point settles, m, for a speed (m/s) and a camera distance (m). */
export function leadDistance(speedMs: number, distM: number): number {
  return Math.min(Math.abs(speedMs) * LEAD_TIME_S, LEAD_MAX_M, distM * LEAD_MAX_VIEW_FRACTION);
}

export const clampPitch = (deg: number) => clamp(deg, PITCH_MIN_DEG, PITCH_MAX_DEG);
/** Modes whose view swings round behind the heading (everything that carries the player). */
export const followsHeading = (mode: CameraMode): boolean => mode !== 'foot';
export const clampDist = (m: number) => clamp(m, WALK_MIN_DIST_M, WALK_MAX_DIST_M);

/** The camera's heading (degrees clockwise from north, the way it looks) for an orbit yaw (radians, from the look-at point to the camera). */
export const headingOfYaw = (yaw: number) => wrapDeg(-yaw / DEG) + 0;
/** The orbit yaw for a heading. */
export const yawOfHeading = (headingDeg: number) => -headingDeg * DEG;

const _d = new THREE.Vector3(), _t = new THREE.Vector3();
/** One critically damped spring step toward `goal` (exact integration): x and v are updated in place. */
export function springStep(x: THREE.Vector3, v: THREE.Vector3, goal: THREE.Vector3, dt: number, lag = SPRING_LAG_S): void {
  const omega = 2 / lag, decay = Math.exp(-omega * dt);
  _d.copy(x).sub(goal);
  _t.copy(v).addScaledVector(_d, omega).multiplyScalar(dt);
  v.addScaledVector(_t, -omega).multiplyScalar(decay);
  x.copy(goal).add(_d.add(_t).multiplyScalar(decay));
}

/**
 * The chase camera of Walk, Drive, Sail and Fly: it looks down at `pitch` degrees from `dist` metres away onto a
 * look-at point that springs after the player (14 m and 38 deg to start). The locked mouse turns it (yaw), the wheel
 * zooms it between 6 and 40 m, `orbit()` turns, tilts and zooms it for the keys and the right-drag.
 */
export class FollowCamera {
  yaw = 0;
  pitch = PITCH_DEFAULT_DEG;
  dist = DIORAMA_DIST_M;
  mode: CameraMode = 'foot';
  /** The sprung look-at point (the lens focuses here). */
  readonly look = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private goal = new THREE.Vector3();
  private first = true;
  /**
   * How far the look-at point trails the followed point, in seconds: a visual softening of the follow, and the only smoothing in the
   * camera. The player's own input (turn, tilt, zoom) is applied whole in the frame it arrives and is never delayed by it; 0 follows rigidly.
   */
  lagS = SPRING_LAG_S;
  /**
   * The share of the lead that is applied, 0 to 1: reduced motion and `?camlead=0` set it to 0, and the view then trails a ride as
   * it trails the walker. The lead moves the look-at point only; it never delays the player's own turn, tilt or zoom.
   */
  leadScale = 1;
  /**
   * Camera shake, 0 to 1: an impact adds to it (`addTrauma`) and it decays to zero in SHAKE_DECAY_S. The camera moves by trauma
   * squared times SHAKE_MAX_OFFSET_M and turns by trauma squared times SHAKE_MAX_ANGLE_DEG; the look-at point does not move.
   */
  trauma = 0;
  /** The share of the shake that is applied, 0 to 1: reduced motion and `?shake=0` set it to 0, and the camera is then as with no trauma. */
  shakeScale = 1;
  /** The seed of the shake's noise: the same seed and the same steps give the same shake, so a capture repeats. */
  shakeSeed = 1;
  private shakeT = 0;
  /** The followed point of the last update, for the velocity. */
  private readonly last = new THREE.Vector3();
  /** The eased horizontal velocity of the followed point, m/s: the direction and the size of the lead. */
  private readonly travel = new THREE.Vector3();
  /** Ground height (world Y) under a point, where known: the camera is held above it. */
  groundAt?: (x: number, z: number) => number | undefined;

  /**
   * Moves the placed camera clear of what stands between it and the followed point, and answers the share of the arm in use
   * (`cameraArm.ts`); set once that code is in. No answer is all of it.
   */
  clearArm?: (camera: THREE.Vector3, target: THREE.Vector3, dt: number, snap: boolean) => number | undefined;

  constructor(readonly camera: THREE.PerspectiveCamera, public view: View) {
    camera.near = NEAR_M; camera.far = FAR_M;
    this.setView(view);
  }

  setView(view: View): void {
    this.view = view;
    this.first = true;
    this.pitch = view === 'iso' ? ISO_PITCH_DEG : PITCH_DEFAULT_DEG;
    this.camera.fov = DIORAMA_FOV_DEG;
    this.camera.updateProjectionMatrix();
  }

  /** Switch rigs; on foot again the view swings behind headingYaw (forward = (sin, cos)). */
  setMode(mode: CameraMode, headingYaw?: number): void {
    if (mode === this.mode) return;
    this.mode = mode;
    if (mode === 'foot' && headingYaw !== undefined) this.yaw = headingYaw + Math.PI;
  }

  /** An impact: add `amount` (0 to 1, the crash's strength) to the trauma, which stays at most 1. */
  addTrauma(amount: number): void {
    if (Number.isFinite(amount) && amount > 0) this.trauma = Math.min(1, this.trauma + amount);
  }

  /** No trauma, and the shake's noise from its start (the capture hook's restart: a run repeats). */
  resetShake(): void { this.trauma = 0; this.shakeT = 0; }

  /** Jump to the goal on the next update (a restart, a teleport). */
  snap(): void { this.first = true; }

  /** Turn by `yawRad`, tilt by `pitchDeg` (down is positive) and zoom by `zoom` (> 1 farther): the keys and the right-drag. */
  orbit(yawRad: number, pitchDeg: number, zoom = 1): void {
    this.yaw += yawRad;
    this.pitch = clampPitch(this.pitch + pitchDeg);
    this.dist = clampDist(this.dist * zoom);
  }

  /** targetYaw is the heading of the driven vehicle (drive mode). */
  update(dt: number, target: THREE.Vector3, input: Input, _lookAt?: THREE.Vector3, targetYaw = 0): void {
    const cam = this.camera;
    this.yaw -= input.lookDelta.x * LOOK_RAD_PER_PX;
    this.pitch = clampPitch(this.pitch + input.lookDelta.y * PITCH_DEG_PER_PX);
    this.dist = clampDist(this.dist * Math.exp(input.wheelDelta * ZOOM_PER_WHEEL_PX));
    if (followsHeading(this.mode) && dt > 0) {
      const d = Math.atan2(Math.sin(targetYaw + Math.PI - this.yaw), Math.cos(targetYaw + Math.PI - this.yaw));
      this.yaw += d * (1 - Math.exp(-dt / DRIVE_YAW_TAU_S));
    }
    this.goal.set(target.x, target.y + LOOK_HEIGHT_M, target.z);
    this.measureTravel(dt, target);
    this.addLead();
    const snap = this.first;
    if (this.first || dt <= 0) {
      if (this.first) { this.look.copy(this.goal); this.vel.set(0, 0, 0); }
      this.first = false;
    } else if (this.lagS <= 0) { this.look.copy(this.goal); this.vel.set(0, 0, 0); } else springStep(this.look, this.vel, this.goal, dt, this.lagS);
    dioramaPosition(this.look, this.yaw, this.pitch, this.dist, cam.position);
    const g = this.groundAt?.(cam.position.x, cam.position.z);
    if (g !== undefined && Number.isFinite(g) && cam.position.y < g + MIN_CAMERA_ABOVE_GROUND_M) cam.position.y = g + MIN_CAMERA_ABOVE_GROUND_M;
    const share = this.clearArm?.(cam.position, target, dt, snap) ?? 1;
    // the look-at point leads and trails the vehicle; on a short, steep arm that much is past the bottom of the screen
    cam.lookAt(share < 1 ? this.shortArmAim(target, share) : this.look);
    this.shake(dt);
  }

  /** Where a short arm looks: toward the look-at point from the followed point, but never back past the point under the camera. */
  private shortArmAim(target: THREE.Vector3, share: number): THREE.Vector3 {
    const cam = this.camera.position;
    const trail = Math.hypot(this.look.x - target.x, this.look.z - target.z);
    const reach = (SHORT_ARM_AIM_REACH * Math.hypot(cam.x - target.x, cam.z - target.z)) / (trail || 1);
    _d.copy(target).setY(target.y + LOOK_HEIGHT_M).lerp(this.look, Math.min(reach, Math.max(SHORT_ARM_AIM_MIN, share)));
    _d.x -= Math.sin(this.yaw) * SHORT_ARM_AHEAD_M;
    _d.z -= Math.cos(this.yaw) * SHORT_ARM_AHEAD_M;
    return _d;
  }

  /** After the camera is placed: offset and turn it by the trauma's noise (nothing in a held world), then let the trauma decay. */
  private shake(dt: number): void {
    if (dt <= 0 || this.trauma <= 0) return;
    this.shakeT += dt;
    const s = this.trauma * this.trauma * this.shakeScale;
    this.trauma = Math.max(0, this.trauma - dt / SHAKE_DECAY_S);
    if (s <= 0) return;
    const cam = this.camera, seed = this.shakeSeed, t = this.shakeT;
    // a move across the view (right and up), and a turn in pitch, yaw and roll; each held to its limit as a whole
    let x = shakeNoise(seed, 0, t), y = shakeNoise(seed, 1, t);
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    _right.set(1, 0, 0).applyQuaternion(cam.quaternion);
    _up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    cam.position.addScaledVector(_right, x * SHAKE_MAX_OFFSET_M * s).addScaledVector(_up, y * SHAKE_MAX_OFFSET_M * s);
    let p = shakeNoise(seed, 2, t), w = shakeNoise(seed, 3, t), r = shakeNoise(seed, 4, t);
    const n = Math.hypot(p, w, r);
    if (n > 1) { p /= n; w /= n; r /= n; }
    const a = SHAKE_MAX_ANGLE_DEG * DEG * s;
    cam.quaternion.multiply(_q.setFromEuler(_e.set(p * a, w * a, r * a)));
  }

  /** Reads the horizontal velocity of the followed point from its move since the last update, eased; a snap starts it from rest. */
  private measureTravel(dt: number, target: THREE.Vector3): void {
    if (this.first) this.travel.set(0, 0, 0);
    else if (dt > 0) {
      const vx = (target.x - this.last.x) / dt;
      const vz = (target.z - this.last.z) / dt;
      const k = Math.hypot(vx, vz) > LEAD_MAX_SPEED_MS ? 0 : 1 - Math.exp(-dt / LEAD_VELOCITY_TAU_S);
      this.travel.x += (vx - this.travel.x) * k;
      this.travel.z += (vz - this.travel.z) * k;
    }
    if (this.first || dt > 0) this.last.copy(target);
  }

  /**
   * Moves the goal of the spring ahead of a ride along its velocity: by the lead, and by the distance the spring trails at this
   * speed, so that the settled look-at point is ahead by the lead. The spring eases the lead in and out. Nothing leads on foot
   * or with a rigid follow.
   */
  private addLead(): void {
    if (!followsHeading(this.mode) || this.leadScale <= 0 || this.lagS <= 0) return;
    const speed = Math.hypot(this.travel.x, this.travel.z);
    if (speed < 1e-3) return;
    const ahead = ((leadDistance(speed, this.dist) + speed * this.lagS) * this.leadScale) / speed;
    this.goal.x += this.travel.x * ahead;
    this.goal.z += this.travel.z * ahead;
  }
}
