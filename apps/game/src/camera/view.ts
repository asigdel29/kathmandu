/**
 * The camera's maths, free of three.js and the DOM: one view is a point on the ground, a distance from it, a tilt
 * (degrees below the horizon) and a heading (degrees clockwise from north, the way the camera looks). Explore and
 * Walk both describe themselves this way, so the hash, the fly-to and the hand-off between modes share one language.
 *
 * World axes: X east, Y up, Z = -north. Heading 0 looks north (-Z), 90 looks east (+X).
 */
import { GRID, TILE_SIZE_M } from '@ktm/geo';

const DEG = Math.PI / 180;

/** The lowest tilt (degrees below the horizon) of Explore: the paper sky and the range show at the top of a low view (docs/paper-spec.md, SKY and RANGE). */
export const MIN_TILT_DEG = 3;
/** The lowest tilt of the Walk chase camera (and of Drive, Sail and Fly): 10 deg keeps rooftops against the sky without the hero going under the horizon. */
export const WALK_MIN_TILT_DEG = 10;
export const EXPLORE_MAX_TILT_DEG = 85;
export const WALK_MAX_TILT_DEG = 60;
export const EXPLORE_MIN_DIST_M = 30;
export const EXPLORE_MAX_DIST_M = 18000;
export const WALK_MIN_DIST_M = 6;
export const WALK_MAX_DIST_M = 40;
export const WALK_DEFAULT_DIST_M = 14;
export const WALK_DEFAULT_TILT_DEG = 38;
/** The camera never goes lower than this above the ground at its look-at point (m). */
export const MIN_CAMERA_HEIGHT_M = 8;
/** Vertical field of view of the Explore lens and of the Walk lens (the paper macro lens). */
export const EXPLORE_FOV_DEG = 40;
export const WALK_FOV_DEG = 28;
/** The default city view: Basantapur, 1.2 km out. */
export const HOME_VIEW: View = { x: -6169, z: -463, dist: 1200, tilt: 50, heading: 0 };

export interface View { x: number; z: number; dist: number; tilt: number; heading: number }
export type Mode = 'explore' | 'walk';

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Degrees into [0, 360). */
export const wrapDeg = (d: number) => (d >= 0 && d < 360 ? d : ((d % 360) + 360) % 360);
/** The signed shortest turn from a to b, degrees in [-180, 180). */
export const shortestDeg = (a: number, b: number) => ((((b - a + 180) % 360) + 360) % 360) - 180;

/** World extents the camera target may roam: the tile grid. */
export const WORLD_BOUNDS = {
  minX: GRID.xMin, maxX: GRID.xMin + GRID.cols * TILE_SIZE_M,
  minZ: GRID.zMax - GRID.rows * TILE_SIZE_M, maxZ: GRID.zMax,
};

/** Lowest tilt allowed at a distance: the mode's floor, raised so the camera stays MIN_CAMERA_HEIGHT_M above the ground it looks at. */
export function minTiltAt(dist: number, floor = MIN_TILT_DEG): number {
  return Math.max(floor, Math.asin(clamp(MIN_CAMERA_HEIGHT_M / Math.max(dist, 1e-6), 0, 1)) / DEG);
}

export interface Limits { minDist: number; maxDist: number; minTilt: number; maxTilt: number }
export const EXPLORE_LIMITS: Limits = { minDist: EXPLORE_MIN_DIST_M, maxDist: EXPLORE_MAX_DIST_M, minTilt: MIN_TILT_DEG, maxTilt: EXPLORE_MAX_TILT_DEG };
export const WALK_LIMITS: Limits = { minDist: WALK_MIN_DIST_M, maxDist: WALK_MAX_DIST_M, minTilt: WALK_MIN_TILT_DEG, maxTilt: WALK_MAX_TILT_DEG };

/**
 * The Explore lens at a tilt: 40 deg down to 38 deg of tilt, then it opens to 56 deg by 20 deg of tilt, so a low view
 * has room above the horizon for the rim, the range and the sky (at 40 deg the top edge only reaches the horizon at
 * 20 deg of tilt). Walk keeps its 28 deg macro lens.
 */
export const EXPLORE_FOV_WIDE_DEG = 56;
export function exploreFovAt(tiltDeg: number): number {
  const k = clamp((38 - tiltDeg) / 18, 0, 1);
  return EXPLORE_FOV_DEG + (EXPLORE_FOV_WIDE_DEG - EXPLORE_FOV_DEG) * k * k * (3 - 2 * k);
}

