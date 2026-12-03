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
  it('draws the figures of a kind with one instanced mesh per card, whatever the number of figures', async () => {
    const scene = new THREE.Scene();
    const batch = new PuppetBatch(scene, 8);
    const pool = new FigurePool(scene, 8, paper, batch);
    const people = [0, 4, 8].map((id, i) => walking(id, i * 2)); // three people of the same look
    pool.update(1 / 60, people, { x: 0, z: 0 });
    await settle();
    pool.update(1 / 60, people, { x: 0, z: 0 });
    const meshes = instanced(scene);
    expect(meshes.length).toBeGreaterThan(8);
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
    const figure = scene.children.find((c) => c.name.startsWith('puppet-'));
    expect(figure).toBeDefined();
    expect(instanced(scene).every((m) => !m.visible)).toBe(true);
    link(); await settle();
    pool.update(1 / 60, people, { x: 0, z: 0 });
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
    pool.update(1 / 60, [walking(0, 1)], { x: 0, z: 0 });
    expect(instanced(scene)[0]!.count).toBe(1);
    pool.update(1 / 60, [walking(0, 500), walking(1, 1)], { x: 0, z: 0 }); // person 1 is nearer: person 0 loses the one figure
    expect(pool.has(0)).toBe(false);
    pool.dispose(); batch.dispose();
  });
});
