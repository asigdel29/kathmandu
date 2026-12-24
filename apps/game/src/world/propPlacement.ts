import * as THREE from 'three';
import type { Prop } from '@ktm/schema';
import type { TilePage } from '../paper/index.ts';

export { assignVariants, hash2, KIND_META, RENDERED, TREE_SPECIES, TREE_VARIANTS_PER_SPECIES, TWIN_WIDTHS, type PropType } from '../paper/props/meta.ts';

const UP = new THREE.Vector3(0, 1, 0);
const qYaw = new THREE.Quaternion();
const pos = new THREE.Vector3(), scl = new THREE.Vector3();

/** Only free props sit on the page. Walls, roofs and utility spans have their own anchors. */
const ON_GROUND = new Set<string>([
  'shrine', 'prayer_flags', 'streetlight', 'tree', 'billboard', 'parked_bike', 'vendor_cart', 'rubbish_pile', 'puddle',
] satisfies Prop['type'][]);

/** The little pieces that stand with a prop (`dressing.ts`). They carry their parent's height, so they take the ground under their own feet. */
const COMPANIONS = new Set(['planter', 'tuft', 'crates', 'bin']);

/** The height of a prop's foot at tile-local (x, z): its height above the smooth ground, kept above the printed ground. */
export function propBaseY(page: Pick<TilePage, 'groundY' | 'groundOffset'> | undefined, type: string, x: number, y: number, z: number): number {
  if (!page) return y;
  if (COMPANIONS.has(type)) return page.groundY(x, z);
  return ON_GROUND.has(type) ? y + page.groundOffset(x, z) : y;
}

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
