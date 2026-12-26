/**
 * Guard: no landmark lies under the printed ground. For each paper landmark it prints the ground as the game does (the
 * contour relief over the heightfield) on a stored patch of heights, builds the landmark on it, and fails where that
 * ground stands over the landmark's floor or over a part, or where a terrace's wall ends above the ground. The faults
 * known today are listed with their sizes, and the list can only get shorter. It judges only the pieces of an ensemble
 * and the site: the single body of another kit is not judged.
 */
import { WALKER } from '../physics/walker.ts';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BASE_ELEVATION_M } from '@ktm/geo';
import { Hero, PaperRecipe } from '@ktm/schema';
import { paperHeroSlugs } from '../../../../packages/pipeline/src/validate/hero.ts';
import { buildPaperHero } from '../paper/landmarks/index.ts';
import { fakePaper } from '../paper/landmarks/testkit.ts';
import { reliefOf } from '../paper/page/contour.ts';
import { heroWaters, waterFlat } from './heroWater.ts';
import { landmarkGround } from './roadFlat.ts';
import { CELL_M, gridOrigin, HEIGHT_SCALE, inputsOf, patchOf, placeHero, type Patch, type PlacedHero } from './heroGround.ts';

/** Ground this far over a floor or a part is a burial, m. */
const LIMIT_M = 0.3;
/** The spacing of the points a footprint is tried at, m. */
const SAMPLE_M = 2;

/** A fault that exists today: what was measured, and the reason with its issue. */
interface Known { share: number; depth: number; open: number; why: string }

/**
 * The share of the footprint under the ground (%), the greatest depth of a floor or a part under it (m), and how far the
 * ground falls below the foot of a terrace wall (m). An entry that is better than its numbers fails too: lower it.
 */
const KNOWN: Record<string, Known> = {
  bajrayogini: { share: 0, depth: 1.7, open: 0, why: '#826: the ground rises over one side of a piece' },
  bungamati: { share: 0, depth: 1.7, open: 0, why: '#826: the ground rises over one side of a piece' },
  'dashrath-rangasala': { share: 0, depth: 0.8, open: 0, why: '#826: the ground rises over one side of a piece' },
  'kaiser-mahal': { share: 0, depth: 0.8, open: 0, why: '#826: the ground rises over one side of a piece' },
  nyatapola: { share: 0, depth: 0.8, open: 0, why: '#826: the ground rises over one side of a piece' },
  'rani-pokhari': { share: 0, depth: 0.4, open: 0, why: '#826: the ground rises over one side of a piece' },
  'shahid-gate': { share: 0, depth: 1.9, open: 0, why: '#826: the ground rises over one side of a piece' },
  'singha-durbar': { share: 0, depth: 4, open: 0, why: '#826: the ground rises over one side of a piece' },
  boudhanath: { share: 9, depth: 0.8, open: 0, why: '#826: a card layer stands over the floor' },
  pashupatinath: { share: 9, depth: 4, open: 0, why: '#826: a card layer stands over the floor' },
  'chobhar-gorge': { share: 14, depth: 2, open: 0, why: '#826: a card layer stands over the floor' },
  dharahara: { share: 0, depth: 0.5, open: 0, why: '#826: the ground rises over one side of a piece' },
  'garden-of-dreams': { share: 6, depth: 0.8, open: 0, why: '#826: a card layer stands over the floor' },
  'tu-kirtipur': { share: 11, depth: 3.3, open: 0, why: '#826: a card layer stands over the floor' },
  tundikhel: { share: 3, depth: 1.8, open: 0, why: '#826: the README wants the layer behind the stage' },
  'pashupati-ghats': { share: 0, depth: 0.5, open: 0, why: '#826: platforms at fixed heights on a bank that falls' },
  swayambhunath: { share: 36, depth: 1.2, open: 0, why: '#826: a card layer stands over the floor' },
};

/** Not judged: the game flattens its airfield by a rule that this test does not model. */
const NOT_MODELLED = ['tribhuvan-airport'];

const root = new URL('../../../../', import.meta.url);
const read = (file: string): unknown => JSON.parse(readFileSync(new URL(file, root), 'utf8'));
const stored = read('apps/game/src/world/heroGround.fixture.json') as { inputs: string; tiles: string[]; patches: Record<string, Patch & { heights: string }> };
const fixture = stored.patches;
const worldDir = new URL('world', root).pathname;
const heroes = paperHeroSlugs(worldDir).map((slug) => placeHero(Hero.parse(read(`world/heroes/${slug}/hero.json`)), PaperRecipe.parse(read(`world/heroes/${slug}/paper.json`))));
const marks = landmarkGround(Object.fromEntries(heroes.map((h) => [h.slug, h])) as unknown as Parameters<typeof landmarkGround>[0]);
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
    const x = o.x + (p.col + c) * CELL_M, z = o.z + (p.row + r) * CELL_M;
    // as the game: 2 where a landmark asks for smooth ground, else 1 for standing water
    flat[(r + 1) * (n + 2) + c + 1] = marks(x, z) === 'smooth' ? 2 : waterFlat(waters, x, z) ? 1 : 0;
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

