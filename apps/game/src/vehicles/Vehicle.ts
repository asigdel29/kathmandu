import * as THREE from 'three';
import type { VehicleTuning, VehicleType } from '@ktm/schema';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import type { PhysicsHost } from '../physics/PhysicsHost.ts';
import type { VehicleBody } from './VehicleBody.ts';
import { instantiateVariant, setRoll, type VehicleRig } from './paperVehicle.ts';
import { seedAt, variantOf } from './vehicleSpec.ts';
import { msToKmh, type DriveInput } from './driveMath.ts';
import { wheelLayout, type WheelSpec } from './wheels.ts';
import { doorDipMs, ImpactDetector } from './impact.ts';
import { attachLod, castsShadow, nextLevel, projectedPx, setLevel, setShadow, type LodLevel, type VehicleLod } from './vehicleLod.ts';
import type { DynamicCull } from '../render/dynamicCull.ts';

/** A lens, for a vehicle's level of detail: where it stands and its focal length in pixels (see `focalPx` in vehicleLod.ts). */
export interface Lens { x: number; y: number; z: number; focalPx: number }

export { wheelLayout, type WheelSpec } from './wheels.ts';
export { approach, kmhToMs, msToKmh, steerLimit, type DriveInput } from './driveMath.ts';

const DEG = Math.PI / 180;

const LEAN_MAX_ROLL = 3 * DEG; // body roll on turns, cars (decision 6)
const ROLL_PER_STEER_SPEED = 0.015; // rad of roll per (rad of steer x m/s)
const ROLL_EASE = 6; // 1/s

/**
 * Chassis local frame: +Z forward, +Y up, X is the axle (+X is the left side).
 * A vehicle is its paper rig standing where it was put. It gets a physics body (Rapier's ray-cast controller on a dynamic body)
 * only once the world has one to give: parked, it is a model on the ground; entered, or standing near one that is driven, it is
 * a body, and the rig follows it after each physics step.
 */
export class Vehicle {
  readonly group = new THREE.Group();
  occupied = false;
  /** The seat node (ground origin under the footprint centre for cars, the rider's hip for the motorbike); follows the body roll and the lean. seatOffset(type) is relative to it. */
  readonly seatFrame: THREE.Object3D;
  private body: VehicleBody | null = null;
  /** The physics world and the step it had reached when the body was made. */
  private host: PhysicsHost | null = null;
  private bornStep = 0;
  private rig: VehicleRig;
  /** Physics ray index each visual wheel follows (a two-wheeler has two drawn wheels, its front and rear rays; the tractor's trailer wheels follow their own). */
  private rays: number[];
  private leanPivot = new THREE.Group();
  private lean = 0;
  private roll = 0;
  private connY: number;
  /** Height of the chassis centre above the ground at rest (before suspension sag). */
  private rideHeight: number;
  private disposables: { dispose(): void }[] = [];
  /** Its far mesh and casters (none when its cards could not be merged: then it is always drawn in full), as the traffic's. */
  private lod?: VehicleLod;
  private level: LodLevel = 'full';
  private shadow = true;
  private impacts = new ImpactDetector();

  constructor(private scene: THREE.Scene, readonly type: VehicleType, readonly tuning: VehicleTuning, pos: THREE.Vector3, yaw: number, paper: PaperTextures) {
    const t = tuning;
    this.connY = -t.height / 2 + 0.1;
    this.rideHeight = t.suspensionRestLength + t.wheelRadius - this.connY;

    const q = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    this.rig = instantiateVariant(type, variantOf(seedAt(pos.x, pos.z)), paper, t);
    this.rays = this.rig.wheels.map((w) => w.ray);
    this.seatFrame = this.rig.seatFrame;
    this.buildMeshes();
    this.lod = attachLod(this.rig); // in its rest pose, before anyone sits in it
    this.group.position.set(pos.x, pos.y + this.rideHeight, pos.z);
    this.group.quaternion.set(q.x, q.y, q.z, q.w);
    scene.add(this.group);
  }

  private buildMeshes(): void {
    // The lean pivot sits on the ground so the motorbike rolls about its contact line.
    this.leanPivot.position.y = -this.rideHeight;
    this.group.add(this.leanPivot);
    const content = new THREE.Group();
    content.position.y = this.rideHeight;
    this.leanPivot.add(content);
    // The paper rig's origin is on the ground: it sits at -rideHeight inside the chassis-centred content.
    this.rig.root.position.y = -this.rideHeight;
    content.add(this.rig.root);
  }

