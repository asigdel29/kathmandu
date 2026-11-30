import * as THREE from 'three';
import type { View } from '../config.ts';
import type { Input } from '../input/Input.ts';

export type CameraMode = 'foot' | 'drive' | 'sail' | 'fly';

/** The diorama lens (docs/paper-spec.md, LENS line): a long lens looking down into the world. */
export const DIORAMA_FOV_DEG = 28;
export const PITCH_DEFAULT_DEG = 46;
/** The zoom wheel tilts the view within this range; `view=iso` is the same camera at the top of it. */
export const PITCH_MIN_DEG = 40;
export const PITCH_MAX_DEG = 54;
export const ISO_PITCH_DEG = 54;
/** While flying the pitch may open down to 35 degrees; the frame's top edge is still 21 degrees below the horizon, so no sky shows. */
export const FLY_PITCH_MIN_DEG = 35;
/** Camera to look-at distance, metres: the 1.7 m hero is ~9.5 % of the frame height at this distance and FOV (spec: 6-10 %). */
export const DIORAMA_DIST_M = 36;
/** A steady walk trails the look-at point by this much time (critically damped spring, omega = 2 / lag). */
export const SPRING_LAG_S = 0.4;
/** While driving the view swings round behind the vehicle with this time constant. */
const DRIVE_YAW_TAU_S = 1.2;
/** The look-at point sits this far above the followed point (the capsule centre is ~0.9 m above the feet). */
const LOOK_HEIGHT_M = 0.1;
const LOOK_RAD_PER_PX = 0.0025;
const PITCH_DEG_PER_PX = 0.035;
const WHEEL_DEG_PER_PX = 0.02;
/** Near and far planes: the steepest-up ray is still >= 26 deg below the horizon, so nothing past ~70 m is in view on flat ground. */
export const NEAR_M = 0.5;
export const FAR_M = 600;
const EYE_HEIGHT = 1.6;

const DEG = Math.PI / 180;

/** Camera position for a look-at point: yaw is the direction from the look-at point to the camera (x = sin, z = cos). */
export function dioramaPosition(look: THREE.Vector3, yaw: number, pitchDeg: number, dist: number, out = new THREE.Vector3()): THREE.Vector3 {
  const p = pitchDeg * DEG, cp = Math.cos(p);
  return out.set(Math.sin(yaw) * cp, Math.sin(p), Math.cos(yaw) * cp).multiplyScalar(dist).add(look);
}

/** Angle (deg) below the horizon of the frame's top edge: the sky is never in view while this is above zero. */
export function topEdgeBelowHorizonDeg(pitchDeg: number, fovDeg = DIORAMA_FOV_DEG): number {
  return pitchDeg - fovDeg / 2;
}

export const clampPitch = (deg: number, min = PITCH_MIN_DEG) => Math.min(PITCH_MAX_DEG, Math.max(min, deg));
/** Modes whose view swings round behind the heading (everything that carries the player). */
export const followsHeading = (mode: CameraMode): boolean => mode !== 'foot';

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
 * The diorama follow camera, on foot and driving alike: it looks down at `pitch` degrees from DIORAMA_DIST_M away
 * onto a look-at point that springs after the player. The mouse turns it (yaw), the wheel tilts it within 40-54 deg.
 * `view=street` keeps the old eye-level camera as a debug flag only.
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

  constructor(readonly camera: THREE.PerspectiveCamera, public view: View) {
    camera.near = NEAR_M; camera.far = FAR_M;
    this.setView(view);
  }

  setView(view: View): void {
    this.view = view;
    this.first = true;
    this.pitch = view === 'iso' ? ISO_PITCH_DEG : PITCH_DEFAULT_DEG;
    this.camera.fov = view === 'street' ? 50 : DIORAMA_FOV_DEG;
    this.camera.updateProjectionMatrix();
  }

  /** Switch rigs; on foot again the view swings behind headingYaw (forward = (sin, cos)). */
  setMode(mode: CameraMode, headingYaw?: number): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.pitch = clampPitch(this.pitch, mode === 'fly' ? FLY_PITCH_MIN_DEG : PITCH_MIN_DEG);
    if (mode === 'foot' && headingYaw !== undefined) this.yaw = headingYaw + Math.PI;
  }

  /** Jump to the goal on the next update (a restart, a teleport). */
  snap(): void { this.first = true; }

  /** targetYaw is the heading of the driven vehicle (drive mode). */
  update(dt: number, target: THREE.Vector3, input: Input, lookAt?: THREE.Vector3, targetYaw = 0): void {
    const cam = this.camera;
    if (this.view === 'street') {
      cam.position.set(target.x, target.y + EYE_HEIGHT, target.z);
      const dx = (lookAt?.x ?? target.x) - target.x, dz = (lookAt?.z ?? target.z) - target.z;
      if (dx * dx + dz * dz < 1) this.goal.set(cam.position.x + 1, cam.position.y, cam.position.z);
      else this.goal.set(target.x + dx, cam.position.y, target.z + dz);
      cam.lookAt(this.goal);
      this.look.copy(target);
      return;
    }
    this.yaw -= input.lookDelta.x * LOOK_RAD_PER_PX;
    this.pitch = clampPitch(this.pitch + input.lookDelta.y * PITCH_DEG_PER_PX + input.wheelDelta * WHEEL_DEG_PER_PX, this.mode === 'fly' ? FLY_PITCH_MIN_DEG : PITCH_MIN_DEG);
    if (followsHeading(this.mode) && dt > 0) {
      const d = Math.atan2(Math.sin(targetYaw + Math.PI - this.yaw), Math.cos(targetYaw + Math.PI - this.yaw));
      this.yaw += d * (1 - Math.exp(-dt / DRIVE_YAW_TAU_S));
    }
    this.goal.set(target.x, target.y + LOOK_HEIGHT_M, target.z);
    if (this.first || dt <= 0) {
      if (this.first) { this.look.copy(this.goal); this.vel.set(0, 0, 0); }
      this.first = false;
    } else springStep(this.look, this.vel, this.goal, dt);
    dioramaPosition(this.look, this.yaw, this.pitch, this.dist, cam.position);
    cam.lookAt(this.look);
  }
}
