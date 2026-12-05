import * as THREE from 'three';
import { expect, it } from 'vitest';
import { freezeStatic, isFrozen, thaw } from './frozen.ts';

function scene() {
  const s = new THREE.Scene();
  const root = new THREE.Group(); root.position.set(10, 0, 5);
  const a = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()); a.position.set(1, 2, 3);
  const b = new THREE.Group(); b.position.set(0, 1, 0); const c = new THREE.Object3D(); c.position.set(2, 0, 0); b.add(c);
  root.add(a, b); s.add(root);
  return { s, root, a, c };
}

it('keeps the world matrices it had when frozen, and the scene walk does not touch the nodes again', () => {
  const { s, root, a, c } = scene();
  freezeStatic(root);
  expect(isFrozen(root)).toBe(true);
  expect(a.matrixWorld.elements[12]).toBe(11);
  expect(c.matrixWorld.elements[13]).toBe(1);
  let composed = 0;
  const real = a.updateMatrix.bind(a);
  a.updateMatrix = () => { composed++; real(); };
  s.updateMatrixWorld();
  s.updateMatrixWorld();
  expect(composed).toBe(0);
  expect(a.matrixAutoUpdate).toBe(false);
  expect(a.matrixWorld.elements[12]).toBe(11);
});

it('stays put when the scene walk is forced (the scene root forces its children), and follows again once thawed', () => {
  const { s, root, a } = scene();
  freezeStatic(root);
  s.updateMatrixWorld(true);
  expect(a.matrixWorld.elements[12]).toBe(11);
  s.position.set(100, 0, 0);
  s.updateMatrixWorld(true);
  expect(a.matrixWorld.elements[12]).toBe(11);
  thaw(root);
  expect(isFrozen(root)).toBe(false);
  expect(a.matrixWorld.elements[12]).toBe(111);
  a.position.set(5, 0, 0);
  s.updateMatrixWorld();
  expect(a.matrixWorld.elements[12]).toBe(115);
});

it('freezes a root once', () => {
  const { root } = scene();
  freezeStatic(root); const f = root.updateMatrixWorld; freezeStatic(root);
  expect(root.updateMatrixWorld).toBe(f);
});