  /** Does the vehicle have a physics body (it is driven, or it stands near one that is)? */
  get hasBody(): boolean { return this.body !== null; }

  /** Give the vehicle its body where it stands. Needs the physics world to be up (PhysicsHost.ready()). */
  attach(host: PhysicsHost): void {
    if (this.body) return;
    const kit = host.kit, world = host.physics;
    if (!kit || !world) throw new Error('the physics world is not loaded');
    const q = this.group.quaternion;
    this.body = new kit.VehicleBody(world, this.type, this.tuning, this.group.position, { x: q.x, y: q.y, z: q.z, w: q.w }, this.rideHeight, this.connY);
    this.host = host; this.bornStep = host.steps;
  }

  /** The chassis pose now (its centre and rotation), for `place`. */
  pose0(): { p: THREE.Vector3; q: THREE.Quaternion } { return { p: this.group.position.clone(), q: this.group.quaternion.clone() }; }

  /** Stand it at a pose taken with `pose0`, at rest: the capture hook's restart puts the start vehicle back where it stood. */
  place(pose: { p: THREE.Vector3; q: THREE.Quaternion }): void {
    this.group.position.copy(pose.p); this.group.quaternion.copy(pose.q);
    this.body?.place(pose.p, pose.q);
    this.impacts.reset();
  }

