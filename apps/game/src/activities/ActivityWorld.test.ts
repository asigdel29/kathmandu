import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { paperTextures, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import { installCanvas } from '../paper/buildings/testing.ts';
import { ActivityWorld, FOLD_S, RISE_S, riseAngle } from './ActivityWorld.ts';
import type { ActivityActor } from './types.ts';

let paper: PaperTextures;
beforeAll(() => {
  installCanvas();
  paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
});

const waver = (id = 'k1', x = 10, z = 20): ActivityActor => ({ id, x, z, yaw: 1, pose: 'wave', variant: 1 });

describe('the rise of a card person', () => {
  it('goes from lying flat to upright with one overshoot and settles by RISE_S', () => {
    expect(riseAngle(0)).toBeCloseTo(-Math.PI / 2, 6);
    expect(riseAngle(RISE_S)).toBe(0);
    let min = 0, max = -Infinity, crossed = 0, prev = riseAngle(0);
    for (let t = 0; t <= RISE_S; t += 0.01) {
      const a = riseAngle(t); min = Math.min(min, a); max = Math.max(max, a);
      if (Math.sign(a) !== Math.sign(prev) && a !== 0) crossed++;
      prev = a;
    }
    expect(max).toBeGreaterThanOrEqual(0.08 * (Math.PI / 2)); // past upright: the overshoot, 8-15 % of the quarter turn
    expect(max).toBeLessThanOrEqual(0.15 * (Math.PI / 2));
    expect(crossed).toBeGreaterThanOrEqual(1); expect(crossed).toBeLessThanOrEqual(4);
    expect(min).toBeGreaterThanOrEqual(-Math.PI / 2 - 1e-9);
  });
});

describe('ActivityWorld', () => {
  it('stands a waving person at the kerb, arm up, facing the way the activity says', () => {
    const scene = new THREE.Group();
    const w = new ActivityWorld(scene, paper, () => 5);
    w.update(1 / 60, [waver()]);
    expect(w.count).toBe(1);
    const p = w.puppetOf('k1')!;
    expect(p.group.position.toArray()).toEqual([10, 5, 20]);
    expect(p.group.rotation.y).toBe(1);
    w.update(RISE_S + 0.1, [waver()]);
    expect(p.group.rotation.x).toBe(0);
    p.group.updateMatrixWorld(true);
    expect(new THREE.Box3().setFromObject(p.group.getObjectByName('arm-1')!).max.y).toBeGreaterThan(5 + p.height * 0.95);
    expect(scene.getObjectByName('activity-people')!.children).toHaveLength(1);
  });

  it('swings the arm of a waver with time', () => {
    const w = new ActivityWorld(new THREE.Group(), paper);
    w.update(1, [waver()]);
    const arm = w.puppetOf('k1')!.group.getObjectByName('arm-1')!;
    const seen = new Set<number>();
    for (let i = 0; i < 20; i++) { w.update(0.1, [waver()]); seen.add(Math.round(arm.rotation.z * 1000)); }
    expect(seen.size).toBeGreaterThan(3);
  });

  it('walks a person from the queue to the door by the progress the activity gives, striding with the ground covered', () => {
    const w = new ActivityWorld(new THREE.Group(), paper);
    const walk = (t: number): ActivityActor => ({ id: 'b1', x: 0, z: 0, yaw: 0, pose: 'walk', toX: 6, toZ: 8, t, variant: 0 });
    w.update(1, [walk(0)]);
    const p = w.puppetOf('b1')!;
    const phase0 = p.phase;
    for (let i = 1; i <= 10; i++) w.update(0.1, [walk(i / 10)]);
    expect(p.group.position.x).toBeCloseTo(6, 6); expect(p.group.position.z).toBeCloseTo(8, 6);
    expect(p.group.rotation.y).toBeCloseTo(Math.atan2(6, 8), 6);
    expect(p.phase).toBeGreaterThan(phase0 + 1); // 10 m of walking is a few strides
  });

  it('hides a person who has reached the door', () => {
    const w = new ActivityWorld(new THREE.Group(), paper);
    const a: ActivityActor = { id: 'b1', x: 0, z: 0, yaw: 0, pose: 'walk', toX: 1, toZ: 1, t: 0.5, variant: 2 };
    w.update(0.1, [a]);
    expect(w.puppetOf('b1')!.group.visible).toBe(true);
    w.update(0.1, [{ ...a, pose: 'gone' }]);
    expect(w.puppetOf('b1')!.group.visible).toBe(false);
  });

  it('folds a person who is no longer wanted back onto the page, then lets the figure go to the pool for reuse', () => {
    const scene = new THREE.Group();
    const w = new ActivityWorld(scene, paper);
    w.update(1, [waver()]);
    const first = w.puppetOf('k1')!;
    w.update(FOLD_S / 2, []);
    expect(w.count).toBe(1);
    expect(first.group.rotation.x).toBeLessThan(0); // tilting down
    w.update(FOLD_S, []);
    expect(w.count).toBe(0);
    expect(first.group.visible).toBe(false);
    w.update(1, [waver('k2')]);
    expect(w.puppetOf('k2')).toBe(first); // the same card figure stands up again
    expect(first.group.visible).toBe(true);
  });

  it('draws nothing without paper', () => {
    const w = new ActivityWorld(new THREE.Group(), undefined);
    w.update(1, [waver()]);
    expect(w.count).toBe(0);
  });
});
