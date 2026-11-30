import { PITCH_DEFAULT_DEG, PITCH_MAX_DEG, PITCH_MIN_DEG } from '../camera/FollowCamera.ts';
import type { Stop } from './landmarks.ts';

/** Where the diorama camera looks and from how far: metres and degrees (the rest of the rig is FollowCamera's). */
export interface Pose { x: number; z: number; dist: number; pitch: number }

/** CSS `cubic-bezier(x1, y1, x2, y2)` as a function of progress (bisection on x; exact to 1e-5). */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const ax = 3 * x1 - 3 * x2 + 1, bx = 3 * x2 - 6 * x1, cx = 3 * x1;
  const ay = 3 * y1 - 3 * y2 + 1, by = 3 * y2 - 6 * y1, cy = 3 * y1;
  const X = (s: number) => ((ax * s + bx) * s + cx) * s;
  const Y = (s: number) => ((ay * s + by) * s + cy) * s;
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let lo = 0, hi = 1, s = t;
    for (let i = 0; i < 40; i++) { s = (lo + hi) / 2; if (X(s) < t) lo = s; else hi = s; if (hi - lo < 1e-6) break; }
    return Y(s);
  };
}

/** The interface's on-screen movement curve (docs/paper-spec.md "Interface motion"): ease-in-out. */
export const MOVE_EASE = cubicBezier(0.77, 0, 0.175, 1);

/** Seconds a swoop takes over `distM` metres: a hop is quick, the far side of the valley still reads as a flight. */
export function swoopDuration(distM: number): number {
  return Math.min(3.4, Math.max(1.2, 1.2 + distM / 1800));
}

/** How far the camera is pulled back at the middle of a swoop, m (a lift, so the flight reads as a flight). */
export function swoopLift(distM: number): number {
  return Math.min(34, 6 + distM / 90);
}

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The pose at progress u in [0, 1] of a swoop: the look point eased along the line, the distance lifted in the middle. */
export function swoopPose(from: Pose, to: Pose, u: number): Pose {
  const e = MOVE_EASE(u), d = Math.hypot(to.x - from.x, to.z - from.z);
  return {
    x: lerp(from.x, to.x, e), z: lerp(from.z, to.z, e),
    dist: lerp(from.dist, to.dist, e) + swoopLift(d) * Math.sin(Math.PI * e),
    pitch: clampPitch(lerp(from.pitch, to.pitch, e)),
  };
}

const clampPitch = (deg: number) => Math.min(PITCH_MAX_DEG, Math.max(PITCH_MIN_DEG, deg));

/** How a landmark is framed: the bigger the tier, the farther back (a stupa dome needs more page around it than a gate). */
export function framing(s: Pick<Stop, 'tier'>): Pose & { yaw?: number } {
  return { x: 0, z: 0, dist: s.tier === 'A' ? 46 : s.tier === 'B' ? 40 : 34, pitch: PITCH_DEFAULT_DEG };
}

export type TourPhase = 'idle' | 'swoop' | 'wait' | 'dwell';

export interface TourOptions { dwellS?: number; waitMaxS?: number }

/**
 * The guided tour: a swoop to each stop in turn, a dwell with its caption, then on. Pure state: the caller feeds the
 * seconds that passed and learns where the camera is; `ready(stop)` says whether the stop's tile is in, so the camera
 * never dwells over an empty page.
 */
export class Tour {
  phase: TourPhase = 'idle';
  index = 0;
  paused = false;
  private pose: Pose = { x: 0, z: 0, dist: 36, pitch: PITCH_DEFAULT_DEG };
  private from: Pose = this.pose;
  private to: Pose = this.pose;
  private t = 0;
  private dur = 1;
  private dwellT = 0;
  private waitT = 0;
  private dwellS: number;
  private waitMaxS: number;

  constructor(readonly order: readonly Stop[], opts: TourOptions = {}) {
    this.dwellS = opts.dwellS ?? 7;
    this.waitMaxS = opts.waitMaxS ?? 20;
  }

  get active(): boolean { return this.phase !== 'idle'; }
  get stop(): Stop | undefined { return this.active ? this.order[this.index] : undefined; }
  get length(): number { return this.order.length; }

