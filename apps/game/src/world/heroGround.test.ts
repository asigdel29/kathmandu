/**
 * Guard: no landmark lies under the printed ground. For each paper landmark it prints the ground as the game does (the
 * contour relief over the heightfield) on a stored patch of heights, and fails where that ground stands over the
 * landmark's floor or over a part, or where a terrace's wall ends above the ground. The faults known today are listed with their sizes: the list can only get shorter.
 *
 * It does not judge a part with `ground: "fit"`. It judges only the centre of each other part. It judges nothing in
 * `dashrath-rangasala` and `taudaha`.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BASE_ELEVATION_M } from '@ktm/geo';
import { Hero, PaperRecipe } from '@ktm/schema';
import { paperHeroSlugs } from '../../../../packages/pipeline/src/validate/hero.ts';
import { reliefOf } from '../paper/page/contour.ts';
import { heroWaters, waterFlat } from './heroWater.ts';
import { CELL_M, gridOrigin, HEIGHT_SCALE, patchOf, placeHero, type Patch, type PlacedHero } from './heroGround.ts';

/** Ground this far over a floor or a part is a burial, m. */
const LIMIT_M = 0.3;
/** The spacing of the points a footprint is tried at, m. */
const SAMPLE_M = 2;

/**
 * Faults that exist today, from the terrain (issue #820): the share of the footprint under the ground (%), its greatest
 * depth (m), and how far the ground falls below the foot of a terrace wall (m). Lower or remove an entry when its
 * landmark gets better. Never add or raise one.
 */
const KNOWN: Record<string, { share: number; depth: number; open: number }> = {
  // a card layer stands over the floor
  boudhanath: { share: 9, depth: 0.8, open: 0 },
  budhanilkantha: { share: 2, depth: 2, open: 0 },
  'chobhar-gorge': { share: 14, depth: 2, open: 0 },
  dharahara: { share: 1, depth: 3.6, open: 0 },
  'garden-of-dreams': { share: 6, depth: 0.8, open: 0 },
  kasthamandap: { share: 77, depth: 2.5, open: 0 },
  pashupatinath: { share: 9, depth: 4, open: 0 },
  'tu-kirtipur': { share: 11, depth: 3.3, open: 0 },
  tundikhel: { share: 3, depth: 1.8, open: 0 }, // the README wants the layer behind the stage
  // parts at the anchor height on ground that rises (only the ktm README states the size of this fault)
  'ktm-durbar-square': { share: 0, depth: 4.7, open: 0 },
  'pashupati-ghats': { share: 0, depth: 0.4, open: 0 },
  'patan-durbar-square': { share: 0, depth: 1.6, open: 0 },
  // the ground also falls below the foot of the terrace walls
  'kirtipur-bagh-bhairav': { share: 0, depth: 0, open: 2.5 },
  swayambhunath: { share: 36, depth: 1.2, open: 5.9 },
};

/** Not judged: the game flattens its airfield by a rule that this test does not model. */
const NOT_MODELLED = ['tribhuvan-airport'];

const root = new URL('../../../../', import.meta.url);
const read = (file: string): unknown => JSON.parse(readFileSync(new URL(file, root), 'utf8'));
const fixture = read('apps/game/src/world/heroGround.fixture.json') as Record<string, Patch & { heights: string }>;
const worldDir = new URL('world', root).pathname;
const heroes = paperHeroSlugs(worldDir).map((slug) => placeHero(Hero.parse(read(`world/heroes/${slug}/hero.json`)), PaperRecipe.parse(read(`world/heroes/${slug}/paper.json`))));
const waters = heroWaters(Object.fromEntries(heroes.map((h) => [h.slug, h])));

/** The value of a n x n grid at a point in cells, planar on the two triangles of a cell, as the terrain is. */
function onGrid(f: ArrayLike<number>, n: number, x: number, z: number): number {
  const c = Math.min(Math.max(Math.floor(x), 0), n - 2), r = Math.min(Math.max(Math.floor(z), 0), n - 2), tx = x - c, tz = z - r;
  const a = r * n + c, b = a + 1, d = a + n, e = d + 1;
  return tx + tz <= 1 ? f[a]! + (f[b]! - f[a]!) * tx + (f[d]! - f[a]!) * tz : f[e]! + (f[d]! - f[e]!) * (1 - tx) + (f[b]! - f[e]!) * (1 - tz);
}

