/**
 * The terrace site and the stair fitted to the ground: the terrace is drawn where its footprint ring lies (whatever edge the
 * ring starts on), and a stair with `fit: "ground"` ends on the lid with its foot on the terrain, on ground that slopes.
 */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PaperRecipe } from '@ktm/schema';
import { buildPaperHero, insideRing, rotateRing, terrace, type Pt } from './index.ts';
import { fakePaper } from './testkit.ts';
import type { PaperTextures } from '../lib/paperkit-3d.js';

let paper: PaperTextures;
beforeAll(() => { paper = fakePaper(); });
const kit = () => ({ paper, seed: 11, accents: ['#E8902B', '#3F7DB3'] as [string, string], thickness: 0.06 });

/** Every corner of every card under `root`, in the frame of `root`'s parent. */
function corners(root: THREE.Object3D): THREE.Vector3[] {
  root.updateMatrixWorld(true);
  const out: THREE.Vector3[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
  });
  return out;
}
/** Distance from a point to the outline of a ring. */
function toOutline(ring: readonly Pt[], x: number, z: number): number {
  let best = Infinity;
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length]!, ex = bx - ax, ez = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t));
  });
  return best;
}
/** How far the drawn terrace leaves its ring: the farthest card corner outside it, and the farthest ring vertex from any card corner. */
function misfit(ring: readonly Pt[], root: THREE.Object3D): { outside: number; uncovered: number } {
  const cs = corners(root);
  const outside = Math.max(...cs.map((c) => (insideRing(ring, c.x, c.z) ? 0 : toOutline(ring, c.x, c.z))));
  const uncovered = Math.max(...ring.map(([x, z]) => Math.min(...cs.map((c) => Math.hypot(c.x - x, c.z - z)))));
  return { outside, uncovered };
}

describe('terrace site', () => {
  const site = { kind: 'terrace' as const, height: 1, below: 2 };
  /** A 30 x 12 m court off the anchor: a long plan shows a turn at once. */
  const court: Pt[] = [[-10, -4], [20, -4], [20, 8], [-10, 8]];

  it('is drawn on its ring when the ring starts on an edge along +x', () => {
    const lm = terrace(court, { ...kit(), ...site });
    const m = misfit(court, lm.group);
    expect(m.outside).toBeLessThan(0.2);
    expect(m.uncovered).toBeLessThan(0.2);
  });
  it('is drawn on its ring whatever vertex the ring starts on and whichever way it is wound', () => {
    for (const ring of [[...court.slice(1), court[0]!], [...court.slice(2), ...court.slice(0, 2)], court.slice().reverse(), [...court.slice(1), court[0]!].reverse()]) {
      const lm = terrace(ring, { ...kit(), ...site });
      const m = misfit(court, lm.group);
      expect(m.outside).toBeLessThan(0.2);
      expect(m.uncovered).toBeLessThan(0.2);
    }
  });
  it('stands its walls on the edges of an irregular ring whatever corner the ring starts at', () => {
    /** An L-shaped yard: the south-east wing is deeper than the west one, so a north-south mirror leaves the ring at once. */
    const yard: Pt[] = [[-10, -4], [20, -4], [20, 8], [6, 8], [6, 2], [-10, 2]];
    const starts = yard.map((_, i) => [...yard.slice(i), ...yard.slice(0, i)]);
    for (const ring of [...starts, ...starts.map((s) => s.slice().reverse())]) {
      const lm = terrace(ring, { ...kit(), ...site });
      lm.group.updateMatrixWorld(true);
      let off = 0, walls = 0;
      lm.group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const p = m.geometry.getAttribute('position'), cs: THREE.Vector3[] = [];
        for (let i = 0; i < p.count; i++) cs.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
        const ys = cs.map((c) => c.y);
        if (Math.max(...ys) - Math.min(...ys) < 1) return; // the lid: the walls stand 3 m high
        walls++;
        for (const c of cs) off = Math.max(off, toOutline(yard, c.x, c.z));
      });
      expect(walls, JSON.stringify(ring[0])).toBe(yard.length);
      expect(off, `walls off the yard's edges when it starts at ${JSON.stringify(ring[0])}`).toBeLessThan(0.05);
      const m = misfit(yard, lm.group);
      expect(m.outside).toBeLessThan(0.2);
      expect(m.uncovered).toBeLessThan(0.2);
      expect(lm.heightAt!(18, 6)).toBe(1); // the walk surface is the ring as given
      expect(lm.heightAt!(0, 6)).toBeNull();
    }
  });
  it('is drawn on its ring when no edge lies along an axis, and its walk surface is the same ring', () => {
    const turned = rotateRing(court, 11.5);
    const lm = terrace(turned, { ...kit(), ...site });
    const m = misfit(turned, lm.group);
    expect(m.outside).toBeLessThan(0.2);
    expect(m.uncovered).toBeLessThan(0.2);
    const [fx, fz] = rotateRing([[19, 7]], 11.5)[0]!; // a far corner of the court: on the lid
    expect(lm.heightAt!(fx, fz)).toBe(1);
    // the lid is at the height the walk reads, the walls reach `below` under the anchor
    const ys = corners(lm.group).map((c) => c.y);
    expect(Math.min(...ys)).toBeCloseTo(-2, 1);
    expect(Math.max(...ys)).toBeGreaterThan(0.95);
    expect(Math.max(...ys)).toBeLessThan(1.2);
  });
});

