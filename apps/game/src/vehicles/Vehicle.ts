import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { VehicleTuning, VehicleType } from '@ktm/schema';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import type { Physics } from '../physics/Physics.ts';
import { instantiateVariant, setRoll, type VehicleRig } from './paperVehicle.ts';
import { seedAt, variantOf } from './vehicleSpec.ts';
import { wheelLayout, type WheelSpec } from './wheels.ts';

export { wheelLayout, type WheelSpec } from './wheels.ts';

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

const STEER_RATE = 2.5; // rad/s toward the target angle
const STOP_MS = 1; // below this forward speed S reverses instead of braking
const ROLL_STIFFNESS = 120; // 1/s^2
const ROLL_DAMPING = 20; // 1/s
const LEAN_MAX_ROLL = 3 * DEG; // body roll on turns, cars (decision 6)
const ROLL_PER_STEER_SPEED = 0.015; // rad of roll per (rad of steer x m/s)
const ROLL_EASE = 6; // 1/s
const WORLD_UP = new THREE.Vector3(0, 1, 0);

/**
 * Chassis local frame: +Z forward, +Y up, X is the axle (+X is the left side).
 * Rapier's ray-cast controller drives a dynamic body; the paper rig is synced to it after each physics step.
 */
export class Vehicle {
  readonly group = new THREE.Group();
  occupied = false;
  /** The seat node (ground origin under the footprint centre for cars, the rider's hip for the motorbike); follows the body roll and the lean. seatOffset(type) is relative to it. */
  readonly seatFrame: THREE.Object3D;
  private body: RAPIER.RigidBody;
  private collider: RAPIER.Collider;
  private ctl: RAPIER.DynamicRayCastVehicleController;
  private specs: WheelSpec[];
  private rig: VehicleRig;
  /** Physics ray index each visual wheel follows (a two-wheeler has two drawn wheels, its front and rear rays; the tractor's trailer wheels follow their own). */
  private rays: number[];
  private leanPivot = new THREE.Group();
  private steerAngle = 0;
  private lean = 0;
  private roll = 0;
  private connY: number;
  /** Height of the chassis centre above the ground at rest (before suspension sag). */
  private rideHeight: number;
  private disposables: { dispose(): void }[] = [];

