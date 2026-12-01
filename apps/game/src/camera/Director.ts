import * as THREE from 'three';
import type { Input } from '../input/Input.ts';
import type { Gestures, Ndc } from './ExploreInput.ts';
import { FollowCamera, headingOfYaw, yawOfHeading } from './FollowCamera.ts';
import {
  clamp, clampView, cameraPosition, dragTo, EXPLORE_FOV_DEG, exploreFovAt, EXPLORE_LIMITS, FlySpring, formatHash, groundPoint, HOME_VIEW, inertiaStep, MIN_CAMERA_HEIGHT_M,
  panBy, panSpeed, parseHash, sameHash, shortestDeg, tiltBy, turnBy, WALK_DEFAULT_DIST_M, WALK_DEFAULT_TILT_DEG, WALK_FOV_DEG, WALK_LIMITS, walkFarAt, wrapDeg, zoomAt,
  type Mode, type View,
} from './view.ts';

/** How long the hand-off between Explore and Walk takes (a move, never a cut). */
export const HANDOFF_S = 0.6;
export const NORTH_S = 0.3;
export const HASH_INTERVAL_MS = 250;

const TURN_DEG_PER_S = 70;
const TILT_DEG_PER_S = 45;
const ZOOM_PER_S = 1.6;
const FAST = 2.2;
/** A pointer that rests this long before it is lifted leaves no inertia. */
const REST_MS = 90;
const DRAG_WINDOW_MS = 110;
/** Seconds for the ground height under the view to settle after tiles arrive or the target moves. */
const GROUND_TAU_S = 0.25;
const HERO_LOOK_M = 1.0;

interface Flight {
  spring: FlySpring; t: number;
  tyFrom: number; tyTo: number; fovFrom: number; fovTo: number; sharpFrom: number; sharpTo: number;
  /** Runs once when the flight has landed. */
  then?: () => void;
}

export interface DirectorHost {
  /** Ground height (world Y, m) at a point; undefined where no tile or far page is loaded. */
  groundAt(x: number, z: number): number | undefined;
}

/**
 * Owns the camera in both modes. Explore: a view (ground point, distance, tilt, heading) steered by keys and gestures,
 * with inertia, fly-to springs and the URL hash. Walk: the chase camera (FollowCamera) keeps the hero; the director
 * only turns, tilts and zooms it and carries the camera between the two modes on a 600 ms spring.
 */
export class CameraDirector {
  mode: Mode = 'explore';
  /** The Explore view; while a flight runs, where it is now. */
  view: View = { ...HOME_VIEW };
  /** Ground height under the view's target, eased. */
  ty = 0;
  fov = EXPLORE_FOV_DEG;
  /** 1 = a sharp frame (Explore), 0 = the macro lens' depth blur (Walk). */
  sharp = 1;
  private flight?: Flight;
  private grab?: { x: number; z: number };
  private samples: { t: number; x: number; z: number }[] = [];
  private vel = { x: 0, z: 0 };
  private lastDrag = { t: 0 };
  private clock = 0;
  private lastHash = '';
  private lastHashAt = -Infinity;
  /** Where Explore stood when Walk began: Exit goes back to this distance and tilt. */
  private saved?: View;
  aspect = 16 / 9;

  constructor(readonly camera: THREE.PerspectiveCamera, readonly follow: FollowCamera, private host: DirectorHost) {}

  /** True while the director (not the chase camera) places the camera: all of Explore, and the 600 ms hand-offs. */
  get drives(): boolean { return this.mode === 'explore' || this.flight !== undefined; }
  get flying(): boolean { return this.flight !== undefined; }
  /** True during the 600 ms hand-off between Explore and Walk (it has a callback to finish; no other move may replace it). */
  get handingOff(): boolean { return this.flight !== undefined && this.flight.fovFrom !== this.flight.fovTo; }
  /** Set the mode without a move (the opening camera, a restart). */
  setMode(mode: Mode): void {
    this.mode = mode; this.flight = undefined;
    if (mode === 'explore') { this.fov = exploreFovAt(this.view.tilt); this.sharp = 1; } else { this.fov = WALK_FOV_DEG; this.sharp = 0; }
  }
  /** The distance that sizes the world around the camera (streaming rings, shadow box, haze). */
  get dist(): number { return this.view.dist; }

  private ground(x: number, z: number): number { return this.host.groundAt(x, z) ?? this.ty; }

