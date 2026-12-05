import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { installCanvas } from '../paper/buildings/testing.ts';
import { paperTextures, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import { NavGraph } from '../traffic/NavGraph.ts';
import { Pedestrians } from './Pedestrians.ts';
import {
  FIGURE_HYSTERESIS_M, FIGURE_KINDS, FigurePool, PedFigure, phaseOf, pickFigures, variantOf,
} from './PedFigures.ts';

const ground = (id: number, x: number, z: number) => ({ id, x, z });
let paper: PaperTextures;
beforeAll(() => {
  installCanvas();
  paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
});

const moving = { x: 1, y: 0, z: 2, yaw: 0.5, vx: 1.2, vz: 0, speed: 1.2, stopped: false };
const still = { ...moving, vx: 0, speed: 0 };

describe('variantOf', () => {
  it('maps ids to the four paper people, stably', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(variantOf)).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
    expect(variantOf(1234)).toBe(variantOf(1234));
    for (let id = 1; id < 200; id++) expect(variantOf(id)).toBeGreaterThanOrEqual(0);
  });

  it('is a kurta, jeans and a jacket, a school uniform and a sari', () => {
    expect([...FIGURE_KINDS]).toEqual(['kurta', 'jeans', 'school', 'sari']);
  });
});

describe('phaseOf', () => {
  it('is deterministic and within [0, 1)', () => {
    for (let id = 0; id < 500; id++) {
      const p = phaseOf(id);
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThan(1);
      expect(phaseOf(id)).toBe(p);
    }
  });

  it('spreads 0..119 roughly uniformly over the four quarters', () => {
    const quarters = [0, 0, 0, 0];
    for (let id = 0; id < 120; id++) quarters[Math.floor(phaseOf(id) * 4)]!++;
    for (const q of quarters) {
      expect(q).toBeGreaterThanOrEqual(20);
      expect(q).toBeLessThanOrEqual(40);
    }
  });
});

describe('pickFigures', () => {
  // Ids 1..10 stand at x = id, so the nearest three are 1, 2, 3 (distances from the player at the origin).
  const people = Array.from({ length: 10 }, (_, i) => ground(i + 1, i + 1, 0));
  const player = { x: 0, z: 0 };

  it('picks the nearest n when nobody has a figure yet', () => {
    expect([...pickFigures(people, player, 3, new Set())].sort()).toEqual([1, 2, 3]);
  });

  it('returns every person when there are fewer than n', () => {
    expect([...pickFigures(people.slice(0, 2), player, 5, new Set())].sort()).toEqual([1, 2]);
  });

  it('returns nobody for n = 0', () => {
    expect(pickFigures(people, player, 0, new Set([1])).size).toBe(0);
  });

  it('keeps a current figure holder within the hysteresis band', () => {
    expect(7 - 3).toBeLessThan(FIGURE_HYSTERESIS_M);
    const kept = pickFigures(people, player, 3, new Set([7]));
    expect(kept.has(7)).toBe(true);
    expect(kept.size).toBe(3);
  });

  it('drops a current figure holder once farther than the band', () => {
    const kept = pickFigures(people, player, 3, new Set([9]));
    expect([...kept].sort()).toEqual([1, 2, 3]);
  });

  it('forgets people who have despawned', () => {
    const kept = pickFigures(people.filter((p) => p.id !== 2), player, 3, new Set([2]));
    expect(kept.has(2)).toBe(false);
    expect(kept.size).toBe(3);
  });
});

describe('PedFigure', () => {
  it('places the figure at the person position and turns it to the person yaw', () => {
    const fig = new PedFigure(paper, 2);
    fig.assign(2, moving);
    fig.update(0.1, moving);
    expect(fig.root.position.toArray()).toEqual([1, 0, 2]);
    expect(fig.root.rotation.y).toBeCloseTo(0.5, 12);
  });

  it('starts each assignment at a stride phase from its id, so people never march in step', () => {
    const phases = new Set<number>();
    for (const id of [4, 8, 12, 16, 20, 24]) { // six kurta men, one variant
      const fig = new PedFigure(paper, variantOf(id), id);
      fig.assign(id, moving);
      expect(fig.phase).toBeCloseTo(phaseOf(id, 0) * 2 * Math.PI, 9);
      phases.add(Math.round(fig.phase * 1000));
    }
    expect(phases.size).toBe(6);
  });

  it('swings the limbs with the ground covered, and stands still when the person does not move', () => {
    const fig = new PedFigure(paper, 0, 9);
    fig.assign(9, moving);
    const p0 = fig.phase;
    for (let i = 0; i < 300; i++) fig.update(1 / 30, still); // ten seconds standing
    expect(fig.phase).toBe(p0);
    for (let i = 0; i < 300; i++) fig.update(1 / 30, moving); // ten seconds in place: speed, but no ground covered
    expect(fig.phase).toBe(p0);
    for (let i = 1; i <= 30; i++) fig.update(1 / 30, { ...moving, x: moving.x + i * 0.04 });
    expect(fig.phase).toBeGreaterThan(p0 + 1);
  });

  it('treats a jump of metres as a teleport: no spin of the limbs', () => {
    const fig = new PedFigure(paper, 1, 5);
    fig.assign(5, moving);
    const p0 = fig.phase;
    fig.update(1 / 30, { ...moving, x: 400 });
    expect(fig.phase).toBe(p0);
  });

  it('removes its root on dispose', () => {
    const fig = new PedFigure(paper, 0);
    const scene = new THREE.Object3D();
    scene.add(fig.root);
    fig.dispose();
    expect(fig.root.parent).toBeNull();
  });
});

describe('FigurePool', () => {
  it('gives the nearest people paper figures and hides them again when they leave', () => {
    const scene = new THREE.Scene();
    const pool = new FigurePool(scene, 2, paper);
    const person = (id: number, x: number) => ({ id, ...moving, x, z: 0 });
    pool.update(1 / 30, [person(1, 1), person(2, 2), person(3, 30)], { x: 0, z: 0 });
    expect([pool.has(1), pool.has(2), pool.has(3)]).toEqual([true, true, false]);
    pool.update(0.25, [person(1, 90), person(2, 2), person(3, 3)], { x: 0, z: 0 }); // figures are handed on a few times a second
    expect([pool.has(1), pool.has(2), pool.has(3)]).toEqual([false, true, true]);
    expect(scene.children.filter((c) => c.visible).length).toBe(2);
    pool.dispose();
  });

  it('draws everyone as a capsule when there is no paper', () => {
    const scene = new THREE.Scene();
    const peds = new Pedestrians(scene, new NavGraph(), { max: 5, figures: 3 });
    peds.sim.addPed([{ x: 0, z: 0 }, { x: 40, z: 0 }], 1.4);
    peds.update(1 / 30, { x: 0, z: 0 });
    const mesh = scene.children.find((c): c is THREE.InstancedMesh => c.name === 'pedestrians')!;
    expect(mesh.count).toBe(1);
    peds.dispose();
  });
});
