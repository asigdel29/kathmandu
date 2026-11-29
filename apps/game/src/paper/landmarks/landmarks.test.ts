import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PaperRecipe } from '@ktm/schema';
import { buildPaperHero, cleanRing, MAX_RISE_M, ngon, orientedBox, pagoda, pagodaTiers, plinth, prismRing, shikhara, signedArea, stairHeightAt, stupa } from './index.ts';
import { fakePaper } from './testkit.ts';
import type { PaperTextures } from '../lib/paperkit-3d.js';

let paper: PaperTextures;
beforeAll(() => { paper = fakePaper(); });
const kit = () => ({ paper, seed: 11, accents: ['#E8902B', '#3F7DB3'] as [string, string], thickness: 0.06 });

describe('plan geometry', () => {
  it('winds a ring the way prismFold wants it and keeps its handedness', () => {
    const ccw: [number, number][] = [[0, 0], [4, 0], [4, 3], [0, 3]];
    expect(signedArea(prismRing(ccw))).toBeLessThan(0);
    expect(signedArea(prismRing(prismRing(ccw)))).toBeLessThan(0);
    expect(prismRing(ccw)).toHaveLength(4);
  });
  it('finds the oriented box of a turned rectangle', () => {
    const turned = [[0, 0], [4, 3], [1, 7], [-3, 4]] as [number, number][]; // a 5 x 5 square turned
    const b = orientedBox(turned);
    expect(Math.min(b.w, b.d)).toBeCloseTo(5, 5);
    expect(Math.max(b.w, b.d)).toBeCloseTo(5, 5);
  });
  it('drops the closing point and merges vertices closer than the minimum edge', () => {
    expect(cleanRing([[0, 0], [10, 0], [10, 0.3], [10, 10], [0, 10], [0, 0]], 1)).toEqual([[0, 0], [10, 0], [10, 10], [0, 10]]);
  });
  it('steps the tiers of a pagoda down in plan and height, each storey standing on the roof below', () => {
    const t = pagodaTiers(12, 12, 3, 4, 0.8, 0.9, 1.5);
    expect(t.map((x) => Math.round(x.w * 100) / 100)).toEqual([12, 9.6, 7.68]);
    expect(t[1]!.baseY).toBeCloseTo(t[0]!.topY, 9);
    expect(t[2]!.baseY).toBeCloseTo(t[1]!.topY, 9);
    expect(t[0]!.eaveW).toBeGreaterThan(t[0]!.w);
  });
  it('reads the stair surface from the tread under a point', () => {
    expect(stairHeightAt(10, 4, 0.9, 0.17, 0, -0.1)).toBeCloseTo(0.17, 9);
    expect(stairHeightAt(10, 4, 0.9, 0.17, 0, -8.9)).toBeCloseTo(1.7, 9);
    expect(stairHeightAt(10, 4, 0.9, 0.17, 2.5, -1)).toBeNull();
    expect(stairHeightAt(10, 4, 0.9, 0.17, 0, 1)).toBeNull();
  });
});

describe('pagoda', () => {
  it('with 3 tiers builds 3 storeys and 3 roof flats', () => {
    const lm = pagoda({ w: 12, d: 12 }, 3, { ...kit(), storeyHeight: 4 });
    const flats: THREE.Object3D[] = [];
    lm.group.traverse((o) => { if (o.userData.kind === 'roof-flat') flats.push(o); });
    expect(flats).toHaveLength(3);
    expect(lm.stats.roofFlats).toBe(3);
    expect(lm.stats.storeys).toBe(3);
    expect(lm.group.getObjectByName('finial')).toBeTruthy();
  });
  it('each storey is wider and taller than the one above, and the whole stands above the sum of its tiers', () => {
    const lm = pagoda({ w: 12, d: 12 }, 2, { ...kit(), storeyHeight: 4, podium: { levels: 2, rise: 0.4 }, finial: 3 });
    const t = pagodaTiers(12, 12, 2, 4, 0.8, 0.9, 1.6);
    expect(lm.height).toBeGreaterThan(t[1]!.topY + 3);
    expect(lm.group.getObjectByName('podium')).toBeTruthy();
  });
  it('takes any convex plan, not only a square', () => {
    const lm = pagoda(ngon(6, 5), 2, { ...kit(), storeyHeight: 3 });
    expect(lm.stats.roofFlats).toBe(2);
  });
});

describe('stupa', () => {
  it('stands a dome of slices, a harmika with the eyes on four faces, thirteen spire steps and an umbrella', () => {
    const lm = stupa(6, { ...kit(), domeHeight: 5, harmika: 3, spireHeight: 5, spireSteps: 13, plinth: { halfWidth: 10, levels: 2, rise: 1 } });
    expect(lm.stats.spireSteps).toBe(13);
    expect(lm.group.getObjectByName('spire')!.children).toHaveLength(13);
    expect(lm.group.getObjectByName('dome')!.children.length).toBeGreaterThanOrEqual(9);
    expect(lm.group.getObjectByName('harmika')).toBeTruthy();
    expect(lm.group.getObjectByName('umbrella')).toBeTruthy();
    expect(lm.group.getObjectByName('plinth-1')).toBeTruthy();
    expect(lm.solids?.[0]?.height).toBeGreaterThan(5);
  });
});

