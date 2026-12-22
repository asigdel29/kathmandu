import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BatchPool, onSheet, packSheets, sheetUv } from './propBatch.ts';

describe('packing the variants of a kind onto sheets', () => {
  it('puts small atlases on one sheet, side by side, with a gutter, and none overlap', () => {
    const { slots, sheets } = packSheets([{ w: 300, h: 200 }, { w: 300, h: 100 }, { w: 200, h: 200 }], 1024, 8);
    expect(sheets).toHaveLength(1);
    for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i]!, b = slots[j]!;
      const apart = a.x + a.w + 8 <= b.x || b.x + b.w + 8 <= a.x || a.y + a.h + 8 <= b.y || b.y + b.h + 8 <= a.y;
      expect(apart).toBe(true);
    }
    for (const s of slots) { expect(s.x + s.w).toBeLessThanOrEqual(sheets[0]!.w); expect(s.y + s.h).toBeLessThanOrEqual(sheets[0]!.h); }
  });

  it('starts another sheet when one is full, and never makes a sheet wider or taller than the limit', () => {
    const { slots, sheets } = packSheets(Array.from({ length: 6 }, () => ({ w: 900, h: 900 })), 2048, 8);
    expect(sheets.length).toBeGreaterThan(1);
    for (const s of sheets) { expect(s.w).toBeLessThanOrEqual(2048); expect(s.h).toBeLessThanOrEqual(2048); }
    expect(slots.every((s) => s.sheet >= 0 && s.sheet < sheets.length)).toBe(true);
  });

  it('gives an atlas larger than the limit a sheet of its own, at its own size', () => {
    const { slots, sheets } = packSheets([{ w: 100, h: 100 }, { w: 5000, h: 300 }], 4096, 8);
    expect(slots[1]!.sheet).not.toBe(slots[0]!.sheet);
    expect(sheets[slots[1]!.sheet]!.w).toBeGreaterThanOrEqual(5000);
  });
});

describe('a variant on a sheet', () => {
  it('maps the corners of its own atlas onto its region of the sheet (v up, as a canvas texture is flipped)', () => {
    const slot = { sheet: 0, x: 100, y: 50, w: 200, h: 100 };
    expect(sheetUv(0, 1, slot, 1000, 500)).toEqual([0.1, 0.9]);
    const [u, v] = sheetUv(1, 0, slot, 1000, 500);
    expect(u).toBeCloseTo(0.3, 9); expect(v).toBeCloseTo(0.7, 9);
  });

  it('moves the uvs and keeps the card\'s own coordinates for the paper\'s relief', () => {
    const g = new THREE.PlaneGeometry(1, 1).toNonIndexed();
    g.setAttribute('uv1', g.getAttribute('uv').clone());
    const s = onSheet(g, { sheet: 0, x: 50, y: 0, w: 50, h: 50 }, 100, 50);
    const uv = s.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) expect(uv.getX(i)).toBeGreaterThanOrEqual(0.5 - 1e-9);
    expect(Array.from(s.getAttribute('uv1').array)).toEqual(Array.from(g.getAttribute('uv1').array));
    expect(Array.from(g.getAttribute('uv').array)).toEqual(Array.from(g.getAttribute('uv1').array)); // the variant's own is untouched
  });
});

const quad = (): THREE.BufferGeometry => new THREE.PlaneGeometry(1, 1).toNonIndexed();
const at = (x: number, z: number) => new THREE.Matrix4().makeTranslation(x, 0, z);
function frustumAt(x: number, z: number): THREE.Frustum {
  const c = new THREE.PerspectiveCamera(50, 1.6, 0.5, 200);
  c.position.set(x, 30, z - 40); c.lookAt(x, 0, z); c.updateMatrixWorld(true);
  return new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
}

describe('a batch pool', () => {
  it('holds the props of every variant in one mesh, each instance drawing its own variant, and grows past its first size', () => {
    const scene = new THREE.Scene();
    const p = new BatchPool(scene, [quad(), quad(), quad()], new THREE.MeshBasicMaterial(), 'props:tree:sheet0', true, 2);
    const ids = [0, 1, 2, 0, 1].map((v, k) => { const i = p.alloc(v); p.set(i, at(k, 0)); return i; });
    expect(scene.children).toEqual([p.mesh]);
    expect(p.mesh.instanceCount).toBe(5);
    expect(ids.map((i) => p.mesh.getGeometryIdAt(i))).toEqual([0, 1, 2, 0, 1]);
    expect(p.mesh.castShadow).toBe(true);
  });

  it('is drawn while one of its props is in view and not otherwise, its released props out of its bounds', () => {
    const p = new BatchPool(new THREE.Scene(), [quad()], new THREE.MeshBasicMaterial(), 'props:sign:sheet0', true);
    const near = p.alloc(0), far = p.alloc(0);
    p.set(near, at(0, 20)); p.set(far, at(900, 900));
    p.cull(frustumAt(0, 0), 5);
    expect(p.mesh.visible).toBe(true);
    p.release(near);
    p.cull(frustumAt(0, 0), 5);
    expect(p.mesh.visible).toBe(false);
    p.release(far);
    expect(p.mesh.visible).toBe(false);
  });

  it('hides one prop while it rises and shows it again when its matrix is set', () => {
    const p = new BatchPool(new THREE.Scene(), [quad()], new THREE.MeshBasicMaterial(), 'props:awning:sheet0', true);
    const i = p.alloc(0); p.set(i, at(0, 0));
    p.hide(i); expect(p.mesh.getVisibleAt(i)).toBe(false);
    p.set(i, at(0, 1)); expect(p.mesh.getVisibleAt(i)).toBe(true);
  });

  it('stays hidden while its program is being linked', async () => {
    const p = new BatchPool(new THREE.Scene(), [quad()], new THREE.MeshBasicMaterial(), 'props:shrine:sheet0', true);
    let link!: () => void;
    p.hold(new Promise<void>((r) => { link = r; }));
    p.set(p.alloc(0), at(0, 20));
    p.cull(frustumAt(0, 0), 5);
    expect(p.mesh.visible).toBe(false);
    link(); await Promise.resolve(); await Promise.resolve();
    expect(p.mesh.visible).toBe(true);
  });
});
