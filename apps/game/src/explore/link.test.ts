import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadResume, SAVE_KEY, type SaveStorage } from '../state/Save.ts';
import { readConfig } from '../config.ts';
import { buildLinkQuery, formatTimeParam, LANDMARK_SPAWN_OFFSET_M, parsePlaceRef, parseTimeParam, parseWeather, placeParamFor, resolvePlace, WEATHERS } from './link.ts';
import { parseLandmarks } from './landmarks.ts';

const stops = parseLandmarks(JSON.parse(readFileSync(new URL('../../../../world/heroes/heroes.json', import.meta.url), 'utf8')));
const boudha = stops.find((s) => s.slug === 'boudhanath')!;

/** What the game reads back from a link: the place (resolved to a point), the clock and the weather. */
function restore(query: string) {
  const q = new URLSearchParams(query);
  const place = resolvePlace(parsePlaceRef(q.get('place')), stops);
  return { place, t: parseTimeParam(q.get('t')), weather: parseWeather(q.get('weather')) };
}

describe('the place link', () => {
  it('writes place, time and weather, in that order, and reads them back (a point)', () => {
    const q = buildLinkQuery('', { x: -5731.4, z: -1801.6, timeOfDay: 20.5, weather: 'mist' }, stops);
    expect(q).toBe('?place=-5731,-1802&t=20:30&weather=mist');
    const r = restore(q);
    expect(r.place).toEqual({ x: -5731, z: -1802 });
    expect(r.t).toBeCloseTo(20.5, 6);
    expect(r.weather).toBe('mist');
  });

  it('names a landmark within 120 m by its slug and starts 60 m south of it', () => {
    const q = buildLinkQuery('', { x: boudha.x + 30, z: boudha.z - 40, timeOfDay: 16.5, weather: 'clear' }, stops);
    expect(q).toBe('?place=boudhanath&t=16:30&weather=clear');
    const r = restore(q);
    expect(r.place).toMatchObject({ slug: 'boudhanath', tile: boudha.tile, x: boudha.x, z: boudha.z + LANDMARK_SPAWN_OFFSET_M });
  });

  it('writes the nearest landmark and a plain point beyond 120 m', () => {
    expect(placeParamFor(boudha.x + 119, boudha.z, stops)).toBe('boudhanath');
    expect(placeParamFor(boudha.x + 130, boudha.z, stops)).toMatch(/^-?\d+,-?\d+$/);
  });

  it('round-trips every weather and the minutes of the day', () => {
    for (const w of WEATHERS) expect(restore(buildLinkQuery('', { x: 10, z: 20, timeOfDay: 6.25, weather: w }, stops)).weather).toBe(w);
    for (const h of [0, 5.5, 12.75, 23.98]) expect(parseTimeParam(formatTimeParam(h))).toBeCloseTo(Math.round(h * 60) / 60, 6);
    expect(formatTimeParam(24)).toBe('00:00');
  });

  it('replaces the old place parameters and keeps the other flags', () => {
    const q = buildLinkQuery('?traffic=0&x=1&z=2&tile=x14_y17&hero=boudhanath&t=09:00&mood=day', { x: 0, z: 0, timeOfDay: 7, weather: 'rain' }, stops);
    expect(q).toBe('?place=0,0&t=07:00&weather=rain&traffic=0&mood=day');
  });

  it('rejects what it cannot read', () => {
    expect(parsePlaceRef('Boudha!')).toBeUndefined();
    expect(parsePlaceRef('1,2,3')).toBeUndefined();
    expect(parsePlaceRef(null)).toBeUndefined();
    expect(parseTimeParam('25:00')).toBeUndefined();
    expect(parseTimeParam('noon')).toBeUndefined();
    expect(parseWeather('hail')).toBeUndefined();
    expect(resolvePlace(parsePlaceRef('nowhere'), stops)).toBeUndefined();
  });

  it('is what the game config reads at start', () => {
    const c = readConfig('?place=boudhanath&t=20:30&weather=mist', '/world/');
    expect(c.place).toEqual({ slug: 'boudhanath' });
    expect(c.weather).toBe('mist');
    expect(c.timeOfDay).toBeCloseTo(20.5, 6);
    const p = readConfig('?place=-5731,-1802', '/world/');
    expect(p.place).toEqual({ x: -5731, z: -1802 });
    expect(p.weather).toBeUndefined();
  });

  it('wins over the saved position but not over the saved progress', () => {
    const s = new Map<string, string>();
    const storage: SaveStorage = { getItem: (k) => s.get(k) ?? null, setItem: (k, v) => { s.set(k, v); }, removeItem: (k) => { s.delete(k); } };
    storage.setItem(SAVE_KEY, JSON.stringify({ version: 1, x: 1, y: 2, z: 3, heading: 0, timeOfDay: 8, vehicle: null, savedAt: 1, visited: ['boudhanath'] }));
    const r = loadResume(storage, '?place=boudhanath&t=20:30');
    expect(r.position).toBeUndefined();
    expect(r.timeOfDay).toBeUndefined();
    expect(r.visited).toEqual(['boudhanath']);
    expect(loadResume(storage, '').position).toMatchObject({ x: 1, z: 3 });
  });
});
