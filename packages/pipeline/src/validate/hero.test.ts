import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { paperHeroSlugs, paperHeroesOnTiles, validatePaperHero } from './hero.ts';

const HERO = { slug: 'temple', name: 'Temple', tier: 'A', lat: 27.7043, lon: 85.307, footprint: [[85.3069, 27.7042], [85.3071, 27.7042], [85.3071, 27.7044]] };
const RECIPE = { version: 1, kit: 'stupa', seed: 1, scale: 0.5, params: { radius: 10, domeHeight: 8, harmika: 5, spireHeight: 9 } };

function world(files: Record<string, unknown>): string {
  const dir = mkdtempSync(`${tmpdir()}/ktm-world-`);
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(`${dir}/${path.split('/').slice(0, -1).join('/')}`, { recursive: true });
    writeFileSync(`${dir}/${path}`, typeof body === 'string' ? body : JSON.stringify(body));
  }
  return dir;
}

describe('validatePaperHero', () => {
  it('accepts a recipe beside its hero.json', () => {
    const dir = world({ 'heroes/temple/hero.json': HERO, 'heroes/temple/paper.json': RECIPE });
    expect(validatePaperHero(dir, 'temple')).toEqual({ slug: 'temple', ok: true, errors: [] });
  });
  it('names the field that fails the schema', () => {
    const dir = world({ 'heroes/temple/hero.json': HERO, 'heroes/temple/paper.json': { ...RECIPE, params: { ...RECIPE.params, radius: -2 } } });
    const r = validatePaperHero(dir, 'temple');
    expect(r.ok).toBe(false);
    expect(r.errors[0]).toMatch(/paper\.json: params\.radius/);
  });
  it('rejects a plinth whose rise is over an eighth of the 1.7 m hero', () => {
    const dir = world({ 'heroes/temple/hero.json': HERO, 'heroes/temple/paper.json': { ...RECIPE, plinth: { steps: 5, width: 3, rise: 0.4 } } });
    expect(validatePaperHero(dir, 'temple').errors.join(' ')).toMatch(/plinth\.rise/);
  });
  it('accepts an ensemble part fitted to the ground and names a fitTo without the fit', () => {
    const part = { kit: 'pagoda', at: [4, 2], params: { width: 6, tiers: 2, storeyHeight: 3 } };
    const ens = (extra: Record<string, unknown>) => ({ version: 1, kit: 'ensemble', seed: 2, params: { parts: [{ ...part, ...extra }] } });
    expect(validatePaperHero(world({ 'heroes/temple/hero.json': HERO, 'heroes/temple/paper.json': ens({ ground: 'fit', fitTo: 'high', baseY: -0.2 }) }), 'temple').ok).toBe(true);
    const r = validatePaperHero(world({ 'heroes/temple/hero.json': HERO, 'heroes/temple/paper.json': ens({ fitTo: 'high' }) }), 'temple');
    expect(r.ok).toBe(false);
    expect(r.errors[0]).toMatch(/params\.parts\.0\.fitTo/);
  });
  it('reports invalid JSON, a missing hero.json and a slug that differs from the folder', () => {
    expect(validatePaperHero(world({ 'heroes/temple/hero.json': HERO, 'heroes/temple/paper.json': '{nope' }), 'temple').errors[0]).toMatch(/^paper\.json:/);
    expect(validatePaperHero(world({ 'heroes/temple/paper.json': RECIPE }), 'temple').errors).toContain('hero.json: missing');
    expect(validatePaperHero(world({ 'heroes/other/hero.json': HERO, 'heroes/other/paper.json': RECIPE }), 'other').errors[0]).toMatch(/does not match the folder/);
  });
});

describe('paper hero lookup', () => {
  const dir = world({ 'heroes/temple/hero.json': { ...HERO, tile: 'x14_y17' }, 'heroes/temple/paper.json': RECIPE, 'heroes/old/hero.json': { ...HERO, slug: 'old' } });
  it('lists only heroes with a recipe', () => expect(paperHeroSlugs(dir)).toEqual(['temple']));
  it('finds the paper heroes on given tiles', () => {
    expect(paperHeroesOnTiles(dir, ['x14_y17'])).toEqual(['temple']);
    expect(paperHeroesOnTiles(dir, ['x01_y01'])).toEqual([]);
  });
});