  /** Put the Explore view somewhere at once (the hash on load, a capture). */
  setView(v: View, mode: Mode = 'explore'): void {
    this.flight = undefined; this.grab = undefined; this.vel.x = this.vel.z = 0;
    this.view = clampView(v, EXPLORE_LIMITS);
    this.ty = this.host.groundAt(this.view.x, this.view.z) ?? 0;
    if (mode === 'explore') { this.mode = 'explore'; this.fov = exploreFovAt(this.view.tilt); this.sharp = 1; }
  }

  /** Fly to a view on a critically damped spring (800 ms at most). */
  flyTo(v: View, seconds = 0.8, then?: () => void): void {
    const to = clampView(v, EXPLORE_LIMITS);
    const tyTo = this.host.groundAt(to.x, to.z) ?? this.ty;
    this.flight = { spring: new FlySpring(this.view, to, seconds), t: 0, tyFrom: this.ty, tyTo, fovFrom: this.fov, fovTo: this.fov, sharpFrom: this.sharp, sharpTo: this.sharp, then };
    this.vel.x = this.vel.z = 0;
  }

  home(): void { this.flyTo(HOME_VIEW); }
  faceNorth(): void { this.flyTo({ ...this.view, heading: this.view.heading + shortestDeg(this.view.heading, 0) }, NORTH_S); }

  /** Double click or tap: fly to the ground point under the pointer, a step closer. */
  flyToPoint(at: Ndc): void {
    const p = groundPoint(this.view, this.fov, this.aspect, at.x, at.y, this.ty);
    if (!p) return;
    this.flyTo({ ...this.view, x: p.x, z: p.z, dist: Math.max(EXPLORE_LIMITS.minDist, this.view.dist * 0.5) });
  }

  /** The hash for the current Explore view, once the view has changed and a quarter second has passed since the last write. */
  hashToWrite(nowMs: number): string | undefined {
    if (this.mode !== 'explore' || nowMs - this.lastHashAt < HASH_INTERVAL_MS) return undefined;
    const h = formatHash(this.view);
    if (h === this.lastHash) return undefined;
    this.lastHash = h; this.lastHashAt = nowMs;
    return h;
  }

  /** A hash typed or pasted: go there (clamped to the current limits). */
  applyHash(hash: string): boolean {
    const v = parseHash(hash);
    if (!v || (this.lastHash && this.lastHash === formatHash(clampView(v)))) return false;
    if (this.mode === 'explore') this.flyTo(v, 0.5);
    return true;
  }

  /** Mark the hash as written (it was set elsewhere, e.g. on load). */
  noteHash(hash: string): void { this.lastHash = hash; this.lastHashAt = performance.now(); }

  // ---- Explore <-> Walk -----------------------------------------------------------------------------------------

  /** Begin Walk: the camera moves to the chase view behind the hero over 600 ms. `hero` is the standing body centre. */
  beginWalk(hero: { x: number; y: number; z: number; heading?: number }, then?: () => void): void {
    const from = { ...this.view };
    this.saved = { ...from };
    const end: View = { x: hero.x, z: hero.z, dist: WALK_DEFAULT_DIST_M, tilt: WALK_DEFAULT_TILT_DEG, heading: hero.heading ?? from.heading };
    const f = this.follow;
    f.yaw = yawOfHeading(end.heading); f.pitch = end.tilt; f.dist = end.dist; f.snap();
    this.flight = { spring: new FlySpring(from, end, HANDOFF_S), t: 0, tyFrom: this.ty, tyTo: hero.y + 0.1, fovFrom: this.fov, fovTo: WALK_FOV_DEG, sharpFrom: this.sharp, sharpTo: 0, then };
    this.mode = 'walk';
  }

  /** Begin Explore from Walk: at the same spot and heading, back at the distance and tilt Explore had. */
  beginExplore(then?: () => void): void {
    const f = this.follow;
    const from: View = { x: f.look.x, z: f.look.z, dist: f.dist, tilt: f.pitch, heading: headingOfYaw(f.yaw) };
    const keep = this.saved ?? { ...HOME_VIEW, dist: 400, tilt: 50 };
    const to = clampView({ x: from.x, z: from.z, dist: keep.dist, tilt: keep.tilt, heading: from.heading }, EXPLORE_LIMITS);
    this.view = from;
    this.ty = f.look.y;
    this.flight = { spring: new FlySpring(from, to, HANDOFF_S), t: 0, tyFrom: this.ty, tyTo: this.host.groundAt(to.x, to.z) ?? this.ty, fovFrom: this.fov, fovTo: exploreFovAt(to.tilt), sharpFrom: this.sharp, sharpTo: 1, then };
    this.mode = 'explore';
  }

  // ---- the frame ----------------------------------------------------------------------------------------------

