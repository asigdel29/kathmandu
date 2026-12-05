import * as THREE from 'three';
import { BASE_ELEVATION_M, TILE_SIZE_M } from '@ktm/geo';

/** Metres above the highest ground that a tile's buildings, hills and landmarks may reach (the bound is only for culling, so it is generous). */
const HEADROOM_M = 120;

/**
 * The sphere around a tile in its own coordinates (x, z in 0..TILE_SIZE_M, y as the page has it: metres above the base
 * elevation). Culling a tile needs nothing finer than this, and reading it off the heights costs nothing, where a scan of
 * a tile's building geometry for its extent is tens of milliseconds the first time the tile is in view.
 */
export function tileSphere(height: ArrayLike<number>): THREE.Sphere {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < height.length; i++) { const h = height[i]!; if (h < lo) lo = h; if (h > hi) hi = h; }
  if (!Number.isFinite(lo)) { lo = BASE_ELEVATION_M; hi = BASE_ELEVATION_M; }
  const y0 = lo - BASE_ELEVATION_M - 2, y1 = hi - BASE_ELEVATION_M + HEADROOM_M;
  const half = TILE_SIZE_M / 2;
  return new THREE.Sphere(new THREE.Vector3(half, (y0 + y1) / 2, half), Math.hypot(half, half, (y1 - y0) / 2));
}

const _inv = new THREE.Matrix4();

/**
 * Give every mesh under `root` that has no bounding sphere yet one cut from the tile's (`sphere`, in the coordinates `root`
 * is laid out in): no mesh of a tile then scans its vertices for it in the middle of a frame, when the camera first sees it.
 */
export function boundTile(root: THREE.Object3D, sphere: THREE.Sphere): void {
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.geometry.boundingSphere) return;
    m.geometry.boundingSphere = sphere.clone().applyMatrix4(_inv.copy(m.matrixWorld).invert());
  });
}
