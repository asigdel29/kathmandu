import { describe, expect, it } from 'vitest';
import { VehicleType } from '@ktm/schema';
import { PALETTE, PRACTICALS } from '../paper/palette.ts';
import { seedAt, variantOf, variantSpec, vehicleSpec, VARIANTS, type VehicleSpec } from './vehicleSpec.ts';

const SEEDS = Array.from({ length: 64 }, (_, i) => i * 7919 - 200000);
const PALETTE_HEX = new Set<string>(Object.values(PALETTE).map((c) => c.toUpperCase()));
const PRACTICAL_HEX = new Set<string>(Object.values(PRACTICALS).map((c) => c.toUpperCase()));
const ACCENTS = new Set<string>([PALETTE.marigold, PALETTE.flagBlue]);

describe('vehicleSpec', () => {
  it('is plain data that is identical for the same type and seed', () => {
    for (const type of VehicleType.options) {
      for (const seed of SEEDS.slice(0, 8)) {
        const a = vehicleSpec(type, seed);
        const b = vehicleSpec(type, seed);
        expect(b).toEqual(a);
        expect(JSON.parse(JSON.stringify(a))).toEqual(a);
      }
    }
  });

  it('uses both variants of every type over the seeds, and the variant rule is one hash bit', () => {
    for (const type of VehicleType.options) {
      const seen = new Set(SEEDS.map((s) => vehicleSpec(type, s).variant));
      expect(seen, type).toEqual(new Set([0, 1]));
    }
    for (const s of SEEDS) expect(variantOf(s)).toBe(vehicleSpec('taxi', s).variant);
  });

  it('gives the two variants different bodies, and every vehicle one of the two accents', () => {
    for (const type of VehicleType.options) {
      const [v0, v1] = VARIANTS[type];
      expect(v0.body === v1.body && v0.trim === v1.trim, type).toBe(false);
      for (const s of SEEDS) {
        const spec = vehicleSpec(type, s);
        expect(ACCENTS.has(spec.accent), type).toBe(true);
        expect(spec.jitter).toBeGreaterThanOrEqual(0);
        expect(spec.jitter).toBeLessThan(1);
      }
    }
  });

  it('draws every colour from the project palette (plus the pane and tail prints)', () => {
    const colours = (s: VehicleSpec) => [s.body, s.trim, s.accent, s.roof, s.ink, s.gilt, s.tank, s.pane, s.tail];
    for (const type of VehicleType.options) {
      for (const variant of [0, 1] as const) {
        for (const c of colours(variantSpec(type, variant))) expect(PALETTE_HEX.has(c.toUpperCase()) || PRACTICAL_HEX.has(c.toUpperCase()), c).toBe(true);
      }
    }
  });

  it('gives the variant spec of a variant index the same bits as the seeded spec with that variant', () => {
    for (const type of VehicleType.options) {
      for (const variant of [0, 1] as const) {
        const spec = variantSpec(type, variant);
        expect(spec.variant).toBe(variant);
        expect(spec.body).toBe(VARIANTS[type][variant].body);
      }
    }
  });

  it('seeds a world position to a stable integer seed', () => {
    expect(seedAt(12.345, -6.5)).toBe(seedAt(12.345, -6.5));
    expect(seedAt(12.345, -6.5)).not.toBe(seedAt(12.5, -6.5));
  });
});
