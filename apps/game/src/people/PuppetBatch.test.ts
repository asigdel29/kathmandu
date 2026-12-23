import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { installCanvas } from '../paper/buildings/testing.ts';
import { paperTextures, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import { FigurePool } from './PedFigures.ts';
import { PuppetBatch } from './PuppetBatch.ts';

let paper: PaperTextures;
beforeAll(() => {
  installCanvas();
  paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
});

const walking = (id: number, x: number, z = 0) => ({ id, x, y: 0, z, yaw: 0.3, vx: 1.2, vz: 0, speed: 1.2, stopped: false });
const instanced = (scene: THREE.Object3D) => scene.children.filter((c): c is THREE.InstancedMesh => (c as THREE.InstancedMesh).isInstancedMesh);
const settle = () => new Promise<void>((r) => setTimeout(r, 0));

describe('PuppetBatch', () => {
  it('draws the figures of a kind with one instanced mesh for each hinge, whatever the number of figures', async () => {
    const scene = new THREE.Scene();
    const batch = new PuppetBatch(scene, 8);
    const pool = new FigurePool(scene, 8, paper, batch);
    const people = [0, 4, 8].map((id, i) => walking(id, i * 2)); // three people of the same look
    pool.update(1 / 60, people, { x: 0, z: 0 });
    await settle();
    pool.update(1 / 60, people, { x: 0, z: 0 });
    batch.sync();
    const meshes = instanced(scene);
    expect(meshes.length).toBe(5); // the body and four limbs: the cards on one hinge are one mesh
    expect(new Set(meshes.map((m) => m.count))).toEqual(new Set([3]));
    expect(meshes.every((m) => m.visible)).toBe(true);
    // the figures stand outside the scene: the renderer visits their cards no more
    expect(scene.children.filter((c) => !(c as THREE.InstancedMesh).isInstancedMesh).length).toBe(0);
    pool.dispose(); batch.dispose();
  });

  it('writes each card\'s world matrix into the instance of its figure', async () => {
    const scene = new THREE.Scene();
    const batch = new PuppetBatch(scene, 4);
    const pool = new FigurePool(scene, 4, paper, batch);
    const people = [walking(0, 3, 5), walking(4, -7, 2)];
    pool.update(1 / 60, people, { x: 0, z: 0 });
    await settle();
    pool.update(1 / 60, people, { x: 0, z: 0 });
    batch.sync();
    const a = instanced(scene)[0]!, m = new THREE.Matrix4();
    a.getMatrixAt(0, m);
    const e = m.elements;
    // the first card's matrix carries its figure's place on the ground
    expect(Math.abs(e[12]! - 3)).toBeLessThan(2);
    a.getMatrixAt(1, m);
    expect(Math.abs(m.elements[12]! + 7)).toBeLessThan(2);
    pool.dispose(); batch.dispose();
  });

  it('draws the figures card by card in the scene until the instanced programs are linked, then hands them over', async () => {
    const scene = new THREE.Scene();
    const batch = new PuppetBatch(scene, 4);
    let link!: () => void;
    batch.precompile = () => new Promise<void>((r) => { link = r; });
    const pool = new FigurePool(scene, 4, paper, batch);
    const people = [walking(0, 1)];
    pool.update(1 / 60, people, { x: 0, z: 0 });
    batch.sync();
    const figure = scene.children.find((c) => c.name.startsWith('puppet-'));
    expect(figure).toBeDefined();
    expect(instanced(scene).every((m) => !m.visible)).toBe(true);
    expect(figure!.parent).toBe(scene);
    link(); await settle();
    batch.sync();
    expect(figure!.parent).toBeNull();
    expect(instanced(scene).every((m) => m.visible && m.count === 1)).toBe(true);
    pool.dispose(); batch.dispose();
  });

  it('stops drawing a figure that goes back to the pool', async () => {
    const scene = new THREE.Scene();
    const batch = new PuppetBatch(scene, 4);
    const pool = new FigurePool(scene, 1, paper, batch);
    pool.update(1 / 60, [walking(0, 1)], { x: 0, z: 0 });
    await settle();
    batch.sync();
    expect(instanced(scene)[0]!.count).toBe(1);
    pool.update(1 / 60, [walking(0, 500), walking(1, 1)], { x: 0, z: 0 }); // person 1 is nearer: person 0 loses the one figure
    expect(pool.has(0)).toBe(false);
    await settle(); // the other kind's instanced programs are linked
    batch.sync();
    expect(batch.drawn).toBe(1);
    pool.dispose(); batch.dispose();
  });

  it('draws only the figures in view, and nothing of a kind none of whose figures is', async () => {
    const scene = new THREE.Scene();
    const batch = new PuppetBatch(scene, 4);
    const pool = new FigurePool(scene, 4, paper, batch);
    const people = [walking(0, 0, 20), walking(1, 0, 25), walking(5, 0, 900)]; // two kinds: ids 0 and 1 stand in view, id 5 (the same kind as 1) far behind it
    pool.update(1 / 60, people, { x: 0, z: 0 });
    await settle();
    pool.update(1 / 60, people, { x: 0, z: 0 });
    const cam = new THREE.PerspectiveCamera(50, 1.6, 1, 200); cam.position.set(0, 10, 0); cam.lookAt(0, 0, 25); cam.updateMatrixWorld(true);
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    batch.sync(frustum);
    expect(batch.drawn).toBe(2);
    cam.lookAt(0, 0, -100); cam.updateMatrixWorld(true);
    frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    batch.sync(frustum);
    expect(batch.drawn).toBe(0);
    expect(instanced(scene).every((m) => !m.visible)).toBe(true);
    pool.dispose(); batch.dispose();
  });
});

describe('PuppetBatch: a figure out of view', () => {
  /** A lens at the origin that looks down -Z, or (turned) down +Z. */
  const lens = (turned = false) => {
    const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 60);
    if (turned) cam.rotation.y = Math.PI;
    cam.updateMatrixWorld(true);
    return new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  };
  const swing = (root: THREE.Object3D) => root.getObjectByName('swing-0')!.rotation.x;

  it('is not posed while it is out of view, and stands in the pose of its stride when the lens turns to it', async () => {
    /** A person walks 40 frames in front of the turned lens; `watched`: the lens is turned to them all the way, else only at the end. */
    const run = async (watched: boolean) => {
      const scene = new THREE.Scene();
      const batch = new PuppetBatch(scene, 4);
      const pool = new FigurePool(scene, 4, paper, batch);
      const roots: THREE.Object3D[] = [];
      const add = batch.add.bind(batch);
      batch.add = (key, root, pose) => { roots.push(root); add(key, root, pose); };
      let person = walking(0, 0, 20);
      pool.update(1 / 60, [person], { x: 0, z: 0 });
      await settle();
      const first = swing(roots[0]!);
      const still: number[] = [];
      for (let i = 0; i < 40; i++) {
        person = { ...person, x: person.x + 0.02 };
        pool.update(1 / 60, [person], { x: 0, z: 0 });
        batch.sync(lens(watched));
        still.push(swing(roots[0]!));
      }
      const drawnBefore = batch.drawn;
      batch.sync(lens(true));
      const m = new THREE.Matrix4();
      const cards = instanced(scene).map((mesh) => { mesh.getMatrixAt(0, m); return [...m.elements]; });
      const out = { first, still, drawnBefore, drawn: batch.drawn, cards };
      pool.dispose(); batch.dispose();
      return out;
    };
    const unseen = await run(false), seen = await run(true);
    expect(unseen.drawnBefore).toBe(0);
    expect(unseen.still.every((x) => x === unseen.first)).toBe(true); // no hinge moved behind the lens
    expect(seen.still.some((x) => x !== seen.first)).toBe(true);
    expect(unseen.drawn).toBe(1);
    // the stride went on unseen: the figure stands as the one that was watched all the way
    expect(unseen.cards.length).toBe(5); // a figure is five meshes: the body and one for each limb
    for (let c = 0; c < unseen.cards.length; c++) for (let k = 0; k < 16; k++) expect(unseen.cards[c]![k]!).toBeCloseTo(seen.cards[c]![k]!, 9);
  });

  it('poses the figures that stand in the scene card by card while the instanced programs link', async () => {
    const scene = new THREE.Scene();
    const batch = new PuppetBatch(scene, 4);
    batch.precompile = () => new Promise<void>(() => { /* never links */ });
    const pool = new FigurePool(scene, 4, paper, batch);
    let person = walking(0, 0, -20);
    pool.update(1 / 60, [person], { x: 0, z: 0 });
    await settle();
    batch.sync();
    const root = scene.children.find((c) => !(c as THREE.InstancedMesh).isInstancedMesh)!;
    const first = swing(root);
    for (let i = 0; i < 20; i++) { person = { ...person, x: person.x + 0.02 }; pool.update(1 / 60, [person], { x: 0, z: 0 }); batch.sync(); }
    expect(swing(root)).not.toBe(first);
    pool.dispose(); batch.dispose();
  });
});
