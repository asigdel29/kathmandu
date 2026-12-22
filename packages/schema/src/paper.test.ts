import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PaperRecipe } from './paper.ts';

const ensemble = (part: Record<string, unknown>) => ({ version: 1, kit: 'ensemble', seed: 3, params: { parts: [part] } });
const PAGODA = { kit: 'pagoda', at: [10, -4], params: { width: 8, tiers: 2, storeyHeight: 3 } };
const STAIR = { kit: 'plinth', at: [0, 12], params: { steps: 6, width: 3 } };

describe('ensemble part ground', () => {
  it('is absent when a recipe does not name it: the part stands at the anchor as before', () => {
    const r = PaperRecipe.parse(ensemble(PAGODA));
    if (r.kit !== 'ensemble') throw new Error('kit');
    const part = r.params.parts[0]!;
    expect('ground' in part).toBe(false);
    expect('fitTo' in part).toBe(false);
    expect('baseY' in part).toBe(false);
  });
  it('takes anchor, fit with a level to fit to, and a baseY offset', () => {
    for (const extra of [{ ground: 'anchor' }, { ground: 'fit' }, { ground: 'fit', fitTo: 'low' }, { ground: 'fit', fitTo: 'mid' }, { ground: 'fit', fitTo: 'high', baseY: -0.3 }, { baseY: 1.5 }]) {
      expect(PaperRecipe.safeParse(ensemble({ ...PAGODA, ...extra })).success, JSON.stringify(extra)).toBe(true);
    }
    expect(PaperRecipe.safeParse(ensemble({ ...STAIR, ground: 'fit', fitTo: 'high' })).success).toBe(true);
  });
  it('rejects an unknown mode, fitTo without fit, a baseY out of range', () => {
    expect(PaperRecipe.safeParse(ensemble({ ...PAGODA, ground: 'float' })).success).toBe(false);
    const noFit = PaperRecipe.safeParse(ensemble({ ...PAGODA, fitTo: 'high' }));
    expect(noFit.success).toBe(false);
    expect(noFit.error?.issues[0]?.path.join('.')).toBe('params.parts.0.fitTo');
    expect(PaperRecipe.safeParse(ensemble({ ...PAGODA, baseY: 40 })).success).toBe(false);
  });
  it('survives the manifest: the recipe the pipeline writes parses to itself in the game loader', () => {
    const once = PaperRecipe.parse(ensemble({ ...PAGODA, ground: 'fit', fitTo: 'mid', baseY: 0.25 }));
    expect(PaperRecipe.parse(JSON.parse(JSON.stringify(once)))).toEqual(once);
  });
  it('rejects a ground fit or a baseY on a stair that is already fitted to the ground', () => {
    const fitted = { ...STAIR, params: { ...STAIR.params, fit: 'ground' } };
    expect(PaperRecipe.safeParse(ensemble({ ...fitted, ground: 'fit' })).success).toBe(false);
    expect(PaperRecipe.safeParse(ensemble({ ...fitted, baseY: 0.5 })).success).toBe(false);
    expect(PaperRecipe.safeParse(ensemble({ ...fitted, ground: 'anchor' })).success).toBe(true);
  });
});

describe('site water', () => {
  const withSite = (site: Record<string, unknown>) => ({ ...ensemble(PAGODA), site });
  it('is absent when a recipe does not name it, on every site default', () => {
    for (const site of [undefined, { kind: 'page' }, { kind: 'terrace', height: 0.5 }]) {
      const r = PaperRecipe.parse(site ? withSite(site) : ensemble(PAGODA));
      expect('water' in r.site, JSON.stringify(site)).toBe(false);
    }
  });
  it('takes a surface elevation, with or without its own outline, on any site kind', () => {
    const ring = [[0, 0], [30, 0], [30, 20], [0, 20]];
    for (const site of [{ water: { elevation: 1391.5 } }, { kind: 'none', water: { elevation: 1391.5, ring } }, { kind: 'page', water: { elevation: 1400 } }]) {
      const r = PaperRecipe.safeParse(withSite(site));
      expect(r.success, JSON.stringify(site)).toBe(true);
    }
    const r = PaperRecipe.parse(withSite({ water: { elevation: 1391.5, ring } }));
    expect(r.site.water).toEqual({ elevation: 1391.5, ring });
    expect(PaperRecipe.parse(JSON.parse(JSON.stringify(r)))).toEqual(r);
  });
  it('rejects water with no elevation, an outline of two points, an unknown key, an elevation off the valley', () => {
    for (const water of [{}, { elevation: 1391, ring: [[0, 0], [1, 1]] }, { elevation: 1391, depth: 2 }, { elevation: 12 }, { elevation: 9000 }]) {
      expect(PaperRecipe.safeParse(withSite({ water })).success, JSON.stringify(water)).toBe(false);
    }
  });
  it('lets a lake stand with no parts, and nothing else', () => {
    const lake = { version: 1, kit: 'ensemble', seed: 3, site: { kind: 'none', water: { elevation: 1391 } }, params: { parts: [] } };
    expect(PaperRecipe.safeParse(lake).success).toBe(true);
    const dry = PaperRecipe.safeParse({ ...lake, site: { kind: 'page' } });
    expect(dry.success).toBe(false);
    expect(dry.error?.issues[0]?.path.join('.')).toBe('params.parts');
  });
  it('takes islands standing out of the water, and leaves them out when not given', () => {
    const islet = { ring: [[30, -60], [40, -60], [40, -50], [30, -50]], height: 0.6 };
    const r = PaperRecipe.parse(withSite({ water: { elevation: 1391, islands: [islet] } }));
    expect(r.site.water?.islands).toEqual([islet]);
    expect('islands' in PaperRecipe.parse(withSite({ water: { elevation: 1391 } })).site.water!).toBe(false);
    for (const bad of [{ ...islet, height: 9 }, { ...islet, height: -1 }, { ring: [[0, 0], [1, 1]], height: 0.5 }, { ...islet, tree: true }, { ring: islet.ring }]) {
      expect(PaperRecipe.safeParse(withSite({ water: { elevation: 1391, islands: [bad] } })).success, JSON.stringify(bad)).toBe(false);
    }
  });
});

describe('the heroes in world/heroes', () => {
  const dir = fileURLToPath(new URL('../../../world/heroes/', import.meta.url));
  const slugs = readdirSync(dir).filter((s) => existsSync(`${dir}${s}/paper.json`));
  it('have recipes', () => expect(slugs.length).toBeGreaterThan(5));
  it('parse with no part ground set unless the recipe opts in', () => {
    for (const slug of slugs) {
      const raw = JSON.parse(readFileSync(`${dir}${slug}/paper.json`, 'utf8')) as { kit: string; params: { parts?: Record<string, unknown>[] } };
      const r = PaperRecipe.parse(raw);
      if (r.kit !== 'ensemble') continue;
      r.params.parts.forEach((p, i) => {
        const asked = raw.params.parts![i]!;
        for (const k of ['ground', 'fitTo', 'baseY'] as const) expect(k in p, `${slug} part ${i} ${k}`).toBe(k in asked);
      });
    }
  });
  it('parse with no site water unless the recipe opts in', () => {
    for (const slug of slugs) {
      const raw = JSON.parse(readFileSync(`${dir}${slug}/paper.json`, 'utf8')) as { site?: Record<string, unknown> };
      expect('water' in PaperRecipe.parse(raw).site, slug).toBe('water' in (raw.site ?? {}));
    }
  });
});
