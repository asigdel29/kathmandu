/**
 * A boat on the water as a play session: the BoatSim (rowing, current, banks) dressed in its paper rig, floating on
 * the drawn water and lying along its slope, rocking a little with the stroke. The hero sits on the thwart.
 */
import * as THREE from 'three';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import { BoatSim, type BoatKind } from './boat.ts';
import { createBoat, type BoatRig } from './paperBoat.ts';
import type { WaterField } from './waterField.ts';

export interface SailAxes { throttle: number; steer: number }

/** The camera a boat wants: it follows like a car, a little closer. */
export const SAIL_VIEW = { dist: 15, pitch: 46 } as const;

/** The most the boat lies over with the water, rad: the steepest river at a launch is 25 degrees, and a bank beside a lake is far steeper. */
const TILT_MAX = 0.45;

/** The angle of a `rise` over a `run`, held to `TILT_MAX`. */
const slope = (rise: number, run: number): number => Math.max(-TILT_MAX, Math.min(TILT_MAX, Math.atan2(rise, run)));

/** How fast the boat rises or falls with the water, m/s, and lies over with it, rad/s: a printed contour step across a river is ridden over, not jumped. */
const RISE_RATE = 4, TILT_RATE = 1.5;

/** `from` moved to `to` by no more than `most`. */
const toward = (from: number, to: number, most: number): number => from + Math.max(-most, Math.min(most, to - from));

export class SailSession {
  readonly sim: BoatSim;
  readonly rig: BoatRig;
  private time = 0;
  private lastSpeed = 0;
  private pitch = 0;
  /** The water under the hull as the boat follows it: its height, and its slope across and along the hull. */
  private lie = { y: 0, roll: 0, pitch: 0 };

  /** `floatAt` gives the height of the printed ground, which is where a river is drawn. */
  constructor(private scene: THREE.Scene, readonly kind: BoatKind, private water: WaterField, start: { x: number; z: number; yaw: number }, seed: number, paper: PaperTextures, private floatAt: (x: number, z: number) => number | undefined) {
    this.sim = new BoatSim(kind, water, start.x, start.z, start.yaw);
    this.rig = createBoat(kind, seed, paper);
    scene.add(this.rig.root);
    this.place(0);
  }

  /**
   * Height of the water the player sees, from the boat's middle `fore` m to the bow and `left` m to the side. A river is
   * printed on the ground, and its triangles lie below it. A landmark's lake is a level sheet above its cut bed, and its
   * triangles lie on the sheet. So the higher of the two is the drawn one.
   * Where neither is loaded, the boat keeps its height.
   */
  private surface(fore: number, left: number): number {
    const { x, z, yaw } = this.sim, s = Math.sin(yaw), c = Math.cos(yaw);
    const px = x + s * fore + c * left, pz = z + c * fore - s * left;
    const ground = this.floatAt(px, pz), water = this.water.levelAt(px, pz);
    return ground === undefined && water === undefined ? this.lie.y : Math.max(ground ?? -Infinity, water ?? -Infinity);
  }

  private place(dt: number): void {
    const s = this.sim, fore = s.length / 2, side = s.width / 2;
    const bow = this.surface(fore, 0), stern = this.surface(-fore, 0), left = this.surface(0, side), right = this.surface(0, -side);
    // on a hollow the middle is lifted to the line between the ends, so that no end goes under
    const y = Math.max(this.surface(0, 0), (bow + stern) / 2, (left + right) / 2) + 0.04;
    const lie = this.lie, rise = dt > 0 ? RISE_RATE * dt : Infinity, tilt = dt > 0 ? TILT_RATE * dt : Infinity;
    lie.y = toward(lie.y, y, rise);
    lie.roll = toward(lie.roll, slope(left - right, s.width), tilt);
    lie.pitch = toward(lie.pitch, slope(stern - bow, s.length), tilt);
    this.rig.root.position.set(s.x, lie.y, s.z);
    this.rig.root.rotation.y = s.yaw;
    // a calm rock on the water, a lean into turns and a dip as the boat surges with the stroke
    const accel = dt > 0 ? (s.speed - this.lastSpeed) / dt : 0;
    this.lastSpeed = s.speed;
    this.pitch += (-Math.max(-1, Math.min(1, accel)) * 0.03 - this.pitch) * Math.min(1, dt * 4);
    this.rig.rock(lie.roll + Math.sin(this.time * 1.6) * 0.012 - s.yawRate * 0.05, lie.pitch + this.pitch + Math.sin(this.time * 1.1) * 0.006);
    this.rig.pose(s.rower.phase);
  }

  update(dt: number, axes: SailAxes): void {
    this.time += dt;
    this.sim.step(dt, { row: axes.throttle > 0, back: axes.throttle < 0, turn: axes.steer });
    this.place(dt);
  }

  dispose(): void { this.scene.remove(this.rig.root); }
}