/** The smooth and the printed ground around one landmark, at a point of its frame (m over the page's base). */
function groundOf(h: PlacedHero): (x: number, z: number) => { smooth: number; drawn: number } {
  const p = fixture[h.slug]!, n = p.n, o = gridOrigin();
  const bytes = Buffer.from(p.heights, 'base64');
  const heights = Float32Array.from(new Int16Array(bytes.buffer, bytes.byteOffset, n * n), (v) => v / HEIGHT_SCALE);
  const flat = new Uint8Array((n + 2) * (n + 2));
  for (let r = -1; r <= n; r++) for (let c = -1; c <= n; c++) {
    if (waterFlat(waters, o.x + (p.col + c) * CELL_M, o.z + (p.row + r) * CELL_M)) flat[(r + 1) * (n + 2) + c + 1] = 1;
  }
  const relief = reliefOf({ h: heights, height: heights.map((v) => v + BASE_ELEVATION_M), neighbours: [], n, cellM: CELL_M, flat });
  return (x, z) => {
    const [wx, wz] = h.world(x, z), gx = (wx - o.x) / CELL_M - p.col, gz = (wz - o.z) / CELL_M - p.row;
    const smooth = onGrid(heights, n, gx, gz), page = onGrid(relief.pageY, n, gx, gz);
    const card = relief.hasHill && onGrid(relief.psi, n, gx, gz) >= 0 ? relief.step * Math.round(smooth / relief.step) : -Infinity;
    return { smooth, drawn: Math.max(card, page) };
  };
}

/** Whether a point is inside a ring. */
function within(x: number, z: number, ring: readonly [number, number][]): boolean {
  return ring.reduce((odd, [ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length]!;
    return (az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax ? !odd : odd;
  }, false);
}

/**
 * How much of a landmark the printed ground covers. A terrace is covered where the ground stands over its lid; a page
 * follows the smooth ground and is covered where a card stands over that. A part that is not fitted to the ground is
 * covered where the ground stands over its foot. A terrace is open where the ground on its outline lies under the foot
 * of its walls.
 */
function faults(h: PlacedHero): { share: number; depth: number; open: number } {
  const ground = groundOf(h), site = h.paper.site;
  const lid = ground(0, 0).smooth + (site?.kind === 'terrace' ? site.height : 0);
  let points = 0, under = 0, depth = 0;
  if (site && site.kind !== 'none') {
    const xs = h.footprint.map(([x]) => x), zs = h.footprint.map(([, z]) => z);
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += SAMPLE_M) for (let z = Math.min(...zs); z <= Math.max(...zs); z += SAMPLE_M) {
      if (!within(x, z, h.footprint)) continue;
      const g = ground(x, z), over = g.drawn - (site.kind === 'terrace' ? lid : g.smooth);
      points++;
      if (over > LIMIT_M) { under++; depth = Math.max(depth, over); }
    }
  }
  const parts = h.paper.kit === 'ensemble' ? h.paper.params.parts : [];
  for (const part of parts) {
    if (part.ground === 'fit' || (part.kit === 'plinth' && part.params.fit === 'ground')) continue;
    const over = ground(part.at[0], part.at[1]).drawn - (lid + (part.baseY ?? 0));
    if (over > LIMIT_M) depth = Math.max(depth, over);
  }
  let open = 0;
  if (site?.kind === 'terrace') h.footprint.forEach(([ax, az], i) => {
    const [bx, bz] = h.footprint[(i + 1) % h.footprint.length]!, steps = Math.ceil(Math.hypot(bx - ax, bz - az) / SAMPLE_M);
    for (let k = 0; k < steps; k++) {
      const over = lid - site.below - ground(ax + ((bx - ax) * k) / steps, az + ((bz - az) * k) / steps).drawn;
      if (over > LIMIT_M) open = Math.max(open, over);
    }
  });
  const tenth = (v: number) => Math.ceil(v * 10) / 10;
  return { share: points ? Math.round((100 * under) / points) : 0, depth: tenth(depth), open: tenth(open) };
}

describe('no landmark is under the printed ground or open below', () => {
  it('has a patch of heights that still covers every landmark', () => {
    for (const h of heroes) {
      const p = fixture[h.slug], need = patchOf(h);
      expect(p, `${h.slug}: run bun tools/hero-ground/make-fixture.ts`).toBeDefined();
      expect([need.col >= p!.col, need.row >= p!.row, need.col + need.n <= p!.col + p!.n, need.row + need.n <= p!.row + p!.n], `${h.slug} moved: run bun tools/hero-ground/make-fixture.ts`).toEqual([true, true, true, true]);
    }
  });

  it.each(heroes.filter((h) => !NOT_MODELLED.includes(h.slug)))('$slug', (h) => {
    const found = faults(h), known = KNOWN[h.slug] ?? { share: 0, depth: 0, open: 0 };
    const report = `${h.slug}: ${JSON.stringify(found)}`;
    expect(found.depth, `${report}: under the ground`).toBeLessThanOrEqual(known.depth);
    expect(found.open, `${report}: a terrace wall ends above the ground`).toBeLessThanOrEqual(known.open);
    expect(found.share, `${report}: under the ground`).toBeLessThanOrEqual(known.share);
    if (KNOWN[h.slug]) expect(found.depth + found.open, `${h.slug} is no longer at fault: remove it from KNOWN`).toBeGreaterThan(0);
  });

  it('lists only landmarks that exist', () => {
    const slugs = heroes.map((h) => h.slug);
    for (const slug of [...Object.keys(KNOWN), ...NOT_MODELLED]) expect(slugs).toContain(slug);
  });
});
