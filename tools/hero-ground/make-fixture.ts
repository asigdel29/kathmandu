/**
 * Writes apps/game/src/world/heroGround.fixture.json: the heights around every paper landmark, as the game reads them
 * (with standing water cut), from the tiles that tools/world-pin/manifest.json names. Run it when a landmark is added or
 * moves, or when the pinned world changes: `bun tools/hero-ground/make-fixture.ts`.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { BASE_ELEVATION_M, HEIGHTMAP_N, parseTileId, tileId } from '../../packages/geo/src/index.ts';
import { Hero, PaperRecipe } from '../../packages/schema/src/index.ts';
import { paperHeroSlugs } from '../../packages/pipeline/src/validate/hero.ts';
import { HEIGHT_SCALE, inputsOf, patchOf, placeHero } from '../../apps/game/src/world/heroGround.ts';
import { cutUnderWater, heroWaters } from '../../apps/game/src/world/heroWater.ts';

const root = new URL('../../', import.meta.url).pathname;
const read = (file: string): unknown => JSON.parse(readFileSync(`${root}${file}`, 'utf8'));
const manifest = read('tools/world-pin/manifest.json') as { baseUrl: string; tiles: Record<string, { hash: string }> };
const heroes = paperHeroSlugs(`${root}world`).map((slug) => placeHero(Hero.parse(read(`world/heroes/${slug}/hero.json`)), PaperRecipe.parse(read(`world/heroes/${slug}/paper.json`))));
const water = heroWaters(Object.fromEntries(heroes.map((h) => [h.slug, h])));

const tiles = new Map<string, Promise<Float32Array>>();
/** The heights of one tile, fetched once. */
function tile(id: string): Promise<Float32Array> {
  let p = tiles.get(id);
  if (!p) {
    p = fetch(`${manifest.baseUrl}tiles/${id}/${manifest.tiles[id]!.hash}/height.f32`).then(async (r) => {
      if (!r.ok) throw new Error(`${id}: ${r.status}`);
      return cutUnderWater(id, new Float32Array(await r.arrayBuffer()), water);
    });
    tiles.set(id, p);
  }
  return p;
}

const out: Record<string, { col: number; row: number; n: number; heights: string }> = {};
const last = HEIGHTMAP_N - 1;
const north = parseTileId('x00_y00').j;
for (const h of heroes) {
  const patch = patchOf(h), data = new Int16Array(patch.n * patch.n);
  for (let r = 0; r < patch.n; r++) for (let c = 0; c < patch.n; c++) {
    const col = patch.col + c, row = patch.row + r;
    // tiles are numbered north, the grid's rows run south from the north edge of row 0
    const i = Math.floor(col / last), down = Math.floor(row / last);
    const height = await tile(tileId(i, north - down));
    data[r * patch.n + c] = Math.round((height[(row - down * last) * HEIGHTMAP_N + col - i * last]! - BASE_ELEVATION_M) * HEIGHT_SCALE);
  }
  out[h.slug] = { ...patch, heights: Buffer.from(data.buffer).toString('base64') };
}
const inputs = createHash('sha256').update(inputsOf(heroes, [...tiles.keys()], manifest)).digest('hex');
const patches = JSON.stringify(out).replaceAll('},', '},\n');
writeFileSync(`${root}apps/game/src/world/heroGround.fixture.json`, `{"inputs":"${inputs}",\n"tiles":${JSON.stringify([...tiles.keys()].sort())},\n"patches":${patches}}\n`);
console.log(`${heroes.length} landmarks, ${tiles.size} tiles`);
