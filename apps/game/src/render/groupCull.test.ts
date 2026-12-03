import * as THREE from 'three';
import { expect, it } from 'vitest';
import { GroupCull } from './groupCull.ts';

function box(x: number, y: number, z: number, size = 10): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshBasicMaterial());
  m.position.set(x, y, z); g.add(m);
  return g;
}

function camera(): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(40, 16 / 9, 1, 1000);
  c.position.set(0, 50, 100); c.lookAt(0, 0, 0); c.updateMatrixWorld(true);
  return c;
}

const LIGHT_HIGH = new THREE.Vector3(0.3, 1, 0.2);

it('hides a group that is out of view and shows it again when the camera turns to it', () => {
  const cull = new GroupCull();
  const inView = box(0, 0, 0), behind = box(0, 0, 900);
  cull.add(inView); cull.add(behind);
  const cam = camera();
  cull.update(cam, LIGHT_HIGH);
  expect(inView.visible).toBe(true);
  expect(behind.visible).toBe(false);
  expect(cull.hidden).toBe(1);
  cam.position.set(0, 50, 800); cam.lookAt(0, 0, 900); cam.updateMatrixWorld(true);
  cull.update(cam, LIGHT_HIGH);
  expect(behind.visible).toBe(true);
  expect(inView.visible).toBe(false);
});

it('keeps a tall group out of view while its shadow reaches into view, a low sun reaching farther', () => {
  const cull = new GroupCull();
  const tower = box(0, 40, -300, 80); // behind the view's far plane limit, 80 m tall
  cull.add(tower);
  const cam = camera();
  cam.position.set(0, 20, 0); cam.lookAt(0, 20, 400); cam.updateMatrixWorld(true); // looks away from the tower
  cull.update(cam, new THREE.Vector3(0.1, 1, 0.1));
  expect(tower.visible).toBe(false);
  // the sun low in the sky, the shadow of 80 m runs for hundreds of metres: the tower stays so its shadow can fall in view
  cull.update(cam, new THREE.Vector3(1, 0.15, 0));
  expect(tower.visible).toBe(true);
});

it('leaves a group shown once it is removed, and ignores one with nothing in it', () => {
  const cull = new GroupCull();
  const g = box(0, 0, 900);
  cull.add(g); cull.add(new THREE.Group());
  expect(cull.count).toBe(1);
  cull.update(camera(), LIGHT_HIGH);
  expect(g.visible).toBe(false);
  cull.remove(g);
  expect(g.visible).toBe(true);
  expect(cull.has(g)).toBe(false);
});

it('culls against the camera as it stands now, not as it was last drawn', () => {
  const cull = new GroupCull();
  const g = box(0, 0, 0);
  cull.add(g);
  const cam = camera();
  cam.updateMatrixWorld(true); // drawn once, looking at the group
  cull.update(cam, LIGHT_HIGH);
  expect(g.visible).toBe(true);
  cam.position.set(0, 50, 5000); cam.lookAt(0, 0, 9000); // moved away without a draw in between (a teleport, a restart)
  cull.update(cam, LIGHT_HIGH);
  expect(g.visible).toBe(false);
  cam.position.set(0, 50, 100); cam.lookAt(0, 0, 0);
  cull.update(cam, LIGHT_HIGH);
  expect(g.visible).toBe(true);
});
