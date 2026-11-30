/**
 * Where the pigeons sit: the tiers of the temples (each roof flat of a paper pagoda carries four perches round its eave)
 * and the tops of the buildings. Pure over plain numbers except for the temple walk, which reads the built group.
 */
import * as THREE from 'three';
import type { Perch } from './flight.ts';

const _box = new THREE.Box3();

/** Four perches round the eave of every roof flat of a built landmark, on the skirt's top at 80 % of its half extents, in world coordinates. */
export function perchesFromTemple(root: THREE.Object3D): Perch[] {
  root.updateMatrixWorld(true);
  const out: Perch[] = [];
  root.traverse((o) => {
    if (o.userData.kind !== 'roof-flat') return;
    const skirt = o.children[0] ?? o;
    _box.setFromObject(skirt);
    if (_box.isEmpty()) return;
    const cx = (_box.min.x + _box.max.x) / 2, cz = (_box.min.z + _box.max.z) / 2;
    const hx = (_box.max.x - _box.min.x) / 2, hz = (_box.max.z - _box.min.z) / 2;
    const y = _box.max.y;
    for (const [dx, dz] of [[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]] as const) out.push({ x: cx + dx * hx, y, z: cz + dz * hz, kind: 'tier', r: 1.6 });
  });
  return out;
}

export interface RoofGroup { cx: number; cz: number; baseY: number; height: number; radius: number }

/** One perch on the top of each building group that is at least `minHeight` m tall and wide enough to land on, at most `max` per tile; world coordinates. */
export function perchesFromRoofs(groups: readonly RoofGroup[], originX: number, originZ: number, max = 80, minHeight = 5): Perch[] {
  const out: Perch[] = [];
  for (const g of groups) {
    if (out.length >= max) break;
    if (g.height < minHeight || g.radius < 2.5) continue;
    out.push({ x: originX + g.cx, y: g.baseY + g.height, z: originZ + g.cz, kind: 'roof', r: Math.min(3, g.radius * 0.5) });
  }
  return out;
}