  constructor(private scene: THREE.Scene, private physics: Physics, readonly type: VehicleType, readonly tuning: VehicleTuning, pos: THREE.Vector3, yaw: number, paper: PaperTextures) {
    const t = tuning;
    const w = physics.world;
    this.connY = -t.height / 2 + 0.1;
    this.rideHeight = t.suspensionRestLength + t.wheelRadius - this.connY;

    const q = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    // Narrow vehicles carry their mass at axle height so cornering forces do not tip them over.
    const comY = t.wheels === 4 ? -0.3 * t.height : -(this.rideHeight - t.wheelRadius);
    const m = t.massKg;
    const inertia = {
      x: (m / 12) * (t.height ** 2 + t.length ** 2),
      y: (m / 12) * (t.width ** 2 + t.length ** 2),
      z: (m / 12) * (t.width ** 2 + t.height ** 2),
    };
    this.body = w.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y + this.rideHeight, pos.z)
        .setRotation(q)
        .setAdditionalMassProperties(m, { x: 0, y: comY, z: 0 }, inertia, { x: 0, y: 0, z: 0, w: 1 })
        .setLinearDamping(0.05)
        .setAngularDamping(t.wheels === 4 ? 0.8 : 2)
        .setCcdEnabled(true)
        .setCanSleep(false),
    );
    this.collider = w.createCollider(
      RAPIER.ColliderDesc.cuboid(t.width / 2, t.height / 2, t.length / 2).setDensity(0).setFriction(0.3),
      this.body,
    );

    this.ctl = w.createVehicleController(this.body);
    this.ctl.indexUpAxis = 1;
    this.ctl.setIndexForwardAxis = 2;
    this.specs = wheelLayout(type, t);
    this.specs.forEach((s, i) => {
      this.ctl.addWheel({ x: s.x, y: this.connY, z: s.z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, t.suspensionRestLength, t.wheelRadius);
      this.ctl.setWheelSuspensionStiffness(i, t.suspensionStiffness);
      this.ctl.setWheelSuspensionCompression(i, t.suspensionCompression);
      this.ctl.setWheelSuspensionRelaxation(i, t.suspensionRelaxation);
      this.ctl.setWheelFrictionSlip(i, t.frictionSlip);
      this.ctl.setWheelMaxSuspensionForce(i, m * 9.81 * 4);
    });

    this.rig = instantiateVariant(type, variantOf(seedAt(pos.x, pos.z)), paper, t);
    this.rays = this.rig.wheels.map((w) => w.ray);
    this.seatFrame = this.rig.seatFrame;
    this.buildMeshes();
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

  /** Signed forward speed in m/s (negative when reversing). */
  get speedMs(): number { return this.ctl.currentVehicleSpeed(); }

  get position(): THREE.Vector3 { const p = this.body.translation(); return new THREE.Vector3(p.x, p.y, p.z); }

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

  /** Apply driver input; call once per physics step before Physics.step (zero input keeps a parked vehicle on its wheels). */
  controls(input: DriveInput, dt: number): void {
    const t = this.tuning;
    const h = Math.min(dt, 1 / 30);
    const throttle = this.occupied ? Math.max(-1, Math.min(1, input.throttle)) : 0;
    const steerIn = this.occupied ? Math.max(-1, Math.min(1, input.steer)) : 0;
    const handbrake = this.occupied ? input.handbrake : true;
    const v = this.speedMs;
    const kmh = msToKmh(v);

    this.steerAngle = approach(this.steerAngle, steerIn * steerLimit(kmh, t), STEER_RATE, h);

    let engine = 0; let brake = 0;
    if (throttle > 0) {
      if (v < -STOP_MS) brake = t.brakeForce * throttle;
      else if (kmh < t.maxSpeedKmh) engine = t.engineForce * throttle;
    } else if (throttle < 0) {
      if (v > STOP_MS) brake = t.brakeForce * -throttle;
      else if (-kmh < t.maxSpeedKmh * 0.3) engine = t.engineForce * 0.6 * throttle;
    } else {
      brake = t.brakeForce * 0.03; // rolling resistance so a released throttle coasts to a stop
    }

    const driven = this.specs.filter((s) => s.drive).length;
    this.specs.forEach((s, i) => {
      this.ctl.setWheelSteering(i, s.steer ? this.steerAngle : 0);
      this.ctl.setWheelEngineForce(i, s.drive ? engine / driven : 0);
      this.ctl.setWheelBrake(i, handbrake && s.drive ? Math.max(brake, t.handbrakeForce) : brake);
    });
    this.ctl.updateVehicle(h);
    if (t.wheels < 4) this.stabiliseRoll(h);
  }

  /** Rider balance for the narrow vehicles: a damped spring torque about the forward axis pulls the chassis upright (pitch and yaw stay free). */
  private stabiliseRoll(h: number): void {
    let grounded = false;
    for (let i = 0; i < this.specs.length; i++) if (this.ctl.wheelIsInContact(i)) grounded = true;
    if (!grounded) return;
    const r = this.body.rotation();
    const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const err = up.clone().cross(WORLD_UP).dot(f); // signed roll error about the forward axis
    const av = this.body.angvel();
    const rate = av.x * f.x + av.y * f.y + av.z * f.z;
    const t = this.tuning;
    const inertia = (t.massKg / 12) * (t.width ** 2 + t.height ** 2);
    const k = (ROLL_STIFFNESS * err - ROLL_DAMPING * rate) * inertia * h;
    this.body.applyTorqueImpulse({ x: f.x * k, y: f.y * k, z: f.z * k }, true);
  }

  /** Copy the physics state to the meshes; call after Physics.step. */
  syncVisual(dt = 1 / 60): void {
    const p = this.body.translation(); const r = this.body.rotation();
    this.group.position.set(p.x, p.y, p.z);
    this.group.quaternion.set(r.x, r.y, r.z, r.w);
    this.rig.wheels.forEach((w, i) => {
      const ray = this.rays[i] ?? i;
      const susp = this.ctl.wheelSuspensionLength(ray) ?? this.tuning.suspensionRestLength;
      w.pivot.position.y = this.connY - susp + this.rideHeight - w.drop; // hub height above the ground (a smaller disc sits lower)
      w.pivot.rotation.y = this.ctl.wheelSteering(ray) ?? 0;
      w.spin.rotation.x = (this.ctl.wheelRotation(ray) ?? 0) * w.spinScale;
    });
    if (this.tuning.wheels === 2) {
      if (this.tuning.leanMaxDeg > 0) {
        const max = this.tuning.leanMaxDeg * DEG;
        const speedFactor = Math.min(1, Math.abs(msToKmh(this.speedMs)) / 30);
        const steerFrac = this.steerAngle / (this.tuning.maxSteerDeg * DEG);
        const target = Math.max(-max, Math.min(max, steerFrac * speedFactor * max * 1.5));
        this.lean += (target - this.lean) * Math.min(1, dt * 8);
        this.leanPivot.rotation.z = -this.lean;
      }
    } else {
      // Body roll on turns: steer angle x speed, smoothed, at most 3 degrees (the body hangs from the axle line).
      const target = Math.max(-LEAN_MAX_ROLL, Math.min(LEAN_MAX_ROLL, this.steerAngle * this.speedMs * ROLL_PER_STEER_SPEED));
      this.roll += (target - this.roll) * Math.min(1, dt * ROLL_EASE);
      setRoll(this.rig, this.roll);
    }
  }

  dispose(): void {
    const w = this.physics.world;
    w.removeVehicleController(this.ctl);
    w.removeCollider(this.collider, false);
    w.removeRigidBody(this.body);
    this.scene.remove(this.group);
    for (const d of this.disposables) d.dispose();
  }

  private forward(): THREE.Vector3 {
    const r = this.body.rotation();
    return new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w));
  }
}