  /** Begin at the stop nearest (x, z), flying from `from`. */
  start(x: number, z: number, from: Pose): void {
    if (this.order.length === 0) return;
    let best = 0, bestD = Infinity;
    this.order.forEach((s, i) => { const d = Math.hypot(s.x - x, s.z - z); if (d < bestD) { bestD = d; best = i; } });
    this.paused = false;
    this.goTo(best, from);
  }

  end(): void { this.phase = 'idle'; this.paused = false; }

  next(): void { if (this.active) this.goTo((this.index + 1) % this.order.length, this.pose); }
  prev(): void { if (this.active) this.goTo((this.index - 1 + this.order.length) % this.order.length, this.pose); }
  togglePause(): void { if (this.active) this.paused = !this.paused; }

  private goTo(i: number, from: Pose): void {
    const s = this.order[i]!;
    this.index = i;
    this.from = { ...from };
    this.to = { ...framing(s), x: s.x, z: s.z };
    const d = Math.hypot(this.to.x - from.x, this.to.z - from.z);
    this.dur = swoopDuration(d);
    this.t = 0; this.dwellT = 0; this.waitT = 0;
    this.phase = 'swoop';
  }

  /** Advance by dt seconds; the pose the camera should hold, or undefined when the tour is not running. */
  update(dt: number, ready: (s: Stop) => boolean): Pose | undefined {
    if (!this.active) return undefined;
    const s = this.order[this.index]!;
    if (this.phase === 'swoop') {
      this.t += dt;
      const u = Math.min(1, this.t / this.dur);
      this.pose = swoopPose(this.from, this.to, u);
      if (u >= 1) { this.phase = 'wait'; this.waitT = 0; }
    } else if (this.phase === 'wait') {
      this.waitT += dt;
      if (ready(s) || this.waitT >= this.waitMaxS) { this.phase = 'dwell'; this.dwellT = 0; }
    } else if (!this.paused) {
      this.dwellT += dt;
      if (this.dwellT >= this.dwellS) {
        if (this.index === this.order.length - 1) { this.end(); return undefined; }
        this.goTo(this.index + 1, this.pose);
      }
    }
    return this.pose;
  }
}

/** The free camera of Photo mode: it may roam the page and turn, but never leave the lens limits. */
export const PHOTO_DIST_MIN_M = 16;
export const PHOTO_DIST_MAX_M = 64;
/** The camera's focus may stray this far from where Photo mode began, m. */
export const PHOTO_ROAM_M = 300;

export interface PhotoPose extends Pose { yaw: number }

export function clampPhoto(p: PhotoPose, around: { x: number; z: number }): PhotoPose {
  const dx = p.x - around.x, dz = p.z - around.z, d = Math.hypot(dx, dz), k = d > PHOTO_ROAM_M ? PHOTO_ROAM_M / d : 1;
  return {
    x: around.x + dx * k, z: around.z + dz * k, yaw: p.yaw,
    dist: Math.min(PHOTO_DIST_MAX_M, Math.max(PHOTO_DIST_MIN_M, p.dist)),
    pitch: clampPitch(p.pitch),
  };
}

export const PHOTO_PAN_MS = 22;
const PHOTO_YAW_PER_PX = 0.004;
const PHOTO_PITCH_PER_PX = 0.08;
const PHOTO_ZOOM_PER_PX = 0.03;

export interface PhotoInput { forward: number; right: number; dragX: number; dragY: number; wheel: number }

/** One frame of the free camera: keys pan the focus (camera-relative), a drag turns and tilts, the wheel moves in and out. */
export function stepPhoto(p: PhotoPose, i: PhotoInput, dt: number, around: { x: number; z: number }): PhotoPose {
  const yaw = p.yaw - i.dragX * PHOTO_YAW_PER_PX;
  // the camera sits at yaw from the focus (x = sin, z = cos), so "forward" runs the other way
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = -fz, rz = fx;
  const sp = PHOTO_PAN_MS * dt * (p.dist / 36);
  return clampPhoto({
    x: p.x + (fx * i.forward + rx * i.right) * sp, z: p.z + (fz * i.forward + rz * i.right) * sp, yaw,
    dist: p.dist + i.wheel * PHOTO_ZOOM_PER_PX, pitch: p.pitch + i.dragY * PHOTO_PITCH_PER_PX,
  }, around);
}
