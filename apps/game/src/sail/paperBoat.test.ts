import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { installCanvas } from '../paper/buildings/testing.ts';
import { paperTextures, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import { createPuppet } from '../paper/puppet.ts';
import { BOATS } from './boat.ts';
import { createBoat, hullRing } from './paperBoat.ts';

let paper: PaperTextures;
beforeAll(() => {
  installCanvas();
  paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
});

const names = (g: THREE.Object3D) => { const n: string[] = []; g.traverse((o) => { if (o.name) n.push(o.name); }); return n; };

describe('paper boats', () => {
  it('has a pointed convex hull plan the length and width of the boat', () => {
    for (const kind of ['dunga', 'pedal'] as const) {
      const ring = hullRing(kind);
      const zs = ring.map((p) => p[1]), xs = ring.map((p) => p[0]);
      expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(BOATS[kind].length, 1);
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(BOATS[kind].width, 1);
      // convex, one winding
      let sign = 0;
      ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]!, c = ring[(i + 2) % ring.length]!; const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (sign === 0) sign = Math.sign(cr); expect(Math.sign(cr)).toBe(sign); });
    }
    expect(hullRing('dunga').some((p) => p[0] === 0 && p[1] > 0)).toBe(true); // the bow is a point
    expect(hullRing('dunga')[0]![1]).toBeLessThan(0); // the ring starts at the stern
  });

  it('builds a dunga as a folded hull, a floor, two thwarts and two oars on gunwale hinges, and the pedal boat with a swan and a hood', () => {
    const d = names(createBoat('dunga', 1, paper).root);
    expect(d.filter((n) => n.startsWith('oar') && !n.includes('hinge')).length).toBe(2);
    expect(d).toContain('thwart'); expect(d).toContain('floor');
    const p = names(createBoat('pedal', 1, paper).root);
    for (const n of ['swan', 'swan back', 'hood', 'seat bench']) expect(p, n).toContain(n);
    expect(p.filter((n) => n.startsWith('pedal arm')).length).toBe(2);
  });

  it('has two seeded colour variants of each, the same seed giving the same one', () => {
    for (const kind of ['dunga', 'pedal'] as const) {
      const liveries = new Set(Array.from({ length: 12 }, (_, i) => createBoat(kind, i * 17 + 3, paper).livery.hull));
      expect(liveries.size, kind).toBe(2);
      expect(createBoat(kind, 5, paper).livery).toEqual(createBoat(kind, 5, paper).livery);
    }
  });

  it('sweeps the oars about their hinges through a stroke: forward at the catch, aft at the finish, lifted in the recovery, mirrored left to right', () => {
    const b = createBoat('dunga', 2, paper);
    b.pose(0);
    const [l0, r0] = b.oars.map((o) => o.rotation.y);
    b.pose(0.42);
    const [l1, r1] = b.oars.map((o) => o.rotation.y);
    expect(l0!).toBeLessThan(l1!); // the tip goes from forward (negative yaw on the left oar) to aft
    expect(l0! + r0!).toBeCloseTo(0, 9); expect(l1! + r1!).toBeCloseTo(0, 9);
    b.pose(0.71);
    expect(b.oars[0]!.rotation.z).toBeGreaterThan(0.3);
    expect(b.oars[1]!.rotation.z).toBeLessThan(-0.3);
    b.pose(0.1);
    expect(b.oars[0]!.rotation.z).toBe(0);
  });

  it('keeps no card cutting into another over a stroke, rocked either way, with the hero seated on the thwart', () => {
    for (const kind of ['dunga', 'pedal'] as const) {
      const b = createBoat(kind, 3, paper);
      const hero = createPuppet('hero', paper);
      hero.setSeat('car');
      b.seatFrame.add(hero.group);
      for (let i = 0; i < 10; i++) {
        b.pose(i / 10); b.rock(0.03 * (i % 2 ? 1 : -1), 0.02);
        // the folds of the hull's own walls and the hero's own cards are not cuts between pieces
        const clips = b.clips().filter((c) => !(c.a.startsWith('hero') && c.b.startsWith('hero')) && !(c.a.startsWith('card ') && c.b.startsWith('card ')));
        expect(clips, `${kind} ${i}/10`).toEqual([]);
      }
    }
  });

  it('stands the hull on its plan: the folded walls span the ring, bow forward', () => {
    for (const kind of ['dunga', 'pedal'] as const) {
      const b = createBoat(kind, 6, paper);
      b.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(b.root.getObjectByName('hull')!);
      expect(box.max.z).toBeCloseTo(BOATS[kind].length / 2, 1);
      expect(box.min.z).toBeCloseTo(-BOATS[kind].length / 2, 1);
      expect(box.max.x).toBeCloseTo(BOATS[kind].width / 2, 1);
    }
  });

  it('floats its floor just above the waterline and seats the hero over the thwart', () => {
    for (const kind of ['dunga', 'pedal'] as const) {
      const b = createBoat(kind, 4, paper);
      b.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(b.root);
      expect(box.min.y).toBeGreaterThanOrEqual(0);
      expect(b.seat.y).toBeGreaterThan(0.3); expect(b.seat.y).toBeLessThan(0.6);
      expect(Math.abs(b.seat.x)).toBeLessThan(0.05);
    }
  });
});