/** The height over its foot of an exact stair's tread at a point of the hero's frame, m; 0 for each other part. */
function treadAt(part: { kit: string; params: object }, piece: THREE.Object3D, point: THREE.Vector3): number {
  const { steps, rise = 0.17, run = 0.9, headingDeg, fit } = part.params as { steps?: number; rise?: number; run?: number; headingDeg?: number; fit?: string };
  if (part.kit !== 'plinth' || steps === undefined || headingDeg === undefined || fit === 'ground') return 0;
  const heading = (headingDeg * Math.PI) / 180, climb = new THREE.Vector3(Math.sin(heading), 0, -Math.cos(heading)).applyQuaternion(piece.quaternion);
  const along = (point.x - piece.position.x) * climb.x + (point.z - piece.position.z) * climb.z;
  return Math.min(steps, Math.max(0, Math.floor(along / (run * piece.scale.x)) + 1)) * rise * piece.scale.y;
}

/**
 * How far the printed ground stands over each tread of an exact stair, m, at five points across it. A grid over the plan
 * alone has its points about ten treads apart on a long flight, so a card edge between two of them is not seen.
 */
function treadDepths(part: { kit: string; params: object }, piece: THREE.Object3D, ground: ReturnType<typeof groundOf>, base: number): number[] {
  const { steps, rise = 0.17, run = 0.9, width = 0, headingDeg, fit } = part.params as { steps?: number; rise?: number; run?: number; width?: number; headingDeg?: number; fit?: string };
  if (part.kit !== 'plinth' || steps === undefined || headingDeg === undefined || fit === 'ground') return [];
  const heading = (headingDeg * Math.PI) / 180, climb = new THREE.Vector3(Math.sin(heading), 0, -Math.cos(heading)).applyQuaternion(piece.quaternion);
  return Array.from({ length: steps * 5 }, (_, i) => {
    const tread = Math.floor(i / 5), along = (tread + 0.5) * run * piece.scale.x, across = ((i % 5) / 4 - 0.5) * width * piece.scale.x;
    const x = piece.position.x + climb.x * along - climb.z * across, z = piece.position.z + climb.z * along + climb.x * across;
    return ground(x, z).drawn - base - piece.position.y - (tread + 1) * rise * piece.scale.y;
  });
}

/**
 * The deepest that a part of an ensemble lies under the printed ground, m, on a grid of points over its plan. A part that
 * is fitted to the low or the middle of its ground, and a stair that follows it, sink into the higher side by design:
 * for them only ground over the whole plan counts. For each other part the highest ground over its plan counts, and
 * on a stair the ground counts against the tread that it stands under, so a flight on a slope is judged tread by tread.
 */
