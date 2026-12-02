/**
 * The four paper heroes at true size: every recipe in world/heroes/<slug>/paper.json is built at scale 1 (surveyed metres),
 * and each landmark's height, dome and platform are checked against the published figures
 * (sources in the pull request): the landmark must clear the 4-6 storey houses (about 12-18 m) round it.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { footprintInHeroFrame } from '@ktm/geo';
import { PaperRecipe } from '@ktm/schema';
import { buildPaperHero, ringBounds, riverBandAt, type Pt } from './index.ts';
import { fakePaper } from './testkit.ts';
import type { PaperTextures } from '../lib/paperkit-3d.js';

const WORLD = join(dirname(fileURLToPath(import.meta.url)), '../../../../../world/heroes');
const load = (slug: string) => {
  const hero = JSON.parse(readFileSync(join(WORLD, slug, 'hero.json'), 'utf8'));
  const recipe = PaperRecipe.parse(JSON.parse(readFileSync(join(WORLD, slug, 'paper.json'), 'utf8')));
  return { recipe, footprint: footprintInHeroFrame(hero.footprint, hero, hero.rotationDeg) as Pt[] };
};

let paper: PaperTextures;
beforeAll(() => { paper = fakePaper(); });

/** The tallest house in the old cores: six storeys of about 3 m. */
const HOUSE_M = 18;

describe('paper heroes at true scale', () => {
  it('builds every hero at scale 1, in surveyed metres', () => {
    for (const slug of ['boudhanath', 'swayambhunath', 'pashupatinath', 'patan-durbar-square']) expect(load(slug).recipe.scale, slug).toBe(1);
  });

  it('Boudhanath rises about 36 m to the spire tip, its dome about 40 m across, on an 80 m or wider mandala', () => {
    const { recipe, footprint } = load('boudhanath');
    const hero = buildPaperHero(recipe, { paper, footprint });
    expect(hero.height).toBeGreaterThan(35.5);
    expect(hero.height).toBeLessThan(37);
    expect(hero.height).toBeGreaterThan(HOUSE_M * 1.9);
    if (recipe.kit !== 'stupa') throw new Error('stupa recipe expected');
    expect(recipe.params.radius * 2).toBeGreaterThanOrEqual(39.5);
    expect(recipe.params.radius * 2).toBeLessThanOrEqual(42);
    // the dome is a near hemisphere, so the white drum reads above the roofs and not only the spire
    expect(recipe.params.domeHeight).toBeGreaterThanOrEqual(13.5);
    const b = ringBounds(footprint);
    expect(b.x1 - b.x0).toBeGreaterThanOrEqual(78);
    expect(b.z1 - b.z0).toBeGreaterThanOrEqual(78);
  });

  it('sizes the Boudhanath plinth to about 80 m, clear of the ring of houses', () => {
    const { recipe } = load('boudhanath');
    if (recipe.kit !== 'stupa' || !recipe.params.plinth) throw new Error('stupa with a plinth expected');
    const hw = recipe.params.plinth.halfWidth;
    expect(hw * 2).toBeGreaterThanOrEqual(76); // brief: 80-100 m across; 76 m is as wide as the houses allow
    // In the tile data the nearest house corner that is built stands 39.6 m from the stupa centre (square metric, hero
    // frame, both rotation senses checked), so the foot of the plinth keeps at least 1 m of paving to it.
    expect(hw).toBeLessThanOrEqual(38.6);
    // the dome and its drum stand on the top step
    const top = hw * (1 - (recipe.params.plinth.levels - 1) * 0.17);
    expect(recipe.params.radius * 1.04).toBeLessThan(top);
  });

  it('Swayambhunath rises about 32 m on its hill', () => {
    const { recipe, footprint } = load('swayambhunath');
    const hero = buildPaperHero(recipe, { paper, footprint });
    expect(hero.height).toBeGreaterThan(31);
    expect(hero.height).toBeLessThan(33.5);
  });

  it('the Pashupatinath main pagoda is about 23 m', () => {
    const { recipe, footprint } = load('pashupatinath');
    const hero = buildPaperHero(recipe, { paper, footprint });
    expect(hero.height).toBeGreaterThan(22);
    expect(hero.height).toBeLessThan(24.5);
  });

  it('Krishna Mandir is about 20 m, the tallest of the Patan temples', () => {
    const { recipe } = load('patan-durbar-square');
    const hero = buildPaperHero(recipe, { paper }); // no footprint: no site group, so child i is part i
    const heights = hero.group.children.map((c) => { const b = new THREE.Box3().setFromObject(c); return b.max.y - b.min.y; });
    expect(heights[0]).toBeGreaterThan(19);
    expect(heights[0]).toBeLessThan(21.5);
    expect(Math.max(...heights.slice(1))).toBeLessThan(heights[0]!);
    expect(hero.height).toBeLessThan(21.5);
  });
});

describe('the Pashupatinath river on the printed page', () => {
  it('reads wash in the middle, then three stepped ghat stones going out, then paving', () => {
    const hw = 9;
    expect(riverBandAt(0, hw)).toBe('wash');
    expect(riverBandAt(hw * 0.99, hw)).toBe('wash');
    expect(riverBandAt(hw * 1.05, hw)).toBe('stoneDark');
    expect(riverBandAt(hw * 1.2, hw)).toBe('stone');
    expect(riverBandAt(hw * 1.4, hw)).toBe('stoneLit');
    expect(riverBandAt(hw * 1.6, hw)).toBeNull();
  });
});
