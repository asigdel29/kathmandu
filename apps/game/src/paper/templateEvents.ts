import type * as THREE from 'three';

let listener: ((root: THREE.Object3D) => void) | undefined;

/** Hear of every puppet template (a figure's printed cards) as it is built: the game queues its textures for upload before anything is drawn with them. */
export function onTemplateBuilt(l: (root: THREE.Object3D) => void): void { listener = l; }

/** A puppet template's root is built. */
export function templateBuilt(root: THREE.Object3D): void { listener?.(root); }
