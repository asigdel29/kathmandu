/**
 * The printed look of one vehicle, as plain data: which of the two seeded variants it is and the palette hexes its
 * prints use. Pure (no three.js, no canvas): the painters read only this, so the same type and seed always give the
 * same spec and the same print.
 */
import type { VehicleType } from '@ktm/schema';
import { PALETTE, PRACTICALS } from '../paper/palette.ts';

export type VariantIndex = 0 | 1;

export interface VehicleSpec {
  type: VehicleType;
  seed: number;
  variant: VariantIndex;
  /** Main body colour (walls, cab, the bike's frame). */
  body: string;
  /** Livery colour: the stripe, band, panel or plate strip. */
  trim: string;
  /** The vehicle's one accent (marigold or flag blue) against its base: spokes, ornament, bumper. */
  accent: string;
  /** Dark trim: the skirt colour under the walls (a deep brick on the cars, the ink on the bike). */
  skirt: string;
  /** Roof and flat lids. */
  roof: string;
  /** Tyre, frame and dark details. */
  ink: string;
  /** Hub and fittings. */
  gilt: string;
  /** Lit pane print (headlight, window, interior lamp). */
  pane: string;
  /** Tail lamp print. */
  tail: string;
  /** Motorbike tank, the truck's panels: second livery colour. */
  tank: string;
  /** 0..1 per-seed number for small decoration placement (plate dashes, spoke angle). */
  jitter: number;
}

interface Variant {
  body: string; trim: string; accent: string; roof: string; tank: string;
}

const { marigold, flagBlue, brick, brickDeep, plaster, moss, ink, gilt, timber, kraft } = {
  marigold: PALETTE.marigold, flagBlue: PALETTE.flagBlue, brick: PALETTE.brick, brickDeep: PALETTE.brickDeep,
  plaster: PALETTE.plaster, moss: PALETTE.moss, ink: PALETTE.ink, gilt: PALETTE.gilt, timber: PALETTE.timber, kraft: PALETTE.kraft,
};

/** Two variants per type (spec decision 4): tempo white/green, taxi cream with a plate strip, motorbike ink with a tank, ... */
export const VARIANTS: Record<VehicleType, readonly [Variant, Variant]> = {
  tempo: [
    { body: plaster, trim: moss, accent: marigold, roof: kraft, tank: moss },
    { body: moss, trim: plaster, accent: flagBlue, roof: timber, tank: plaster },
  ],
  taxi: [
    { body: plaster, trim: flagBlue, accent: flagBlue, roof: kraft, tank: flagBlue },
    { body: plaster, trim: brickDeep, accent: marigold, roof: kraft, tank: brickDeep },
  ],
  motorbike: [
    { body: ink, trim: marigold, accent: marigold, roof: timber, tank: marigold },
    { body: ink, trim: brickDeep, accent: flagBlue, roof: timber, tank: brickDeep },
  ],
  micro: [
    { body: plaster, trim: flagBlue, accent: flagBlue, roof: kraft, tank: flagBlue },
    { body: plaster, trim: moss, accent: marigold, roof: kraft, tank: moss },
  ],
  bus: [
    { body: moss, trim: plaster, accent: marigold, roof: timber, tank: plaster },
    { body: moss, trim: marigold, accent: flagBlue, roof: timber, tank: marigold },
  ],
  truck: [
    { body: marigold, trim: brick, accent: flagBlue, roof: timber, tank: brick },
    { body: brick, trim: marigold, accent: flagBlue, roof: timber, tank: marigold },
  ],
};

/** A 32-bit integer hash of a seed (the same on every run and platform). */
export function hashSeed(seed: number): number {
  let x = seed | 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
}

/** The variant a seed picks for a type: one bit of the hash, so both variants occur in any mix of seeds. */
export function variantOf(seed: number): VariantIndex {
  return (hashSeed(seed) & 1) as VariantIndex;
}

/** A stable seed for a vehicle parked or spawned at a world XZ position (cm resolution). */
export function seedAt(x: number, z: number): number {
  return (Math.round(x * 100) * 73856093) ^ (Math.round(z * 100) * 19349663);
}

/** The spec for a type and seed: plain data, no three.js, no canvas. */
export function vehicleSpec(type: VehicleType, seed: number): VehicleSpec {
  const variant = variantOf(seed);
  const v = VARIANTS[type][variant];
  const h = hashSeed(seed);
  return {
    type, seed, variant,
    body: v.body, trim: v.trim, accent: v.accent, roof: v.roof, tank: v.tank,
    skirt: type === 'motorbike' ? ink : brickDeep,
    ink, gilt, pane: PRACTICALS.shopBulb, tail: brick,
    jitter: (h >>> 8) / 2 ** 24,
  };
}

/** The two specs of a type (variant 0 and 1), seed-free: what the template cache keys on. */
export function variantSpec(type: VehicleType, variant: VariantIndex): VehicleSpec {
  let seed = 0;
  while (variantOf(seed) !== variant) seed++;
  return vehicleSpec(type, seed);
}