  /** Walk: Q and E (when `eTurns`), PageUp, PageDown and the right-drag turn and tilt the chase camera. */
  private walkKeys(dt: number, input: Input, g: Gestures, eTurns: boolean): void {
    const d = (c: string) => (input.isDown(c) ? 1 : 0);
    const turn = d('KeyE') * (eTurns ? 1 : 0) - d('KeyQ');
    const tilt = d('PageDown') - d('PageUp');
    // the camera orbits the way the heading turns: a larger heading is a smaller yaw
    this.follow.orbit(-((turn * TURN_DEG_PER_S * dt) + g.turnDeg) * Math.PI / 180, tilt * TILT_DEG_PER_S * dt + g.tiltDeg);
  }

  /**
   * One frame. Handles the keys and gestures of the current mode and advances any flight; returns true when the
   * director has placed the camera (Explore, a hand-off), false when the chase camera should be updated instead.
   */
  update(dt: number, input: Input, g: Gestures, opts: { eTurns?: boolean; menuOpen?: boolean } = {}): boolean {
    this.clock += dt;
    if (this.mode === 'walk' && !this.flight) {
      this.walkKeys(dt, input, g, opts.eTurns ?? true);
      return false;
    }
    if (this.flight) { this.stepFlight(dt, input, g); this.apply(); return true; }
    this.stepExplore(dt, input, g, opts.menuOpen === true);
    this.apply();
    return true;
  }

  private stepFlight(dt: number, input: Input, g: Gestures): void {
    const fl = this.flight!;
    fl.t += dt;
    const s = fl.spring.progress(fl.t);
    this.view = fl.spring.at(fl.t);
    this.ty = fl.tyFrom + (fl.tyTo - fl.tyFrom) * s;
    this.fov = fl.fovFrom + (fl.fovTo - fl.fovFrom) * s;
    this.sharp = fl.sharpFrom + (fl.sharpTo - fl.sharpFrom) * s;
    // an Explore flight yields to the player's own input (a hand-off between modes does not)
    const handoff = fl.fovFrom !== fl.fovTo;
    if (!handoff) this.fov = exploreFovAt(this.view.tilt); // an Explore flight keeps the lens of its tilt
    if (!handoff && (g.dragStart || g.zoom.length > 0 || g.turnDeg !== 0 || g.dbl || input.isDown('KeyW') || input.isDown('KeyA') || input.isDown('KeyS') || input.isDown('KeyD'))) {
      this.flight = undefined;
      this.stepExplore(dt, input, g, false);
      return;
    }
    if (fl.spring.done(fl.t)) { this.flight = undefined; fl.then?.(); }
  }

