/**
 * Builds a hero from its paper recipe (world/heroes/<slug>/paper.json): the kit, its parameters, the seed of its prints and its accents,
 * on the ground its footprint describes. Lengths in the recipe are surveyed metres; `scale` is a toy-scale factor (1 = true size; every hero ships at 1, so a stupa rises over the houses round it as the real one does; a smaller
 * value shrinks the landmark and its ground about the anchor); the stair and the ensemble placements stay surveyed.
 */
import * as THREE from 'three';
import type { EnsemblePart, PaperRecipe } from '@ktm/schema';
import type { PaperTextures } from '../lib/paperkit-3d.js';
import { lion, column } from './ensemble.ts';
import { facade } from './facade.ts';
import { baseRing, fitGround, planSamples, skirt, withSkirt, SKIRT_EMBED_M, SKIRT_MIN_M } from './ground.ts';
import { countMeshes } from './common.ts';
import type { Pt } from './geometry.ts';
import { pagoda } from './pagoda.ts';
import { plinth } from './plinth.ts';
import { shikhara } from './shikhara.ts';
import { site } from './site.ts';
import { stupa } from './stupa.ts';
import { waterSheet } from './water.ts';
import type { KitContext, Landmark, Solid } from './types.ts';

export interface BuildContext {
  paper: PaperTextures;
  /** The hero.json footprint ring in the hero's frame, metres [x east, z south]. */
  footprint?: Pt[];
  /** Ground height over the anchor at a point in the hero's frame (the printed page follows it). */
  heightAt?: (x: number, z: number) => number;
  /** The ground at the anchor, m above sea level (what `site.water.elevation` is measured against); no water is drawn without it. */
  anchorHeight?: number;
}

export interface PaperHero {
  group: THREE.Group;
  /** Tallest point over the anchor, m. */
  height: number;
  stats: Record<string, number>;
  /** Walk surface over the anchor (a terrace top, a stair tread) at a point in the hero's frame; null where there is none. */
  heightAt(x: number, z: number): number | null;
  /** Solid volumes (a convex ring in the hero frame, the height it stands to over the anchor) the walk must stop at. */
  solids: Solid[];
}

const CARD_THICKNESS_M = 0.06;
const DEG = Math.PI / 180;

function place(lm: Landmark, x: number, y: number, z: number, yawDeg = 0, scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.add(lm.group);
  g.position.set(x, y, z); g.rotation.y = -yawDeg * DEG; g.scale.setScalar(scale);
  return g;
}

/** Build one ensemble part (or the recipe's own kit) as a landmark piece in its own frame. */
function buildPart(part: EnsemblePart | { kit: 'stupa' | 'pagoda' | 'shikhara'; params: unknown }, ctx: KitContext, S: number): Landmark {
  switch (part.kit) {
    case 'pagoda': {
      const p = (part as Extract<EnsemblePart, { kit: 'pagoda' }>).params;
      return pagoda({ w: p.width * S, d: (p.depth ?? p.width) * S }, p.tiers, { ...ctx, storeyHeight: p.storeyHeight * S, taper: p.taper, shrink: p.shrink, overhang: p.overhang * S, gilt: p.gilt, body: p.body, finial: p.finial * S,
        podium: p.podium ? { levels: p.podium.levels, rise: p.podium.rise * S, grow: p.podium.grow * S } : undefined });
    }
    case 'stupa': {
      const p = (part as Extract<EnsemblePart, { kit: 'stupa' }>).params;
      return stupa(p.radius * S, {
        ...ctx, domeHeight: p.domeHeight * S, harmika: p.harmika * S, spireHeight: p.spireHeight * S, spireSteps: p.spireSteps, drumHeight: p.drumHeight * S,
        plinth: p.plinth ? { halfWidth: p.plinth.halfWidth * S, levels: p.plinth.levels, rise: p.plinth.rise * S } : undefined, lotus: p.lotus, flags: p.flags,
      });
    }
    case 'shikhara': {
      const p = (part as Extract<EnsemblePart, { kit: 'shikhara' }>).params;
      return shikhara({ w: p.width * S }, p.height * S, {
        ...ctx, layers: p.layers, cornerTowers: p.cornerTowers, gilt: p.gilt,
        podium: p.podium ? { levels: p.podium.levels, rise: p.podium.rise * S, grow: p.podium.grow * S } : undefined,
        storeys: p.storeys ? { count: p.storeys.count, height: p.storeys.height * S } : undefined,
      });
    }
    case 'plinth': {
      const p = (part as Extract<EnsemblePart, { kit: 'plinth' }>).params;
      return plinth(p.steps, { ...ctx, width: p.width, run: p.run, rise: p.rise, headingDeg: p.headingDeg, parapet: p.parapet });
    }
    case 'facade': {
      const p = (part as Extract<EnsemblePart, { kit: 'facade' }>).params;
      return facade({
        ...ctx, length: p.length * S, depth: p.depth * S, bays: p.bays, storeys: p.storeys, storeyHeight: p.storeyHeight * S, plaster: p.plaster, arcade: p.arcade,
        portico: p.portico ? { bays: p.portico.bays, projection: p.portico.projection * S, rise: p.portico.rise * S, pediment: p.portico.pediment } : undefined,
        pavilions: p.pavilions ? { bays: p.pavilions.bays, projection: p.pavilions.projection * S, rise: p.pavilions.rise * S } : undefined,
      });
    }
    case 'lion': return lion(ctx, (part as Extract<EnsemblePart, { kit: 'lion' }>).params.height);
    case 'column': { const p = (part as Extract<EnsemblePart, { kit: 'column' }>).params; return column(ctx, p.height, p.gilt); }
    default: throw new Error(`unknown landmark kit ${(part as { kit: string }).kit}`);
  }
}