  /** Put it down somewhere else as a parked model: its body goes, and it gets one again where it now stands when that is near the player. */
  park(at: { x: number; y: number; z: number }, yaw: number): void {
    this.body?.dispose();
    this.body = null;
    this.group.position.set(at.x, at.y + this.rideHeight, at.z);
    this.group.quaternion.set(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2));
    this.impacts.reset();
  }

  /** Stand it upright and at rest on the ground at (x, groundY, z), heading `yaw`. */
  standAt(x: number, groundY: number, z: number, yaw: number): void {
    this.place({ p: new THREE.Vector3(x, groundY + this.rideHeight, z), q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw) });
  }

  /** How upright it stands: 1 on its wheels, 0 on its side or end, -1 on its roof. */
  get upY(): number {
    const r = this.body?.rotation() ?? this.group.quaternion;
    return 1 - 2 * (r.x * r.x + r.z * r.z);
  }

  /** The driver gets in or out: the body dips on its springs (down on enter, a little up on exit). Nothing without a body. */
  dip(kind: 'enter' | 'exit'): void {
    this.impacts.reset();
    this.body?.nudge(doorDipMs(kind, this.tuning.massKg));
  }

  /**
   * Call once after each physics step while it is driven: the strength (0 to 1) of a crash in that step, 0 for none. It reads
   * the loss of horizontal speed between this step and the one before (`impact.ts`).
   */
  impactAfterStep(dt: number): number {
    if (!this.body) return 0;
    const v = this.body.velocity();
    return this.impacts.sample(v.x, v.z, dt);
  }

  /** The body's vertical speed, m/s (up positive); 0 for a vehicle without a body. */
  get vy(): number { return this.body?.velocity().y ?? 0; }

  /** Signed forward speed in m/s (negative when reversing); 0 for a vehicle without a body. */
  get speedMs(): number { return this.body?.speedMs ?? 0; }

  get position(): THREE.Vector3 { const p = this.body?.translation() ?? this.group.position; return new THREE.Vector3(p.x, p.y, p.z); }

  /** Heading about +Y, same convention as the character: forward = (sin yaw, 0, cos yaw). */
  get yaw(): number { const f = this.forward(); return Math.atan2(f.x, f.z); }

  /** A ground-level point 1.2 m beside the chassis on its right side. */
  exitPoint(): THREE.Vector3 {
    const p = this.position; const f = this.forward();
    const right = new THREE.Vector3(-f.z, 0, f.x).normalize(); // forward x up
    if (right.lengthSq() === 0) right.set(-1, 0, 0);
    const side = this.tuning.width / 2 + 1.2;
    return new THREE.Vector3(p.x + right.x * side, p.y - this.rideHeight, p.z + right.z * side);
  }

  /** Apply driver input; call once per physics step before the world steps (zero input keeps a parked vehicle on its wheels). */
  controls(input: DriveInput, dt: number): void {
    // A body made in a world that has stepped before is not known to the ray casts of its wheels until the next step: the first update
    // before that step leaves it disabled by the engine, so the controls wait for one.
    if (this.host && this.host.steps <= this.bornStep) return;
    this.body?.controls(input, dt, this.occupied);
  }

  /** Copy the physics state to the meshes; call after the world has stepped. A vehicle without a body stands where it was put. */
  syncVisual(dt = 1 / 60): void {
    const body = this.body;
    if (!body) return;
    const p = body.translation(); const r = body.rotation();
    this.group.position.set(p.x, p.y, p.z);
    this.group.quaternion.set(r.x, r.y, r.z, r.w);
    if (this.level !== 'full') return; // drawn far (or not at all), it stands still: its wheels and its roll are below a pixel or two
    this.pose(body, dt);
  }

  /** Set the wheels, the lean and the roll from the body; `dt` eases the lean and the roll (0 leaves them as they are). */
  private pose(body: VehicleBody, dt: number): void {
    this.rig.wheels.forEach((w, i) => {
      const ray = this.rays[i] ?? i;
      const wheel = body.wheel(ray);
      const susp = wheel.suspension ?? this.tuning.suspensionRestLength;
      w.pivot.position.y = this.connY - susp + this.rideHeight - w.drop; // hub height above the ground (a smaller disc sits lower)
      w.pivot.rotation.y = wheel.steering ?? 0;
      w.spin.rotation.x = (wheel.rotation ?? 0) * w.spinScale;
    });
    if (this.tuning.wheels === 2) {
      if (this.tuning.leanMaxDeg > 0) {
        const max = this.tuning.leanMaxDeg * DEG;
        const speedFactor = Math.min(1, Math.abs(msToKmh(this.speedMs)) / 30);
        const steerFrac = body.steerAngle / (this.tuning.maxSteerDeg * DEG);
        const target = Math.max(-max, Math.min(max, steerFrac * speedFactor * max * 1.5));
        this.lean += (target - this.lean) * Math.min(1, dt * 8);
        this.leanPivot.rotation.z = -this.lean;
      }
    } else {
      // Body roll on turns: steer angle x speed, smoothed, at most 3 degrees (the body hangs from the axle line).
      const target = Math.max(-LEAN_MAX_ROLL, Math.min(LEAN_MAX_ROLL, body.steerAngle * this.speedMs * ROLL_PER_STEER_SPEED));
      this.roll += (target - this.roll) * Math.min(1, dt * ROLL_EASE);
      setRoll(this.rig, this.roll);
    }
  }

  /**
   * Set the level of detail and the shadow for the lens, as the traffic's (vehicleLod.ts): large on screen it is drawn in
   * full, smaller as one mesh standing still, at a few pixels not at all (the cull, when given, steps over it), and past the
   * shadow distance it throws no shadow. The vehicle being driven is always drawn in full, with its shadow.
   */
  detail(lens: Lens, cull?: Pick<DynamicCull, 'setAway'>): void {
    const lod = this.lod;
    if (!lod) return;
    const p = this.group.position;
    const distance = this.occupied ? 0 : Math.hypot(p.x - lens.x, p.y - lens.y, p.z - lens.z);
    const level = this.occupied ? 'full' : nextLevel(this.level, projectedPx(this.tuning.length, distance, lens.focalPx));
    if (level !== this.level) {
      const wasOff = this.level === 'off';
      this.level = level;
      if (level === 'off' || wasOff) {
        if (cull) cull.setAway(this.group, level === 'off');
        else this.group.visible = level !== 'off';
      }
      if (level !== 'off') setLevel(this.rig, lod, level);
      if (level === 'far') this.roll = 0;
      // Back in full, its hinges take the body's pose now: syncVisual left them as they were while it was far.
      if (level === 'full' && this.body) this.pose(this.body, 0);
    }
    const shadow = castsShadow(this.shadow, distance);
    if (shadow !== this.shadow) { this.shadow = shadow; setShadow(lod, shadow); }
  }

  dispose(): void {
    this.body?.dispose();
    this.body = null;
    this.scene.remove(this.group);
    for (const d of this.disposables) d.dispose();
  }

  private forward(): THREE.Vector3 {
    const r = this.body?.rotation() ?? this.group.quaternion;
    return new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w));
  }
}
