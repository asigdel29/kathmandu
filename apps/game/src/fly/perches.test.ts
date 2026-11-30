import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { perchesFromRoofs, perchesFromTemple } from './perches.ts';

function tier(index: number, y: number, half: number): THREE.Group {
  const roof = new THREE.Group(); roof.userData.kind = 'roof-flat'; roof.userData.tier = index; roof.position.y = y;
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(half * 2, 0.5, half * 2)); skirt.position.y = 0.25;
  const step = new THREE.Mesh(new THREE.BoxGeometry(half * 1.4, 0.5, half * 1.4)); step.position.y = 0.75;
  roof.add(skirt, step);
  return roof;
}

describe('perches', () => {
  it('puts four on every roof flat of a temple, round its eave, on the skirt top, in world coordinates', () => {
    const temple = new THREE.Group(); temple.position.set(100, 3, -40);
    temple.add(tier(0, 4, 5), tier(1, 9, 4), tier(2, 13, 3));
    const p = perchesFromTemple(temple);
    expect(p.length).toBe(12);
    expect(p.every((q) => q.kind === 'tier')).toBe(true);
    const first = p.slice(0, 4);
    for (const q of first) expect(q.y).toBeCloseTo(3 + 4 + 0.5, 6); // on the skirt, not the stepped lid above it
    expect(first.map((q) => q.x).sort((a, b) => a - b)).toEqual([96, 100, 100, 104]);
    expect(Math.max(...p.map((q) => q.y))).toBeGreaterThan(Math.min(...p.map((q) => q.y)) + 8);
  });

  it('finds nothing on a model with no roof flats', () => {
    const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
    expect(perchesFromTemple(g)).toEqual([]);
  });

  it('takes the tops of tall, wide buildings, capped per tile', () => {
    const groups = [
      { cx: 10, cz: 20, baseY: 2, height: 12, radius: 6 },
      { cx: 40, cz: 20, baseY: 2, height: 3, radius: 6 }, // too low
      { cx: 70, cz: 20, baseY: 2, height: 15, radius: 1 }, // too narrow
      ...Array.from({ length: 5 }, (_, i) => ({ cx: i * 30, cz: 90, baseY: 0, height: 9, radius: 5 })),
    ];
    const p = perchesFromRoofs(groups, 1000, -500, 3);
    expect(p.length).toBe(3);
    expect(p[0]).toEqual({ x: 1010, y: 14, z: -480, kind: 'roof', r: 3 });
    expect(perchesFromRoofs(groups, 0, 0).length).toBe(6);
  });
});
