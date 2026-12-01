import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { tileOrigin } from '@ktm/geo';
import { PLACES_INDEX_CAP, PlacesIndex, SEARCH_PLACE_KINDS } from '@ktm/schema';
import { describe, expect, it } from 'vitest';
import { placesUpload } from '../commands/upload.ts';
import { buildSearchIndex, classifyPoi, namePair, NOISE, readSources, shareCap, type FeaturePoi } from './index.ts';

const poi = (id: string, tags: Record<string, string>, tile = 'x14_y17', x = 100, z = 100): FeaturePoi => ({ tile, id, tags, x, z });

describe('classifyPoi', () => {
  it.each([
    [{ place: 'suburb', name: 'a' }, 'place'],
    [{ historic: 'monument' }, 'historic'],
    [{ tourism: 'viewpoint' }, 'tourism'],
    [{ leisure: 'stadium' }, 'tourism'],
    [{ amenity: 'place_of_worship' }, 'worship'],
    [{ amenity: 'cafe' }, 'food'],
    [{ amenity: 'fast_food' }, 'food'],
    [{ shop: 'clothes' }, 'shop'],
    [{ amenity: 'hospital' }, 'amenity'],
    [{ man_made: 'tower' }, 'amenity'],
  ] as const)('%j is %s', (tags, kind) => { expect(classifyPoi(tags)).toBe(kind); });

  it('drops the noise kinds and the untagged', () => {
    expect(classifyPoi({ amenity: 'drinking_water' })).toBeUndefined();
    for (const h of NOISE.historic) expect(classifyPoi({ historic: h })).toBeUndefined();
    expect(classifyPoi({ highway: 'bus_stop' })).toBeUndefined();
    expect(classifyPoi({ leisure: 'park' })).toBeUndefined();
  });
});

describe('namePair', () => {
  it('takes the Latin name and the Devanagari name', () => {
    expect(namePair({ name: 'Swayambhunath', 'name:ne': 'स्वयम्भू' })).toEqual({ name: 'Swayambhunath', nameNe: 'स्वयम्भू' });
    expect(namePair({ name: 'स्वयम्भू', 'name:en': 'Swayambhu' })).toEqual({ name: 'Swayambhu', nameNe: 'स्वयम्भू' });
    expect(namePair({ name: 'भोडी वृक्ष' })).toEqual({ name: 'भोडी वृक्ष', nameNe: 'भोडी वृक्ष' });
    expect(namePair({ name: 'Asan; Ason' })).toEqual({ name: 'Asan' });
    expect(namePair({})).toEqual({});
  });
});

