import { describe, expect, it } from 'vitest';
import { Manifest } from '@ktm/schema';
import { readManifest } from './manifest.ts';

const SHA = 'a'.repeat(64);
const raw = () => ({
  version: 1, generatedAt: '2026-11-26T12:00:00Z', tileSize: 800, baseUrl: 'https://example.com/world/',
  grid: { cols: 45, rows: 34, xMin: -17753.85, zMax: 13297.75 },
  tiles: { x14_y17: { hash: SHA, kind: 'content', zone: 'old-core', buildings: 1200, lod1: 'b'.repeat(64) }, x14_y18: { hash: SHA, kind: 'terrain', zone: 'hills', buildings: 0 } },
  heroes: {
    stupa: { tile: 'x14_y17', url: 'https://example.com/heroes/stupa/a/model.glb', sha256: SHA, lat: 27.7043, lon: 85.307 },
    temple: { tile: 'x14_y18', lat: 27.7, lon: 85.3, rotationDeg: 30, scale: 2, legacy: false, footprint: [[0, 0], [1, 0], [1, 1]], paper: { kit: 'pagoda' } },
  },
});

describe('readManifest', () => {
  it('reads what the schema reads, with the same defaults, for a manifest the pipeline wrote', () => {
    const { temple: _paper, ...legacyOnly } = raw().heroes;
    const m = { ...raw(), heroes: legacyOnly };
    expect(readManifest(structuredClone(m))).toEqual(Manifest.parse(m));
  });

  it('fills the hero defaults (a paper hero keeps its recipe as written: the recipe takes its own defaults where it is built)', () => {
    const m = readManifest(raw());
    expect(m.heroes.stupa).toMatchObject({ rotationDeg: 0, scale: 1, legacy: false });
    expect(m.heroes.temple).toMatchObject({ rotationDeg: 30, scale: 2, paper: { kit: 'pagoda' } });
  });

  it('refuses a file that is not a manifest', () => {
    for (const bad of [null, 3, {}, { ...raw(), version: 2 }, { ...raw(), tileSize: 400 }, { ...raw(), grid: { cols: 1 } }, { ...raw(), tiles: undefined }, { ...raw(), heroes: undefined }]) {
      expect(() => readManifest(bad)).toThrow(/manifest/);
    }
  });
});
