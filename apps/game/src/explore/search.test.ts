import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlacesIndex } from '@ktm/schema';
import { fold, landmarkEntries, loadPlaces, MAX_RESULTS, PlaceSearch, type Entry } from './search.ts';
import type { Stop } from './landmarks.ts';

const stop = (slug: string, name: string, nameNe: string, x = 0, z = 0): Stop => ({ slug, name, nameNe, fact: 'a fact', tier: 'A', x, z, tile: 'x14_y17', tour: true });
const landmarks = landmarkEntries([
  stop('swayambhunath', 'Swayambhunath', 'स्वयम्भूनाथ', -7840, -1650),
  stop('boudhanath', 'Boudhanath', 'बौद्धनाथ', -790, -2390),
  stop('bhaktapur-durbar-square', 'Bhaktapur Durbar Square', 'भक्तपुर दरबार स्क्वायर', 4300, 3000),
]);
const places: Entry[] = [
  { name: 'Boudha', nameNe: 'बौद्ध', kind: 'place', x: -800, z: -2400 },
  { name: 'Boudhanath', nameNe: 'बौद्धनाथ', kind: 'worship', x: -795, z: -2392 },
  { name: 'Boudha Boutique Hotel', kind: 'amenity', x: -869, z: -2860 },
  { name: 'Swayambhu', nameNe: 'स्वयम्भू', kind: 'place', x: -7796, z: -1751 },
  { name: 'Thamel', nameNe: 'ठमेल', kind: 'place', x: -5651, z: -1845 },
  { name: 'Bhimsen Temple', kind: 'historic', x: -5000, z: -1000 },
  { name: 'Durbar Marg Cafe', kind: 'food', x: -4000, z: -1500 },
];
const search = new PlaceSearch([...landmarks, ...places]);

describe('PlaceSearch', () => {
  it('matches the start of a Latin name, landmarks and places first', () => {
    const r = search.query('bou');
    expect(r.map((e) => e.name)).toEqual(['Boudhanath', 'Boudha', 'Boudha Boutique Hotel']);
    expect(r[0]!.kind).toBe('landmark');
    expect(r[0]!.slug).toBe('boudhanath');
  });

  it('drops an index entry that repeats a landmark by name close to it', () => {
    expect(search.query('boudhanath')).toHaveLength(1);
  });

  it('matches the start of a Devanagari name', () => {
    expect(search.query('बौद्ध').map((e) => e.name)).toEqual(['Boudhanath', 'Boudha']);
    expect(search.query('स्वय').map((e) => e.name)).toEqual(['Swayambhunath', 'Swayambhu']);
    expect(search.query('ठम').map((e) => e.name)).toEqual(['Thamel']);
  });

  it('is case-insensitive and ignores surrounding space', () => {
    expect(search.query('  THAM  ').map((e) => e.name)).toEqual(['Thamel']);
  });

  it('matches the start of any word, after the names that start with the query', () => {
    expect(search.query('durbar').map((e) => e.name)).toEqual(['Durbar Marg Cafe', 'Bhaktapur Durbar Square']);
    expect(search.query('temple').map((e) => e.name)).toEqual(['Bhimsen Temple']);
  });

  it('finds nothing for an empty query or a miss, and caps the list', () => {
    expect(search.query('')).toEqual([]);
    expect(search.query('   ')).toEqual([]);
    expect(search.query('zzz')).toEqual([]);
    const many = new PlaceSearch(Array.from({ length: 40 }, (_, i): Entry => ({ name: `Hotel ${i}`, kind: 'amenity', x: i * 500, z: 0 })));
    expect(many.query('hotel')).toHaveLength(MAX_RESULTS);
    expect(many.query('hotel', 3)).toHaveLength(3);
  });

  it('keeps Devanagari letters whole when folding', () => {
    expect(fold('  Bhaktapur ')).toBe('bhaktapur');
    expect(fold('बौद्ध')).toBe('बौद्ध');
  });
});

describe('loadPlaces', () => {
  const index: PlacesIndex = { version: 1, places: [{ name: 'Thamel', nameNe: 'ठमेल', kind: 'place', x: -5651.5, z: -1845.9 }] };
  const found = { ok: true, entries: [{ name: 'Thamel', nameNe: 'ठमेल', kind: 'place', x: -5651.5, z: -1845.9 }] };
  const answers = (answer: () => Response) => { const f = vi.fn(async (_url: string) => answer()); vi.stubGlobal('fetch', f); return f; };
  const load = async (base: string) => { const r = loadPlaces(base); await vi.runAllTimersAsync(); return r; };
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('reads the index from the world base', async () => {
    const f = answers(() => new Response(JSON.stringify(index)));
    expect(await load('https://world.example/')).toEqual(found);
    expect(f.mock.calls[0]![0]).toBe('https://world.example/places.json');
  });

  it('asks again when the host refuses, with and without a status', async () => {
    let n = 0;
    const f = answers(() => { if (++n === 1) throw new TypeError('access control checks'); return n === 2 ? new Response('', { status: 429 }) : new Response(JSON.stringify(index)); });
    expect(await load('/world/')).toEqual(found);
    expect(f).toHaveBeenCalledTimes(3);
  });

  it('reports a missing, malformed or unreachable index instead of throwing', async () => {
    const missing = answers(() => new Response('', { status: 404 }));
    expect(await load('/world/')).toEqual({ ok: false, reason: 'HTTP 404' });
    expect(missing).toHaveBeenCalledTimes(1); // an answer: not asked again
    answers(() => new Response(JSON.stringify({ version: 2, places: [] })));
    expect(await load('/world/')).toEqual({ ok: false, reason: 'not a places index' });
    answers(() => { throw new Error('offline'); });
    expect(await load('/world/')).toEqual({ ok: false, reason: 'places.json: Error: offline' });
  });
});
