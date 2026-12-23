import * as THREE from 'three';
import type { VehicleType } from '@ktm/schema';
import type { Puppet, Seat } from '../paper/puppet.ts';
import type { KinematicWalker } from '../physics/walker.ts';
import type { Input } from '../input/Input.ts';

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
/** Gravity on the figure, m/s2. */
const GRAVITY = 9.81;
/**
 * Coyote time, seconds of simulation: how long after the figure walks off an edge a jump still starts. A player presses at the
 * edge he sees, and the body has left the ground a few steps before; without this the press at a kerb edge does nothing.
 */
export const COYOTE_TIME_S = 0.1;
/**
 * The jump buffer, seconds of simulation: how long a jump press is kept for the ground. A press just before a landing starts
 * the jump in the landing step, so that a press is not lost to a few steps of air.
 */
export const JUMP_BUFFER_S = 0.12;
/**
 * The short hop (m/s): a jump whose key is up on the way up rises no faster than this, so a tap is a kerb hop (about a third
 * of the full height) and a hold is the full jump.
 */
export const JUMP_RELEASE_SPEED = 3;
/** Slack for sums of steps against a time limit: a limit of six steps holds on the sixth step. */
const TIME_SLACK_S = 1e-6;

/** The seat pose a vehicle type takes: astride on a two-wheeler, legs forward in everything else. */
export function seatKind(type: VehicleType): Seat { return type === 'motorbike' || type === 'scooter' || type === 'delivery' ? 'bike' : 'car'; }

export class Character {
  readonly position = new THREE.Vector3();
  /** Root at the body centre. The paper figure hangs below it, or sits in the vehicle group while driving. */
  readonly mesh = new THREE.Group();
  /** The hero as a paper model: cards on hinges, limbs swinging with the distance walked. A start in Explore draws its first frame before he is made (`attachPuppet`). */
  puppet: Puppet | undefined;
  private vehicle: THREE.Object3D | null = null;
  private readonly seat = new THREE.Vector3();
  private kind: Seat = 'car';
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
  /** The vertical speed on foot, m/s (up positive): the haptics read it (a field, not a getter: this is the first frame's code). */
  velY = 0;
  private grounded = false;
  /** Seconds of simulation since the feet were last on the ground without a jump (coyote time); infinite once a jump has used the ground. */
  private sinceGroundS = Infinity;
  /** Seconds of simulation since the last jump press that no jump has used (the jump buffer); infinite when there is none. */
  private sincePressS = Infinity;
  /** The last step read a jump press: the steps of one frame all read the same press, and it is one press. */
  private pressRead = false;
  /** On the way up from a jump: the only time a released key cuts the upward speed (a fall and a ride up a slope are not cut). */
  private rising = false;
  /** A jump began at the landing of the last step: its first step moves at the full jump speed, as a jump from standing does. */
  private launched = false;
  private readonly step = { x: 0, y: 0, z: 0 };

  /** `walker`: the hero on foot, on the ground and between the walls (physics/walker.ts). The body is a capsule's worth of circle; the visible hero is the paper puppet. */
  constructor(scene: THREE.Scene, private walker: KinematicWalker, spawn: THREE.Vector3, puppet?: Puppet) {
    walker.set(spawn.x, spawn.y, spawn.z);
    this.position.copy(spawn);
    this.mesh.position.copy(spawn);
    this.puppet = puppet;
    scene.add(this.mesh);
    this.placeModel();
  }

  /** The paper model is ready (its code and prints came after the first frame): put it where the hero stands, in the state he is in. */
  attachPuppet(puppet: Puppet): void {
    this.puppet = puppet;
    puppet.setSeat(this.vehicle ? this.kind : null);
    this.placeModel();
  }

  get isGrounded(): boolean { return this.grounded; }

  /** Inactive while driving or away: the hero is not in the world, so no one walks him and no vehicle is stopped by him. */
  setActive(active: boolean): void {
    this.active = active;
    this.speed = 0; this.velY = 0;
  }

  /** Seats the figure in a vehicle group at `seat`, or with null returns it to the character and resumes locomotion. */
  setDriving(vehicle: THREE.Object3D | null, seat: THREE.Vector3 = new THREE.Vector3(), kind: Seat = 'car'): void {
    this.vehicle = vehicle;
    this.seat.copy(seat);
    this.kind = kind;
    this.speed = 0;
    this.air = 0;
    this.forgetJump();
    this.puppet?.setAir(0);
    this.puppet?.setSeat(vehicle ? kind : null);
    this.placeModel();
  }

