import * as THREE from 'three';

/**
 * A tile's water as a triangle soup in world coordinates: 9 floats per triangle (x, y, z of each corner). The tile's
 * water model sits in the tile's frame (its origin is the tile's origin), so the origin is added to x and z.
 */
export function waterTriangles(root: THREE.Object3D | undefined, originX: number, originZ: number): Float32Array {
  if (!root) return new Float32Array(0);
  root.updateMatrixWorld(true);
  const out: number[] = [];
  const v = new THREE.Vector3();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.getIndex();
    const n = index ? index.count : pos.count;
    for (let i = 0; i < n; i++) {
      const k = index ? index.getX(i) : i;
      v.fromBufferAttribute(pos, k).applyMatrix4(mesh.matrixWorld);
      out.push(v.x + originX, v.y, v.z + originZ);
    }
  });
  return Float32Array.from(out);
}