/** A view inside the limits of a mode: distance, tilt (with the ground clearance), heading in [0, 360) and the world extents. */
export function clampView(v: View, limits: Limits = EXPLORE_LIMITS): View {
  const dist = clamp(v.dist, limits.minDist, limits.maxDist);
  return {
    x: clamp(v.x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX),
    z: clamp(v.z, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ),
    dist,
    tilt: clamp(v.tilt, Math.min(minTiltAt(dist, limits.minTilt), limits.maxTilt), limits.maxTilt),
    heading: wrapDeg(v.heading),
  };
}

// ---- the URL hash: #x,z,distance,tilt,heading ------------------------------------------------------------------

/** `#3876,-2140,345,30.0,73.5`: metres as integers, degrees to one decimal. */
export function formatHash(v: View): string {
  return `#${Math.round(v.x)},${Math.round(v.z)},${Math.round(v.dist)},${v.tilt.toFixed(1)},${wrapDeg(v.heading).toFixed(1)}`;
}

/** The view a hash names (unclamped), or undefined when it is not a camera hash. */
export function parseHash(hash: string): View | undefined {
  const m = /^#?\s*(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)\s*$/.exec(hash);
  if (!m) return undefined;
  const [x, z, dist, tilt, heading] = m.slice(1).map(Number) as [number, number, number, number, number];
  if (![x, z, dist, tilt, heading].every(Number.isFinite)) return undefined;
  return { x, z, dist, tilt, heading };
}

/** Two views that print to the same hash. */
export const sameHash = (a: View, b: View) => formatHash(a) === formatHash(b);

// ---- the camera from a view, and rays back to the ground -------------------------------------------------------

export interface Basis { fx: number; fz: number; rx: number; rz: number; sinT: number; cosT: number }

/** Horizontal forward (fx, fz) and right (rx, rz) of a heading, with the sine and cosine of the tilt. */
export function basisOf(v: View): Basis {
  const h = v.heading * DEG, t = v.tilt * DEG;
  return { fx: Math.sin(h), fz: -Math.cos(h), rx: Math.cos(h), rz: Math.sin(h), sinT: Math.sin(t), cosT: Math.cos(t) };
}

/** Where the camera sits for a view looking at ground height `groundY`. */
export function cameraPosition(v: View, groundY = 0): { x: number; y: number; z: number } {
  const b = basisOf(v);
  return { x: v.x - b.fx * b.cosT * v.dist, y: groundY + b.sinT * v.dist, z: v.z - b.fz * b.cosT * v.dist };
}

/**
 * The ground point (plane y = groundY) under a point of the screen, ndc in [-1, 1] (x right, y up). Undefined where
 * the ray does not come down to the ground (above the horizon) or lands absurdly far.
 */
export function groundPoint(v: View, fovDeg: number, aspect: number, ndcX: number, ndcY: number, groundY = 0): { x: number; z: number } | undefined {
  const b = basisOf(v), th = Math.tan(fovDeg * DEG / 2);
  const sx = ndcX * th * aspect, sy = ndcY * th;
  // forward (fx cosT, -sinT, fz cosT), right (rx, 0, rz), up (fx sinT, cosT, fz sinT)
  const dx = b.fx * b.cosT + sx * b.rx + sy * b.fx * b.sinT;
  const dy = -b.sinT + sy * b.cosT;
  const dz = b.fz * b.cosT + sx * b.rz + sy * b.fz * b.sinT;
  if (dy > -1e-3) return undefined;
  const p = cameraPosition(v, groundY);
  const s = (groundY - p.y) / dy;
  if (s > 4 * v.dist + 5000) return undefined;
  return { x: p.x + dx * s, z: p.z + dz * s };
}

/** Keep the ground point `at` (found with `before`) under the same screen point after the view changed. */
function holdPoint(before: { x: number; z: number }, after: View, fovDeg: number, aspect: number, ndcX: number, ndcY: number, groundY: number): View {
  const q = groundPoint(after, fovDeg, aspect, ndcX, ndcY, groundY);
  return q ? { ...after, x: after.x + before.x - q.x, z: after.z + before.z - q.z } : after;
}

/** Zoom by `factor` (> 1 farther) keeping the ground under the cursor where it is. */
export function zoomAt(v: View, factor: number, fovDeg: number, aspect: number, ndcX: number, ndcY: number, limits: Limits = EXPLORE_LIMITS, groundY = 0): View {
  const dist = clamp(v.dist * factor, limits.minDist, limits.maxDist);
  if (dist === v.dist) return v;
  const p = groundPoint(v, fovDeg, aspect, ndcX, ndcY, groundY);
  const next = clampView({ ...v, dist }, limits);
  return p ? clampView(holdPoint(p, next, fovDeg, aspect, ndcX, ndcY, groundY), limits) : next;
}

