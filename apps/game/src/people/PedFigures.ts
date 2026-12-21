import * as THREE from 'three';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import { createPuppet, hasPuppetTemplate, preparePuppet, type Puppet, type PuppetKind } from '../paper/puppet.ts';
import { prints } from '../paper/prints/service.ts';
import type { PuppetBatch } from './PuppetBatch.ts';

/** The four paper people of the valley, by variant: a man in a kurta, a youth in jeans and a jacket, a schoolgirl, a woman in a sari. */
export const FIGURE_KINDS: readonly PuppetKind[] = ['kurta', 'jeans', 'school', 'sari'];
export const FIGURE_VARIANTS = FIGURE_KINDS.length;
/** Figures in the pool when the caller does not say otherwise. */
export const FIGURE_POOL_DEFAULT = 40;
/** Seconds between two looks at who is near enough to be given a figure. */
export const PICK_EVERY_S = 0.2;
/** A person keeps their figure until they are this much farther than the boundary distance, m. */
export const FIGURE_HYSTERESIS_M = 5;
/** Below this speed (m/s) a walking person is shown standing. */
export const WALK_THRESHOLD_MPS = 0.15;

export interface XZ { x: number; z: number }

/** Where a person is and how they move; y is the ground height under their feet. */
export interface FigurePose {
  x: number; y: number; z: number;
  /** Heading, rotation about +Y (forward = (sin yaw, cos yaw)). */
  yaw: number;
  vx: number; vz: number;
  /** Walking speed the person is planned for, m/s. */
  speed: number;
  stopped: boolean;
}

export interface FigurePerson extends FigurePose { id: number }

/** Look of a person: id % 4, so the same person always has the same look. */
export function variantOf(id: number): number {
  return ((id % FIGURE_VARIANTS) + FIGURE_VARIANTS) % FIGURE_VARIANTS;
}

/**
 * Deterministic offset in [0, 1) for an id, from an integer hash. `channel` separates independent offsets for the same
 * person. The gait phase of a person starts at this offset of a stride cycle, so a crowd never marches in step.
 */
export function phaseOf(id: number, channel = 0): number {
  let h = (Math.imul(id | 0, 0x9e3779b1) ^ Math.imul(channel + 1, 0x85ebca6b)) >>> 0;
  h = ((h ^ (h >>> 16)) >>> 0);
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h = ((h ^ (h >>> 15)) >>> 0);
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h = ((h ^ (h >>> 16)) >>> 0);
  return h / 2 ** 32;
}

/**
 * The ids that get a figure: the n nearest to the player, where someone who already has one ranks as if they were
 * FIGURE_HYSTERESIS_M closer. Ties are broken by id so the result is stable.
 */
export function pickFigures(people: readonly { id: number; x: number; z: number }[], player: XZ, n: number, current: ReadonlySet<number>): Set<number> {
  const picked = new Set<number>();
  if (n <= 0) return picked;
  const ranked = people.map((p) => ({
    id: p.id,
    key: Math.hypot(p.x - player.x, p.z - player.z) - (current.has(p.id) ? FIGURE_HYSTERESIS_M : 0),
  }));
  ranked.sort((a, b) => a.key - b.key || a.id - b.id);
  for (const r of ranked.slice(0, n)) picked.add(r.id);
  return picked;
}

function isMoving(pose: FigurePose): boolean {
  return !pose.stopped && Math.hypot(pose.vx, pose.vz) >= WALK_THRESHOLD_MPS;
}

/**
 * One paper person: a puppet of printed cards on hinges. Its limbs swing with the distance the person really moved
 * since the last update (never with time), starting at a random point of the stride, so a standing person stands still
 * and a crowd never marches in step.
 */
export class PedFigure {
  readonly root: THREE.Object3D;
  readonly puppet: Puppet;
  private lastX = 0; private lastZ = 0;
  /** The heading of the last update, set on the figure when it is posed. */
  private yaw = 0;

  constructor(paper: PaperTextures, readonly variant: number, seed = 0) {
    this.puppet = createPuppet(FIGURE_KINDS[variantOf(variant)]!, paper, { seed });
    this.root = this.puppet.group;
  }

  /** The gait phase a person starts at: a random point of the stride cycle from the id. */
  get phase(): number { return this.puppet.phase; }

  /** Give the figure to a person: the gait starts at an offset derived from the id. */
  assign(id: number, pose: FigurePose): void {
    this.puppet.phase = phaseOf(id, 0) * 2 * Math.PI;
    this.lastX = pose.x; this.lastZ = pose.z;
    this.puppet.step(0, 0, isMoving(pose) ? pose.speed : 0);
    this.root.position.set(pose.x, pose.y, pose.z);
    this.yaw = pose.yaw;
    this.root.rotation.y = pose.yaw;
    this.root.visible = true;
  }