  /**
   * One fixed step on foot: walk, turn, jump and fall. The jump timers count the steps' own time, so a slow frame and a fast
   * frame give the same jump.
   */
  update(dt: number, input: Input, camera: THREE.Camera): void {
    if (this.vehicle) return;
    const dir = input.moveVector(camera);
    const target = dir.lengthSq() > 0 ? (input.run ? 5.5 : 2.2) : 0;
    this.speed += (target - this.speed) * Math.min(1, dt * 10);
    if (dir.lengthSq() > 0) this.heading = dampAngle(this.heading, Math.atan2(dir.x, dir.z), 12, dt);
    const pressed = input.jumpPressed;
    if (pressed && !this.pressRead) this.sincePressS = 0;
    this.pressRead = pressed;
    if (this.launched) this.launched = false;
    else if (this.jumpWanted && this.sinceGroundS <= COYOTE_TIME_S + TIME_SLACK_S) this.startJump();
    else this.velY -= GRAVITY * dt;
    if (this.rising) {
      if (this.velY <= 0) this.rising = false;
      else if (!input.jumpHeld && this.velY > JUMP_RELEASE_SPEED) this.velY = JUMP_RELEASE_SPEED;
    }
    const m = this.walker.move(Math.sin(this.heading) * this.speed * dt, this.velY * dt, Math.cos(this.heading) * this.speed * dt, this.step);
    this.grounded = this.walker.grounded;
    this.sinceGroundS += dt;
    this.sincePressS += dt;
    if (this.grounded) {
      if (this.velY < 0) this.velY = -0.5;
      this.sinceGroundS = 0;
      this.rising = false;
      // A press kept from the air: the jump starts in the step that lands, and the next step moves him up.
      if (this.jumpWanted) {
        this.startJump();
        this.launched = true;
        this.grounded = false;
      }
    }
    this.position.set(this.walker.x, this.walker.y, this.walker.z);
    // On a printed contour step the feet stand on the step top: the smooth surface stays the physics truth.
    this.footLift += (this.footLiftTarget - this.footLift) * Math.min(1, dt * 12);
    this.mesh.position.copy(this.position); this.mesh.position.y += this.footLift; this.mesh.rotation.y = this.heading;
    // The limbs follow the ground really covered (after collision): a hero pressed against a wall marches no steps, and
    // the millimetres the collision solver shuffles while he stands are not a walk.
    this.puppet?.step(this.speed > 0.05 ? Math.hypot(m.x, m.z) : 0, dt, this.speed);
    // In the air the arms rise to the top of the leap and fall again with the vertical speed.
    const airTarget = this.grounded ? 0 : Math.max(0, 1 - Math.abs(this.velY) / (JUMP_SPEED * 1.15));
    this.air += (airTarget - this.air) * Math.min(1, dt * 14);
    this.puppet?.setAir(this.air < 0.01 ? 0 : this.air);
  }

  /** A jump press is waiting for the ground: it arrived within the jump buffer and no jump has used it. */
  private get jumpWanted(): boolean { return this.sincePressS <= JUMP_BUFFER_S + TIME_SLACK_S; }

  /** Leaves the ground at the jump speed, and uses up the press and the ground: no second jump starts in the air. */
  private startJump(): void {
    this.velY = JUMP_SPEED;
    this.rising = true;
    this.sinceGroundS = Infinity;
    this.sincePressS = Infinity;
  }

  /** Drops the jump state: a seat or a new place keeps no jump in progress, no press and no ledge from before. */
  private forgetJump(): void {
    this.rising = false;
    this.launched = false;
    this.sinceGroundS = Infinity;
    this.sincePressS = Infinity;
  }

  /** Stands the figure at a point at rest, with no jump kept from where he was. */
  teleport(x: number, y: number, z: number): void {
    this.walker.set(x, y, z);
    this.velY = 0;
    this.forgetJump();
    this.position.set(this.walker.x, this.walker.y, this.walker.z); // where he stands: out of a building he was set down in
    this.mesh.position.copy(this.position); this.mesh.position.y += this.footLift;
  }

  /** On foot the figure hangs below the body centre; in a vehicle it sits at the seat offset inside the vehicle group. */
  private placeModel(): void {
    const g = this.puppet?.group;
    if (!g) return;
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