/** Drag: put the ground point `grab` (found when the drag began) back under the screen point the pointer is at now. */
export function dragTo(v: View, grab: { x: number; z: number }, fovDeg: number, aspect: number, ndcX: number, ndcY: number, groundY = 0): View {
  return holdPoint(grab, v, fovDeg, aspect, ndcX, ndcY, groundY);
}

/** Pan by a screen-relative step in metres (right, forward): WASD and the arrows. */
export function panBy(v: View, right: number, forward: number): View {
  const b = basisOf(v);
  return { ...v, x: v.x + b.rx * right + b.fx * forward, z: v.z + b.rz * right + b.fz * forward };
}

/** Pan speed in m/s for a distance: a screen's worth of ground in about two seconds. */
export const panSpeed = (dist: number) => dist * 0.6;

// ---- turning a view and returning it ---------------------------------------------------------------------------

/** Orbit: turn the heading by `deg` (positive clockwise). */
export const turnBy = (v: View, deg: number): View => ({ ...v, heading: wrapDeg(v.heading + deg) });

/** Tilt by `deg` (positive looks more downward), inside the limits. */
export const tiltBy = (v: View, deg: number, limits: Limits = EXPLORE_LIMITS): View => clampView({ ...v, tilt: v.tilt + deg }, limits);

// ---- inertia ---------------------------------------------------------------------------------------------------

/** Seconds for a coasting pan to lose 63 % of its speed. */
export const INERTIA_TAU_S = 0.22;
export const INERTIA_STOP_MS = 0.5;

/** One step of a coasting pan: the velocity (m/s) after dt, and the displacement over it (exact for the exponential decay). */
export function inertiaStep(vx: number, vz: number, dt: number): { vx: number; vz: number; dx: number; dz: number } {
  const k = Math.exp(-dt / INERTIA_TAU_S), travel = INERTIA_TAU_S * (1 - k);
  const vx2 = vx * k, vz2 = vz * k;
  return Math.hypot(vx2, vz2) < INERTIA_STOP_MS ? { vx: 0, vz: 0, dx: vx * travel, dz: vz * travel } : { vx: vx2, vz: vz2, dx: vx * travel, dz: vz * travel };
}

// ---- the fly-to spring -----------------------------------------------------------------------------------------

/** Longest fly-to, seconds. */
export const FLY_MAX_S = 0.8;

/**
 * A critically damped spring from one view to another that has settled by `duration` seconds. `progress(t)` is the
 * spring's step response (0 at the start, never overshooting, 1 at the end), so the camera eases out like a spring and
 * is not cut off at the end. Distance moves on a log scale so zooming looks even; heading takes the shorter way round.
 */
export class FlySpring {
  readonly omega: number;
  constructor(readonly from: View, readonly to: View, readonly duration = FLY_MAX_S, /** the exact residual left at `duration`, fraction of the move */ readonly settle = 0.003) {
    // 1 - (1 + wt) e^-wt = 1 - settle at t = duration: solve for w t by bisection
    let lo = 0, hi = 30;
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; ((1 + m) * Math.exp(-m) > settle) ? (lo = m) : (hi = m); }
    this.omega = hi / duration;
  }

  /** Spring step response at t seconds (monotonic, 0 to 1; exactly 1 from `duration` on). */
  progress(t: number): number {
    if (t <= 0) return 0;
    if (t >= this.duration) return 1;
    const wt = this.omega * t;
    return 1 - (1 + wt) * Math.exp(-wt);
  }

  at(t: number): View {
    const s = this.progress(t), a = this.from, b = this.to;
    return {
      x: a.x + (b.x - a.x) * s, z: a.z + (b.z - a.z) * s,
      dist: a.dist * Math.pow(b.dist / a.dist, s),
      tilt: a.tilt + (b.tilt - a.tilt) * s,
      heading: wrapDeg(a.heading + shortestDeg(a.heading, b.heading) * s),
    };
  }

  done(t: number): boolean { return t >= this.duration; }
}

/**
 * The Walk camera's far plane (m) at a pitch: 600 from above 30 deg down (the page is all that is in view), opening to
 * 3 km by 12 deg, so a low look along a street shows the city that is loaded rather than a cut at 600 m, with the sky
 * and the range behind it.
 */
export function walkFarAt(pitchDeg: number): number {
  const k = clamp((30 - pitchDeg) / 18, 0, 1);
  return 600 + (3000 - 600) * k * k * (3 - 2 * k);
}
