import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { installCanvas } from '../paper/buildings/testing.ts';
import { paperTextures, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import { Physics } from '../physics/Physics.ts';
import type { Input } from '../input/Input.ts';
import { Character } from './Character.ts';

let paper: PaperTextures;
let physics: Physics;
beforeAll(async () => {
  installCanvas();
  paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
  physics = await Physics.create();
  // a flat page 200 m across, its top at y = 0, and a wall across the way at z = 20
  physics.world.createCollider(RAPIER.ColliderDesc.cuboid(100, 0.5, 100).setTranslation(0, -0.5, 0));
  physics.world.createCollider(RAPIER.ColliderDesc.cuboid(20, 2, 0.5).setTranslation(0, 2, 20));
  physics.step(1 / 60);
});

const fakeInput = (dir: THREE.Vector3 | null, jump = false, run = false) => ({
  moveVector: () => (dir ? dir.clone().normalize() : new THREE.Vector3()),
  run, get jumpPressed() { return jump; },
}) as unknown as Input;
const camera = new THREE.PerspectiveCamera();

function newHero(x = 0, z = 0): Character {
  const hero = new Character(new THREE.Scene(), physics, new THREE.Vector3(x, 0.95, z), paper);
  for (let i = 0; i < 20; i++) { hero.update(1 / 60, fakeInput(null), camera); physics.step(1 / 60); }
  return hero;
}

describe('Character (the paper hero)', () => {
  it('is a paper puppet on the capsule body: no capsule mesh, the figure hangs from the body centre to the ground', () => {
    const hero = newHero(-30, -30);
    expect(hero.mesh.children).toEqual([hero.puppet.group]);
    expect(hero.puppet.group.position.y).toBeCloseTo(-0.9, 6);
  });

  it('advances the limb phase with the distance walked, not with time', () => {
    const hero = newHero(-10, -30);
    const p0 = hero.puppet.phase;
    for (let i = 0; i < 600; i++) { hero.update(1 / 60, fakeInput(null), camera); physics.step(1 / 60); }
    expect(hero.puppet.phase).toBe(p0); // ten seconds of standing: nothing moved
    const from = hero.position.clone();
    const east = new THREE.Vector3(1, 0, 0);
    for (let i = 0; i < 120; i++) { hero.update(1 / 60, fakeInput(east), camera); physics.step(1 / 60); }
    const walked = hero.position.distanceTo(from);
    expect(walked).toBeGreaterThan(2);
    const advanced = hero.puppet.phase - p0;
    expect(advanced).toBeGreaterThan(2); // a stride is pi, and the hero took a few
    // the same ground, covered at twice the pace in half the time, turns the limbs by about the same angle
    const a = newHero(-60, -60), b = newHero(-60, -40);
    const a0 = a.puppet.phase, b0 = b.puppet.phase;
    for (let i = 0; i < 240; i++) { a.update(1 / 60, fakeInput(east), camera); physics.step(1 / 60); }
    for (let i = 0; i < 120; i++) { b.update(1 / 60, fakeInput(east, false, true), camera); physics.step(1 / 60); }
    const da = a.position.x - -60, db = b.position.x - -60;
    expect(db).toBeGreaterThan(da);
    // phase per metre is the stride of each pace: nothing in it depends on the seconds that passed
    expect((a.puppet.phase - a0) / da).toBeGreaterThan(0.5);
    expect((b.puppet.phase - b0) / db).toBeGreaterThan(0.5);
  });

  it('marches no steps while pressed against a wall', () => {
    const hero = newHero(0, 18.2);
    const north = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i < 60; i++) { hero.update(1 / 60, fakeInput(north), camera); physics.step(1 / 60); }
    const p0 = hero.puppet.phase;
    const z0 = hero.position.z;
    for (let i = 0; i < 180; i++) { hero.update(1 / 60, fakeInput(north), camera); physics.step(1 / 60); }
    expect(Math.abs(hero.position.z - z0)).toBeLessThan(0.05);
    expect(hero.puppet.phase - p0).toBeLessThan(0.3);
  });

  it('turns to face the way it walks', () => {
    const hero = newHero(30, -30);
    const east = new THREE.Vector3(1, 0, 0);
    for (let i = 0; i < 60; i++) { hero.update(1 / 60, fakeInput(east), camera); physics.step(1 / 60); }
    expect(hero.heading).toBeCloseTo(Math.PI / 2, 1);
    expect(hero.mesh.rotation.y).toBeCloseTo(hero.heading, 6);
  });

  it('folds to a driving pose in a vehicle with hinge rotations only, and stands again', () => {
    const hero = newHero(30, -60);
    const seatFrame = new THREE.Group();
    hero.setDriving(seatFrame, new THREE.Vector3(-0.3, 0.36, -0.1), 'car');
    expect(hero.puppet.group.parent).toBe(seatFrame);
    const s = new THREE.Vector3(); hero.puppet.group.getWorldScale(s);
    expect(s.x).toBeCloseTo(1, 6);
    expect(hero.puppet.group.getObjectByName('swing-0')!.rotation.x).toBeLessThan(-1);
    hero.setDriving(null);
    expect(hero.puppet.group.parent).toBe(hero.mesh);
    expect(hero.puppet.group.getObjectByName('swing-0')!.rotation.x).toBe(0);
  });

  it('raises the arms in a jump and keeps every card clear of the others', () => {
    const hero = newHero(60, -30);
    const up = new THREE.Vector3(1, 0, 0);
    let top = 0;
    for (let i = 0; i < 90; i++) {
      hero.update(1 / 60, fakeInput(up, i === 0), camera); physics.step(1 / 60);
      top = Math.max(top, -hero.puppet.group.getObjectByName('arm-0')!.rotation.x);
    }
    expect(top).toBeGreaterThan(1.2);
    expect(hero.puppet.clips()).toEqual([]);
  });
});
