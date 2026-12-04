/**
 * The valley's pigeons: paper birds that sit on temple tiers and rooftops, burst away when the player comes close and
 * wheel back to settle (docs/paper-spec.md, LIFE). One flock follows the player: it is rebuilt from the perches within
 * reach whenever he has moved a good way off, and every bird is a clone of one printed pigeon.
 */
import * as THREE from 'three';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import { Flock, wingAngle, type PerchField } from './flight.ts';
import { createPigeon, type PigeonRig } from './paperFlyers.ts';

const REACH_M = 130;
const REBUILD_M = 55;
const MAX_BIRDS = 16;

export class Pigeons {
  private flock = new Flock([], 1);
  private rigs: PigeonRig[] = [];
  private builtAt: { x: number; z: number } | null = null;
  private sinceBuild = 0;
  private seed = 1;
  /** Birds that burst away in the last update. */
  scatteredNow = 0;

  /** Called with each bird's group as it is made (the game culls them by view). */
  onRig?: (group: THREE.Object3D) => void;

  constructor(private scene: THREE.Scene, private paper: PaperTextures, private perches: PerchField) {}

  get count(): number { return this.rigs.length; }
  get birds(): Flock['birds'] { return this.flock.birds; }

  private rebuild(x: number, z: number): void {
    for (const r of this.rigs) this.scene.remove(r.group);
    this.rigs = [];
    // the perches within reach, spread out: no two birds closer than 3 m
    const near = this.perches.near(x, z, REACH_M);
    const picked: typeof near = [];
    for (const p of near) { if (picked.length >= MAX_BIRDS) break; if (picked.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > 3 || Math.abs(q.y - p.y) > 2)) picked.push(p); }
    // every other perch only: a bird on each would be a plague, not a few
    const sparse = picked.filter((_, i) => i % 2 === 0);
    this.flock = new Flock(sparse, (this.seed += 1), MAX_BIRDS);
    for (let i = 0; i < this.flock.birds.length; i++) { const r = createPigeon(this.paper); this.scene.add(r.group); this.onRig?.(r.group); this.rigs.push(r); }
    this.builtAt = { x, z };
    this.sinceBuild = 0;
  }

  /** Advance the flock; `player` is the position the birds take fright at (his feet, or the flyer). */
  update(dt: number, player: { x: number; y: number; z: number }, time: number): void {
    this.sinceBuild += dt;
    const moved = this.builtAt ? Math.hypot(player.x - this.builtAt.x, player.z - this.builtAt.z) : Infinity;
    if (!this.builtAt || (moved > REBUILD_M && this.sinceBuild > 1) || (this.flock.birds.length === 0 && this.sinceBuild > 2 && this.perches.count > 0)) this.rebuild(player.x, player.z);
    this.flock.update(dt, player);
    this.scatteredNow = this.flock.scatteredNow;
    this.flock.birds.forEach((b, i) => {
      const r = this.rigs[i]; if (!r) return;
      r.group.position.set(b.x, b.y, b.z);
      r.group.rotation.y = b.state === 'perched' ? b.yaw : b.yaw;
      const flying = b.state !== 'perched';
      r.setWing(wingAngle(((time * 3.4 + b.seed * 7) % 1 + 1) % 1, flying, !flying));
      r.setAttitude(flying ? (b.seed < 0.5 ? -0.25 : 0.25) : 0, flying ? 0.1 : 0);
    });
  }

  dispose(): void { for (const r of this.rigs) this.scene.remove(r.group); this.rigs = []; }
}
