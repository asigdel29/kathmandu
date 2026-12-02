import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BASE_ELEVATION_M, HEIGHTMAP_N } from '@ktm/geo';
import type { PaperTextures } from '../lib/paperkit-3d.js';
import { buildPage } from './tilePage.ts';

const N = HEIGHTMAP_N;
const paper = { map: new THREE.Texture(), normalMap: new THREE.Texture(), sheet: {} } as unknown as PaperTextures;

/** A tile's heights: a valley floor, with a round hill on it when `hill` is set. */
function heights(hill: boolean): Float32Array {
  const h = new Float32Array(N * N);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const d = Math.hypot(r - N / 2, c - N / 2);
    h[r * N + c] = BASE_ELEVATION_M + 4 + (hill ? Math.max(0, 28 - d) * 6 : 0);
  }
  return h;
}

const build = (hill: boolean) => buildPage({ id: 'x01_y01', lod: 0, zone: 'valley', height: heights(hill), neighbour: () => undefined, tints: new Float32Array(N * N * 3).fill(0.5), paper });

describe('a tile page', () => {
  it('is one draw: the page and the hills on it are one mesh, and only the hills cast shadows', async () => {
    const page = await build(true);
    expect(page.relief.hasHill).toBe(true);
    const meshes: THREE.Mesh[] = [];
    page.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    expect(meshes).toHaveLength(1);
    const m = meshes[0]!;
    expect(m.castShadow).toBe(true);
    expect(m.customDepthMaterial).toBeDefined();
    const g = m.geometry, cast = g.getAttribute('aCast'), pos = g.getAttribute('position');
    expect(cast.count).toBe(pos.count);
    // the page's own vertices come first and do not cast; the hills' after them do
    expect(cast.getX(0)).toBe(0);
    expect(cast.getX(N * N - 1)).toBe(0);
    expect(cast.getX(N * N)).toBe(1);
    expect(cast.getX(pos.count - 1)).toBe(1);
    // every index lands on a vertex that exists, and the hills' triangles reach theirs
    const idx = g.getIndex()!;
    let max = 0, hillTris = 0;
    for (let i = 0; i < idx.count; i += 3) { max = Math.max(max, idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)); if (idx.getX(i) >= N * N) hillTris++; }
    expect(max).toBe(pos.count - 1);
    expect(hillTris).toBeGreaterThan(0);
    page.dispose();
  });

  it('is one draw without hills too, and casts nothing', async () => {
    const page = await build(false);
    expect(page.relief.hasHill).toBe(false);
    const meshes: THREE.Mesh[] = [];
    page.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    expect(meshes).toHaveLength(1);
    expect(meshes[0]!.castShadow).toBe(false);
    expect(meshes[0]!.geometry.getAttribute('aCast')).toBeUndefined();
    page.dispose();
  });
});

describe('a tile page built in slices', () => {
  it('hands the frame back along the way and builds the same page', async () => {
    let pauses = 0;
    const slow = vi.spyOn(performance, 'now');
    let t = 0; slow.mockImplementation(() => (t += 3)); // every look at the clock costs 3 ms: each slice runs out at once
    const sliced = await buildPage({ id: 'x01_y01', lod: 0, zone: 'valley', height: heights(true), neighbour: () => undefined, tints: new Float32Array(N * N * 3).fill(0.5), paper, pause: async () => { pauses++; } });
    slow.mockRestore();
    const whole = await build(true);
    expect(pauses).toBeGreaterThan(3);
    const a = sliced.group.children[0] as THREE.Mesh, b = whole.group.children[0] as THREE.Mesh;
    expect(a.geometry.getAttribute('position').count).toBe(b.geometry.getAttribute('position').count);
    expect([...a.geometry.getAttribute('position').array.slice(0, 600)]).toEqual([...b.geometry.getAttribute('position').array.slice(0, 600)]);
    sliced.dispose(); whole.dispose();
  });
});
