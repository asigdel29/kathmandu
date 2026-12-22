/**
 * Ensemble parts fitted to the ground (`ground: "fit"`): on sloping terrain a part stands on the ground under its own plan,
 * not at the anchor height, and a stone skirt closes any gap under it. A part that does not opt in stands as before.
 */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PaperRecipe } from '@ktm/schema';
import { buildPaperHero, convexHull, insideRing, planSamples, MAX_SAMPLES, type Pt } from './index.ts';
import { fakePaper } from './testkit.ts';
import type { PaperTextures } from '../lib/paperkit-3d.js';

let paper: PaperTextures;
beforeAll(() => { paper = fakePaper(); });

/** Ground that rises 12 cm per metre to the east and 5 cm per metre to the south, level with the anchor at the anchor. */
const slope = (x: number, z: number) => 0.12 * x + 0.05 * z;
const PAGODA = { kit: 'pagoda', at: [20, -6], yawDeg: 30, params: { width: 8, tiers: 2, storeyHeight: 3, podium: { levels: 2, rise: 0.6 } } };
const STAND = { kit: 'plinth', at: [-14, 10], params: { steps: 12, width: 10, run: 0.4, rise: 0.2, headingDeg: 90 } };
const LION = { kit: 'lion', at: [6, 6], yawDeg: 10, params: { height: 1.2 } };

const recipeOf = (parts: Record<string, unknown>[], site?: Record<string, unknown>) =>
  PaperRecipe.parse({ version: 1, kit: 'ensemble', seed: 7, ...(site ? { site } : {}), params: { parts } });

interface Part { y: number; cards: THREE.Vector3[]; skirt: THREE.Vector3[]; plan: Pt[] }
/** A placed part of a built hero (no site): its height, the corners of its own cards and of its skirt, and its plan at its base. */
function part(group: THREE.Group, i: number): Part {
  group.updateMatrixWorld(true);
  const placed = group.children[i]!, cards: THREE.Vector3[] = [], skirt: THREE.Vector3[] = [];
  placed.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    let inSkirt = false;
    for (let p: THREE.Object3D | null = m; p && p !== placed; p = p.parent) if (p.name === 'skirt') inSkirt = true;
    const pos = m.geometry.getAttribute('position');
    for (let k = 0; k < pos.count; k++) (inSkirt ? skirt : cards).push(new THREE.Vector3().fromBufferAttribute(pos, k).applyMatrix4(m.matrixWorld));
  });
  const y = placed.position.y;
  return { y, cards, skirt, plan: convexHull(cards.filter((c) => c.y <= y + 0.25).map((c) => [c.x, c.z] as Pt)) };
}
/** Points on a 0.5 m grid inside a ring and on its outline. */
function under(ring: Pt[]): Pt[] {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), out: Pt[] = [...ring];
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.5) for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.5) if (insideRing(ring, x, z)) out.push([x, z]);
  return out;
}
const gap = (p: Part, ground = slope) => {
  const g = under(p.plan).map(([x, z]) => p.y - ground(x, z));
  return { float: Math.max(...g), sink: -Math.min(...g) };
};

