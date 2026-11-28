/**
 * Builds a hero from its paper recipe (world/heroes/<slug>/paper.json): the kit, its parameters, the seed of its prints and its accents,
 * on the ground its footprint describes. Lengths in the recipe are surveyed metres; `scale` is the landmark's toy scale (the stupas are
 * built nearer and chunkier so their tops stay in the diorama frame); the site, the stair and the ensemble's placements stay surveyed.
 */
import * as THREE from 'three';
import type { EnsemblePart, PaperRecipe } from '@ktm/schema';
import type { PaperTextures } from '../lib/paperkit-3d.js';
import { lion, column } from './ensemble.ts';
import { countMeshes } from './common.ts';
import type { Pt } from './geometry.ts';
import { pagoda } from './pagoda.ts';
import { plinth } from './plinth.ts';
import { shikhara } from './shikhara.ts';
import { site } from './site.ts';
import { stupa } from './stupa.ts';
import type { KitContext, Landmark, Solid } from './types.ts';

export interface BuildContext {
  paper: PaperTextures;
  /** The hero.json footprint ring in the hero's frame, metres [x east, z south]. */
  footprint?: Pt[];
  /** Ground height over the anchor at a point in the hero's frame (the printed page follows it). */
  heightAt?: (x: number, z: number) => number;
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
    case 'lion': return lion(ctx, (part as Extract<EnsemblePart, { kit: 'lion' }>).params.height);
    case 'column': { const p = (part as Extract<EnsemblePart, { kit: 'column' }>).params; return column(ctx, p.height, p.gilt); }
    default: throw new Error(`unknown landmark kit ${(part as { kit: string }).kit}`);
  }
}

export function buildPaperHero(recipe: PaperRecipe, ctx: BuildContext): PaperHero {
  const group = new THREE.Group(); group.name = `paper-hero:${recipe.kit}`;
  const kit: KitContext = { paper: ctx.paper, seed: recipe.seed, accents: recipe.accents, thickness: CARD_THICKNESS_M };
  const S = recipe.scale;
  const stats: Record<string, number> = {};
  const solids: Solid[] = [];
  const walk: ((x: number, z: number) => number | null)[] = [];
  let height = 0, baseY = 0;

  // the ground it stands on, from the hero's own footprint
  const s = recipe.site;
  if (s.kind !== 'none' && ctx.footprint && ctx.footprint.length >= 3) {
    const lm = site(ctx.footprint, { ...kit, kind: s.kind, height: s.height, below: s.below, paving: s.paving, river: s.river as Pt[] | undefined, riverHalfWidth: s.riverHalfWidth, heightAt: ctx.heightAt });
    if (lm) {
      group.add(lm.group); stats.site = 1; Object.assign(stats, { siteCards: countMeshes(lm.group) });
      if (s.kind === 'terrace') { baseY = s.height; if (lm.heightAt) walk.push(lm.heightAt); }
    }
  }

  const add = (lm: Landmark, x: number, z: number, yawDeg = 0, scale = 1, y = baseY, seedTag?: string) => {
    group.add(place(lm, x, y, z, yawDeg, scale));
    height = Math.max(height, y + lm.height * scale);
    for (const [k, v] of Object.entries(lm.stats)) stats[seedTag ? `${seedTag}.${k}` : k] = (stats[seedTag ? `${seedTag}.${k}` : k] ?? 0) + v;
    if (lm.heightAt) {
      const c = Math.cos(yawDeg * DEG), sn = Math.sin(yawDeg * DEG), h = lm.heightAt;
      // world -> local: rotate by +yaw about the piece's origin
      walk.push((px, pz) => { const dx = (px - x) / scale, dz = (pz - z) / scale, v = h(dx * c - dz * sn, dx * sn + dz * c); return v === null ? null : y + v * scale; });
    }
    const cy = Math.cos(-yawDeg * DEG), sy = Math.sin(-yawDeg * DEG);
    for (const sol of lm.solids ?? []) solids.push({ ring: sol.ring.map(([px, pz]) => { const lx = px * scale, lz = pz * scale; return [x + lx * cy + lz * sy, z - lx * sy + lz * cy] as Pt; }), height: y + sol.height * scale });
  };

  if (recipe.kit === 'ensemble') {
    recipe.params.parts.forEach((part, i) => {
      const c = { ...kit, seed: kit.seed + part.seedOffset + i * 977 };
      const lm = buildPart(part, c, part.kit === 'plinth' || part.kit === 'lion' || part.kit === 'column' ? 1 : S);
      add(lm, part.at[0], part.at[1], part.yawDeg, part.scale, part.kit === 'plinth' ? 0 : baseY, `${part.kit}${i}`);
    });
  } else {
    const lm = buildPart(recipe, kit, S);
    add(lm, 0, 0, recipe.yawDeg, 1, baseY);
    if (recipe.plinth) {
      const pl = plinth(recipe.plinth.steps, { ...kit, seed: kit.seed + 4000, width: recipe.plinth.width, run: recipe.plinth.run, rise: recipe.plinth.rise, headingDeg: recipe.plinth.headingDeg, parapet: recipe.plinth.parapet });
      const at = recipe.plinthAt ?? [0, 0];
      add(pl, at[0], at[1], 0, 1, 0, 'stair');
    }
  }

  stats.cards = countMeshes(group);
  return { group, height, stats, heightAt: (x, z) => { let best: number | null = null; for (const f of walk) { const v = f(x, z); if (v !== null && (best === null || v > best)) best = v; } return best; }, solids };
}
