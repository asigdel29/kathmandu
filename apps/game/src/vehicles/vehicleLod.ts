/**
 * The level of detail of a traffic vehicle, by its size on screen. A vehicle large on screen is drawn in full: its body
 * sheet, a card for each wheel turning on its hinge, the body rolling into turns. Smaller than that its wheels' spokes and
 * a roll of a few degrees are below a pixel or two, and it is drawn as it stands still: the body and the wheels in one mesh
 * (one draw, the same triangles and the same sheet), its hinges left alone. Smaller than a few pixels it is not drawn and
 * not posed at all. Past the shadow distance a vehicle throws no shadow (the shadow pass would draw it again).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { setRoll, type VehicleRig } from './paperVehicle.ts';

/**
 * The shadow distance of the look (`SHADOW_DISTANCE_M` in paper/look.ts; a test holds them equal), m. It is not imported:
 * an import of look.ts from the vehicles' chunk splits the look out of the start's chunks into one more file.
 */
export const VEHICLE_SHADOW_M = 150;

/** How a vehicle is drawn: in full, as one mesh standing still, or not at all. */
export type LodLevel = 'full' | 'far' | 'off';

/**
 * Screen sizes of a vehicle's length (CSS pixels) where the level changes. A vehicle in full goes far below FAR_PX and
 * comes back above FULL_PX; a drawn vehicle goes off below HIDE_PX and is drawn again above SHOW_PX. The bands overlap,
 * so a vehicle on a line does not flicker between two levels. At FAR_PX a taxi's wheel is about 12 pixels across.
 */
export const FULL_PX = 96;
export const FAR_PX = 80;
export const SHOW_PX = 3;
export const HIDE_PX = 2;
/** A vehicle throws its shadow up to the shadow distance and stops this much further out (the same overlap). */
const SHADOW_SLACK = 1.1;

/** The level after `level` for a vehicle `px` pixels long on screen. */
export function nextLevel(level: LodLevel, px: number): LodLevel {
  if (px < HIDE_PX || (level === 'off' && px <= SHOW_PX)) return 'off';
  if (px > FULL_PX || (level === 'full' && px >= FAR_PX)) return 'full';
  return 'far';
}

/** Whether a vehicle `distance` metres from the lens throws a shadow, given whether it threw one last frame. */
export function castsShadow(casting: boolean, distance: number): boolean {
  return distance < (casting ? VEHICLE_SHADOW_M * SHADOW_SLACK : VEHICLE_SHADOW_M);
}

/** The focal length of a lens in pixels: what a metre at a metre's distance spans on a screen `heightPx` tall. */
export function focalPx(fovDeg: number, heightPx: number): number {
  return heightPx / 2 / Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
}

/** How many pixels a length of `sizeM` spans `distM` from a lens of focal length `focal` (pixels). */
export function projectedPx(sizeM: number, distM: number, focal: number): number {
  return distM > 0 ? (sizeM * focal) / distM : Infinity;
}

/** What one vehicle switches between: the meshes it draws in full, the merged ones it draws far, and its casters. */
export interface VehicleLod {
  near: THREE.Mesh[];
  far: THREE.Mesh[];
  /** The meshes that throw a shadow when the vehicle does (the driver's too). */
  casters: THREE.Mesh[];
  /**
   * The branches of the rig only the vehicle in full draws (its body's cards, its wheels): while it is far the walk of the
   * scene's matrices steps over them, and walks only its root, its far mesh and the way to its seat and driver.
   */
  branches: THREE.Object3D[];
}

/** What a branch of a vehicle drawn far does when the scene's matrices are walked: nothing (nothing below it is drawn). */
function stepOver(): void { /* far */ }

const RENDERABLE = (o: THREE.Object3D): boolean => (o as THREE.Mesh).isMesh === true || (o as THREE.Line).isLine === true || (o as THREE.Points).isPoints === true || (o as THREE.Sprite).isSprite === true;

/**
 * The children of the root and of the nodes on the way down to the seat that hold only meshes of the vehicle in full: off
 * the way to the seat, not a far mesh, and with nothing else drawn below them.
 */
function branchesOf(rig: VehicleRig, near: readonly THREE.Mesh[], far: readonly THREE.Mesh[]): THREE.Object3D[] {
  const way = new Set<THREE.Object3D>();
  for (let o: THREE.Object3D | null = rig.seatFrame; o && o !== rig.root; o = o.parent) way.add(o);
  if (!isUnder(rig.seatFrame, rig.root)) return [];
  const nearSet = new Set<THREE.Object3D>(near);
  const out: THREE.Object3D[] = [];
  for (const node of [rig.root, ...way]) {
    if (node === rig.seatFrame) continue; // the driver sits below it, and is walked
    for (const c of node.children) {
      if (way.has(c) || far.includes(c as THREE.Mesh)) continue;
      let only = true;
      c.traverse((o) => { if (RENDERABLE(o) && !nearSet.has(o)) only = false; });
      if (only) out.push(c);
    }
  }
  return out;
}