describe('a part with ground: "fit" on a sloping site', () => {
  it('fitTo low (the default) stands on the lowest ground under its plan: it touches the ground and floats nowhere', () => {
    const hero = buildPaperHero(recipeOf([{ ...PAGODA, ground: 'fit' }]), { paper, heightAt: slope });
    const p = part(hero.group, 0);
    expect(p.plan.length).toBeGreaterThanOrEqual(4);
    const g = gap(p);
    expect(g.float).toBeLessThanOrEqual(0.2);
    expect(g.float).toBeGreaterThanOrEqual(-1e-6); // and touches: its lowest corner is on the ground
    expect(p.y).toBeLessThan(slope(20, -6) - 0.5); // the slope across the podium is over a metre: not the ground at its centre
    expect(p.skirt).toEqual([]); // nothing to close
  });

  it('fitTo high stands on the highest ground and a skirt reaches under the ground everywhere under it', () => {
    const hero = buildPaperHero(recipeOf([{ ...PAGODA, ground: 'fit', fitTo: 'high' }]), { paper, heightAt: slope });
    const p = part(hero.group, 0), g = gap(p);
    expect(g.sink).toBeLessThanOrEqual(0.2); // not buried
    expect(g.float).toBeGreaterThan(1); // the slope is real
    expect(p.skirt.length).toBeGreaterThan(0);
    const bottom = Math.min(...p.skirt.map((c) => c.y)), top = Math.max(...p.skirt.map((c) => c.y));
    const low = Math.min(...under(p.plan).map(([x, z]) => slope(x, z)));
    expect(bottom).toBeLessThan(low); // in the ground at the lowest point: no gap under the part
    expect(bottom).toBeGreaterThan(low - 0.5);
    expect(top).toBeCloseTo(p.y, 1); // and up to the part's base
    // the skirt walls stand on the plan's outline
    const skirtPlan = convexHull(p.skirt.map((c) => [c.x, c.z] as Pt));
    for (const [x, z] of p.plan) expect(Math.min(...skirtPlan.map(([sx, sz]) => Math.hypot(sx - x, sz - z)))).toBeLessThan(0.3);
    expect(hero.stats['pagoda0.skirtWalls']).toBeGreaterThanOrEqual(4);
  });

  it('fitTo mid stands half way and baseY moves the fitted part', () => {
    const at = (extra: Record<string, unknown>) => part(buildPaperHero(recipeOf([{ ...PAGODA, ground: 'fit', ...extra }]), { paper, heightAt: slope }).group, 0).y;
    const lo = at({ fitTo: 'low' }), hi = at({ fitTo: 'high' });
    expect(at({ fitTo: 'mid' })).toBeCloseTo((lo + hi) / 2, 6);
    expect(at({ baseY: -0.3 })).toBeCloseTo(lo - 0.3, 6);
  });

  it('fits a stair stand and a lion, each on its own ground, with the walk surface on them', () => {
    const hero = buildPaperHero(recipeOf([{ ...STAND, ground: 'fit', fitTo: 'high' }, { ...LION, ground: 'fit' }]), { paper, heightAt: slope });
    const stand = part(hero.group, 0), lion = part(hero.group, 1);
    expect(gap(stand).sink).toBeLessThanOrEqual(0.2);
    expect(Math.min(...stand.skirt.map((c) => c.y))).toBeLessThan(Math.min(...under(stand.plan).map(([x, z]) => slope(x, z))));
    // the first tread is one rise over the fitted foot
    expect(hero.heightAt(-14 + 0.2, 10)).toBeCloseTo(stand.y + 0.2, 1);
    expect(gap(lion).float).toBeLessThanOrEqual(0.2);
    expect(gap(lion).sink).toBeLessThanOrEqual(0.4);
  });

  it('stands on a terrace lid where the plan is on the terrace', () => {
    const ring: Pt[] = [[0, -20], [40, -20], [40, 10], [0, 10]];
    const hero = buildPaperHero(recipeOf([{ ...PAGODA, ground: 'fit' }], { kind: 'terrace', height: 6, below: 4 }), { paper, footprint: ring, heightAt: slope });
    // children[0] is the site
    expect(hero.group.children[1]!.position.y).toBeCloseTo(6, 6);
  });

  it('across a terrace edge with its base on the lid, lays its skirt with no card in the plane of the terrace lid', () => {
    const ring: Pt[] = [[0, -20], [40, -20], [40, 10], [0, 10]];
    // the pagoda stands over the west edge of a 3 m terrace: the lid is the highest ground under it, the terrain falls away to the west
    const hero = buildPaperHero(recipeOf([{ ...PAGODA, at: [1, 0], yawDeg: 0, ground: 'fit', fitTo: 'high' }], { kind: 'terrace', height: 3, below: 4 }), { paper, footprint: ring, heightAt: slope });
    hero.group.updateMatrixWorld(true);
    const placed = hero.group.children[1]!, sk = placed.getObjectByName('skirt')!;
    expect(placed.position.y).toBeCloseTo(3, 6);
    expect(sk).toBeDefined();
    const box = new THREE.Box3();
    sk.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      box.setFromObject(m);
      // a lying card at the lid (thin in y, about y = 3) would z-fight with the terrace lid
      expect(box.max.y - box.min.y < 0.2 && Math.abs((box.max.y + box.min.y) / 2 - 3) < 0.1, m.name).toBe(false);
    });
    // the skirt still reaches down to the falling ground
    expect(new THREE.Box3().setFromObject(sk).min.y).toBeLessThan(slope(-3, 0));
  });

  it('takes at most MAX_SAMPLES ground samples under a large plan with many vertices', () => {
    const ring: Pt[] = Array.from({ length: 200 }, (_, k) => [300 * Math.cos(k * Math.PI / 100), 180 * Math.sin(k * Math.PI / 100)] as Pt);
    expect(planSamples(ring).length).toBeLessThanOrEqual(MAX_SAMPLES);
    expect(planSamples([[0, 0], [400, 0], [400, 1], [0, 1]]).length).toBeLessThanOrEqual(MAX_SAMPLES);
  });
});

describe('a part without ground fit', () => {
  /** Every card corner of a built hero, rounded, in build order. */
  const corners = (g: THREE.Group) => {
    g.updateMatrixWorld(true);
    const out: number[] = [];
    g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const p = m.geometry.getAttribute('position'); for (let k = 0; k < p.count; k++) { const v = new THREE.Vector3().fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld); out.push(+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)); } });
    return out;
  };
  it('stands at the anchor height on a slope, card for card the same as ground: "anchor"', () => {
    const parts = [PAGODA, STAND, LION];
    const a = buildPaperHero(recipeOf(parts), { paper, heightAt: slope });
    const b = buildPaperHero(recipeOf(parts.map((p) => ({ ...p, ground: 'anchor' }))), { paper, heightAt: slope });
    expect(a.group.children.map((c) => c.position.y)).toEqual([0, 0, 0]);
    expect(corners(b.group)).toEqual(corners(a.group));
    expect(b.stats).toEqual(a.stats);
    expect(a.group.getObjectByName('skirt')).toBeUndefined();
  });
  it('takes baseY over the anchor', () => {
    const hero = buildPaperHero(recipeOf([{ ...PAGODA, baseY: 1.5 }]), { paper, heightAt: slope });
    expect(hero.group.children[0]!.position.y).toBeCloseTo(1.5, 6);
  });
});
