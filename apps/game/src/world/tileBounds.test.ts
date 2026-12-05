import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BASE_ELEVATION_M, TILE_SIZE_M } from '@ktm/geo';
import { boundTile, tileSphere } from './tileBounds.ts';

describe('tile bounds', () => {
  it('wraps the tile square and its ground with headroom for what stands on it', () => {
    const s = tileSphere(new Float32Array([BASE_ELEVATION_M + 5, BASE_ELEVATION_M + 40]));
    expect(s.center.x).toBe(TILE_SIZE_M / 2);
    expect(s.center.z).toBe(TILE_SIZE_M / 2);
    expect(s.radius).toBeGreaterThan(Math.hypot(TILE_SIZE_M / 2, TILE_SIZE_M / 2));
    // a point at a corner, at ground level and at the headroom, is inside
    for (const [x, y, z] of [[0, 5, 0], [TILE_SIZE_M, 40 + 100, TILE_SIZE_M], [0, 3, TILE_SIZE_M]]) expect(s.distanceToPoint(new THREE.Vector3(x, y, z))).toBeLessThanOrEqual(0);
  });

  it('gives each mesh a sphere in its own space and leaves one that has its own alone', () => {
    const root = new THREE.Group();
    const a = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3)));
    a.position.set(10, 0, 20); a.scale.setScalar(2);
    const own = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3)));
    own.geometry.computeBoundingSphere();
    const ownRadius = own.geometry.boundingSphere!.radius;
    root.add(a, own);
    const s = new THREE.Sphere(new THREE.Vector3(400, 10, 400), 600);
    boundTile(root, s);
    // in the tile's space the mesh's sphere is the tile's sphere
    const world = a.geometry.boundingSphere!.clone().applyMatrix4(a.matrixWorld);
    expect(world.center.distanceTo(s.center)).toBeLessThan(1e-6);
    expect(world.radius).toBeCloseTo(s.radius, 6);
    expect(own.geometry.boundingSphere!.radius).toBe(ownRadius);
    // computing nothing: no scan of the positions was needed
    expect(a.geometry.boundingBox).toBeNull();
  });
});
