import * as THREE from 'three';

/**
 * Freeze a subtree that never moves once it is placed (a tile, a landmark): its matrices are worked out once, no node of it
 * composes or multiplies a matrix again, and the renderer's walk over the scene's matrices steps over the whole subtree.
 *
 * The subtree must be complete when it is frozen, and its parent must stay where it is: a node added to it later, or a
 * parent that moves, is not followed. Call `thaw` before moving anything in it or adding to it.
 */
export function freezeStatic(root: THREE.Object3D): void {
  if (FROZEN.has(root)) return;
  root.updateMatrixWorld(true);
  root.traverse((o) => { o.matrixAutoUpdate = false; o.matrixWorldNeedsUpdate = false; });
  FROZEN.add(root);
  // the walk of the scene's matrices steps over the whole subtree (a forced walk too: the scene root's own update forces its children)
  root.updateMatrixWorld = function (): void { /* frozen */ };
}

/** Whether a root was frozen. */
export function isFrozen(root: THREE.Object3D): boolean { return FROZEN.has(root); }

/** Undo `freezeStatic`: every node updates its matrices each frame again. */
export function thaw(root: THREE.Object3D): void {
  if (!FROZEN.delete(root)) return;
  delete (root as { updateMatrixWorld?: unknown }).updateMatrixWorld;
  root.traverse((o) => { o.matrixAutoUpdate = true; });
  root.updateMatrixWorld(true);
}

const FROZEN = new WeakSet<THREE.Object3D>();
