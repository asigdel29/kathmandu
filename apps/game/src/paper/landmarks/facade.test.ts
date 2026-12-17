/**
 * The facade piece: a long wall of bays under one roofline, with an optional central portico and optional end pavilions,
 * in white or pink plaster or in brick. These tests fix its plan, its heights, its one roofline and its place in a recipe.
 */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PaperRecipe } from '@ktm/schema';
import { buildPaperHero, facade, facadeRuns, plasterInk } from './index.ts';
import { INK } from './prints.ts';
import { fakePaper } from './testkit.ts';
import type { PaperTextures } from '../lib/paperkit-3d.js';

let paper: PaperTextures;
beforeAll(() => { paper = fakePaper(); });
const kit = () => ({ paper, seed: 11, accents: ['#E8902B', '#3F7DB3'] as [string, string], thickness: 0.06 });
const named = (root: THREE.Object3D, kind: string) => { const out: THREE.Object3D[] = []; root.traverse((o) => { if (o.userData.kind === kind) out.push(o); }); return out; };
const box = (o: THREE.Object3D) => { o.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o); };

describe('facade plan', () => {
  it('cuts a long wall into runs of whole bays, none longer than a print can carry sharp', () => {
    expect(facadeRuns(5, 6, 40)).toEqual([5]);
    expect(facadeRuns(17, 6, 40)).toEqual([6, 6, 5]);
    expect(facadeRuns(17, 6, 40).reduce((a, b) => a + b, 0)).toBe(17);
    expect(Math.max(...facadeRuns(41, 3.1, 40)) * 3.1).toBeLessThanOrEqual(40);
  });
  it('names its plaster inks from the palette: lime white and pink are paler than brick, and none is pure white', () => {
    expect(plasterInk('brick')).toBe(INK.brick);
    for (const p of ['white', 'pink'] as const) {
      const c = new THREE.Color(plasterInk(p)), b = new THREE.Color(INK.brick);
      expect(c.r + c.g + c.b).toBeGreaterThan(b.r + b.g + b.b);
      expect(plasterInk(p).toLowerCase()).not.toBe('#ffffff');
    }
    const w = new THREE.Color(plasterInk('white')), k = new THREE.Color(plasterInk('pink'));
    expect(k.r - k.b).toBeGreaterThan(w.r - w.b); // the pink leans red
  });
});

