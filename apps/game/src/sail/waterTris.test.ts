import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { waterTriangles } from './waterTris.ts';

describe('waterTriangles', () => {
  it('lists indexed triangles with the node transform applied and the tile origin added', () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 10, 0, 0, 10, 0, 10, 0, 0, 10], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const mesh = new THREE.Mesh(g);
    mesh.position.set(5, 2, -3);
    const root = new THREE.Group(); root.add(mesh);
    const t = waterTriangles(root, 100, 200);
    expect(t.length).toBe(18);
    expect(Array.from(t.slice(0, 9))).toEqual([105, 2, 197, 115, 2, 197, 115, 2, 207]);
    expect(Array.from(t.slice(9, 12))).toEqual([105, 2, 197]);
  });

  it('reads a model without an index as consecutive triangles, and nothing as nothing', () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 0, 1, 1, 0, 0, 1, 1], 3));
    const root = new THREE.Group(); root.add(new THREE.Mesh(g));
    expect(waterTriangles(root, 0, 0).length).toBe(9);
    expect(waterTriangles(undefined, 0, 0).length).toBe(0);
    expect(waterTriangles(new THREE.Group(), 0, 0).length).toBe(0);
  });
});
