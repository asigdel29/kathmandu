/**
 * A boat on the water as a play session: the BoatSim (rowing, current, banks) dressed in its paper rig, floating on
 * the printed river, rocking a little with the stroke. The hero sits on the thwart.
 */
import * as THREE from 'three';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import { BoatSim, type BoatKind } from './boat.ts';
import { createBoat, type BoatRig } from './paperBoat.ts';
import type { WaterField } from './waterField.ts';

export interface SailAxes { throttle: number; steer: number }

/** The camera a boat wants: it follows like a car, a little closer. */
export const SAIL_VIEW = { dist: 15, pitch: 46 } as const;

export class SailSession {
  readonly sim: BoatSim;
  readonly rig: BoatRig;
  private time = 0;
  private lastSpeed = 0;
  private pitch = 0;

  /** `floatAt` gives the height of the printed river under the boat (the page's ground; the boat floats on it). */
  constructor(private scene: THREE.Scene, readonly kind: BoatKind, water: WaterField, start: { x: number; z: number; yaw: number }, seed: number, paper: PaperTextures, private floatAt: (x: number, z: number) => number | undefined) {
    this.sim = new BoatSim(kind, water, start.x, start.z, start.yaw);
    this.rig = createBoat(kind, seed, paper);
    scene.add(this.rig.root);
    this.place(0);
  }

  private level(): number { return (this.floatAt(this.sim.x, this.sim.z) ?? this.sim.level) + 0.04; }

  private place(dt: number): void {
    const s = this.sim;
    this.rig.root.position.set(s.x, this.level(), s.z);
    this.rig.root.rotation.y = s.yaw;
    // a calm rock on the water, a lean into turns and a dip as the boat surges with the stroke
    const accel = dt > 0 ? (s.speed - this.lastSpeed) / dt : 0;
    this.lastSpeed = s.speed;
    this.pitch += (-Math.max(-1, Math.min(1, accel)) * 0.03 - this.pitch) * Math.min(1, dt * 4);
    this.rig.rock(Math.sin(this.time * 1.6) * 0.012 - s.yawRate * 0.05, this.pitch + Math.sin(this.time * 1.1) * 0.006);
    this.rig.pose(s.rower.phase);
  }

  update(dt: number, axes: SailAxes): void {
    this.time += dt;
    this.sim.step(dt, { row: axes.throttle > 0, back: axes.throttle < 0, turn: axes.steer });
    this.place(dt);
  }

  dispose(): void { this.scene.remove(this.rig.root); }
}
