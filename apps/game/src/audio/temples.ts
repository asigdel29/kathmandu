import * as THREE from 'three';
import buildingStyles from '../../../../world/style/building-styles.json';
import type { LoadedTile } from '../world/TileLoader.ts';
import { BELL_RANGE_M } from './life.ts';

/** `_style` index of temple_brick in world/style/building-styles.json. */
export const TEMPLE_STYLE = buildingStyles.styles.indexOf('temple_brick');

/** Centroids of the vertices with style `templeIndex`, one per `cellM` grid cell on XZ (positions xyz interleaved). */
export function templeCentroids(positions: ArrayLike<number>, styles: ArrayLike<number>, templeIndex = TEMPLE_STYLE, cellM = 20): { x: number; y: number; z: number }[] {
  const cells = new Map<string, { x: number; y: number; z: number; n: number }>();
  for (let i = 0; i < styles.length; i++) {
    if (Math.round(styles[i]!) !== templeIndex) continue;
    const x = positions[i * 3]!, y = positions[i * 3 + 1]!, z = positions[i * 3 + 2]!;
    const key = `${Math.floor(x / cellM)},${Math.floor(z / cellM)}`;
    const c = cells.get(key);
    if (c) { c.x += x; c.y += y; c.z += z; c.n++; } else cells.set(key, { x, y, z, n: 1 });
  }
  return [...cells.values()].map((c) => ({ x: c.x / c.n, y: c.y / c.n, z: c.z / c.n }));
}

/** World-space bell sources for a loaded tile: temple_brick centroids of its building meshes. */
export function templeSourcesFromTile(tile: Pick<LoadedTile, 'buildings'>): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (const mesh of tile.buildings ?? []) {
    const pos = mesh.geometry.getAttribute('position');
    const sty = mesh.geometry.getAttribute('_style');
    if (!pos || !sty) continue;
    mesh.updateWorldMatrix(true, false);
    // glb buffers are often strided (InterleavedBufferAttribute), so read through the accessors, not `.array`.
    const n = Math.min(pos.count, sty.count);
    const p = new Float32Array(n * 3); const s = new Float32Array(n);
    for (let i = 0; i < n; i++) { p[i * 3] = pos.getX(i); p[i * 3 + 1] = pos.getY(i); p[i * 3 + 2] = pos.getZ(i); s[i] = sty.getX(i); }
    for (const c of templeCentroids(p, s)) out.push(new THREE.Vector3(c.x, c.y, c.z).applyMatrix4(mesh.matrixWorld));
  }
  return out;
}

/** Bell sources of the loaded tiles, computed once per tile and dropped when the tile unloads. */
export class TempleSources {
  private byTile = new Map<string, THREE.Vector3[]>();
  all: THREE.Vector3[] = [];

  sync(tiles: Iterable<{ id: string; buildings?: THREE.Mesh[] | undefined }>): void {
    const seen = new Set<string>();
    let changed = false;
    for (const t of tiles) {
      if (!t.buildings) continue;
      seen.add(t.id);
      if (!this.byTile.has(t.id)) { this.byTile.set(t.id, templeSourcesFromTile(t)); changed = true; }
    }
    for (const id of this.byTile.keys()) if (!seen.has(id)) { this.byTile.delete(id); changed = true; }
    if (changed) this.all = [...this.byTile.values()].flat();
  }
}

/** Nearest source within `maxM` of `p`, if any. */
export function nearestSource(p: { x: number; y: number; z: number }, sources: readonly THREE.Vector3[], maxM = BELL_RANGE_M): THREE.Vector3 | undefined {
  let best: THREE.Vector3 | undefined; let bestD = maxM * maxM;
  for (const s of sources) {
    const d = (s.x - p.x) ** 2 + (s.y - p.y) ** 2 + (s.z - p.z) ** 2;
    if (d <= bestD) { bestD = d; best = s; }
  }
  return best;
}
