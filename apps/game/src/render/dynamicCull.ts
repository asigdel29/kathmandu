import * as THREE from 'three';
import { MAX_SHADOW_REACH_M } from './groupCull.ts';

interface Entry { radius: number; height: number; hidden: boolean; /** Set away by its owner (too small on screen to draw): hidden while in view too. */ away?: boolean; /** Sets the root's hinges as they stand now: its owner leaves them alone while the root is hidden. */ pose?: () => void }

/** What a hidden root still does when the scene's matrices are walked: its own matrix, and nothing below it. */
function ownMatrixOnly(this: THREE.Object3D): void {
  if (this.matrixAutoUpdate) this.updateMatrix();
  if (this.parent === null) this.matrixWorld.copy(this.matrix); else this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
  this.matrixWorldNeedsUpdate = false;
}

/**
 * Culls things that move (a vehicle, a bird, a figure) as whole groups, by the sphere round the point they stand on: a root out of
 * view, with the shadow it throws, is hidden, and the renderer and the walk of the scene's matrices step over everything below it
 * (a vehicle is a hundred hinged cards). When it comes into view its matrices are worked out once, in full, before it is drawn.
 *
 * A root is dropped from the list when it leaves the scene. Its children's matrices are stale while it is hidden: nothing may read them then.
 */
export class DynamicCull {
  private readonly items = new Map<THREE.Object3D, Entry>();
  private readonly ball = new THREE.Sphere();
  /** Roots hidden at the last update. */
  hidden = 0;

  /**
   * `radius`: how far the thing reaches from its root's origin (m); `height`: how tall it stands (m), for its shadow. `pose`: sets the hinges
   * below the root from its owner's state. An owner that gives one need not set them while `isHidden(root)`: the cull calls it when the root
   * comes into view, before its matrices are worked out.
   */
  add(root: THREE.Object3D, radius: number, height = 3, pose?: () => void): void {
    if (!this.items.has(root)) this.items.set(root, { radius, height, hidden: false, pose });
  }
  /** Whether the root was out of view at the last update: nothing below it is drawn or read this frame. */
  isHidden(root: THREE.Object3D): boolean { return this.items.get(root)?.hidden === true; }
  /**
   * Hide a root at the next update even while it is in view (its owner finds it too small on screen to draw), or let it be
   * shown again once in view. A hidden root is not posed; it is when it is shown. A root the cull does not know is left alone.
   */
  setAway(root: THREE.Object3D, away: boolean): void {
    const e = this.items.get(root);
    if (e) e.away = away;
  }
  has(root: THREE.Object3D): boolean { return this.items.has(root); }
  get count(): number { return this.items.size; }

  remove(root: THREE.Object3D): void {
    const e = this.items.get(root);
    if (e?.hidden) this.show(root, e);
    this.items.delete(root);
  }

  private show(root: THREE.Object3D, e: Entry): void {
    delete (root as { updateMatrixWorld?: unknown }).updateMatrixWorld;
    root.visible = true; e.hidden = false;
    e.pose?.();
    root.updateMatrixWorld(true);
  }

  /** `toLight`: from the scene toward the key light. */
  update(frustum: THREE.Frustum, toLight: THREE.Vector3): void {
    const horizontal = Math.hypot(toLight.x, toLight.z);
    const tanElev = Math.max(0.15, toLight.y / (horizontal || 1e-6));
    let hidden = 0;
    for (const [root, e] of this.items) {
      if (root.parent === null) { this.items.delete(root); continue; }
      const m = root.matrixWorld.elements;
      this.ball.center.set(m[12]!, m[13]! + e.height / 2, m[14]!);
      this.ball.radius = e.radius + 1 + Math.min(MAX_SHADOW_REACH_M, e.height / tanElev);
      const inView = e.away !== true && frustum.intersectsSphere(this.ball);
      if (inView && e.hidden) this.show(root, e);
      else if (!inView && !e.hidden) { root.visible = false; e.hidden = true; root.updateMatrixWorld = ownMatrixOnly; }
      if (e.hidden) hidden++;
    }
    this.hidden = hidden;
  }
}