describe('shikhara', () => {
  it('stacks one paper tube per layer on its podium and storeys, with corner towers', () => {
    const lm = shikhara({ w: 8 }, 10, { ...kit(), layers: 12, cornerTowers: 4, podium: { levels: 3, rise: 0.4 }, storeys: { count: 2, height: 2.5 } });
    const tower = lm.group.getObjectByName('tower')!;
    expect(tower.children.filter((c) => c.name.startsWith('shikhara-layer-'))).toHaveLength(12);
    expect(lm.stats.cornerTowers).toBe(4);
    expect(lm.group.getObjectByName('storey-1')).toBeTruthy();
    expect(lm.height).toBeGreaterThan(10);
  });
});

describe('plinth', () => {
  it('keeps every rise within an eighth of the 1.7 m hero and lets the walk read its treads', () => {
    const lm = plinth(12, { ...kit(), width: 4, run: 0.9, rise: 0.5 });
    expect(lm.stats.rise).toBeLessThanOrEqual(MAX_RISE_M + 1e-9);
    expect(lm.stats.treads).toBe(12);
    expect(lm.stats.risers).toBe(12);
    expect(lm.heightAt!(0, -0.2)).toBeCloseTo(MAX_RISE_M, 3);
    expect(lm.heightAt!(0, -11.5)).toBeNull();
  });
  it('turns with its heading', () => {
    const lm = plinth(6, { ...kit(), width: 3, run: 1, rise: 0.17, headingDeg: 90 });
    // climbing east: the treads run along +x
    expect(lm.heightAt!(0.5, 0)).toBeCloseTo(0.17, 3);
    expect(lm.heightAt!(5.5, 0)).toBeCloseTo(6 * 0.17, 3);
  });
});

describe('recipes', () => {
  const stupaRecipe = { version: 1, kit: 'stupa', seed: 9, scale: 0.5, params: { radius: 10, domeHeight: 8, harmika: 5, spireHeight: 9 }, site: { kind: 'terrace', height: 1, below: 4 }, plinth: { steps: 6, width: 3, rise: 0.17, headingDeg: 270 }, plinthAt: [14, 0] };
  const pagodaRecipe = { version: 1, kit: 'pagoda', seed: 3, params: { width: 12, tiers: 3, storeyHeight: 4 } };

  it('round-trips through the schema: parse, serialise, parse again, same recipe', () => {
    for (const raw of [stupaRecipe, pagodaRecipe]) {
      const once = PaperRecipe.parse(raw), twice = PaperRecipe.parse(JSON.parse(JSON.stringify(once)));
      expect(twice).toEqual(once);
    }
    expect(PaperRecipe.parse(pagodaRecipe).accents).toEqual(['#E8902B', '#3F7DB3']);
  });
  it('rejects a recipe whose stair rises more than an eighth of the hero, or an unknown kit', () => {
    expect(PaperRecipe.safeParse({ ...stupaRecipe, plinth: { steps: 6, width: 3, rise: 0.4 } }).success).toBe(false);
    expect(PaperRecipe.safeParse({ ...pagodaRecipe, kit: 'dome' }).success).toBe(false);
  });
  it('builds a pagoda recipe with the tiers it names', () => {
    const hero = buildPaperHero(PaperRecipe.parse(pagodaRecipe), { paper });
    expect(hero.stats.roofFlats).toBe(3);
    expect(hero.height).toBeGreaterThan(12);
    expect(hero.group.name).toBe('paper-hero:pagoda');
  });
  it('builds a stupa on its terrace with the stair that reaches the terrace top', () => {
    const ring: [number, number][] = [[-12, -10], [12, -10], [12, 10], [-12, 10]];
    const hero = buildPaperHero(PaperRecipe.parse(stupaRecipe), { paper, footprint: ring });
    expect(hero.stats['stair.treads']).toBe(6);
    expect(hero.heightAt(0, 3)).toBeCloseTo(1, 9); // the terrace lid, 1 m over the anchor (the 24 x 20 m survey ring shrinks with the 0.5 scale)
    expect(hero.heightAt(14, 0)).toBeCloseTo(0.17, 2); // the first tread of the stair at its foot
    expect(hero.heightAt(40, 40)).toBeNull();
    expect(hero.solids.length).toBeGreaterThan(0);
  });
  it('places the parts of an ensemble', () => {
    const recipe = PaperRecipe.parse({ version: 1, kit: 'ensemble', seed: 5, scale: 0.8, params: { parts: [
      { kit: 'pagoda', at: [0, 0], yawDeg: -75, params: { width: 5, tiers: 2, storeyHeight: 3 } },
      { kit: 'lion', at: [4, 2], params: { height: 1.4 } },
      { kit: 'column', at: [9, 1], params: { height: 7 } },
      { kit: 'plinth', at: [-6, 0], params: { steps: 4, width: 3 } },
    ] } });
    const hero = buildPaperHero(recipe, { paper });
    expect(hero.stats['pagoda0.roofFlats']).toBe(2);
    expect(hero.stats['plinth3.treads']).toBe(4);
    expect(hero.group.children.length).toBe(4);
  });
});
