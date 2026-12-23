import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as kit3d from './lib/paperkit-3d.js';
import { paperTextures, type PaperTextures } from './lib/paperkit-3d.js';
import { SPECS } from './figures.ts';
import { advanceGait, legAngle, newGait, strideLength } from './gait.ts';
import { createPuppet, puppetClips, puppetStride, type PuppetKind } from './puppet.ts';
import { installCanvas } from './buildings/testing.ts';

const KINDS: PuppetKind[] = ['hero', 'kurta', 'jeans', 'school', 'sari', 'rider'];
let paper: PaperTextures;

beforeAll(() => {
  installCanvas();
  paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
});

const cardNames = (g: THREE.Object3D) => { const n: string[] = []; g.traverse((o) => { if ((o as THREE.Mesh).isMesh) n.push(o.name); }); return n; };

describe('paper puppets', () => {
  it('draws each card of a figure once, every card from one sheet', () => {
    for (const kind of KINDS) {
      const p = createPuppet(kind, paper);
      const mats = new Set<THREE.Material>();
      p.group.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; expect(Array.isArray(m.material), `${kind} ${m.name}`).toBe(false); mats.add(m.material as THREE.Material); });
      expect(mats.size, kind).toBe(1);
    }
  }, 60_000); // prints every kind of figure: seconds on a loaded runner

  it('builds the hero from 10-20 named cards, standing on the ground, 1.7 m tall', () => {
    const p = createPuppet('hero', paper);
    const names = p.cardNames();
    expect(names.length).toBeGreaterThanOrEqual(10);
    expect(names.length).toBeLessThanOrEqual(20);
    expect(new Set(names).size).toBe(names.length);
    expect(p.height).toBeCloseTo(1.7, 5);
    p.group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(p.group);
    expect(box.min.y).toBeGreaterThanOrEqual(-0.01);
    expect(box.max.y).toBeGreaterThan(1.6);
    expect(box.max.y).toBeLessThan(1.8);
  });

  it('keeps every kind free of cards cutting into each other: idle, two strides, the jump, seated', () => {
    for (const kind of KINDS) {
      const p = createPuppet(kind, paper);
      const clips = puppetClips(p);
      expect(clips.map((c) => `${kind}: ${c.a} / ${c.b} (${c.kind}) at ${c.at}`), kind).toEqual([]);
    }
  });

  it('raises an arm to hail a taxi, above the head and swaying, with no card cutting into another', () => {
    for (const kind of ['kurta', 'jeans', 'school', 'sari'] as PuppetKind[]) {
      const p = createPuppet(kind, paper);
      p.group.updateMatrixWorld(true);
      const restTop = new THREE.Box3().setFromObject(p.group.getObjectByName('arm-1')!).max.y;
      p.setWave(1, 0);
      p.group.updateMatrixWorld(true);
      const arm = p.group.getObjectByName('arm-1')!;
      const raised = new THREE.Box3().setFromObject(arm);
      expect(raised.max.y, kind).toBeGreaterThan(restTop + 0.4); // up from the hip to overhead
      expect(raised.max.y, kind).toBeGreaterThan(p.height * 0.95);
      const left = arm.rotation.z;
      p.setWave(1, -Math.PI / 2);
      expect(arm.rotation.z, kind).toBeLessThan(left); // swung outward, away from the head
      expect(puppetClips(p).filter((c) => /wave/.test(c.at)).map((c) => `${c.a} / ${c.b}`), kind).toEqual([]);
      p.setWave(0);
      expect(arm.rotation.x, kind).toBeCloseTo(0, 6); // standing: the arm hangs again
      expect(arm.rotation.z, kind).toBe(0);
    }
  });

  it('keeps a bust (a driver over a door) clip-free too', () => {
    for (const kind of ['kurta', 'jeans', 'sari'] as PuppetKind[]) {
      const p = createPuppet(kind, paper, { bust: true });
      expect(puppetClips(p).map((c) => `${c.a} / ${c.b} at ${c.at}`), kind).toEqual([]);
      expect(p.cardNames().some((n) => /leg|bag/.test(n))).toBe(false);
    }
  });

  it('advances the gait phase with the distance walked, never with time', () => {
    const p = createPuppet('hero', paper);
    for (let i = 0; i < 600; i++) p.step(0, 1 / 60, 0);
    expect(p.phase).toBe(0);
    for (let i = 0; i < 600; i++) p.step(0, 1 / 60, 1.4); // time passes at speed, but nothing moved
    expect(p.phase).toBe(0);
    const stride = puppetStride(1.4, 0.6, SPECS.hero.swingGain);
    p.step(stride, 1 / 60, 1.4);
    expect(p.phase).toBeCloseTo(Math.PI, 6);
    // the same distance in one step or in a hundred, fast or slow, gives the same phase
    const a = createPuppet('hero', paper), b = createPuppet('hero', paper);
    a.step(3, 1 / 60, 1.4);
    for (let i = 0; i < 100; i++) b.step(0.03, 1, 1.4);
    expect(b.phase).toBeCloseTo(a.phase, 6);
  });

  it('plants a foot: the stance angle is linear in distance, so the foot stays still on the page', () => {
    const stride = puppetStride(1.4, 0.6, 1), L = 0.6;
    const foot = (phase: number, hipTravel: number) => hipTravel + L * Math.sin(legAngle(phase, 1, stride, L));
    const u0 = 1.2, u1 = 1.8; // inside the stance (u in 1..2)
    const x0 = foot(u0 * Math.PI, ((u0 - 1) * stride)), x1 = foot(u1 * Math.PI, ((u1 - 1) * stride));
    expect(Math.abs(x1 - x0)).toBeLessThan(0.005);
  });

  it('holds still when standing: zero walking amount leaves the legs straight', () => {
    const s = newGait(1.234);
    for (let i = 0; i < 200; i++) advanceGait(s, 0, 0, 1 / 60, 0.6);
    expect(legAngle(s.phase, s.gait, strideLength(0, 0.6), 0.6)).toBeCloseTo(0, 6);
  });

  it('never swings a leg wider than the layers allow', () => {
    for (const kind of KINDS) {
      const gain = SPECS[kind].swingGain;
      const stride = puppetStride(5.5, 0.6, gain);
      const widest = Math.asin((stride) / (2 * 0.6));
      expect(widest, kind).toBeLessThanOrEqual(0.62 * gain + 1e-9);
    }
  });

  it('seats the figure with hinge rotations only, its scale unchanged', () => {
    const p = createPuppet('hero', paper);
    const scaleBefore = new THREE.Vector3(); p.group.getWorldScale(scaleBefore);
    p.setSeat('car');
    const scaleSeated = new THREE.Vector3(); p.group.getWorldScale(scaleSeated);
    expect(scaleSeated.toArray()).toEqual(scaleBefore.toArray());
    const hip = p.group.getObjectByName('swing-0')!;
    expect(hip.rotation.x).toBeLessThan(-1);
    p.setSeat(null);
    expect(hip.rotation.x).toBe(0);
  });

  it('gives each person a height within 4 % of their kind, from the seed', () => {
    const a = createPuppet('kurta', paper, { seed: 3 }), b = createPuppet('kurta', paper, { seed: 3 }), c = createPuppet('kurta', paper, { seed: 4 });
    expect(a.height).toBe(b.height);
    expect(a.height).not.toBe(c.height);
    expect(Math.abs(a.height / (1.7 * SPECS.kurta.scale) - 1)).toBeLessThanOrEqual(0.04);
  });
});

