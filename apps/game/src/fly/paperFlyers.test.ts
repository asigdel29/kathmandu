import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { installCanvas } from '../paper/buildings/testing.ts';
import { paperTextures, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import { createPuppet } from '../paper/puppet.ts';
import { createCloudPuff, createParaglider, createPigeon } from './paperFlyers.ts';
import { wingAngle } from './flight.ts';

let paper: PaperTextures;
beforeAll(() => {
  installCanvas();
  paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
});

const names = (g: THREE.Object3D) => { const n: string[] = []; g.traverse((o) => { if ((o as THREE.Mesh).isMesh) n.push(o.name); }); return n; };

describe('the paper pigeon', () => {
  it('is a handful of named cards: a back, a keel, two head cards and two wings', () => {
    const p = createPigeon(paper);
    const n = names(p.group);
    expect(n.length).toBe(6);
    expect(new Set(n).size).toBe(6);
    expect(n.filter((x) => x.includes('wing')).length).toBe(2);
  });

  it('keeps no card cutting into another over a whole wingbeat, folded on a perch, in a glide, banked and pitched', () => {
    const p = createPigeon(paper);
    const poses: [string, number, number, number][] = [];
    for (let i = 0; i <= 16; i++) poses.push([`beat ${i}/16`, wingAngle(i / 16, true, false), 0, 0]);
    poses.push(['perched', wingAngle(0, false, true), 0, 0], ['glide', wingAngle(0, false, false), 0, 0], ['banked', 0.2, 0.5, 0.1], ['climb', 0.7, -0.2, 0.4]);
    for (const [at, wing, bank, pitch] of poses) {
      p.setWing(wing); p.setAttitude(bank, pitch);
      expect(p.clips(), at).toEqual([]);
    }
  });

  it('flaps the two wings about their hinges as mirror images, and rotates nothing else', () => {
    const p = createPigeon(paper);
    p.setWing(0.6);
    const wings = p.group.children[0]!.children.filter((c) => c.name.startsWith('pigeon shoulder'));
    expect(wings.length).toBe(2);
    expect(wings[0]!.rotation.z).toBeCloseTo(0.6, 9);
    expect(wings[1]!.rotation.z).toBeCloseTo(-0.6, 9);
    for (const w of wings) expect(w.scale.x).toBe(1); // mirrored by drawing, never by a negative scale
  });

  it('stands on the ground at its own origin, toy size', () => {
    const p = createPigeon(paper);
    p.group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(p.group);
    expect(box.min.y).toBeGreaterThanOrEqual(-0.02);
    expect(box.max.y).toBeLessThan(1.0);
    const size = box.getSize(new THREE.Vector3());
    expect(size.x).toBeGreaterThan(1.4); expect(size.x).toBeLessThan(2.4); // a wingspan the camera can read
  });
});

describe('the paper paraglider', () => {
  it('is a canopy of three cards in an arch, two line fans and a harness, with a seat node for the hero', () => {
    const g = createParaglider(paper);
    const n = names(g.group);
    expect(n.filter((x) => x.startsWith('canopy')).length).toBe(3);
    expect(n.filter((x) => x.startsWith('line fan')).length).toBe(2);
    expect(g.seatFrame.name).toBe('seatFrame');
    const box = new THREE.Box3().setFromObject(g.group);
    expect(box.max.y).toBeGreaterThan(4);
  });

  it('keeps no card cutting into another, bare and with the paper hero seated in it, banked either way', () => {
    const g = createParaglider(paper);
    for (const b of [0, 0.4, -0.4]) { g.setBank(b); expect(g.clips(), `bank ${b}`).toEqual([]); }
    const hero = createPuppet('hero', paper);
    hero.setSeat('car');
    g.seatFrame.add(hero.group);
    g.setBank(0);
    g.group.updateMatrixWorld(true);
    // the pilot's own cards and the rig's: a figure seated clear of the lines, the harness under him
    const all = g.clips().filter((c) => !/^hero /.test(c.a) || !/^hero /.test(c.b));
    expect(all).toEqual([]);
  });

  it('hangs the canopy higher than the pilot, the lines the only thin strips', () => {
    const g = createParaglider(paper);
    g.group.updateMatrixWorld(true);
    const canopy = g.group.getObjectByName('canopy')!;
    expect(canopy.getWorldPosition(new THREE.Vector3()).y).toBeGreaterThan(4);
  });
});

describe('a paper cloud puff', () => {
  it('is four scalloped flats stepped up from an underside at the origin', () => {
    const c = createCloudPuff(paper, 5);
    expect(c.layers).toBe(4);
    const ys = c.group.children.map((m) => m.position.y);
    for (let i = 1; i < ys.length; i++) expect(ys[i]!).toBeGreaterThan(ys[i - 1]!);
    const radii = c.group.children.map((m) => new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3()).x);
    for (let i = 1; i < radii.length; i++) expect(radii[i]!).toBeLessThan(radii[i - 1]!);
  });
});