describe('facade', () => {
  it('is one long wall of bays under one roofline', () => {
    const lm = facade({ ...kit(), length: 102, depth: 8, bays: 17, storeys: 2, storeyHeight: 6 });
    expect(lm.stats.bays).toBe(17);
    expect(lm.stats.storeys).toBe(2);
    expect(lm.stats.rooflines).toBe(1);
    const roof = named(lm.group, 'roofline');
    expect(roof).toHaveLength(1);
    const rb = box(roof[0]!), wb = box(lm.group.getObjectByName('facade-wall')!);
    // the roofline runs the whole length in one piece, over the wall, a little proud of it on every side
    expect(rb.max.x - rb.min.x).toBeGreaterThan(102);
    expect(rb.max.x - rb.min.x).toBeLessThan(104);
    expect(rb.min.y).toBeGreaterThanOrEqual(12 - 1e-6);
    expect(wb.max.x - wb.min.x).toBeCloseTo(102, 0);
    expect(wb.max.y).toBeLessThan(12.2);
    expect(wb.max.z).toBeCloseTo(4, 0); // the front stands toward +z
    expect(lm.height).toBeGreaterThan(12);
    expect(lm.height).toBeLessThan(13.5);
    expect(lm.group.getObjectByName('portico')).toBeUndefined();
    expect(lm.stats.pavilions).toBe(0);
    // one solid: the wall block
    expect(lm.solids).toHaveLength(1);
    const xs = lm.solids![0]!.ring.map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(102, 6);
  });

  it('stands a portico forward of the middle bays and higher than the roofline, with a pediment', () => {
    const lm = facade({ ...kit(), length: 60, depth: 8, bays: 15, storeys: 2, storeyHeight: 5, portico: { bays: 5, projection: 4, rise: 2, pediment: true } });
    const p = box(lm.group.getObjectByName('portico')!);
    expect((p.min.x + p.max.x) / 2).toBeCloseTo(0, 1);
    expect(p.max.x - p.min.x).toBeGreaterThan(5 * 4 - 0.5);
    expect(p.max.x - p.min.x).toBeLessThan(5 * 4 + 1.5);
    expect(p.max.z).toBeGreaterThan(4 + 4 - 0.2); // 4 m forward of the front wall
    expect(lm.group.getObjectByName('pediment')).toBeTruthy();
    expect(lm.height).toBeGreaterThan(10 + 2);
    expect(named(lm.group, 'roofline')).toHaveLength(1);
    expect(lm.stats.portico).toBe(1);
    expect(lm.solids).toHaveLength(2);
    expect(lm.solids![1]!.height).toBeGreaterThan(lm.solids![0]!.height);
  });

  it('stands a pavilion at each end, forward of the wall and at least as high', () => {
    const lm = facade({ ...kit(), length: 80, depth: 8, bays: 20, storeys: 3, storeyHeight: 4, pavilions: { bays: 2, projection: 2, rise: 1.5 } });
    const a = box(lm.group.getObjectByName('pavilion-0')!), b = box(lm.group.getObjectByName('pavilion-1')!);
    expect(a.min.x).toBeLessThan(-40);
    expect(b.max.x).toBeGreaterThan(40);
    expect(a.max.z).toBeGreaterThan(4 + 2 - 0.2);
    expect(a.max.y).toBeGreaterThan(12 + 1.5 - 0.1);
    expect(lm.stats.pavilions).toBe(2);
    expect(lm.solids).toHaveLength(3);
    expect(named(lm.group, 'roofline')).toHaveLength(1);
  });

  it('keeps every card a plain card, so that the landmark flattens onto sheets and the walls are read from the cards', () => {
    const lm = facade({ ...kit(), length: 60, depth: 8, bays: 15, storeys: 2, storeyHeight: 5, portico: { bays: 3, projection: 3, rise: 1, pediment: true }, pavilions: { bays: 1, projection: 1, rise: 0 } });
    let meshes = 0;
    lm.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { meshes++; expect(m.geometry.getAttribute('position').count).toBeGreaterThan(2); } });
    expect(meshes).toBe(lm.stats.cards);
    expect(meshes).toBeLessThan(120);
  });
});

describe('facade in a recipe', () => {
  const recipe = { version: 1, kit: 'ensemble', seed: 1903, params: { parts: [
    { kit: 'facade', at: [0, -20], yawDeg: 0, params: { length: 102, bays: 17, storeys: 2, storeyHeight: 6, plaster: 'white', portico: { bays: 5 }, pavilions: { bays: 1 } } },
  ] } };
  it('parses with its defaults and builds at its place', () => {
    const r = PaperRecipe.parse(recipe);
    const part = (r.params as { parts: { params: Record<string, unknown> }[] }).parts[0]!;
    expect(part.params).toMatchObject({ depth: 8, arcade: true, portico: { bays: 5, projection: 3, rise: 1.5, pediment: true }, pavilions: { bays: 1, projection: 1.5, rise: 1 } });
    const hero = buildPaperHero(r, { paper });
    expect(hero.stats['facade0.bays']).toBe(17);
    expect(hero.stats['facade0.rooflines']).toBe(1);
    expect(hero.solids).toHaveLength(4);
    const zs = hero.solids[0]!.ring.map((p) => p[1]);
    expect(Math.min(...zs)).toBeCloseTo(-24, 6);
    expect(Math.max(...zs)).toBeCloseTo(-16, 6);
  });
  it('rejects a portico wider than the wall, an even portico and a plaster the palette does not have', () => {
    const withP = (p: Record<string, unknown>) => ({ ...recipe, params: { parts: [{ ...recipe.params.parts[0]!, params: { ...recipe.params.parts[0]!.params, ...p } }] } });
    expect(PaperRecipe.safeParse(withP({ portico: { bays: 19 } })).success).toBe(false);
    expect(PaperRecipe.safeParse(withP({ portico: { bays: 4 } })).success).toBe(false);
    expect(PaperRecipe.safeParse(withP({ plaster: 'blue' })).success).toBe(false);
    expect(PaperRecipe.safeParse(withP({ pavilions: { bays: 9 } })).success).toBe(false);
  });
});
