/**
 * Triangle lists for the page's mask canvases, read from the loaded model files and the markings: tile-local xz metres,
 * every triangle wound the same way so a nonzero fill never cancels where two strips overlap.
 */
import * as THREE from 'three';
import type { MarkingGeometry } from '../../world/roadMarkings.ts';
import type { TriList } from './masks.ts';

const _v = new THREE.Vector3();

/** The triangles of a list whose middle `drop` does not take (`list` itself when it takes none). */
export function dropTriangles(list: TriList, drop: (x: number, z: number) => boolean): TriList {
  const keep: number[] = [];
  let dropped = false;
  for (let i = 0; i + 5 < list.length; i += 6) {
    if (drop((list[i]! + list[i + 2]! + list[i + 4]!) / 3, (list[i + 1]! + list[i + 3]! + list[i + 5]!) / 3)) { dropped = true; continue; }
    for (let k = 0; k < 6; k++) keep.push(list[i + k]!);
  }
  return dropped ? Float32Array.from(keep) : list;
}

/** The triangles of every mesh under `root` that `pick` accepts, as xz metres (counter-clockwise from above, so overlaps add up). */
export function trianglesXZ(root: THREE.Object3D | undefined, pick: (m: THREE.Mesh) => boolean): TriList {
  if (!root) return new Float32Array(0);
  root.updateMatrixWorld(true);
  const parts: number[][] = []; let total = 0;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !pick(mesh)) return;
    const pos = mesh.geometry.getAttribute('position'), index = mesh.geometry.getIndex();
    const count = index ? index.count : pos.count;
    const out: number[] = new Array((count / 3) * 6);
    const at = (i: number) => (index ? index.getX(i) : i);
    for (let t = 0; t < count; t += 3) {
      const p: number[] = [];
      for (let k = 0; k < 3; k++) { _v.fromBufferAttribute(pos, at(t + k)).applyMatrix4(mesh.matrixWorld); p.push(_v.x, _v.z); }
      // one winding: the nonzero fill then never cancels where two strips overlap
      const area = (p[2]! - p[0]!) * (p[5]! - p[1]!) - (p[4]! - p[0]!) * (p[3]! - p[1]!);
      const o6 = (t / 3) * 6;
      if (area >= 0) { for (let q = 0; q < 6; q++) out[o6 + q] = p[q]!; } else { out[o6] = p[0]!; out[o6 + 1] = p[1]!; out[o6 + 2] = p[4]!; out[o6 + 3] = p[5]!; out[o6 + 4] = p[2]!; out[o6 + 5] = p[3]!; }
    }
    parts.push(out); total += out.length;
  });
  const all = new Float32Array(total); let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  return all;
}

/** Triangle list (xz) of a marking geometry. */
export function markingTris(g: MarkingGeometry): number[] {
  const out: number[] = [];
  for (let i = 0; i < g.indices.length; i += 3) for (let k = 0; k < 3; k++) { const v = g.indices[i + k]!; out.push(g.positions[v * 3]!, g.positions[v * 3 + 2]!); }
  // wind them like the ribbons: counter-clockwise from above
  for (let i = 0; i < out.length; i += 6) {
    const area = (out[i + 2]! - out[i]!) * (out[i + 5]! - out[i + 1]!) - (out[i + 4]! - out[i]!) * (out[i + 3]! - out[i + 1]!);
    if (area < 0) { const x = out[i + 2]!, z = out[i + 3]!; out[i + 2] = out[i + 4]!; out[i + 3] = out[i + 5]!; out[i + 4] = x; out[i + 5] = z; }
  }
  return out;
}

export const layerOf = (m: THREE.Mesh): string => (m.userData.layer as string | undefined) ?? (m.material as THREE.Material).name ?? '';
