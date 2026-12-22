import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { planProps } from '../paper/props/plan.ts';
import { Pool, typeIndex } from './PropsRenderer.ts';

function pool(): { scene: THREE.Scene; pool: Pool } {
  const scene = new THREE.Scene();
  return { scene, pool: new Pool(scene, new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial(), 'props:test:0', true, true) };
}
const at = (x: number, z: number) => new THREE.Matrix4().makeTranslation(x, 0, z);

function frustumAt(x: number, z: number): THREE.Frustum {
  const c = new THREE.PerspectiveCamera(50, 1.6, 0.5, 200);
  c.position.set(x, 30, z - 40); c.lookAt(x, 0, z); c.updateMatrixWorld(true);
  return new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
}

describe('a prop pool', () => {
  it('is drawn while one of its instances is in view and not otherwise', () => {
    const { pool: p } = pool();
    const a = p.alloc(), b = p.alloc();
    p.set(a, at(500, 500)); p.set(b, at(520, 500));
    p.cull(frustumAt(0, 0), 5);
    expect(p.mesh.visible).toBe(false);
    p.cull(frustumAt(510, 500), 5);
    expect(p.mesh.visible).toBe(true);
  });

  it('keeps a pool whose shadow could reach into view', () => {
    const { pool: p } = pool();
    p.set(p.alloc(), at(0, -90)); // behind the camera
    p.cull(frustumAt(0, 0), 0);
    expect(p.mesh.visible).toBe(false);
    p.cull(frustumAt(0, 0), 60); // a low sun
    expect(p.mesh.visible).toBe(true);
  });

  it('takes the instances that were released out of its bounds', () => {
    const { pool: p } = pool();
    const near = p.alloc(), far = p.alloc();
    p.set(near, at(0, 20)); p.set(far, at(900, 900));
    p.cull(frustumAt(0, 0), 5);
    expect(p.mesh.visible).toBe(true);
    p.release(near);
    p.cull(frustumAt(0, 0), 5);
    expect(p.mesh.visible).toBe(false); // only the far one is left
    p.release(far);
    expect(p.mesh.visible).toBe(false);
  });

  it('stays hidden while its program is being linked, whatever the view', async () => {
    const { pool: p } = pool();
    let link!: () => void;
    p.hold(new Promise<void>((r) => { link = r; }));
    p.set(p.alloc(), at(0, 20));
    p.cull(frustumAt(0, 0), 5);
    expect(p.mesh.visible).toBe(false);
    link(); await Promise.resolve(); await Promise.resolve();
    p.cull(frustumAt(0, 0), 5);
    expect(p.mesh.visible).toBe(true);
  });
});

describe('typeIndex', () => {
  it('lists where each type stands among the tile\'s own props, once per plan', () => {
    const plan = planProps([
      { type: 'shrine', x: 1, y: 0, z: 1, rotY: 0, scale: 1 }, { type: 'streetlight', x: 2, y: 0, z: 2, rotY: 0, scale: 1 },
      { type: 'shrine', x: 3, y: 0, z: 3, rotY: 0, scale: 1 },
    ], [0, 0, 0]);
    const idx = typeIndex(plan);
    expect(idx.get('shrine')).toEqual([0, 2]);
    expect(idx.get('streetlight')).toEqual([1]);
    expect(idx.get('tree')).toBeUndefined();
    expect(typeIndex(plan)).toBe(idx);
  });

  it('keeps the variant each instance names when it grows (a batch of all the variants of a kind)', () => {
    const scene = new THREE.Scene();
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const p = new Pool(scene, geo, new THREE.MeshBasicMaterial(), 'props:tree', true, true, 2, true);
    const ids = [0, 1, 2, 3, 4].map((k) => { const i = p.alloc(); p.select(i, k % 3); p.set(i, at(k, 0)); return i; });
    const sel = geo.getAttribute('iPv') as THREE.InstancedBufferAttribute;
    expect(sel.count).toBeGreaterThanOrEqual(5);
    expect(ids.map((i) => sel.getX(i))).toEqual([0, 1, 2, 0, 1]);
    expect(scene.children.filter((c) => (c as THREE.InstancedMesh).isInstancedMesh)).toHaveLength(1);
  });

  it('has no variant attribute when it draws one variant', () => {
    const { pool: p } = pool();
    p.set(p.alloc(), at(0, 0));
    expect(p.mesh.geometry.getAttribute('iPv')).toBeUndefined();
  });
});
