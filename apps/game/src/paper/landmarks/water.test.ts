import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PaperRecipe } from '@ktm/schema';
import { buildPaperHero, waterSheet, WATER_SHORE_M } from './index.ts';
import { fakePaper } from './testkit.ts';
import type { PaperTextures } from '../lib/paperkit-3d.js';
import type { Pt } from './geometry.ts';

let paper: PaperTextures;
beforeAll(() => { paper = fakePaper(); });
const kit = () => ({ paper, seed: 11, accents: ['#E8902B', '#3F7DB3'] as [string, string], thickness: 0.06 });
// an L-shaped lake (not convex) and a temple on its shore
const LAKE: Pt[] = [[-40, -20], [40, -20], [40, 0], [0, 0], [0, 20], [-40, 20]];
const STAIR = { kit: 'plinth', at: [45, 0], params: { steps: 3, width: 3 } };
const recipe = (site: Record<string, unknown>) => PaperRecipe.parse({ version: 1, kit: 'ensemble', seed: 7, site, params: { parts: [STAIR] } });
const sloping = (x: number) => x * 0.2; // ground over the anchor: 8 m of fall across the lake

function verts(o: THREE.Object3D): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  o.updateMatrixWorld(true);
  o.traverse((m) => {
    if (!(m instanceof THREE.Mesh)) return;
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
  });
  return out;
}
const area = (m: THREE.Mesh) => {
  const p = m.geometry.getAttribute('position'), ix = m.geometry.getIndex()!, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let s = 0;
  for (let i = 0; i < ix.count; i += 3) { a.fromBufferAttribute(p, ix.getX(i)); b.fromBufferAttribute(p, ix.getX(i + 1)); c.fromBufferAttribute(p, ix.getX(i + 2)); s += new THREE.Triangle(a, b, c).getArea(); }
  return s;
};

describe('waterSheet', () => {
  it('lies flat at its level over the whole outline, a concave one too, and nowhere outside it', () => {
    const lm = waterSheet(LAKE, -2.5, kit());
    const sheet = lm.group.getObjectByName('water-sheet') as THREE.Mesh;
    expect(sheet).toBeInstanceOf(THREE.Mesh);
    for (const v of verts(sheet)) {
      expect(v.y).toBeCloseTo(-2.5, 6);
      expect(v.x).toBeGreaterThanOrEqual(-40 - 1e-6); expect(v.x).toBeLessThanOrEqual(40 + 1e-6);
    }
    expect(area(sheet)).toBeCloseTo(80 * 20 + 40 * 20, 3);
    const n = sheet.geometry.getAttribute('normal');
    for (let i = 0; i < n.count; i++) expect(n.getY(i)).toBeCloseTo(1, 6);
    expect(sheet.userData.noCollide).toBe(true);
  });
  it('stands islands out of the water: a stone rim from under the water to their top, and a lid at the top', () => {
    const islet: Pt[] = [[-30, -10], [-20, -10], [-20, 0], [-30, 0]];
    const lm = waterSheet(LAKE, -2.5, kit(), [{ ring: islet, height: 0.6 }]);
    const isl = lm.group.getObjectByName('water-island')!;
    expect(isl).toBeTruthy();
    const v = verts(isl), ys = v.map((p) => p.y), xs = v.map((p) => p.x), zs = v.map((p) => p.z);
    expect(Math.max(...ys)).toBeCloseTo(-2.5 + 0.6, 1);
    expect(Math.min(...ys)).toBeLessThan(-2.5 - 0.3);
    expect(Math.min(...xs)).toBeGreaterThan(-30.3); expect(Math.max(...xs)).toBeLessThan(-19.7);
    expect(Math.min(...zs)).toBeGreaterThan(-10.3); expect(Math.max(...zs)).toBeLessThan(0.3);
    expect(lm.stats.waterIslands).toBe(1);
    expect('waterIslands' in waterSheet(LAKE, -2.5, kit()).stats).toBe(false);
  });
  it('closes its edge with a shore band from the level down into the ground', () => {
    const lm = waterSheet(LAKE, -2.5, kit());
    const shore = lm.group.getObjectByName('water-shore')!;
    const ys = verts(shore).map((v) => v.y);
    expect(Math.max(...ys)).toBeCloseTo(-2.5, 1);
    expect(Math.min(...ys)).toBeCloseTo(-2.5 - WATER_SHORE_M, 6);
    expect(lm.heightAt).toBeUndefined();
    expect(lm.solids ?? []).toHaveLength(0);
  });
});

describe('a recipe with site water', () => {
  it('draws the sheet at the elevation it names, over the anchor ground the hero stands on', () => {
    const r = recipe({ kind: 'none', water: { elevation: 1391.5 } });
    const h = buildPaperHero(r, { paper, footprint: LAKE, heightAt: sloping, anchorHeight: 1394 });
    const sheet = h.group.getObjectByName('water-sheet')!;
    for (const v of verts(sheet)) expect(v.y).toBeCloseTo(-2.5, 6);
    expect(h.stats.water).toBe(1);
    // the water is no walk surface: the hero wades on the ground the terrain cut leaves under it
    expect(h.heightAt(-20, 10)).toBeNull();
    // islands come from the recipe
    const withIslet = buildPaperHero(recipe({ kind: 'none', water: { elevation: 1391.5, islands: [{ ring: [[-30, -10], [-20, -10], [-20, 0], [-30, 0]], height: 0.6 }] } }), { paper, footprint: LAKE, heightAt: sloping, anchorHeight: 1394 });
    expect(withIslet.stats.waterIslands).toBe(1);
  });
  it('takes its own outline when it names one, and lies beside a printed page', () => {
    const own: Pt[] = [[-10, -10], [10, -10], [10, 10], [-10, 10]];
    const h = buildPaperHero(recipe({ kind: 'page', water: { elevation: 1400, ring: own } }), { paper, footprint: LAKE, heightAt: sloping, anchorHeight: 1399 });
    const xs = verts(h.group.getObjectByName('water-sheet')!).map((v) => v.x);
    expect(Math.min(...xs)).toBeCloseTo(-10, 6); expect(Math.max(...xs)).toBeCloseTo(10, 6);
    expect(h.group.getObjectByName('site-page')).toBeTruthy();
  });
  it('draws no water without the anchor ground to measure the level from, and none when the recipe asks for none', () => {
    expect(buildPaperHero(recipe({ kind: 'none', water: { elevation: 1391.5 } }), { paper, footprint: LAKE }).group.getObjectByName('water-sheet')).toBeUndefined();
    const dry = buildPaperHero(recipe({ kind: 'page' }), { paper, footprint: LAKE, heightAt: sloping, anchorHeight: 1394 });
    expect(dry.group.getObjectByName('water-sheet')).toBeUndefined();
    expect('water' in dry.stats).toBe(false);
  });
});
