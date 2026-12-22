import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { Nav } from '@ktm/schema';
import { HEIGHTMAP_N } from '@ktm/geo';
import { buildRoadMarkings } from '../../world/roadMarkings.ts';
import { dropTriangles, layerOf, markingTris, trianglesXZ } from './geometry.ts';

const area = (t: ArrayLike<number>, i: number) => (t[i + 2]! - t[i]!) * (t[i + 5]! - t[i + 1]!) - (t[i + 4]! - t[i]!) * (t[i + 3]! - t[i + 1]!);

describe('page geometry', () => {
  it('drops the triangles whose middle a predicate takes, and gives the list back as it was when it takes none', () => {
    const t = Float32Array.from([0, 0, 2, 0, 0, 2, 10, 10, 12, 10, 10, 12, 20, 20, 22, 20, 20, 22]);
    expect(Array.from(dropTriangles(t, (x) => x > 5 && x < 15))).toEqual([0, 0, 2, 0, 0, 2, 20, 20, 22, 20, 20, 22]);
    expect(dropTriangles(t, () => false)).toBe(t);
  });
  it('reads a model file\'s triangles in tile-local metres, through the node transform, wound one way', () => {
    // a quantised strip (int16, normalised) under a node that scales by 400 and moves by (400, 0, 400), as the pipeline writes
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Int16Array([-16384, 0, -16384, 16383, 0, -16384, 16383, 0, 16383, -16384, 0, 16383]), 3, true));
    g.setIndex([0, 1, 2, 0, 3, 2]); // the two triangles wound opposite ways in xz
    const mesh = new THREE.Mesh(g, Object.assign(new THREE.MeshBasicMaterial(), { name: 'asphalt' }));
    mesh.position.set(400, 5, 400); mesh.scale.setScalar(400);
    const root = new THREE.Group(); root.add(mesh);
    const t = trianglesXZ(root, (m) => layerOf(m) === 'asphalt');
    expect(t.length).toBe(12);
    const xs = [t[0], t[2], t[4], t[6], t[8], t[10]].map((v) => v!), zs = [t[1], t[3], t[5], t[7], t[9], t[11]].map((v) => v!);
    expect(Math.min(...xs)).toBeCloseTo(200, 0); expect(Math.max(...xs)).toBeCloseTo(600, 0);
    expect(Math.min(...zs)).toBeCloseTo(200, 0); expect(Math.max(...zs)).toBeCloseTo(600, 0);
    // the two triangles end up wound the same way (a nonzero fill would cancel where opposite ones overlap)
    expect(Math.sign(area(t, 0))).toBe(Math.sign(area(t, 6)));
    expect(Math.abs(area(t, 0))).toBeGreaterThan(1000);
  });

  it('skips meshes the picker refuses and tolerates no model at all', () => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 0, 1], 3));
    const root = new THREE.Group(); root.add(new THREE.Mesh(g, Object.assign(new THREE.MeshBasicMaterial(), { name: 'walls' })));
    expect(trianglesXZ(root, (m) => layerOf(m) === 'roofs').length).toBe(0);
    expect(trianglesXZ(undefined, () => true).length).toBe(0);
  });

  it('prefers the layer recorded before a model\'s materials were swapped for paper', () => {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ name: 'paper' } as never));
    m.userData.layer = 'roofs';
    expect(layerOf(m)).toBe('roofs');
  });

  it('turns the printed markings into triangles of one winding', () => {
    const node = (id: string, x: number, z: number) => ({ id, x, y: 0, z, border: false });
    const edge = (from: string, to: string, cls: string, width: number) => ({ from, to, lanes: 2, oneway: false, speed: 40, cls, width });
    const nav: Nav = { nodes: [node('c', 400, 400), node('w', 300, 400), node('e', 500, 400), node('n', 400, 300)], edges: [edge('w', 'c', 'primary', 10), edge('c', 'e', 'primary', 10), edge('n', 'c', 'residential', 6)] };
    const m = buildRoadMarkings(nav, new Float32Array(HEIGHTMAP_N * HEIGHTMAP_N).fill(1300));
    const zebra = markingTris(m.zebra), dash = markingTris(m.dash);
    expect(zebra.length).toBeGreaterThan(6 * 8);
    expect(dash.length).toBeGreaterThan(0);
    for (const t of [zebra, dash]) for (let i = 0; i < t.length; i += 6) expect(area(t, i)).toBeGreaterThanOrEqual(0);
  });
});
