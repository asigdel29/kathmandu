import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { Hero, PaperRecipe } from '@ktm/schema';
import { heroTileAt } from '../commands/hero-tile.ts';

export interface HeroValidation { slug: string; ok: boolean; errors: string[] }

const issues = (e: { issues: { path: PropertyKey[]; message: string }[] }): string => e.issues.slice(0, 3).map((i) => `${i.path.map(String).join('.') || '(root)'}: ${i.message}`).join('; ');

/** The slugs of every hero folder under `worldDir/heroes` that carries a paper.json. */
export function paperHeroSlugs(worldDir: string): string[] {
  const dir = `${worldDir}/heroes`;
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((s) => existsSync(`${dir}/${s}/paper.json`)).sort();
}

/** The paper heroes whose tile (hero.json `tile`, else the tile its anchor falls in) is one of `tiles`. */
export function paperHeroesOnTiles(worldDir: string, tiles: readonly string[]): string[] {
  return paperHeroSlugs(worldDir).filter((slug) => {
    try {
      const h = JSON.parse(readFileSync(`${worldDir}/heroes/${slug}/hero.json`, 'utf8')) as { tile?: string; lat?: number; lon?: number };
      const tile = h.tile ?? (typeof h.lat === 'number' && typeof h.lon === 'number' ? heroTileAt(h.lat, h.lon) : undefined);
      return tile !== undefined && tiles.includes(tile);
    } catch { return true; } // a broken hero.json is reported by validatePaperHero
  });
}

/** world/heroes/<slug>/paper.json: valid JSON, a valid `PaperRecipe`, next to a valid hero.json of the same slug. */
export function validatePaperHero(worldDir: string, slug: string): HeroValidation {
  const errors: string[] = [];
  const dir = `${worldDir}/heroes/${slug}`;
  const read = (file: string): unknown => {
    try { return JSON.parse(readFileSync(`${dir}/${file}`, 'utf8')); } catch (e) { errors.push(`${file}: ${(e as Error).message}`); return undefined; }
  };
  if (!existsSync(`${dir}/paper.json`)) return { slug, ok: false, errors: ['no paper.json'] };
  const recipe = read('paper.json');
  if (recipe !== undefined) { const r = PaperRecipe.safeParse(recipe); if (!r.success) errors.push(`paper.json: ${issues(r.error)}`); }
  if (!existsSync(`${dir}/hero.json`)) errors.push('hero.json: missing');
  else {
    const hero = read('hero.json');
    if (hero !== undefined) {
      const h = Hero.safeParse(hero);
      if (!h.success) errors.push(`hero.json: ${issues(h.error)}`);
      else if (h.data.slug !== slug) errors.push(`hero.json: slug "${h.data.slug}" does not match the folder "${slug}"`);
    }
  }
  return { slug, ok: errors.length === 0, errors };
}
