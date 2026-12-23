import { existsSync, readFileSync } from 'node:fs';
import { parseTileId } from '@ktm/geo';
import { Nav } from '@ktm/schema';
import { PATHS } from '../paths.ts';
import { validateTile } from '../validate/validate.ts';
import { paperHeroSlugs, paperHeroesOnTiles, validatePaperHero } from '../validate/hero.ts';

/** Neighbour nav from dist/tiles when that neighbour has been built; seams are checked only against built tiles. */
function neighborNav(id: string): Nav | undefined {
  const p = `${PATHS.tiles}/${id}/nav.json`;
  if (!existsSync(p)) return undefined;
  const r = Nav.safeParse(JSON.parse(readFileSync(p, 'utf8')));
  return r.success ? r.data : undefined;
}

/** Include every paper recipe in the validation result and the evidence for review. */
function reportHeroes(slugs: readonly string[], write: (line: string) => void): boolean {
  let ok = true;
  for (const slug of slugs) {
    const r = validatePaperHero(PATHS.world, slug);
    if (r.ok) write(`OK hero:${slug} paper.json`);
    else {
      ok = false;
      for (const e of r.errors) write(`ERR hero:${slug} ${e}`);
    }
  }
  return ok;
}

const USAGE = 'usage: bun run pipeline validate <tile> [<tile> ...]  |  bun run pipeline validate --heroes [<slug> ...]';

/** Validate the same tiles, seams and paper recipes for the command and for the pull request evidence. */
export async function validateTiles(ids: string[], write: (line: string) => void): Promise<boolean> {
  let ok = true;
  for (const id of ids) {
    parseTileId(id);
    const res = await validateTile(`${PATHS.tiles}/${id}`, { neighborNav });
    for (const w of res.warnings) write(`WARN ${id} ${w}`);
    if (res.ok) write(`OK ${id}`);
    else {
      ok = false;
      for (const e of res.errors) write(`ERR ${id} ${e}`);
    }
  }
  return reportHeroes(paperHeroesOnTiles(PATHS.world, ids), write) && ok;
}

/** Print the validation report and fail the command on any tile or paper recipe error. */
export async function run(args: string[]): Promise<void> {
  if (!args.length) throw new Error(USAGE);
  if (args[0] === '--heroes') {
    const slugs = args.length > 1 ? args.slice(1) : paperHeroSlugs(PATHS.world);
    if (!slugs.length) console.log('no paper heroes');
    if (!reportHeroes(slugs, console.log)) process.exit(1);
    return;
  }
  if (!await validateTiles(args, console.log)) process.exit(1);
}