interface FarPart { geometry: THREE.BufferGeometry; material: THREE.Material; castShadow: boolean; receiveShadow: boolean; customDepthMaterial?: THREE.Material }
/** The merged parts of a variant, by the geometry of its first card (which its clones share). */
const farParts = new WeakMap<THREE.BufferGeometry, FarPart[]>();

const isUnder = (o: THREE.Object3D, node: THREE.Object3D): boolean => o.parent !== null && (o.parent === node || isUnder(o.parent, node));

/** The merged meshes of a rig in its rest pose: one for each material, in the root's frame. */
function partsOf(rig: VehicleRig, cards: THREE.Mesh[]): FarPart[] | undefined {
  const known = farParts.get(cards[0]!.geometry);
  if (known) return known;
  const { root } = rig;
  root.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert(), rel = new THREE.Matrix4();
  const byMaterial = new Map<THREE.Material, THREE.Mesh[]>();
  for (const c of cards) { const m = c.material as THREE.Material; let l = byMaterial.get(m); if (!l) { l = []; byMaterial.set(m, l); } l.push(c); }
  const parts: FarPart[] = [];
  for (const [material, meshes] of byMaterial) {
    const geos = meshes.map((c) => c.geometry.clone().applyMatrix4(rel.multiplyMatrices(inverse, c.matrixWorld)));
    const geometry = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!geometry) return undefined;
    const depth = meshes[0]!.customDepthMaterial;
    parts.push({
      geometry, material, castShadow: meshes.some((c) => c.castShadow), receiveShadow: meshes.some((c) => c.receiveShadow),
      ...(depth && meshes.every((c) => c.customDepthMaterial === depth) ? { customDepthMaterial: depth } : {}),
    });
  }
  farParts.set(cards[0]!.geometry, parts);
  return parts;
}

/**
 * Give a new rig (in its rest pose, its driver seated) a far mesh: its body and wheels, as they stand, merged into one
 * mesh for each material (one: the vehicle is on one sheet), hidden until `setLevel` draws it far. The driver is left as
 * it is. Undefined when a card has more than one material (it could not be merged).
 */
export function attachLod(rig: VehicleRig): VehicleLod | undefined {
  const near: THREE.Mesh[] = [], casters: THREE.Mesh[] = [];
  rig.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (m.castShadow) casters.push(m);
    if (!isUnder(m, rig.seatFrame)) near.push(m);
  });
  if (near.length === 0 || near.some((m) => Array.isArray(m.material))) return undefined;
  const parts = partsOf(rig, near);
  if (!parts) return undefined;
  const far = parts.map((p) => {
    const mesh = new THREE.Mesh(p.geometry, p.material);
    mesh.name = 'far body';
    mesh.castShadow = p.castShadow; mesh.receiveShadow = p.receiveShadow;
    if (p.customDepthMaterial) mesh.customDepthMaterial = p.customDepthMaterial;
    mesh.visible = false;
    rig.root.add(mesh);
    if (p.castShadow) casters.push(mesh);
    return mesh;
  });
  return { near, far, casters, branches: branchesOf(rig, near, far) };
}

/**
 * Draw a rig in full or far ('off' is the owner's: it hides the root). Going far the body's roll is put back to level, so
 * the driver sits in the far body as in the one in full, and the walk of the scene's matrices steps over the branches only
 * the vehicle in full draws; coming back, they are walked again (their matrices are worked out afresh at the next walk) and
 * the owner poses the hinges again.
 */
export function setLevel(rig: VehicleRig, lod: VehicleLod, level: Exclude<LodLevel, 'off'>): void {
  const far = level === 'far';
  for (const m of lod.near) m.visible = !far;
  for (const m of lod.far) m.visible = far;
  for (const b of lod.branches) {
    if (far) b.updateMatrixWorld = stepOver;
    else if (Object.prototype.hasOwnProperty.call(b, 'updateMatrixWorld')) { delete (b as { updateMatrixWorld?: unknown }).updateMatrixWorld; b.matrixWorldNeedsUpdate = true; }
  }
  if (far) setRoll(rig, 0);
}

/** Let a vehicle throw its shadow or not. */
export function setShadow(lod: VehicleLod, on: boolean): void {
  for (const m of lod.casters) m.castShadow = on;
}
