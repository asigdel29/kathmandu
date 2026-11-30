/**
 * Flight as a play session: the pigeon (the hero's shape in Fly mode) and the paraglider, each a sim from flight.ts
 * dressed in its paper rig, plus the puffs of paper cloud that mark the thermals. A session is built when a mode starts
 * and disposed when it ends; the game loop calls `update` once per fixed step and reads the pose for the camera.
 */
import * as THREE from 'three';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import { GliderSim, PigeonSim, PerchField, wingAngle, type Perch, type Sky } from './flight.ts';
import { createCloudBank, createParaglider, createPigeon, type CloudRig, type GliderRig, type PigeonRig } from './paperFlyers.ts';
import { seededThermals, type Thermal } from './thermals.ts';

export interface FlightAxes { throttle: number; steer: number; handbrake: boolean }

/** The puff floats this far under the cloud base: the lens looks down, so the glider climbs up past the top of its cloud and sees it below. */
export const CLOUD_BELOW_BASE_M = 30;

export type FlightKind = 'pigeon' | 'glider';

export interface FlightPose {
  x: number; y: number; z: number; yaw: number;
  /** Airspeed m/s, height above the ground m, climb rate m/s. */
  speed: number; agl: number; vy: number;
  /** Set when the glider has landed, or the pigeon sits on a perch. */
  landed: boolean; perched: boolean;
}

/** The camera a flyer wants: how far behind, how steeply down. The pitch opens down to 35 degrees at most (the wheel tilts it), so no horizon shows; the starting pitch is a little steeper. */
export const FLIGHT_VIEW = { pigeon: { dist: 14, pitch: 40 }, glider: { dist: 24, pitch: 42 } } as const;

export class PigeonSession {
  readonly kind = 'pigeon' as const;
  readonly sim: PigeonSim;
  readonly rig: PigeonRig;
  private bank = 0;
  private time = 0;

  constructor(private scene: THREE.Scene, paper: PaperTextures, start: { x: number; y: number; z: number; yaw: number }, perch: Perch | null = null) {
    this.sim = new PigeonSim(start.x, start.z, start.y, start.yaw, perch);
    this.rig = createPigeon(paper);
    scene.add(this.rig.group);
    this.place();
  }

  private place(): void {
    const s = this.sim;
    this.rig.group.position.set(s.x, s.y, s.z);
    this.rig.group.rotation.y = s.yaw;
    this.rig.setWing(wingAngle(s.flapPhase, s.flapping, s.perch !== null));
    this.rig.setAttitude(this.bank, s.perch ? 0 : Math.max(-0.5, Math.min(0.5, s.vy * 0.07)));
  }

  update(dt: number, axes: FlightAxes, sky: Sky, perches: PerchField): void {
    this.time += dt;
    this.sim.step(dt, { flap: axes.throttle > 0, climb: axes.handbrake, brake: axes.throttle < 0, turn: axes.steer }, sky, perches);
    this.bank += (-axes.steer * 0.5 - this.bank) * Math.min(1, dt * 6);
    this.place();
  }

  get pose(): FlightPose {
    const s = this.sim;
    return { x: s.x, y: s.y, z: s.z, yaw: s.yaw, speed: s.speed, agl: 0, vy: s.vy, landed: false, perched: s.perch !== null };
  }

  dispose(): void { this.scene.remove(this.rig.group); }
}

export class GliderSession {
  readonly kind = 'glider' as const;
  readonly sim: GliderSim;
  readonly rig: GliderRig;
  readonly thermals: Thermal[];
  private clouds = new Map<string, CloudRig>();
  private cloudHost = new THREE.Group();
  private sinceClouds = 1;
  private groundAt: (x: number, z: number) => number;

  constructor(private scene: THREE.Scene, private paper: PaperTextures, start: { x: number; y: number; z: number; yaw: number }, seed: number, groundAt: (x: number, z: number) => number) {
    this.sim = new GliderSim(start.x, start.z, start.y, start.yaw);
    this.rig = createParaglider(paper);
    this.groundAt = groundAt;
    this.thermals = seededThermals(seed, { x: start.x, z: start.z }, 4000);
    this.cloudHost.name = 'cloud-puffs';
    scene.add(this.rig.group, this.cloudHost);
    this.place(0);
    this.syncClouds(true);
  }

  /** The puffs of cloud that mark the thermals within sight, their undersides a little under the cloud base. */
  private syncClouds(force = false): void {
    const s = this.sim;
    const keep = new Set<string>();
    for (const t of this.thermals) {
      if (Math.hypot(t.x - s.x, t.z - s.z) > 700) continue;
      const k = `${Math.round(t.x)},${Math.round(t.z)}`;
      keep.add(k);
      if (!this.clouds.has(k)) {
        const c = createCloudBank(this.paper, Math.round(t.x * 7 + t.z), t.radius * 0.26);
        c.group.position.set(t.x, this.groundAt(t.x, t.z) + t.base - CLOUD_BELOW_BASE_M, t.z);
        this.cloudHost.add(c.group);
        this.clouds.set(k, c);
      }
    }
    for (const [k, c] of this.clouds) if (!keep.has(k) && (force || true)) { this.cloudHost.remove(c.group); this.clouds.delete(k); }
  }

  private place(dt: number): void {
    const s = this.sim;
    this.rig.group.position.set(s.x, s.y, s.z);
    this.rig.group.rotation.y = s.yaw;
    this.rig.setBank(-s.bank * 0.8);
    void dt;
  }

  update(dt: number, axes: FlightAxes, sky: Sky): void {
    this.sim.step(dt, { turn: axes.steer, fast: axes.throttle > 0, brake: axes.throttle < 0 }, { ...sky, thermals: this.thermals });
    this.place(dt);
    this.sinceClouds += dt;
    if (this.sinceClouds > 1) { this.sinceClouds = 0; this.syncClouds(); }
  }

  get pose(): FlightPose {
    const s = this.sim;
    return { x: s.x, y: s.y, z: s.z, yaw: s.yaw, speed: s.speed, agl: s.y - this.groundAt(s.x, s.z), vy: s.vy, landed: s.landed, perched: false };
  }

  get cloudCount(): number { return this.clouds.size; }

  dispose(): void { this.scene.remove(this.rig.group, this.cloudHost); this.clouds.clear(); }
}
