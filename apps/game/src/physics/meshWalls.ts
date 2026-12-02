import * as THREE from 'three';
import { WallBuilder } from './walls.ts';

const tri = new Float32Array(9);
const v = new THREE.Vector3();

/** Add the upright triangles of a mesh, in world space (its `matrixWorld` is applied), as wall segments. */
export function addMeshWalls(b: WallBuilder, mesh: THREE.Mesh): void {
  const pos = mesh.geometry.getAttribute('position');
  if (!pos) return;
  const m = mesh.matrixWorld;
  const index = mesh.geometry.index;
  const n = index ? index.count : pos.count;
  const corner = (i: number, k: number) => {
    v.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(m);
    tri[k * 3] = v.x; tri[k * 3 + 1] = v.y; tri[k * 3 + 2] = v.z;
  };
  for (let i = 0; i + 2 < n; i += 3) { corner(i, 0); corner(i + 1, 1); corner(i + 2, 2); b.triangle(tri, 0); }
}

/** The walls of every mesh under `root` that is not marked `noCollide` (a hero's flags, finials and printed page are not walls). */
export function addObjectWalls(b: WallBuilder, root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData.noCollide) return;
    addMeshWalls(b, mesh);
  });
}