describe('buildSearchIndex', () => {
  it('puts a known entry at its world position with both names', () => {
    const idx = buildSearchIndex({ features: [poi('n1', { name: 'Swayambhunath', 'name:ne': 'स्वयम्भू', tourism: 'attraction' }, 'x12_y18', 400, 400)] });
    const o = tileOrigin('x12_y18');
    const [p] = idx.places;
    expect(p).toMatchObject({ name: 'Swayambhunath', nameNe: 'स्वयम्भू', kind: 'tourism' });
    expect(p!.x).toBeCloseTo(o.x + 400, 0);
    expect(p!.z).toBeCloseTo(o.z + 400, 0);
    expect(idx.places).toHaveLength(1);
    expect(PlacesIndex.parse(idx)).toEqual(idx);
  });

  it('keeps exactly the cap, every small kind whole, and shares what is left evenly so no kind crowds out the others', () => {
    const features: FeaturePoi[] = [];
    const tags: Record<string, string>[] = [{ place: 'suburb' }, { historic: 'monument' }, { tourism: 'museum' }, { amenity: 'place_of_worship' }, { amenity: 'hospital' }, { amenity: 'cafe' }, { shop: 'clothes' }];
    // 500 places and 500 historic entries, then the rest spread over the other kinds up to 9,500.
    for (let i = 0; i < 9500; i++) {
      const t = i < 500 ? tags[0]! : i < 1000 ? tags[1]! : tags[2 + (i % 5)]!;
      features.push(poi(`n${i}`, { name: `Place ${i}`, ...t }, 'x14_y17', (i * 7) % 800, Math.floor(i / 800) * 60 + (i % 3)));
    }
    const idx = buildSearchIndex({ features });
    expect(idx.places).toHaveLength(PLACES_INDEX_CAP);
    const count = (k: string) => idx.places.filter((p) => p.kind === k).length;
    expect(count('place')).toBe(500);
    expect(count('historic')).toBe(500);
    for (const k of ['tourism', 'worship', 'amenity', 'food', 'shop']) expect(count(k), k).toBe(1400);
    expect(SEARCH_PLACE_KINDS.indexOf(idx.places[0]!.kind)).toBe(0);
  });

  it('shareCap hands what a small kind leaves to the others and always adds up to the cap', () => {
    expect(shareCap({ a: 10, b: 100, c: 100 }, 100)).toEqual({ a: 10, b: 45, c: 45 });
    expect(shareCap({ a: 10, b: 20 }, 100)).toEqual({ a: 10, b: 20 });
    const s = shareCap({ a: 7, b: 9, c: 11 }, 20);
    expect(s.a! + s.b! + s.c!).toBe(20);
    expect(s.a).toBeLessThanOrEqual(7);
  });

  it('keeps the names with a Devanagari spelling when a kind is cut', () => {
    const features = ['a', 'b', 'c', 'd'].map((n, i) => poi(`n${i}`, { name: `Shop ${n}`, amenity: 'cafe', ...(i >= 2 ? { 'name:ne': 'पसल' } : {}) }, 'x14_y17', i * 100, 10));
    const idx = buildSearchIndex({ features, cap: 2 });
    expect(idx.places.map((p) => p.name).sort()).toEqual(['Shop c', 'Shop d']);
  });

  it('adds the named shop boards, and a food board is the restaurant already counted by its id', () => {
    const idx = buildSearchIndex({
      features: [],
      tilePlaces: [{ tile: 'x14_y17', id: 'n9', name: 'Hygienic MoMo', kind: 'momo', x: 710.9, z: 212.7 }],
      shops: [
        { tile: 'x14_y17', id: 'n9', name: 'Hygienic MoMo', kind: 'food', x: 710.9, z: 212.7 },
        { tile: 'x14_y17', id: 'a1', name: 'Bishal Bazaar', nameNe: 'बिशाल बजार', kind: 'general', x: 577.4, z: 619.2 },
        { tile: 'x14_y17', id: 'n10', name: 'Pirka', kind: 'food', x: 333.5, z: 784.6 },
      ],
    });
    expect(idx.places.map((p) => [p.name, p.kind])).toEqual([['Hygienic MoMo', 'food'], ['Pirka', 'food'], ['Bishal Bazaar', 'shop']]);
  });

  it('counts one id once and one name within 15 m once', () => {
    const idx = buildSearchIndex({
      features: [
        poi('n1', { name: 'Momo Hut', amenity: 'restaurant' }, 'x14_y17', 10, 10),
        poi('n1', { name: 'Momo Hut', amenity: 'restaurant' }, 'x14_y17', 500, 500),
        poi('w2', { name: 'momo hut', amenity: 'restaurant' }, 'x14_y17', 20, 10),
        poi('n3', { name: 'Momo Hut', amenity: 'restaurant' }, 'x14_y17', 300, 10),
      ],
    });
    const o = tileOrigin('x14_y17');
    expect(idx.places.map((p) => [Math.round(p.x - o.x), Math.round(p.z - o.z)])).toEqual([[10, 10], [300, 10]]);
  });

  it('merges the activity places of a tile under the features', () => {
    const idx = buildSearchIndex({
      features: [poi('n1', { name: 'Kasthamandap', historic: 'monument' })],
      tilePlaces: [
        { tile: 'x14_y17', id: 'n1', name: 'Kasthamandap', kind: 'landmark', x: 5, z: 5 },
        { tile: 'x14_y17', id: 'n9', name: 'Hygienic MoMo', kind: 'momo', x: 710.9, z: 212.7 },
        { tile: 'x14_y17', id: 'n10', name: 'Thamel', nameNe: 'ठमेल', kind: 'place', x: 50, z: 60 },
      ],
    });
    expect(idx.places.map((p) => [p.name, p.kind])).toEqual([['Thamel', 'place'], ['Kasthamandap', 'historic'], ['Hygienic MoMo', 'food']]);
  });

  it('reads both sources from disk and skips a missing places directory', () => {
    const root = mkdtempSync(`${tmpdir()}/ktm-places-`);
    mkdirSync(`${root}/features`);
    writeFileSync(`${root}/features/x14_y17.geojsonl`, [
      JSON.stringify({ id: 'n1', kind: 'poi', geometry: { type: 'Point', coordinates: [1, 2] }, properties: { name: 'Boudhanath', 'name:ne': 'बौद्ध', tourism: 'attraction' } }),
      JSON.stringify({ id: 'w1', kind: 'building', geometry: { type: 'Polygon', coordinates: [] }, properties: {} }),
    ].join('\n'));
    const src = readSources({ features: `${root}/features`, places: `${root}/places` });
    expect(src.features).toHaveLength(1);
    expect(src.tilePlaces).toEqual([]);
    expect(buildSearchIndex(src).places[0]).toMatchObject({ name: 'Boudhanath', nameNe: 'बौद्ध' });
    expect(() => readSources({ features: `${root}/nope`, places: `${root}/places` })).toThrow(/no .*nope/);
  });
});

describe('placesUpload', () => {
  it('replaces places.json at the root of the world every publish', () => {
    const dist = mkdtempSync(`${tmpdir()}/ktm-dist-`);
    expect(() => placesUpload(dist)).toThrow(/pipeline places/);
    writeFileSync(`${dist}/places.json`, '{}');
    expect(placesUpload(dist)).toEqual({ file: `${dist}/places.json`, key: 'places.json', contentType: 'application/json', cacheControl: 'no-cache', skipIfExists: false });
  });
});
