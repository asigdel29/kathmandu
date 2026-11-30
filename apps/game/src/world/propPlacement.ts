import * as THREE from 'three';
import type { Prop } from '@ktm/schema';

export { assignVariants, hash2, KIND_META, RENDERED, TREE_SPECIES, TREE_VARIANTS_PER_SPECIES, TWIN_WIDTHS, type PropType } from '../paper/props/meta.ts';

const UP = new THREE.Vector3(0, 1, 0);
const qYaw = new THREE.Quaternion();
const pos = new THREE.Vector3(), scl = new THREE.Vector3();

/**
 * Instance matrix of a prop in a tile whose origin is `origin`. Pieces face +Z; `rotY` is the heading (local +Z ends up
 * along (sin rotY, cos rotY) in world X/Z). Every piece scales uniformly.
 */
export function placeMatrix(prop: Pick<Prop, 'x' | 'y' | 'z' | 'rotY' | 'scale'>, origin: { x: number; z: number }, out: THREE.Matrix4): THREE.Matrix4 {
  pos.set(origin.x + prop.x, prop.y, origin.z + prop.z);
  qYaw.setFromAxisAngle(UP, prop.rotY);
  scl.setScalar(prop.scale);
  return out.compose(pos, qYaw, scl);
}
