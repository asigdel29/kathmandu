/**
 * The street pieces by prop type: how each is built (a structure type with its own print), which of its variants are
 * seeded, how it rises on its hinge and what moves in the wind. The renderer bakes each variant once.
 */
import type * as THREE from 'three';
import { ALL_META, TREE_VARIANTS_PER_SPECIES } from './meta.ts';
import type { BuildCtx } from './ink.ts';
import type { SwaySpec } from './sway.ts';
import { buildBottlebrush, buildJacaranda, buildPeepal } from './trees.ts';
import { STREET_BUILDERS } from './street.ts';
import { SHOP_BUILDERS } from './shop.ts';
import { SCENE_BUILDERS } from './scene.ts';
import { DRESS_BUILDERS } from './dress.ts';

export interface KindSpec {
  type: string;
  variants: number;
  /** Build variant `ctx.variant` as a group at the origin (foot on the page, facing +Z, metres). */
  build(ctx: BuildCtx): THREE.Object3D;
  /** The crease the prop rises about: its height above the foot, and the fold angle about X at p = 0 (default: lying back flat). */
  hingeY?: number;
  flat?: number;
  /** A prop that is a printed decal on the page does not rise (it is the page). */
  rises?: boolean;
  sway?: SwaySpec;
  /** Lit panes at night: emissive colour and strength at full night. */
  glow?: { color: string; gain: number };
  castShadow?: boolean;
  /** A card that turns toward the camera about its vertical axis once it is more than this many radians off face-on (0: always face-on, a tuft). */
  billboard?: number;
  /** A slotted cross turned about its vertical axis so neither plane is ever edge-on (sway.ts applyCrossTurn): the spread round 45 deg, in radians. */
  crossTurn?: number;
  /** A soft pool of the world's shadow colour on the page at the prop's foot, long along the key's shadow (metres: half width, half length, shift away from the light). */
  contact?: { rx: number; rz: number; shift: number };
}

export interface Builder { billboard?: number; crossTurn?: number; contact?: { rx: number; rz: number; shift: number }; build(ctx: BuildCtx): THREE.Object3D; hingeY?: number; flat?: number; rises?: boolean; sway?: SwaySpec; glow?: { color: string; gain: number }; castShadow?: boolean }

/** How far a tree's two planes may swing round 45 deg off the line of sight. */
const TREE_TURN = 0.3;

const TREES: Builder[] = [buildPeepal, buildBottlebrush, buildJacaranda].map((b) => ({
  build: (ctx: BuildCtx) => b({ ...ctx, variant: ctx.variant % TREE_VARIANTS_PER_SPECIES }),
  sway: { amp: 0.004, hz: 0.22, y0: 1.2, from: 'base' as const },
  crossTurn: TREE_TURN,
}));

/** Small pieces that stand low: their shadow would be a few pixels, and each one costs a draw call in the shadow pass. */
const NO_SHADOW = new Set(['planter', 'crates', 'bin', 'tuft', 'rebar', 'parapet_pots', 'puddle', 'rubbish_pile']);

export const BUILDERS: Partial<Record<string, Builder>> = { ...STREET_BUILDERS, ...SHOP_BUILDERS, ...SCENE_BUILDERS, ...DRESS_BUILDERS };

/** The kind of a prop type, or undefined when it is not drawn. */
export function kindOf(type: string): KindSpec | undefined {
  const meta = ALL_META[type];
  if (!meta) return undefined;
  if (type === 'tree') {
    return {
      type, variants: meta.variants, castShadow: true,
      build: (ctx) => TREES[Math.floor(ctx.variant / TREE_VARIANTS_PER_SPECIES)]!.build(ctx),
      sway: TREES[0]!.sway, crossTurn: TREE_TURN,
    };
  }
  const b = BUILDERS[type];
  if (!b) return undefined;
  return { type, variants: meta.variants, castShadow: !NO_SHADOW.has(type), ...b };
}

/** The seed of one variant of one kind: stable, different for every (type, variant). */
export function variantSeed(type: string, variant: number): number {
  let h = 2166136261;
  for (const c of `${type}:${variant}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) % 100000 + 11;
}