/**
 * A stair that must end on the ground: from the landing `at` (the top tread's far edge, on the site at height `topY`) it runs back
 * along the direction opposite to its climb until the terrain under its foot is `steps` rises below the top. Returns the step count
 * the foot position and `footY`, the height of the foot over the anchor: `steps` rises under `topY`, so that the top tread is the
 * landing and the foot is within a rise of the terrain (the stair stood on the anchor level before, and its top missed the
 * landing by the height of the ground at its foot). Converges in a few rounds on any slope gentler than the stair itself.
 */
export function fitStair(p: { steps: number; run: number; rise: number; headingDeg: number }, at: Pt, topY: number, groundAt: (x: number, z: number) => number): { steps: number; foot: Pt; footY: number } {
  const b = p.headingDeg * DEG, dx = Math.sin(b), dz = -Math.cos(b);
  let steps = Math.max(1, p.steps);
  for (let i = 0; i < 8; i++) {
    const foot: Pt = [at[0] - dx * steps * p.run, at[1] - dz * steps * p.run];
    const need = Math.max(1, Math.min(80, Math.round((topY - groundAt(foot[0], foot[1])) / p.rise)));
    if (need === steps) break;
    steps = need;
  }
  return { steps, foot: [at[0] - dx * steps * p.run, at[1] - dz * steps * p.run], footY: topY - steps * p.rise };
}

