// The boat floats on the water the player sees: on a sloping river, on a landmark's lake and in a hollow, its floor stays above the water and near it.
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { installCanvas } from '../paper/buildings/testing.ts';
import { paperTextures, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import { BOATS } from './boat.ts';
import { SailSession } from './SailSession.ts';
import { WaterField } from './waterField.ts';

let paper: PaperTextures;
beforeAll(() => {
  installCanvas();
  paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
});

/** A square of water, 200 m wide, whose triangles lie at height `y`. */
function water(y: number): WaterField {
  const f = new WaterField();
  f.setTile('t', Float32Array.from([-100, y, -100, 100, y, -100, 100, y, 100, -100, y, -100, 100, y, 100, -100, y, 100]));
  return f;
}

/** The lowest and the highest that the floor lies over the drawn water, over a ride of three seconds with a turn in it. */
function floorOver(yaw: number, field: WaterField, ground: (x: number, z: number) => number, seen: (x: number, z: number) => number): [number, number] {
  const s = new SailSession(new THREE.Scene(), 'dunga', field, { x: 0, z: 0, yaw }, 1, paper, ground);
  const floor = s.rig.root.getObjectByName('floor')!, { length, width } = BOATS.dunga, v = new THREE.Vector3();
  let low = Infinity, high = -Infinity;
  for (let i = 0; i <= 180; i++) {
    if (i) s.update(1 / 60, { throttle: 1, steer: i > 90 ? 1 : 0 });
    s.rig.root.updateMatrixWorld(true);
    // the boards' own ends and shoulders
    for (const [x, z] of [[0, 0], [0, length / 2 - 0.22], [0, 0.22 - length / 2], [width / 2 - 0.1, 0], [0.1 - width / 2, 0]] as const) {
      floor.parent!.localToWorld(v.set(x, floor.position.y, z));
      low = Math.min(low, v.y - seen(v.x, v.z)); high = Math.max(high, v.y - seen(v.x, v.z));
    }
  }
  return [low, high];
}

describe('a boat on the drawn water', () => {
  const slope = (x: number, z: number) => 10 + 0.12 * x - 0.2 * z, hollow = (x: number, z: number) => 0.03 * (x * x + z * z);
  // a river is printed on the ground, over its triangles; a landmark's lake is a sheet on its triangles, over the cut ground
  it.each([
    ['a sloping river', -40, slope, slope],
    ['a hollow', -40, hollow, hollow],
    ['a lake', 5, () => 4.5, () => 5],
  ] as const)('keeps its floor above %s and near it', (_, level, ground, seen) => {
    for (const yaw of [0, 1, 2.5, 4]) {
      const [low, high] = floorOver(yaw, water(level), ground, seen);
      expect(low, `heading ${yaw}`).toBeGreaterThan(0.05);
      expect(high, `heading ${yaw}`).toBeLessThan(0.45);
    }
  });

  it('does not stand on end where a lake meets a steep bank', () => {
    const s = new SailSession(new THREE.Scene(), 'dunga', water(5), { x: 0, z: 0, yaw: 0 }, 1, paper, (_, z) => (z > 1 ? 15 : 4.5));
    expect(Math.abs(s.rig.root.getObjectByName('hull-roll')!.rotation.x)).toBeLessThan(0.5);
  });

  it('rides over a contour step in a river without a jump', () => {
    const s = new SailSession(new THREE.Scene(), 'dunga', water(-40), { x: 0, z: 0, yaw: 0 }, 1, paper, (_, z) => (z > 4 ? 18 : 10));
    let jump = 0;
    for (let i = 0; i < 600; i++) {
      const y = s.rig.root.position.y;
      s.update(1 / 60, { throttle: 1, steer: 0 });
      jump = Math.max(jump, Math.abs(s.rig.root.position.y - y));
    }
    expect(jump).toBeLessThan(0.1);
    expect(s.rig.root.position.y).toBeCloseTo(18.04, 2);
  });
});
