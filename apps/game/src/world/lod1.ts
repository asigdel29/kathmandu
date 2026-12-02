/**
 * The LOD-1 variant of a tile (docs/contracts.md section 10) carries position, normal and `_style` per vertex and nothing
 * else: the materials read a few more attributes, derived here from the geometry (and the rise ones set to "standing",
 * since a variant is never folded or risen: when the full tile arrives it takes its place and rises instead).
 */
import * as THREE from 'three';

/** Rise and fold start of a standing building (far beyond any game time), the same value a baked tile uses. */
const NEVER = 1e9;

/**
 * Give a variant's meshes what the building materials read. Walls (`userData.layer === 'walls'`): `uv` = (metres along the
 * facade, height), which only grains the paper. Roofs: `uv` = tile-local (x, z), the print's coordinates on a flat lid, and a
 * standing pose in `_bld` / `_bhg`. Meshes must have their world matrix up to date (tile-local space).
 */
export function deriveLod1Attributes(meshes: readonly THREE.Mesh[]): void {
  for (const m of meshes) {
    const geo = m.geometry, pos = geo.getAttribute('position'), nor = geo.getAttribute('normal');
    if (!pos || geo.getAttribute('uv')) continue;
    const e = m.matrixWorld.elements, n = pos.count;
    const uv = new Float32Array(n * 2);
    const roof = m.userData.layer === 'roofs';
    for (let i = 0; i < n; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const x = e[0]! * px + e[4]! * py + e[8]! * pz + e[12]!, y = e[1]! * px + e[5]! * py + e[9]! * pz + e[13]!, z = e[2]! * px + e[6]! * py + e[10]! * pz + e[14]!;
      if (roof || !nor) { uv[i * 2] = x; uv[i * 2 + 1] = z; } else {
        const nx = nor.getX(i), nz = nor.getZ(i);
        uv[i * 2] = z * nx - x * nz; uv[i * 2 + 1] = y;
      }
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (roof) {
      const bld = new Float32Array(n * 4), bhg = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { bld[i * 4 + 2] = -NEVER; bld[i * 4 + 3] = NEVER; bhg[i * 4 + 3] = 0.5; }
      geo.setAttribute('_bld', new THREE.BufferAttribute(bld, 4));
      geo.setAttribute('_bhg', new THREE.BufferAttribute(bhg, 4));
    }
  }
}

/** The distinct `_style` values of a mesh (building style indices), for the roof prints the tile needs painted. */
export function stylesOf(mesh: THREE.Mesh): Set<number> {
  const out = new Set<number>(), a = mesh.geometry.getAttribute('_style');
  if (a) for (let i = 0; i < a.count; i++) out.add(Math.round(a.getX(i)));
  return out;
}
