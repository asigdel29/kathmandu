/** Checks the material sweep: a lit surface goes on paper once, and a subtree marked `noSweep` is left alone. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { fakePaper } from './landmarks/testkit.ts';
import { PaperMaterials } from './materials.ts';

describe('PaperMaterials.sweep', () => {
  const mesh = (): THREE.Mesh => new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#804020' }));

  it('puts a lit surface on paper once and leaves it alone after', () => {
    const mats = new PaperMaterials(fakePaper());
    const root = new THREE.Group(), m = mesh();
    root.add(m);
    expect(mats.sweep(root)).toBe(1);
    expect((m.material as THREE.Material).userData.paper).toBe(true);
    expect(mats.sweep(root)).toBe(0);
  });

  it('steps over a subtree marked noSweep', () => {
    const mats = new PaperMaterials(fakePaper());
    const root = new THREE.Group(), kept = new THREE.Group(), inside = mesh(), outside = mesh();
    kept.userData.noSweep = true;
    kept.add(inside); root.add(kept, outside);
    const was = inside.material;
    expect(mats.sweep(root)).toBe(1);
    expect(inside.material).toBe(was);
    expect(outside.material).not.toBe(was);
  });
});
