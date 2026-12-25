// The airfield at rest: once its terminals stand, nothing in it moves, so no hinge is set and no matrix is worked out again.
import { createCanvas } from '@napi-rs/canvas';
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { installCanvas } from '../paper/buildings/testing.ts';
import { paperTextures, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import { PaperMaterials } from '../paper/materials.ts';
import { isFrozen } from '../render/frozen.ts';
import { Airfield, UNSEEN_DROP_S } from './airfield.ts';
import { airfieldCentre } from './tia.ts';

let paper: PaperTextures;
beforeAll(() => {
  installCanvas();
  // the runway numerals are drawn on a canvas of the page: here, the same canvas the prints use
  (globalThis as { document?: unknown }).document ??= { createElement: () => createCanvas(1, 1) };
  paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
});

/** An airfield laid on flat ground at once (no worker), with the player on its apron. */
function laid() {
  const scene = new THREE.Scene();
  const field = new Airfield(scene, new PaperMaterials(paper), paper);
  const c = airfieldCentre();
  const focus = new THREE.Vector3(c.x, 0, c.z);
  field.sync(focus, 1, () => 1340);
  return { scene, field, focus };
}
/** The world matrices of every mesh of the airfield, in scene order. */
const matrices = (scene: THREE.Scene): number[] => {
  const out: number[] = [];
  scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(...o.matrixWorld.elements); });
  return out;
};

describe('the airfield at rest', () => {
  // one airfield for the three checks, in order: the terminals are printed once
  let a: ReturnType<typeof laid>;
  let stood: number[] = [];

  it('sets no hinge and works out no matrix once its terminals stand', () => {
    a = laid();
    const { scene, field } = a;
    expect(field.group.children.length).toBeGreaterThan(1); // the sheets and the terminals
    for (let i = 0; i < 60 * 12; i++) { field.update(1 / 60); scene.updateMatrixWorld(); }
    expect(isFrozen(field.group)).toBe(true);
    stood = matrices(scene);
    const turns = vi.spyOn(THREE.Quaternion.prototype, 'setFromEuler');
    const composed = vi.spyOn(THREE.Object3D.prototype, 'updateMatrix');
    for (let i = 0; i < 30; i++) { field.update(1 / 60); scene.updateMatrixWorld(); }
    const counts = [turns.mock.calls.length, composed.mock.calls.length];
    turns.mockRestore(); composed.mockRestore();
    expect(counts).toEqual([0, 30]); // the scene's own matrix, and nothing of the airfield
    expect(matrices(scene)).toEqual(stood);
  }, 120_000);

  it('stands as an airfield that was never frozen', () => {
    // stepped the same way, with the scene's matrices worked out in full at the end only, before the rest is seen
    const b = laid();
    for (let i = 0; i < 60 * 12 - 1; i++) b.field.update(1 / 60);
    b.scene.updateMatrixWorld(true);
    const free = matrices(b.scene);
    expect(free.length).toBe(stood.length);
    for (let i = 0; i < free.length; i++) expect(stood[i]!).toBeCloseTo(free[i]!, 6);
  }, 120_000);

  it('moves again when the ground under it changes and when the scene restarts', () => {
    const { scene, field, focus } = a;
    expect(isFrozen(field.group)).toBe(true);
    field.sync(focus, 2, () => 1350); // a tile arrived: the sheets are laid again, 10 m higher
    expect(isFrozen(field.group)).toBe(false);
    scene.updateMatrixWorld();
    const sheet = field.group.children[0]!.children[0] as THREE.Mesh;
    expect(sheet.matrixWorld.elements[15]).toBe(1);
    field.update(1 / 60);
    expect(isFrozen(field.group)).toBe(true); // the terminals still stand: at rest again at once
    field.rearm();
    expect(isFrozen(field.group)).toBe(false);
    field.update(1 / 60);
    expect(isFrozen(field.group)).toBe(false); // the terminals are rising
  }, 120_000);

  it('takes its terminals and their prints down out of view, and raises them again in view', () => {
    const { field, focus } = laid();
    const pieces = field.pieces;
    field.update(1 / 60);
    let freed = 0;
    field.group.traverse((o) => { for (const m of [(o as THREE.Mesh).material ?? []].flat() as THREE.MeshLambertMaterial[]) if (m.map && m.map !== paper.map) m.map.addEventListener('dispose', () => freed++); });
    const away = new THREE.Frustum(...Array.from({ length: 6 }, () => new THREE.Plane(new THREE.Vector3(1, 0, 0), -1e9)) as ConstructorParameters<typeof THREE.Frustum>);
    field.cullTo(away);
    field.update(UNSEEN_DROP_S - 1);
    expect(field.pieces).toBe(pieces);
    field.update(2);
    expect(field.pieces).toBe(0);
    expect(freed).toBeGreaterThan(0);
    field.sync(focus, 1, () => 1340);
    expect(field.pieces).toBe(0); // still out of view
    field.cullTo(new THREE.Frustum(...Array.from({ length: 6 }, () => new THREE.Plane(new THREE.Vector3(1, 0, 0), 1e9)) as ConstructorParameters<typeof THREE.Frustum>));
    field.update(1 / 60);
    field.sync(focus, 1, () => 1340);
    expect(field.pieces).toBe(pieces);
  }, 120_000);
});