describe('a figure is drawn hinge by hinge', () => {
  /** Every vertex of the drawn figure in the world, sorted: the same set whatever the meshes it is split into. */
  const vertices = (g: THREE.Object3D): number[] => {
    g.updateMatrixWorld(true);
    const out: string[] = [], v = new THREE.Vector3();
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const pos = m.geometry.getAttribute('position'), idx = m.geometry.index;
      const n = idx ? idx.count : pos.count;
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld); out.push(`${v.x.toFixed(5)},${v.y.toFixed(5)},${v.z.toFixed(5)}`); }
    });
    return out.sort().map((s) => Number(s.split(',')[0]) + 31 * Number(s.split(',')[1]) + 977 * Number(s.split(',')[2]));
  };

  it('is one mesh for the body and one for each limb: five for a figure, three for a bust', () => {
    for (const kind of KINDS) {
      const p = createPuppet(kind, paper);
      expect(cardNames(p.group).sort(), kind).toEqual(['arm-0 sheet', 'arm-1 sheet', 'swing-0 sheet', 'swing-1 sheet', 'upper sheet']);
      expect(p.cardNames().length, kind).toBeGreaterThanOrEqual(10);
    }
    expect(cardNames(createPuppet('kurta', paper, { bust: true }).group).sort()).toEqual(['arm-0 sheet', 'arm-1 sheet', 'upper sheet']);
  }, 60_000);

  it('moves its limbs as the figure card by card does: the same triangles in a stride, in a jump and seated', () => {
    const p = createPuppet('hero', paper, { seed: 5 });
    const spy = vi.spyOn(kit3d, 'cardClips');
    const poses: (() => void)[] = [() => p.poseAt(0.7, 1), () => p.setAir(0.6), () => { p.setAir(0); p.setSeat('bike'); }, () => { p.setSeat(null); p.setWave(1, 0.4); }];
    for (const pose of poses) {
      pose();
      spy.mockClear();
      p.clips();
      // the clip check read the figure card by card, in the pose the drawn figure stands in
      const read = spy.mock.calls[0]![0] as THREE.Object3D;
      expect(read).not.toBe(p.group);
      const a = vertices(p.group), b = vertices(read);
      expect(a.length).toBe(b.length);
      for (let i = 0; i < a.length; i++) expect(a[i]!).toBeCloseTo(b[i]!, 3);
    }
    spy.mockRestore();
  }, 60_000);
});

describe('a puppet poses only when asked', () => {
  const hinges = (g: THREE.Object3D) => ['swing-0', 'swing-1', 'arm-0', 'arm-1', 'rig'].map((n) => g.getObjectByName(n)!.rotation.x);

  it('moves the gait on without a hinge written, and the pose that follows is the pose a step gives', () => {
    const a = createPuppet('jeans', paper, { seed: 3 }), b = createPuppet('jeans', paper, { seed: 3 });
    const before = hinges(b.group);
    for (let i = 0; i < 90; i++) { a.step(0.02, 1 / 60, 1.2); b.advance(0.02, 1 / 60, 1.2); }
    expect(b.phase).toBeCloseTo(a.phase, 12);
    expect(b.gait).toBeCloseTo(a.gait, 12);
    expect(hinges(b.group)).toEqual(before); // nothing was set while nobody looked
    b.pose();
    expect(hinges(b.group)).toEqual(hinges(a.group));
  });

  it('sets no hinge of a figure that stands still', () => {
    const p = createPuppet('kurta', paper);
    p.step(0, 1 / 60, 0);
    const spy = vi.spyOn(THREE.Quaternion.prototype, 'setFromEuler');
    for (let i = 0; i < 30; i++) p.step(0, 1 / 60, 0);
    const calls = spy.mock.calls.length;
    spy.mockRestore();
    expect(calls).toBe(0);
  });
});