  /**
   * Move the stride on by the ground the person covered since the last update, and place the figure at the pose. With `posed` false the
   * limbs and the heading are left as they are (the figure may be out of view): whoever draws it calls `pose` first.
   */
  update(dt: number, pose: FigurePose, posed = true): void {
    const moved = Math.hypot(pose.x - this.lastX, pose.z - this.lastZ);
    this.lastX = pose.x; this.lastZ = pose.z;
    const speed = isMoving(pose) && Number.isFinite(pose.speed) ? pose.speed : 0;
    this.puppet.advance(moved < 2 ? moved : 0, Math.max(0, dt), speed); // a jump of metres is a teleport, not a walk
    this.root.position.set(pose.x, pose.y, pose.z);
    this.yaw = pose.yaw;
    if (posed) this.pose();
  }

  /** Swing the limbs to the stride as it stands and turn the figure to its heading. */
  pose(): void {
    this.puppet.pose();
    if (this.root.rotation.y !== this.yaw) this.root.rotation.y = this.yaw;
  }

  /** `pose`, bound: what a batch calls for a figure it is about to draw. */
  readonly posing = (): void => this.pose();

  hide(): void { this.root.visible = false; }

  dispose(): void { this.root.removeFromParent(); }
}

/**
 * Pool of paper people for the nearest of the crowd. Without paper (a test, a headless run) nobody gets a figure and
 * every person stays a capsule. A figure is held by its person while they stay near (see pickFigures) and returns to
 * the pool when they leave.
 */
export class FigurePool {
  private free: PedFigure[][] = Array.from({ length: FIGURE_VARIANTS }, () => []);
  private assigned = new Map<number, PedFigure>();
  private disposed = false;
  private sincePick = Infinity;
  private pickedFor = -1;

  /** `batch`: the figures are drawn by instancing (one instanced mesh per card of a kind) instead of as meshes in the scene. */
  constructor(private scene: THREE.Object3D, readonly size: number, private paper?: PaperTextures, private batch?: PuppetBatch) {}

  /** Whether a person currently has a figure (and so must not be drawn as a capsule). */
  has(id: number): boolean { return this.assigned.has(id); }

  get count(): number { return this.assigned.size; }

  /** Assign and release figures for the current people, then move every figure on. Figures drawn by a batch are posed by it, and only those in view. */
  update(dt: number, people: readonly FigurePerson[], player: XZ): void {
    if (!this.paper || this.disposed) return;
    // who has a figure is looked at a few times a second, not every frame (it ranks the whole crowd by distance); the figures keep their people between
    this.sincePick += dt;
    if (this.sincePick >= PICK_EVERY_S || people.length !== this.pickedFor) {
      this.sincePick = 0; this.pickedFor = people.length;
      const want = pickFigures(people, player, this.size, new Set(this.assigned.keys()));
      for (const id of [...this.assigned.keys()]) if (!want.has(id)) this.release(id);
      for (const a of people) if (want.has(a.id) && !this.assigned.has(a.id)) this.acquire(a);
    }
    const posed = !this.batch;
    for (const a of people) this.assigned.get(a.id)?.update(dt, a, posed);
  }

  dispose(): void {
    this.disposed = true;
    for (const [id, fig] of this.assigned) this.batch?.remove(FIGURE_KINDS[variantOf(id)]!, fig.root);
    for (const fig of [...this.assigned.values(), ...this.free.flat()]) fig.dispose();
    this.assigned.clear();
    for (const list of this.free) list.length = 0;
  }

  private acquire(a: FigurePerson): void {
    const v = variantOf(a.id);
    // a kind whose cards are not printed yet is printed in the worker first; the person gets a figure when they are
    if (prints.available && !this.free[v]!.length && !hasPuppetTemplate(FIGURE_KINDS[v]!, this.paper!)) { void preparePuppet(FIGURE_KINDS[v]!, this.paper!); return; }
    const fig = this.free[v]!.pop() ?? new PedFigure(this.paper!, v, a.id);
    if (this.batch) this.batch.add(FIGURE_KINDS[v]!, fig.root, fig.posing); else if (!fig.root.parent) this.scene.add(fig.root);
    fig.assign(a.id, a);
    this.assigned.set(a.id, fig);
  }

  private release(id: number): void {
    const fig = this.assigned.get(id);
    if (!fig) return;
    this.assigned.delete(id);
    this.batch?.remove(FIGURE_KINDS[fig.variant]!, fig.root);
    fig.hide();
    this.free[fig.variant]!.push(fig);
  }
}