export function buildPaperHero(recipe: PaperRecipe, ctx: BuildContext): PaperHero {
  const group = new THREE.Group(); group.name = `paper-hero:${recipe.kit}`;
  const kit: KitContext = { paper: ctx.paper, seed: recipe.seed, accents: recipe.accents, thickness: CARD_THICKNESS_M };
  const S = recipe.scale;
  const stats: Record<string, number> = {};
  const solids: Solid[] = [];
  const walk: ((x: number, z: number) => number | null)[] = [];
  let height = 0, baseY = 0;
  let siteLid: ((x: number, z: number) => number | null) | undefined;

  // the ground it stands on, from the hero's own footprint
  const s = recipe.site;
  if (s.kind !== 'none' && ctx.footprint && ctx.footprint.length >= 3) {
    // a toy-scale landmark stands on a toy-scale ground: the survey outline shrinks about the anchor with it (an ensemble is placed in surveyed metres)
    const k = recipe.kit === 'ensemble' ? 1 : S, sc = (p: Pt): Pt => [p[0] * k, p[1] * k];
    const lm = site(ctx.footprint.map(sc), { ...kit, kind: s.kind, height: s.height, below: s.below, paving: s.paving, river: (s.river as Pt[] | undefined)?.map(sc), riverHalfWidth: s.riverHalfWidth === undefined ? undefined : s.riverHalfWidth * k, heightAt: ctx.heightAt });
    if (lm) {
      group.add(lm.group); stats.site = 1; Object.assign(stats, { siteCards: countMeshes(lm.group) });
      if (s.kind === 'terrace') { baseY = s.height; if (lm.heightAt) { walk.push(lm.heightAt); siteLid = lm.heightAt; } }
    }
  }
  // standing water: a level sheet on its own outline or the footprint, at its elevation over the anchor ground (surveyed: never scaled)
  const waterRing = (s.water?.ring as Pt[] | undefined) ?? ctx.footprint;
  if (s.water && ctx.anchorHeight !== undefined && waterRing && waterRing.length >= 3) {
    const lm = waterSheet(waterRing, s.water.elevation - ctx.anchorHeight, kit, (s.water.islands ?? []) as { ring: Pt[]; height: number }[]);
    group.add(lm.group); Object.assign(stats, lm.stats);
  }

  const add = (lm: Landmark, x: number, z: number, yawDeg = 0, scale = 1, y = baseY, seedTag?: string) => {
    group.add(place(lm, x, y, z, yawDeg, scale));
    height = Math.max(height, y + lm.height * scale);
    for (const [k, v] of Object.entries(lm.stats)) stats[seedTag ? `${seedTag}.${k}` : k] = (stats[seedTag ? `${seedTag}.${k}` : k] ?? 0) + v;
    if (lm.heightAt) {
      const c = Math.cos(yawDeg * DEG), sn = Math.sin(yawDeg * DEG), h = lm.heightAt;
      // hero frame -> the piece's frame: the inverse of the turn `place` gives it (rotation.y = -yaw), as the solids below are its forward
      walk.push((px, pz) => { const dx = (px - x) / scale, dz = (pz - z) / scale, v = h(dx * c + dz * sn, -dx * sn + dz * c); return v === null ? null : y + v * scale; });
    }
    const cy = Math.cos(-yawDeg * DEG), sy = Math.sin(-yawDeg * DEG);
    for (const sol of lm.solids ?? []) solids.push({ ring: sol.ring.map(([px, pz]) => { const lx = px * scale, lz = pz * scale; return [x + lx * cy + lz * sy, z - lx * sy + lz * cy] as Pt; }), height: y + sol.height * scale });
  };

  if (recipe.kit === 'ensemble') {
    // the ground a fitted part stands on: the terrace lid where the site has one, else the terrain
    const groundAt = (x: number, z: number) => { const g = ctx.heightAt?.(x, z) ?? 0, l = siteLid?.(x, z) ?? null; return l === null ? g : Math.max(g, l); };
    recipe.params.parts.forEach((part, i) => {
      const c = { ...kit, seed: kit.seed + part.seedOffset + i * 977 };
      if (part.kit === 'plinth' && part.params.fit === 'ground') {
        const f = fitStair(part.params, part.at, baseY, ctx.heightAt ?? (() => 0));
        add(plinth(f.steps, { ...c, width: part.params.width, run: part.params.run, rise: part.params.rise, headingDeg: part.params.headingDeg, parapet: part.params.parapet }), f.foot[0], f.foot[1], 0, 1, f.footY, `plinth${i}`);
        return;
      }
      let lm = buildPart(part, c, part.kit === 'plinth' || part.kit === 'lion' || part.kit === 'column' ? 1 : S);
      let y = (part.kit === 'plinth' ? 0 : baseY) + (part.baseY ?? 0);
      if (part.ground === 'fit') {
        // the plan the part stands on, in the hero frame (the turn and scale `place` gives it), and the ground under it
        const ring = baseRing(lm.group), cy = Math.cos(-part.yawDeg * DEG), sy = Math.sin(-part.yawDeg * DEG);
        const inHero = ring.map(([px, pz]): Pt => { const lx = px * part.scale, lz = pz * part.scale; return [part.at[0] + lx * cy + lz * sy, part.at[1] - lx * sy + lz * cy]; });
        const samples = planSamples(inHero), f = fitGround(samples, groundAt, part.fitTo ?? 'low');
        y = f.y + (part.baseY ?? 0);
        // over the lowest ground: a skirt from the base into the ground closes the gap. A part across a terrace edge with
        // its base on the lid gets no skirt lid: it would lie in the plane of the terrace lid.
        const lid = siteLid, onLid = lid !== undefined && samples.some(([px, pz]) => { const l = lid(px, pz); return l !== null && Math.abs(l - y) < 0.02; });
        if (y - f.low > SKIRT_MIN_M) lm = withSkirt(lm, skirt(c, ring, (y - f.low + SKIRT_EMBED_M) / part.scale, { lid: !onLid }));
      }
      add(lm, part.at[0], part.at[1], part.yawDeg, part.scale, y, `${part.kit}${i}`);
    });
  } else {
    const lm = buildPart(recipe, kit, S);
    add(lm, 0, 0, recipe.yawDeg, 1, baseY);
    if (recipe.plinth) {
      const pp = recipe.plinth, at: Pt = recipe.plinthAt ?? [0, 0];
      const fit = pp.fit === 'ground' ? fitStair(pp, at, baseY, ctx.heightAt ?? (() => 0)) : { steps: pp.steps, foot: at, footY: 0 };
      const pl = plinth(fit.steps, { ...kit, seed: kit.seed + 4000, width: pp.width, run: pp.run, rise: pp.rise, headingDeg: pp.headingDeg, parapet: pp.parapet });
      add(pl, fit.foot[0], fit.foot[1], 0, 1, fit.footY, 'stair');
    }
  }

  stats.cards = countMeshes(group);
  return { group, height, stats, heightAt: (x, z) => { let best: number | null = null; for (const f of walk) { const v = f(x, z); if (v !== null && (best === null || v > best)) best = v; } return best; }, solids };
}
