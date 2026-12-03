import { describe, expect, it } from 'vitest';
import { lonLatToLocal } from '@ktm/geo';
import heroesJson from '../../../world/heroes/heroes.json';
import zonesJson from '../../../world/style/zones.json';
import { buildPlaceIndex } from '../src/ui/places.ts';
import { heroPlaces, heroPlacesOf } from './heroPlaces.ts';

describe('heroPlacesOf', () => {
  it('keeps the fields the place names read, and nothing of the catalogue\'s long texts', () => {
    const places = heroPlacesOf(heroesJson as never);
    expect(places).toHaveLength(heroesJson.length);
    for (const p of places) expect(Object.keys(p).every((k) => ['slug', 'name', 'nameNe', 'lat', 'lon', 'tour'].includes(k))).toBe(true);
    expect(JSON.stringify(places).length).toBeLessThan(JSON.stringify(heroesJson).length / 2);
  });

  it('says which landmarks the tour counts, as the whole catalogue does', () => {
    const places = heroPlacesOf(heroesJson as never);
    expect(places.filter((p) => p.tour !== false).map((p) => p.slug)).toEqual((heroesJson as { slug: string; tour?: boolean }[]).filter((l) => l.tour !== false).map((l) => l.slug));
  });

  it('names every place as the whole catalogue does', () => {
    const slim = buildPlaceIndex(heroPlacesOf(heroesJson as never), zonesJson.circles);
    const full = buildPlaceIndex(heroesJson as never, zonesJson.circles);
    for (const h of heroesJson as { lat: number; lon: number }[]) {
      const { x, z } = lonLatToLocal(h.lon, h.lat);
      for (const [dx, dz] of [[0, 0], [150, 0], [0, -400], [900, 900]] as const) expect(slim.resolve(x + dx, z + dz, 'suburb')).toEqual(full.resolve(x + dx, z + dz, 'suburb'));
    }
  });

  it('is a virtual module the app imports', () => {
    const plugin = heroPlaces() as unknown as { resolveId(s: string): string | undefined; load: (this: { addWatchFile(f: string): void }, id: string) => string | undefined };
    const id = plugin.resolveId('virtual:hero-places')!;
    expect(id).toBeTruthy();
    expect(plugin.resolveId('./other')).toBeUndefined();
    const code = plugin.load.call({ addWatchFile() {} }, id)!;
    expect(code.startsWith('export default [')).toBe(true);
    expect(code).toContain('"slug":"boudhanath"');
    expect(code).not.toContain('"fact"');
  });
});