  private stepExplore(dt: number, input: Input, g: Gestures, menuOpen: boolean): void {
    let v = this.view;
    const fov = this.fov, aspect = this.aspect;
    if (!menuOpen) {
      // keys: pan screen-relative, turn, zoom, tilt
      const d = (...c: string[]) => (c.some((k) => input.isDown(k)) ? 1 : 0);
      const right = d('KeyD', 'ArrowRight') - d('KeyA', 'ArrowLeft'), fwd = d('KeyW', 'ArrowUp') - d('KeyS', 'ArrowDown');
      const speed = panSpeed(v.dist) * (input.isDown('ShiftLeft') ? FAST : 1) * dt;
      if (right || fwd) { const n = Math.hypot(right, fwd); v = panBy(v, (right / n) * speed, (fwd / n) * speed); this.vel.x = this.vel.z = 0; }
      const turn = d('KeyE') - d('KeyQ');
      if (turn) v = turnBy(v, turn * TURN_DEG_PER_S * dt);
      const zoom = d('KeyF') - d('KeyR');
      if (zoom) v = zoomAt(v, Math.exp(zoom * ZOOM_PER_S * dt), fov, aspect, 0, 0, EXPLORE_LIMITS, this.ty);
      const tilt = d('PageDown') - d('PageUp');
      if (tilt) v = tiltBy(v, tilt * TILT_DEG_PER_S * dt);
      if (input.wasPressed('KeyN')) { input.consume('KeyN'); this.view = v; this.faceNorth(); v = this.view; }
      if (input.wasPressed('Home')) { input.consume('Home'); this.view = v; this.home(); v = this.view; }
    }
    if (!this.flight) {
      // gestures
      if (g.dragStart) {
        this.grab = groundPoint(v, fov, aspect, g.dragStart.x, g.dragStart.y, this.ty);
        this.samples = []; this.vel.x = this.vel.z = 0;
      }
      if (this.grab && g.dragAt) {
        v = dragTo(v, this.grab, fov, aspect, g.dragAt.x, g.dragAt.y, this.ty);
        v = clampView(v, EXPLORE_LIMITS);
        this.samples.push({ t: this.clock, x: v.x, z: v.z });
        this.lastDrag.t = this.clock;
      }
      if (g.dragEnd && this.grab) {
        // a flick: the camera's speed over the last ~100 ms, none if the pointer rested before it lifted
        this.grab = undefined;
        const fresh = this.samples.filter((s) => this.clock - s.t <= DRAG_WINDOW_MS / 1000);
        if (fresh.length >= 2 && (this.clock - this.lastDrag.t) * 1000 < REST_MS) {
          const a = fresh[0]!, b = fresh[fresh.length - 1]!, span = Math.max(b.t - a.t, 1 / 120);
          this.vel.x = (b.x - a.x) / span; this.vel.z = (b.z - a.z) / span;
        }
        this.samples = [];
      } else if (!this.grab && (this.vel.x !== 0 || this.vel.z !== 0)) {
        const s = inertiaStep(this.vel.x, this.vel.z, dt);
        v = clampView({ ...v, x: v.x + s.dx, z: v.z + s.dz }, EXPLORE_LIMITS);
        this.vel.x = s.vx; this.vel.z = s.vz;
      }
      if (g.turnDeg) v = turnBy(v, g.turnDeg);
      if (g.tiltDeg) v = tiltBy(v, g.tiltDeg);
      for (const z of g.zoom) v = zoomAt(v, z.factor, fov, aspect, z.at.x, z.at.y, EXPLORE_LIMITS, this.ty);
    }
    this.view = clampView(v, EXPLORE_LIMITS);
    this.fov = exploreFovAt(this.view.tilt);
    if (g.dbl && !this.flight) this.flyToPoint(g.dbl);
    // the ground under the view eases to its height; the camera never dips under the ground in front of it
    const gy = this.host.groundAt(this.view.x, this.view.z);
    if (gy !== undefined) this.ty += (gy - this.ty) * (1 - Math.exp(-dt / GROUND_TAU_S));
  }

  /** Keep the camera above the ground it flies over: lift the tilt in steps until it clears. */
  private clear(v: View, ty: number): View {
    let out = v;
    for (let i = 0; i < 8; i++) {
      const p = cameraPosition(out, ty);
      const g = this.host.groundAt(p.x, p.z);
      if (g === undefined || p.y >= g + MIN_CAMERA_HEIGHT_M || out.tilt >= EXPLORE_LIMITS.maxTilt) break;
      out = { ...out, tilt: Math.min(EXPLORE_LIMITS.maxTilt, out.tilt + 4) };
    }
    return out;
  }

  /** Place the camera for the current view. */
  apply(): void {
    const v = this.mode === 'explore' && !this.flight ? (this.view = this.clear(this.view, this.ty)) : this.view;
    if (this.mode === 'explore' && (!this.flight || this.flight.fovFrom === this.flight.fovTo)) this.fov = exploreFovAt(v.tilt);
    const p = cameraPosition(v, this.ty), cam = this.camera;
    cam.position.set(p.x, p.y, p.z);
    cam.lookAt(v.x, this.ty, v.z);
    // near and far planes follow the distance: a close view keeps its fine depth, a far one reaches the valley's rim
    const near = clamp(v.dist * 0.03, 0.5, 300), far = clamp(v.dist * 9, 600, 200000);
    if (cam.fov !== this.fov || cam.near !== near || cam.far !== far || cam.aspect !== this.aspect) {
      cam.fov = this.fov; cam.near = near; cam.far = far; cam.aspect = this.aspect;
      cam.updateProjectionMatrix();
    }
  }

  /** The camera as the Walk chase camera leaves it (after follow.update): lens plane and fov of the macro view. */
  syncWalkLens(): void {
    const cam = this.camera, f = this.follow;
    this.fov = WALK_FOV_DEG; this.sharp = 0;
    this.view = { x: f.look.x, z: f.look.z, dist: f.dist, tilt: f.pitch, heading: headingOfYaw(f.yaw) };
    const far = walkFarAt(f.pitch);
    if (cam.fov !== WALK_FOV_DEG || cam.near !== 0.5 || cam.far !== far) {
      cam.fov = WALK_FOV_DEG; cam.near = 0.5; cam.far = far; cam.aspect = this.aspect;
      cam.updateProjectionMatrix();
    }
  }
}

export { HERO_LOOK_M, WALK_LIMITS, sameHash, wrapDeg };