describe('a stair fitted to the ground', () => {
  const ring: Pt[] = [[-12, -10], [12, -10], [12, 10], [-12, 10]];
  /** Ground that falls to the east: level with the anchor at x = 0, 1 m lower at x = 20. */
  const slope = (x: number) => -0.05 * x;
  /** The stair's own height range over the anchor: the lowest riser foot and the highest tread, from its cards. */
  const stairSpan = (group: THREE.Object3D, name: string) => {
    const part = group.children.find((c) => c.children[0]?.name === name)!;
    part.updateMatrixWorld(true);
    let lo = Infinity, hi = -Infinity;
    part.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.userData.tread && !m.userData.riser) return;
      const b = new THREE.Box3().setFromObject(m);
      if (m.userData.riser) lo = Math.min(lo, b.min.y);
      if (m.userData.tread) hi = Math.max(hi, b.max.y);
    });
    return { lo, hi };
  };

  it('in an ensemble ends on the lid and stands on the ground at its foot, where the foot is lower than the anchor', () => {
    const recipe = PaperRecipe.parse({ version: 1, kit: 'ensemble', seed: 5, site: { kind: 'terrace', height: 2, below: 4 }, params: { parts: [
      { kit: 'plinth', at: [12, 0], params: { steps: 3, width: 3, run: 0.9, rise: 0.17, headingDeg: 270, fit: 'ground' } },
    ] } });
    const hero = buildPaperHero(recipe, { paper, footprint: ring, heightAt: (x) => slope(x) });
    const steps = hero.stats['plinth0.treads']!;
    // the foot is near x = 12 + steps * 0.9, where the ground is about 1.2 m under the anchor: 3.2 m to climb, 19 steps
    expect(steps).toBeGreaterThanOrEqual(18);
    const footX = 12 + steps * 0.9;
    // the top tread is the lid: the walk surface at the landing is 2 m on both sides of the join
    expect(hero.heightAt(12.2, 0)).toBeCloseTo(2, 6);
    expect(hero.heightAt(11.8, 0)).toBeCloseTo(2, 6);
    // the first tread is one rise over the ground at the foot, give or take less than a rise (the step count is whole)
    const first = hero.heightAt(footX - 0.1, 0)!;
    expect(Math.abs(first - 0.17 - slope(footX))).toBeLessThan(0.17);
    // and the cards are where the walk surface is
    const span = stairSpan(hero.group, 'plinth');
    expect(span.hi).toBeCloseTo(2, 1);
    expect(span.lo).toBeCloseTo(2 - steps * 0.17, 1);
  });

  it('on a stupa recipe ends on the lid too, where the foot is higher than the anchor', () => {
    const recipe = PaperRecipe.parse({ version: 1, kit: 'stupa', seed: 9, params: { radius: 5, domeHeight: 4, harmika: 2, spireHeight: 4 }, site: { kind: 'terrace', height: 2, below: 4 },
      plinth: { steps: 3, width: 3, run: 0.9, rise: 0.17, headingDeg: 90, fit: 'ground' }, plinthAt: [-12, 0] });
    const hero = buildPaperHero(recipe, { paper, footprint: ring, heightAt: (x) => slope(x) });
    const steps = hero.stats['stair.treads']!;
    const footX = -12 - steps * 0.9;
    expect(slope(footX)).toBeGreaterThan(0.8);
    expect(hero.heightAt(-12.2, 0)).toBeCloseTo(2, 6);
    // the step count is whole and the ground rises under a longer stair: the foot is within one rise of the ground
    expect(Math.abs(hero.heightAt(footX + 0.1, 0)! - 0.17 - slope(footX))).toBeLessThan(0.17);
  });

  it('leaves a stair with `fit: "none"` on the anchor level, as its recipe places it', () => {
    const recipe = PaperRecipe.parse({ version: 1, kit: 'ensemble', seed: 5, site: { kind: 'terrace', height: 2, below: 4 }, params: { parts: [
      { kit: 'plinth', at: [14, 0], params: { steps: 4, width: 3, run: 0.9, rise: 0.17, headingDeg: 270 } },
    ] } });
    const hero = buildPaperHero(recipe, { paper, footprint: ring, heightAt: (x) => slope(x) });
    expect(hero.heightAt(13.9, 0)).toBeCloseTo(0.17, 6);
    expect(hero.stats['plinth0.treads']).toBe(4);
  });
});
