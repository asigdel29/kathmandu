import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { VehicleTuning, VehicleType } from '@ktm/schema';
import type { Physics } from '../physics/Physics.ts';
import { approach, msToKmh, steerLimit, type DriveInput } from './driveMath.ts';
import { BODY_LINEAR_DAMPING, driveForceN, resistanceN, STOP_MS } from './driveCurves.ts';
import { wheelLayout, type WheelSpec } from './wheels.ts';

const STEER_RATE = 2.5; // rad/s toward the target angle
/** Under this speed (m/s) a released throttle holds the vehicle on a light brake instead of the coast's push. */
const HOLD_MS = 0.3;
const ROLL_STIFFNESS = 120; // 1/s^2
const ROLL_DAMPING = 20; // 1/s
const WORLD_UP = new THREE.Vector3(0, 1, 0);

/**
 * The physics half of a drivable vehicle: a dynamic body with Rapier's ray-cast controller. It lives in the lazily loaded
 * physics chunk; the vehicle's paper rig and its pose stay in Vehicle, which attaches a body when the world has one.
 */
export class VehicleBody {
  private body: RAPIER.RigidBody;
  private collider: RAPIER.Collider;
  private ctl: RAPIER.DynamicRayCastVehicleController;
  private specs: WheelSpec[];
  steerAngle = 0;

  /** `pos` is the chassis centre; `rideHeight` its height over the ground at rest and `connY` the suspension mounts' height in the chassis. */
  constructor(private physics: Physics, type: VehicleType, private tuning: VehicleTuning, pos: THREE.Vector3, q: { x: number; y: number; z: number; w: number }, rideHeight: number, connY: number) {
    const t = tuning;
    const w = physics.world;
    // Narrow vehicles carry their mass at axle height so cornering forces do not tip them over.
    const comY = t.wheels === 4 ? -0.3 * t.height : -(rideHeight - t.wheelRadius);
    const m = t.massKg;
    const inertia = {
      x: (m / 12) * (t.height ** 2 + t.length ** 2),
      y: (m / 12) * (t.width ** 2 + t.length ** 2),
      z: (m / 12) * (t.width ** 2 + t.height ** 2),
    };
    this.body = w.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setRotation(q)
        .setAdditionalMassProperties(m, { x: 0, y: comY, z: 0 }, inertia, { x: 0, y: 0, z: 0, w: 1 })
        .setLinearDamping(BODY_LINEAR_DAMPING)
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
      this.ctl.addWheel({ x: s.x, y: connY, z: s.z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, t.suspensionRestLength, t.wheelRadius);
      this.ctl.setWheelSuspensionStiffness(i, t.suspensionStiffness);
      this.ctl.setWheelSuspensionCompression(i, t.suspensionCompression);
      this.ctl.setWheelSuspensionRelaxation(i, t.suspensionRelaxation);
      this.ctl.setWheelFrictionSlip(i, t.frictionSlip);
      this.ctl.setWheelMaxSuspensionForce(i, m * 9.81 * 4);
    });
  }

  /** Signed forward speed in m/s (negative when reversing). */
  get speedMs(): number { return this.ctl.currentVehicleSpeed(); }

  translation(): { x: number; y: number; z: number } { return this.body.translation(); }
  /** The body's velocity, m/s. */
  velocity(): { x: number; y: number; z: number } { return this.body.linvel(); }

  /** Stand the body at a pose, at rest (the capture hook's restart). */
  place(p: { x: number; y: number; z: number }, q: { x: number; y: number; z: number; w: number }): void {
    this.body.setTranslation(p, true); this.body.setRotation(q, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.steerAngle = 0;
  }

  /** Change the body's vertical speed by `dv` m/s (up positive): a push on its springs. */
  nudge(dv: number): void { this.body.applyImpulse({ x: 0, y: this.tuning.massKg * dv, z: 0 }, true); }
  rotation(): { x: number; y: number; z: number; w: number } { return this.body.rotation(); }

  /** Suspension length, steering and spin of the wheel on a physics ray (undefined when the ray does not exist). */
  wheel(ray: number): { suspension: number | null; steering: number | null; rotation: number | null } {
    return { suspension: this.ctl.wheelSuspensionLength(ray), steering: this.ctl.wheelSteering(ray), rotation: this.ctl.wheelRotation(ray) };
  }

  /** Apply driver input; call once per physics step before the world steps (zero input keeps a parked vehicle on its wheels). */
  controls(input: DriveInput, dt: number, occupied: boolean): void {
    const t = this.tuning;
    const h = Math.min(dt, 1 / 30);
    const throttle = occupied ? Math.max(-1, Math.min(1, input.throttle)) : 0;
    const steerIn = occupied ? Math.max(-1, Math.min(1, input.steer)) : 0;
    const handbrake = occupied ? input.handbrake : true;
    const v = this.speedMs;
    const kmh = msToKmh(v);

    this.steerAngle = approach(this.steerAngle, steerIn * steerLimit(kmh, t), STEER_RATE, h);

    // The engine's push follows its torque curve (none at the top speed); the coast and the air's drag hold it back, against
    // the motion; the brakes stop it. Nearly at rest with the throttle released, a light brake holds it where it stands.
    let engine = driveForceN(t, throttle, v);
    let brake = 0;
    if (throttle > 0 && v < -STOP_MS) brake = t.brakeForce * throttle;
    else if (throttle < 0 && v > STOP_MS) brake = t.brakeForce * -throttle;
    if (Math.abs(v) > HOLD_MS) engine -= Math.sign(v) * resistanceN(t, v);
    else if (throttle === 0) brake = t.brakeForce * 0.03;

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

  dispose(): void {
    const w = this.physics.world;
    w.removeVehicleController(this.ctl);
    w.removeCollider(this.collider, false);
    w.removeRigidBody(this.body);
  }
}
