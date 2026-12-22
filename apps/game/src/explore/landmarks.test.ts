import { readFileSync } from 'node:fs';
import { lonLatToLocal, tileId, tileIndexAt } from '@ktm/geo';
import { describe, expect, it } from 'vitest';
import { onPlinth, parseLandmarks, stopTile, tourOrder, tourStops, VISIT_RADIUS_M, VisitTracker, type Stop } from './landmarks.ts';

const raw: unknown = JSON.parse(readFileSync(new URL('../../../../world/heroes/heroes.json', import.meta.url), 'utf8'));
const stops = parseLandmarks(raw);
const tour = tourStops(stops);
const by = (slug: string): Stop => stops.find((s) => s.slug === slug)!;

describe('the catalogue', () => {
  it('lists at least the forty-two landmarks of the tour', () => {
    expect(tour.length).toBeGreaterThanOrEqual(42);
  });

  it('has the landmarks the card names, each with Devanagari and Latin names and a line of fact', () => {
    const wanted = ['swayambhunath', 'boudhanath', 'dharahara', 'ktm-durbar-square', 'pashupatinath', 'patan-durbar-square', 'bhaktapur-durbar-square', 'nyatapola', 'singha-durbar', 'narayanhiti', 'rani-pokhari', 'ghantaghar', 'changu-narayan', 'budhanilkantha', 'tribhuvan-airport', 'dashrath-rangasala', 'kopan', 'pashupati-ghats', 'kirtipur-bagh-bhairav', 'golden-temple', 'dattatreya', 'pottery-square', 'garden-of-dreams', 'shahid-gate', 'tundikhel', 'mahankal', 'kathmandu-view-tower', 'sundhara', 'bicc', 'chobhar-gorge', 'gokarna-mahadev', 'bajrayogini', 'taudaha', 'tu-kirtipur', 'white-gumba', 'kumbheshwar', 'mahabouddha', 'seto-machhindranath', 'indra-chowk', 'bungamati', 'rudrayani', 'kasthamandap'];
    expect(wanted).toHaveLength(42);
    for (const slug of wanted) {
      const s = by(slug);
      expect(s, slug).toBeDefined();
      expect(s.tour, slug).toBe(true);
      expect(s.nameNe, slug).toMatch(/[ऀ-ॿ]/);
      expect(s.name, slug).toMatch(/[A-Za-z]/);
      expect(s.fact.length, slug).toBeGreaterThan(30);
    }
  });

  it('puts every landmark in the tile its coordinates fall in, and no two on one point', () => {
    for (const s of stops) {
      const { i, j } = tileIndexAt(s.x, s.z);
      expect(s.tile, s.slug).toBe(tileId(i, j));
      expect(stopTile(s), s.slug).toBe(s.tile);
    }
    for (const a of tour) for (const b of tour) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.slug} / ${b.slug}`).toBeGreaterThan(20);
  });

  it('keeps the entries kept out of the tour on the map', () => {
    expect(stops.length).toBeGreaterThan(tour.length);
    expect(stops.filter((s) => !s.tour).map((s) => s.slug).sort()).toEqual(['asan-chowk', 'gongabu-bus-park', 'kaiser-mahal']);
  });
});

describe('tourOrder', () => {
  it('starts at the root, visits every stop once and never doubles back across the valley', () => {
    const order = tourOrder(tour);
    expect(order[0]!.slug).toBe('ktm-durbar-square');
    expect(new Set(order.map((s) => s.slug)).size).toBe(tour.length);
    const hop = order.slice(1).map((s, i) => Math.hypot(s.x - order[i]!.x, s.z - order[i]!.z));
    expect(hop[0]).toBeLessThan(500);
    // greedy: every hop is no longer than the distance from there to any stop still to come... checked on the first ten
    for (let i = 0; i < 10; i++) {
      const at = order[i]!;
      for (const rest of order.slice(i + 2)) expect(Math.hypot(order[i + 1]!.x - at.x, order[i + 1]!.z - at.z)).toBeLessThanOrEqual(Math.hypot(rest.x - at.x, rest.z - at.z) + 1e-6);
    }
  });
});

describe('VisitTracker (the 0/42 counter)', () => {
  const boudha = by('boudhanath');

  it('starts at zero over the tour list', () => {
    const v = new VisitTracker(stops);
    expect(v.count).toBe(0);
    expect(v.total).toBe(tour.length);
    expect(v.label()).toBe(`0/${tour.length}`);
  });

  it('ticks a landmark within 60 m, not one farther', () => {
    expect(VISIT_RADIUS_M).toBe(60);
    const v = new VisitTracker(stops);
    expect(v.update(boudha.x + 61, boudha.z)).toEqual([]);
    expect(v.count).toBe(0);
    expect(v.update(boudha.x + 59.9, boudha.z).map((s) => s.slug)).toEqual(['boudhanath']);
    expect(v.count).toBe(1);
    expect(v.has('boudhanath')).toBe(true);
  });

  it('ticks once however long the player stays, and each landmark as the player reaches it', () => {
    const v = new VisitTracker(stops);
    expect(v.update(boudha.x, boudha.z)).toHaveLength(1);
    expect(v.update(boudha.x, boudha.z)).toEqual([]);
    const a = by('kasthamandap'), b = by('ktm-durbar-square');
    // the two anchors are ~110 m apart: standing on one does not reach the other
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(VISIT_RADIUS_M);
    expect(v.update(a.x, a.z).map((s) => s.slug)).toEqual(['kasthamandap']);
    expect(v.update(b.x, b.z).map((s) => s.slug)).toEqual(['ktm-durbar-square']);
    expect(v.count).toBe(3);
  });

  it('ticks every landmark within reach in one update', () => {
    const near: Stop[] = [
      { slug: 'a', name: 'A', nameNe: 'क', fact: 'x', tier: 'A', x: 0, z: 0, tile: 'x14_y17', tour: true },
      { slug: 'b', name: 'B', nameNe: 'ख', fact: 'x', tier: 'A', x: 40, z: 0, tile: 'x14_y17', tour: true },
    ];
    expect(new VisitTracker(near).update(20, 0).map((s) => s.slug)).toEqual(['a', 'b']);
  });

  it('ticks on the plinth even from beyond 60 m', () => {
    const v = new VisitTracker(stops);
    const far = { x: boudha.x + 150, z: boudha.z };
    expect(v.update(far.x, far.z, () => false)).toEqual([]);
    expect(v.update(far.x, far.z, (slug) => slug === 'boudhanath').map((s) => s.slug)).toEqual(['boudhanath']);
  });

  it('does not count entries kept out of the tour', () => {
    const v = new VisitTracker(stops);
    const asan = by('asan-chowk');
    expect(v.update(asan.x, asan.z).map((s) => s.slug)).not.toContain('asan-chowk');
    expect(v.has('asan-chowk')).toBe(false);
  });

  it('restores what the save holds and keeps only known tour slugs', () => {
    const v = new VisitTracker(stops, ['boudhanath', 'nope', 'asan-chowk']);
    expect(v.list()).toEqual(['boudhanath']);
    expect(v.update(boudha.x, boudha.z)).toEqual([]);
  });
});

describe('onPlinth', () => {
  const hero = { lat: 27.7215, lon: 85.362, rotationDeg: 90, footprint: [[-10, -10], [10, -10], [10, 10], [-10, 10]] as [number, number][] };
  const a = lonLatToLocal(hero.lon, hero.lat);

  it('is true inside the footprint in the hero frame and false outside', () => {
    expect(onPlinth(hero, a.x, a.z)).toBe(true);
    expect(onPlinth(hero, a.x + 9, a.z - 9)).toBe(true);
    expect(onPlinth(hero, a.x + 11, a.z)).toBe(false);
  });

  it('follows the hero turning', () => {
    const long = { ...hero, rotationDeg: 90, footprint: [[-30, -2], [30, -2], [30, 2], [-30, 2]] as [number, number][] };
    // rotated by 90 deg the long axis (frame x) runs along world z
    expect(onPlinth(long, a.x, a.z + 25) !== onPlinth(long, a.x + 25, a.z)).toBe(true);
  });

  it('is false for a hero with no footprint', () => {
    expect(onPlinth({ ...hero, footprint: undefined }, a.x, a.z)).toBe(false);
  });
});
