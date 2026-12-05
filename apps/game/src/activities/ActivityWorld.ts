import * as THREE from 'three';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import { createPuppet, hasPuppetTemplate, preparePuppet, type Puppet } from '../paper/puppet.ts';
import { prints } from '../paper/prints/service.ts';
import { FIGURE_KINDS, FIGURE_VARIANTS, phaseOf } from '../people/PedFigures.ts';
import type { ActivityActor } from './types.ts';

/** A new person stands up from the page on their feet: the rise lasts this long, then they are upright. */
export const RISE_S = 0.8;
/** A person who is no longer wanted folds back down this fast, then leaves. */
export const FOLD_S = 0.35;
/** The wave: radians per second of the sway phase. */
const WAVE_RATE = 5;
/** Walking pace of anyone crossing to a door, m/s (only drives the stride). */
const WALK_PACE = 1.4;

/** The standing angle of a card figure t seconds into its rise: from lying on its back to upright, with one overshoot and a quiver. */
export function riseAngle(t: number): number {
  if (t >= RISE_S) return 0;
  const k = 1 - Math.exp(-8 * t) * Math.cos(11 * t);
  return -(Math.PI / 2) * (1 - k);
}

interface Figure { puppet: Puppet; seenAt: number; age: number; folding: number; lastX: number; lastZ: number; started: boolean }

/**
 * The paper people an activity asks for: people waving at the kerb, a queue at a bus stop, someone stepping to the
 * door. Each is a puppet of printed cards that stands up from the page on its hinge when it appears and folds down when
 * it leaves; the activity owns where they are, this only draws them. Without paper (a headless run) nothing is drawn.
 */
export class ActivityWorld {
  private figures = new Map<string, Figure>();
  private pool: Puppet[][] = Array.from({ length: FIGURE_VARIANTS }, () => []);
  private time = 0;
  private root = new THREE.Group();

  constructor(scene: THREE.Object3D, private paper: PaperTextures | undefined, private groundY: (x: number, z: number) => number | undefined = () => 0) {
    this.root.name = 'activity-people';
    scene.add(this.root);
  }

  get count(): number { return this.figures.size; }
  has(id: string): boolean { return this.figures.has(id); }
  puppetOf(id: string): Puppet | undefined { return this.figures.get(id)?.puppet; }

  update(dt: number, actors: readonly ActivityActor[]): void {
    if (!this.paper) return;
    this.time += Math.max(0, dt);
    const seen = new Set<string>();
    for (const a of actors) {
      seen.add(a.id);
      let f = this.figures.get(a.id);
      if (!f) f = this.add(a);
      if (!f) continue; // its kind is still being printed in the worker
      f.folding = 0;
      this.pose(f, a, dt);
    }
    for (const [id, f] of this.figures) {
      if (seen.has(id)) continue;
      f.folding += Math.max(0, dt);
      if (f.folding >= FOLD_S) { this.release(id, f); continue; }
      // folding down: the reverse of the rise, from standing to lying on its back
      f.puppet.group.rotation.x = -(Math.PI / 2) * (f.folding / FOLD_S) ** 2;
      f.puppet.setWave(0);
    }
  }

  private add(a: ActivityActor): Figure | undefined {
    const v = ((a.variant % FIGURE_VARIANTS) + FIGURE_VARIANTS) % FIGURE_VARIANTS;
    if (prints.available && !this.pool[v]!.length && !hasPuppetTemplate(FIGURE_KINDS[v]!, this.paper!)) { void preparePuppet(FIGURE_KINDS[v]!, this.paper!); return undefined; }
    const puppet = this.pool[v]!.pop() ?? createPuppet(FIGURE_KINDS[v]!, this.paper!, { seed: Math.floor(phaseOf(v, 3) * 1000) + this.figures.size });
    puppet.phase = phaseOf(Math.abs(Math.floor(a.x)) + Math.floor(a.z), 0) * Math.PI * 2;
    puppet.group.visible = true;
    this.root.add(puppet.group);
    const f: Figure = { puppet, seenAt: this.time, age: 0, folding: 0, lastX: a.x, lastZ: a.z, started: false };
    this.figures.set(a.id, f);
    return f;
  }

  private release(id: string, f: Figure): void {
    this.figures.delete(id);
    f.puppet.group.visible = false;
    f.puppet.group.rotation.x = 0;
    f.puppet.setWave(0);
    const v = FIGURE_KINDS.indexOf(f.puppet.kind);
    this.pool[Math.max(0, v)]!.push(f.puppet);
  }

  private pose(f: Figure, a: ActivityActor, dt: number): void {
    const g = f.puppet.group;
    f.age += Math.max(0, dt);
    let x = a.x, z = a.z, yaw = a.yaw;
    if (a.pose === 'walk' && a.toX !== undefined && a.toZ !== undefined) {
      const t = Math.min(1, Math.max(0, a.t ?? 0));
      x = a.x + (a.toX - a.x) * t; z = a.z + (a.toZ - a.z) * t;
      if (Math.hypot(a.toX - a.x, a.toZ - a.z) > 0.01) yaw = Math.atan2(a.toX - a.x, a.toZ - a.z);
    }
    g.visible = a.pose !== 'gone';
    const moved = f.started ? Math.hypot(x - f.lastX, z - f.lastZ) : 0;
    f.started = true; f.lastX = x; f.lastZ = z;
    f.puppet.step(moved < 3 ? moved : 0, Math.max(0, dt), a.pose === 'walk' ? WALK_PACE : 0);
    f.puppet.setWave(a.pose === 'wave' ? 1 : 0, this.time * WAVE_RATE + f.puppet.phase);
    g.position.set(x, this.groundY(x, z) ?? 0, z);
    g.rotation.y = yaw;
    g.rotation.x = riseAngle(f.age);
  }

  dispose(): void {
    this.root.removeFromParent();
    this.figures.clear();
    for (const list of this.pool) list.length = 0;
  }
}
