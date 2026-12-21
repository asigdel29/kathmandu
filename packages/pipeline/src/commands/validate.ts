import { existsSync, readFileSync } from 'node:fs';
import { parseTileId } from '@ktm/geo';
import { Nav } from '@ktm/schema';
import { PATHS } from '../paths.ts';
import { validateTile } from '../validate/validate.ts';
import { paperHeroSlugs, paperHeroesOnTiles, validatePaperHero } from '../validate/hero.ts';

/** Neighbour nav from dist/tiles when that neighbour has been built; seams are checked only against built tiles. */
export function neighborNav(id: string): Nav | undefined {
  const p = `${PATHS.tiles}/${id}/nav.json`;
  if (!existsSync(p)) return undefined;
  const r = Nav.safeParse(JSON.parse(readFileSync(p, 'utf8')));
  return r.success ? r.data : undefined;
}

/** Print the result of each paper recipe check; true when every one passed. */
function reportHeroes(slugs: readonly string[]): boolean {
  let ok = true;
  for (const slug of slugs) {
    const r = validatePaperHero(PATHS.world, slug);
    if (r.ok) console.log(`OK hero:${slug} paper.json`);
    else { ok = false; for (const e of r.errors) console.log(`ERR hero:${slug} ${e}`); }
  }
  return ok;
}

const USAGE = 'usage: bun run pipeline validate <tile> [<tile> ...]  |  bun run pipeline validate --heroes [<slug> ...]';

export async function run(args: string[]): Promise<void> {
  if (!args.length) throw new Error(USAGE);
  if (args[0] === '--heroes') {
    const slugs = args.length > 1 ? args.slice(1) : paperHeroSlugs(PATHS.world);
    if (!slugs.length) { console.log('no paper heroes'); return; }
    if (!reportHeroes(slugs)) process.exit(1);
    return;
  }
  let failed = false;
  for (const id of args) {
    parseTileId(id);
    const res = await validateTile(`${PATHS.tiles}/${id}`, { neighborNav });
    for (const w of res.warnings) console.log(`WARN ${id} ${w}`);
    if (res.ok) console.log(`OK ${id}`);
    else { failed = true; for (const e of res.errors) console.log(`ERR ${id} ${e}`); }
  }
  // the paper recipes of the heroes standing on these tiles
  if (!reportHeroes(paperHeroesOnTiles(PATHS.world, args))) failed = true;
  if (failed) process.exit(1);
}
