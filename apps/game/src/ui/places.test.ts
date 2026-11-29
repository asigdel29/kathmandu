import { describe, expect, it } from 'vitest';
import { lonLatToLocal } from '@ktm/geo';
import heroesJson from '../../../../world/heroes/heroes.json';
import zonesJson from '../../../../world/style/zones.json';
import { buildPlaceIndex, VALLEY, type PlaceHero } from './places.ts';

const heroes: PlaceHero[] = [
  { slug: 'boudhanath', name: 'Boudhanath Stupa', lat: 27.7215, lon: 85.362 },
  { slug: 'unlisted-thing', name: 'Unlisted', lat: 27.7, lon: 85.3 },
];
const circles = [{ id: 'old-core', lon: 85.3085, lat: 27.7055, radiusM: 1100 }, { id: 'unknown', lon: 85.3, lat: 27.7, radiusM: 5000 }];
const at = (lon: number, lat: number, dx = 0, dz = 0) => { const p = lonLatToLocal(lon, lat); return { x: p.x + dx, z: p.z + dz }; };

describe('buildPlaceIndex', () => {
  const idx = buildPlaceIndex(heroes, circles);

  it('names a landmark in both scripts when the player is within its reach', () => {
    const p = at(85.362, 27.7215, 100, 0);
    expect(idx.resolve(p.x, p.z, 'suburb')).toEqual({ dev: 'बौद्धनाथ', latin: 'Boudhanath' });
  });
  it('falls back to the historic-core circle that holds the point', () => {
    const p = at(85.3085, 27.7055, 300, 0);
    expect(idx.resolve(p.x, p.z, 'old-core')).toEqual({ dev: 'पुरानो काठमाडौं', latin: 'Old Kathmandu' });
  });
  it('lets a landmark beat the circle around it', () => {
    const near = buildPlaceIndex([{ slug: 'asan-chowk', name: 'Asan', lat: 27.7055, lon: 85.3085 }], circles);
    const p = at(85.3085, 27.7055, 40, 0);
    expect(near.resolve(p.x, p.z).latin).toBe('Asan');
  });
  it('then reads the tile zone, then the valley', () => {
    const far = at(85.2, 27.6);
    expect(idx.resolve(far.x, far.z, 'hills')).toEqual({ dev: 'उपत्यकाको डाँडा', latin: 'Valley rim' });
    expect(idx.resolve(far.x, far.z, 'suburb')).toEqual(VALLEY);
    expect(idx.resolve(far.x, far.z)).toEqual(VALLEY);
    expect(idx.resolve(far.x, far.z, 'no-such-zone')).toEqual(VALLEY);
  });
  it('ignores circles and landmarks it has no name for', () => {
    const p = at(85.3, 27.73);
    expect(idx.resolve(p.x, p.z, 'suburb')).toEqual(VALLEY);
  });
  it('every place has Devanagari and Latin text', () => {
    const all = buildPlaceIndex(heroesJson as PlaceHero[], zonesJson.circles);
    for (const h of heroesJson as PlaceHero[]) {
      const p = lonLatToLocal(h.lon, h.lat);
      const named = all.resolve(p.x, p.z);
      expect(named.dev, h.slug).toMatch(/[\u0900-\u097F]/);
      expect(named.latin, h.slug).toMatch(/[A-Za-z]/);
    }
  });
  it('names every catalogued landmark', () => {
    const all = buildPlaceIndex(heroesJson as PlaceHero[], zonesJson.circles);
    const missing = (heroesJson as PlaceHero[]).filter((h) => { const p = lonLatToLocal(h.lon, h.lat); return all.resolve(p.x, p.z).latin === VALLEY.latin; }).map((h) => h.slug);
    expect(missing).toEqual([]);
  });
});
