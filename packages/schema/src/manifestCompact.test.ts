import { describe, expect, it } from 'vitest';
import { packManifest, unpackManifest } from './manifestCompact.ts';
import type { Manifest } from './tile.ts';

const A = '0123456789abcdef'.repeat(4), B = 'f'.repeat(64);
const full = {
  version: 1, generatedAt: '2026-11-26T12:00:00Z', tileSize: 800, baseUrl: 'https://example.com/world/',
  grid: { cols: 45, rows: 34, xMin: -17753.85, zMax: 13297.75 },
  // a key the packing does not know goes through as it is
  roadFlat: A,
  tiles: { x14_y17: { hash: A, kind: 'content', zone: 'old-core', buildings: 1200, lod1: B }, x14_y18: { hash: B, kind: 'terrain', zone: 'hills', buildings: 0 } },
  heroes: { temple: { tile: 'x14_y18', lat: 27.7, lon: 85.3, rotationDeg: 30, scale: 2, legacy: false, ground: 'smooth' } },
} as unknown as Manifest;

/** What a client gets: the packed file as text, read back. */
const sent = (m: Manifest) => JSON.parse(JSON.stringify(packManifest(m, A))) as unknown;

describe('the compact manifest', () => {
  it('decodes to the manifest it was made from', () => {
    expect(unpackManifest(sent(full))).toEqual(full);
    expect(Object.keys(unpackManifest(sent(full)).tiles)).toEqual(['x14_y17', 'x14_y18']);
  });

  it('refuses to pack what it would not give back', () => {
    const extra = structuredClone(full) as unknown as { tiles: Record<string, Record<string, unknown>> };
    extra.tiles.x14_y17!.later = 1;
    expect(() => packManifest(extra as unknown as Manifest, A)).toThrow(/manifest/);
    const short = structuredClone(full);
    short.tiles.x14_y17!.hash = 'ab';
    expect(() => packManifest(short, A)).toThrow(/manifest/);
  });

  it('refuses a file that is not a compact manifest', () => {
    const good = sent(full) as Record<string, unknown>, tiles = good.tiles as Record<string, unknown>;
    for (const bad of [null, 3, {}, full, { ...good, version: 3 }, { ...good, tiles: undefined }, { ...good, tiles: { ...tiles, hashes: 'AAAA' } }, { ...good, tiles: { ...tiles, buildings: [1] } }, { ...good, tiles: { ...tiles, zone: '99' } }]) {
      expect(() => unpackManifest(bad), JSON.stringify(bad)?.slice(0, 80)).toThrow(/manifest/);
    }
  });
});