function partDepth(h: PlacedHero, ground: ReturnType<typeof groundOf>, base: number): number {
  if (h.paper.kit !== 'ensemble') return 0;
  const parts = h.paper.params.parts;
  const built = buildPaperHero(h.paper, { paper: fakePaper(), footprint: h.footprint, heightAt: (x, z) => ground(x, z).smooth - base });
  // the pieces are the last children of the hero's group, in the recipe's order
  const pieces = built.group.children.slice(-parts.length);
  let depth = 0;
  parts.forEach((part, i) => {
    const piece = pieces[i]!, flat = piece.clone();
    flat.position.set(0, 0, 0); flat.rotation.set(0, 0, 0); flat.scale.setScalar(1); flat.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(flat), point = new THREE.Vector3();
    piece.updateMatrix();
    const over: number[] = [];
    for (let a = 0; a <= 4; a++) for (let c = 0; c <= 4; c++) {
      point.set(box.min.x + ((box.max.x - box.min.x) * a) / 4, 0, box.min.z + ((box.max.z - box.min.z) * c) / 4).applyMatrix4(piece.matrix);
      over.push(ground(point.x, point.z).drawn - base - piece.position.y - treadAt(part, piece, point));
    }
    const sinks = (part.ground === 'fit' && part.fitTo !== 'high') || (part.kit === 'plinth' && part.params.fit === 'ground');
    over.push(...treadDepths(part, piece, ground, base));
    const found = sinks ? Math.min(...over) : Math.max(...over);
    if (found > LIMIT_M) depth = Math.max(depth, found);
  });
  return depth;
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
  depth = Math.max(depth, partDepth(h, ground, ground(0, 0).smooth));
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

/**
 * Stairs (by part number) that do not meet the rule below, under #826. None of them is from a change to the ground fit: most
 * lead to no walk surface (the stands of the stadium), some start over the ground, some run under it, and the dais at Patan is
 * under its temple.
 */
const KNOWN_STAIRS: Record<string, number[]> = {
  budhanilkantha: [0],
  'dashrath-rangasala': Array.from({ length: 22 }, (_, i) => i),
  dharahara: [11],
  'garden-of-dreams': [4],
  mahankal: [2],
  'patan-durbar-square': [4],
  'singha-durbar': [1],
};

describe('no landmark is under the printed ground or open below', () => {
  it('has a patch of heights that still covers every landmark', () => {
    for (const h of heroes) {
      const p = fixture[h.slug], need = patchOf(h);
      expect(p, `${h.slug}: run bun tools/hero-ground/make-fixture.ts`).toBeDefined();
      expect([need.col >= p!.col, need.row >= p!.row, need.col + need.n <= p!.col + p!.n, need.row + need.n <= p!.row + p!.n], `${h.slug} moved: run bun tools/hero-ground/make-fixture.ts`).toEqual([true, true, true, true]);
    }
  });

  it('was made from the pinned world and the landmarks as they are', () => {
    const manifest = read('tools/world-pin/manifest.json') as { tiles: Record<string, { hash: string }> };
    const inputs = createHash('sha256').update(inputsOf(heroes, stored.tiles, manifest)).digest('hex');
    expect(inputs, 'run bun tools/hero-ground/make-fixture.ts').toBe(stored.inputs);
  });

  // a landmark is built to be judged: a large one takes seconds on a loaded machine
  it.each(heroes.filter((h) => !NOT_MODELLED.includes(h.slug)))('$slug', { timeout: 60_000 }, (h) => {
    const found = faults(h), known = KNOWN[h.slug], limit = known ?? { share: 0, depth: 0, open: 0 };
    const report = `${h.slug}: ${JSON.stringify(found)}`;
    expect(found.depth, `${report}: under the ground`).toBeLessThanOrEqual(limit.depth);
    expect(found.open, `${report}: a terrace wall ends above the ground`).toBeLessThanOrEqual(limit.open);
    expect(found.share, `${report}: under the ground`).toBeLessThanOrEqual(limit.share);
    if (!known) return;
    expect(found.depth + found.open, `${report}: nothing is at fault, remove the entry from KNOWN`).toBeGreaterThan(0);
    for (const key of ['depth', 'open'] as const) expect(limit[key] - found[key], `${report}: better than KNOWN, lower the entry`).toBeLessThanOrEqual(0.1 + 1e-9);
    expect(found.share, `${report}: better than KNOWN, lower the entry`).toBe(limit.share);
  });

  // The walker's body touches the second riser before he stands on the first: both together must be within one step of the floor.
  it.each(heroes.filter((h) => h.paper.kit === 'ensemble'))('$slug: each stair starts on the ground and ends on a platform', { timeout: 60_000 }, (h) => {
    if (h.paper.kit !== 'ensemble') return;
    const ground = groundOf(h), base = ground(0, 0).smooth, parts = h.paper.params.parts;
    const built = buildPaperHero(h.paper, { paper: fakePaper(), footprint: h.footprint, heightAt: (x, z) => ground(x, z).smooth - base });
    const pieces = built.group.children.slice(-parts.length), found: string[] = [];
    parts.forEach((part, i) => {
      if (part.kit !== 'plinth' || part.params.headingDeg === undefined || part.params.fit === 'ground') return;
      const piece = pieces[i]!, { steps, rise = 0.17, run = 0.9, headingDeg } = part.params;
      const heading = (headingDeg * Math.PI) / 180, climb = new THREE.Vector3(Math.sin(heading), 0, -Math.cos(heading)).applyQuaternion(piece.quaternion);
      const foot = piece.position, top = foot.y + steps * rise * piece.scale.y, near = Math.min(0.3, 0.6 * run * piece.scale.x), past = steps * run * piece.scale.x + near;
      // the floor before the foot: the ground, or a terrace or a lower flight that the stair starts from; a probe stays
      // inside one tread of a steep stair
      const before = built.heightAt?.(foot.x - climb.x * near, foot.z - climb.z * near) ?? -Infinity;
      const gap = foot.y - Math.max(ground(foot.x, foot.z).smooth - base, before);
      const platform = built.heightAt?.(foot.x + climb.x * past, foot.z + climb.z * past) ?? -Infinity;
      // judged for each stair by itself: a known depth of another part would hide it in the landmark's one number
      const under = Math.max(...treadDepths(part, piece, ground, base));
      found.push(`${i}:${under > LIMIT_M ? 'under ' + under.toFixed(1) + ' ' : ''}${gap > WALKER.step - 2 * rise * piece.scale.y ? 'foot ' + gap.toFixed(1) : ''}${Math.abs(top - platform) > 0.25 ? ' top ' + (top - platform).toFixed(1) : ''}`);
    });
    const bad = found.filter((f) => !f.endsWith(':'));
    expect(bad.map((f) => Number(f.split(':')[0])), `${h.slug}: ${bad.join(', ')}`).toEqual(KNOWN_STAIRS[h.slug] ?? []);
  });

  it('lists only landmarks that exist', () => {
    const slugs = heroes.map((h) => h.slug);
    for (const slug of [...Object.keys(KNOWN), ...Object.keys(KNOWN_STAIRS), ...NOT_MODELLED]) expect(slugs).toContain(slug);
  });
});
