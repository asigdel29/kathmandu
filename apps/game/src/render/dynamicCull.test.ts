import * as THREE from 'three';
import { expect, it } from 'vitest';
import { DynamicCull } from './dynamicCull.ts';

function car(x: number, z: number): THREE.Group {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const body = new THREE.Group(); body.position.y = 1;
  const card = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()); card.position.set(0, 0.5, 2);
  body.add(card); g.add(body);
  return g;
}

function view(lookZ: number): THREE.Frustum {
  const c = new THREE.PerspectiveCamera(50, 1.6, 0.5, 200);
  c.position.set(0, 20, 0); c.lookAt(0, 0, lookZ); c.updateMatrixWorld(true);
  return new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
}
const HIGH_SUN = new THREE.Vector3(0.1, 1, 0.1);

it('hides a root out of view and the walk of the scene steps over what is below it', () => {
  const scene = new THREE.Scene();
  const near = car(0, 30), far = car(0, -80);
  scene.add(near, far);
  const cull = new DynamicCull();
  cull.add(near, 5); cull.add(far, 5);
  scene.updateMatrixWorld();
  cull.update(view(30), HIGH_SUN);
  expect(near.visible).toBe(true);
  expect(far.visible).toBe(false);
  expect(cull.hidden).toBe(1);
  // the hidden car moves: its own matrix follows, what hangs on it is left alone
  far.position.set(3, 0, -80);
  scene.updateMatrixWorld();
  const card = far.children[0]!.children[0]!;
  expect(far.matrixWorld.elements[12]).toBe(3);
  expect(card.matrixWorld.elements[12]).toBe(0);
});

it('works out everything below a root in full when it comes into view', () => {
  const scene = new THREE.Scene();
  const c = car(0, -80); scene.add(c);
  const cull = new DynamicCull(); cull.add(c, 5);
  scene.updateMatrixWorld();
  cull.update(view(30), HIGH_SUN);
  c.position.set(0, 0, 40);
  scene.updateMatrixWorld();
  cull.update(view(30), HIGH_SUN);
  expect(c.visible).toBe(true);
  const card = c.children[0]!.children[0]!;
  expect(card.matrixWorld.elements[14]).toBe(42);
  // and from then on the walk of the scene reaches it again
  c.position.set(0, 0, 45);
  scene.updateMatrixWorld();
  expect(card.matrixWorld.elements[14]).toBe(47);
});

it('drops a root that has left the scene, and shows one that is removed by hand', () => {
  const scene = new THREE.Scene();
  const a = car(0, -80), b = car(0, -90); scene.add(a, b);
  const cull = new DynamicCull(); cull.add(a, 5); cull.add(b, 5);
  cull.update(view(30), HIGH_SUN);
  expect(cull.hidden).toBe(2);
  scene.remove(a);
  cull.update(view(30), HIGH_SUN);
  expect(cull.has(a)).toBe(false);
  cull.remove(b);
  expect(b.visible).toBe(true);
  expect(cull.count).toBe(0);
});

it('keeps a root whose shadow could fall into view', () => {
  const scene = new THREE.Scene();
  const c = car(0, -30); scene.add(c); // just behind the camera
  const cull = new DynamicCull(); cull.add(c, 3, 12);
  scene.updateMatrixWorld();
  cull.update(view(60), new THREE.Vector3(0.1, 1, 0.1));
  expect(c.visible).toBe(false);
  cull.update(view(60), new THREE.Vector3(1, 0.2, 0)); // a low sun: a 12 m body throws a long shadow
  expect(c.visible).toBe(true);
});

it('poses a root before its matrices are worked out when it comes into view, and never while it is hidden', () => {
  const scene = new THREE.Scene();
  const c = car(0, -80); scene.add(c);
  const body = c.children[0]!, card = body.children[0]!;
  let posed = 0;
  const cull = new DynamicCull();
  cull.add(c, 5, 3, () => { posed++; body.position.y = 2; });
  scene.updateMatrixWorld();
  cull.update(view(30), HIGH_SUN);
  cull.update(view(30), HIGH_SUN);
  expect(c.visible).toBe(false);
  expect(cull.isHidden(c)).toBe(true);
  expect(posed).toBe(0);
  c.position.set(0, 0, 40);
  scene.updateMatrixWorld();
  cull.update(view(30), HIGH_SUN);
  expect(posed).toBe(1);
  expect(cull.isHidden(c)).toBe(false);
  expect(card.matrixWorld.elements[13]).toBe(2.5); // the card stands where the pose put its body
  cull.update(view(30), HIGH_SUN);
  expect(posed).toBe(1); // in view, its owner poses it each frame
});

it('hides a root set away (too small on screen to draw) while it is in view, and poses it when it is let back', () => {
  const scene = new THREE.Scene();
  const c = car(0, 30); scene.add(c);
  let posed = 0;
  const cull = new DynamicCull();
  cull.add(c, 5, 3, () => { posed++; });
  scene.updateMatrixWorld();
  cull.update(view(30), HIGH_SUN);
  expect(c.visible).toBe(true);
  cull.setAway(c, true);
  cull.update(view(30), HIGH_SUN);
  expect(c.visible).toBe(false);
  expect(cull.isHidden(c)).toBe(true);
  expect(cull.hidden).toBe(1);
  cull.setAway(c, false);
  cull.update(view(30), HIGH_SUN);
  expect(c.visible).toBe(true);
  expect(posed).toBe(1);
  cull.setAway(car(0, 0), true); // a root the cull does not know: nothing happens
  expect(cull.count).toBe(1);
});
