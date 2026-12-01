import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { VehicleType } from '@ktm/schema';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import { createPuppet, type Puppet, type Seat } from '../paper/puppet.ts';
import type { Physics } from '../physics/Physics.ts';
import type { Input } from '../input/Input.ts';
import { seatOffset } from '../vehicles/seats.ts';

/** Exponentially damp angle a toward b along the shorter arc. */
export function dampAngle(a: number, b: number, lambda: number, dt: number): number {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  else if (d < -Math.PI) d += 2 * Math.PI;
  return a + d * (1 - Math.exp(-lambda * dt));
}

/** Feet sit this far below the body centre: capsule half-height 0.55 plus radius 0.35. */
const FEET_BELOW_CENTRE_M = 0.9;
/** Jump speed (m/s): the figure is at the top of its leap (arms up) when the vertical speed falls to zero. */
const JUMP_SPEED = 5.5;

export { seatOffset };
const ZERO_MOVE = new THREE.Vector3();

/** The seat pose a vehicle type takes: astride on a two-wheeler, legs forward in everything else. */
export function seatKind(type: VehicleType): Seat { return type === 'motorbike' || type === 'scooter' || type === 'delivery' ? 'bike' : 'car'; }

export class Character {
  readonly position = new THREE.Vector3();
  /** Root at the body centre. The paper figure hangs below it, or sits in the vehicle group while driving. */
  readonly mesh = new THREE.Group();
  /** The hero as a paper model: cards on hinges, limbs swinging with the distance walked. */
  readonly puppet: Puppet;
  private vehicle: THREE.Object3D | null = null;
  private readonly seat = new THREE.Vector3();
  private active = true;
  private _heading = 0;
  private air = 0;
  speed = 0;
  /** Metres the figure is drawn above (or below) the physics body: the printed step under his feet (set by the game each frame). */
  footLiftTarget = 0;
  /** The lift as drawn: eased toward the target, so crossing a step edge never pops. */
  footLift = 0;
  /** Facing, radians about +Y (forward = (sin h, cos h)); setting it turns the figure at once. */
  get heading(): number { return this._heading; }
  set heading(h: number) { this._heading = h; if (!this.vehicle) this.mesh.rotation.y = h; }
  /** True while the ground and buildings around him are still arriving: he stands (gravity still holds him) until they have. */
  hold = false;
  private velY = 0; private grounded = false;
  private body: RAPIER.RigidBody; private collider: RAPIER.Collider; private ctl: RAPIER.KinematicCharacterController;

  constructor(scene: THREE.Scene, physics: Physics, spawn: THREE.Vector3, paper: PaperTextures) {
    const w = physics.world;
    this.body = w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn.x, spawn.y, spawn.z));
    // The collider stays a capsule; the visible hero is the paper puppet.
    this.collider = w.createCollider(RAPIER.ColliderDesc.capsule(0.55, 0.35), this.body);
    this.ctl = w.createCharacterController(0.05);
    this.ctl.enableAutostep(0.45, 0.2, true);
    this.ctl.enableSnapToGround(0.4);
    this.ctl.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    this.position.copy(spawn);
    this.mesh.position.copy(spawn);
    this.puppet = createPuppet('hero', paper);
    scene.add(this.mesh);
    this.placeModel();
  }

  get isGrounded(): boolean { return this.grounded; }

  /** Inactive while driving: no collider (the vehicle cannot hit its own driver). The figure stays visible. */
  setActive(active: boolean): void {
    this.active = active;
    this.collider.setEnabled(active);
    this.speed = 0; this.velY = 0;
  }

  /** Seats the figure in a vehicle group at `seat`, or with null returns it to the character and resumes locomotion. */
  setDriving(vehicle: THREE.Object3D | null, seat: THREE.Vector3 = seatOffset('taxi'), kind: Seat = 'car'): void {
    this.vehicle = vehicle;
    this.seat.copy(seat);
    this.speed = 0;
    this.air = 0;
    this.puppet.setAir(0);
    this.puppet.setSeat(vehicle ? kind : null);
    this.placeModel();
  }

  update(dt: number, input: Input, camera: THREE.Camera): void {
    if (this.vehicle) return;
    const dir = this.hold ? ZERO_MOVE : input.moveVector(camera);
    const target = dir.lengthSq() > 0 ? (input.run ? 5.5 : 2.2) : 0;
    this.speed += (target - this.speed) * Math.min(1, dt * 10);
    if (dir.lengthSq() > 0) this.heading = dampAngle(this.heading, Math.atan2(dir.x, dir.z), 12, dt);
    const jump = this.grounded && input.jumpPressed && !this.hold;
    this.velY = jump ? JUMP_SPEED : this.velY - 9.81 * dt;
    const move = { x: Math.sin(this.heading) * this.speed * dt, y: this.velY * dt, z: Math.cos(this.heading) * this.speed * dt };
    this.ctl.computeColliderMovement(this.collider, move);
    const m = this.ctl.computedMovement(); const p = this.body.translation();
    this.body.setNextKinematicTranslation({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z });
    this.grounded = this.ctl.computedGrounded();
    if (this.grounded && this.velY < 0) this.velY = -0.5;
    this.position.set(p.x + m.x, p.y + m.y, p.z + m.z);
    // On a printed contour step the feet stand on the step top: the smooth surface stays the physics truth.
    this.footLift += (this.footLiftTarget - this.footLift) * Math.min(1, dt * 12);
    this.mesh.position.copy(this.position); this.mesh.position.y += this.footLift; this.mesh.rotation.y = this.heading;
    // The limbs follow the ground really covered (after collision): a hero pressed against a wall marches no steps, and
    // the millimetres the collision solver shuffles while he stands are not a walk.
    this.puppet.step(this.speed > 0.05 ? Math.hypot(m.x, m.z) : 0, dt, this.speed);
    // In the air the arms rise to the top of the leap and fall again with the vertical speed.
    const airTarget = this.grounded ? 0 : Math.max(0, 1 - Math.abs(this.velY) / (JUMP_SPEED * 1.15));
    this.air += (airTarget - this.air) * Math.min(1, dt * 14);
    this.puppet.setAir(this.air < 0.01 ? 0 : this.air);
  }

  teleport(x: number, y: number, z: number): void {
    this.body.setTranslation({ x, y, z }, true);
    this.body.setNextKinematicTranslation({ x, y, z });
    this.velY = 0;
    this.position.set(x, y, z);
    this.mesh.position.copy(this.position); this.mesh.position.y += this.footLift;
  }

  /** On foot the figure hangs below the body centre; in a vehicle it sits at the seat offset inside the vehicle group. */
  private placeModel(): void {
    const g = this.puppet.group;
    if (this.vehicle) {
      this.vehicle.add(g);
      g.position.copy(this.seat);
    } else {
      this.mesh.add(g);
      g.position.set(0, -FEET_BELOW_CENTRE_M, 0);
    }
    g.rotation.set(0, 0, 0);
  }
}
