import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formatHash, parseHash, type View } from '../camera/view.ts';
import { readConfig } from '../config.ts';
import { loadResume, SAVE_KEY, type SaveStorage } from '../state/Save.ts';
import { PRESETS } from '../weather/presets.ts';
import type { PresetName } from '../weather/types.ts';
import { parseLandmarks } from './landmarks.ts';
import { buildLinkQuery, buildLinkUrl, formatTimeParam, LANDMARK_SPAWN_OFFSET_M, parsePlaceRef, parseTimeParam, placeParamFor, placeView, presetFor, resolvePlace, walkSpawn } from './link.ts';

const stops = parseLandmarks(JSON.parse(readFileSync(new URL('../../../../world/heroes/heroes.json', import.meta.url), 'utf8')));
const boudha = stops.find((s) => s.slug === 'boudhanath')!;

/** What the game reads back from a link, through the same functions main.ts uses: the config (place, t, weather) and the hash. */
function restore(url: string) {
  const u = new URL(url);
  const c = readConfig(u.search, '/world/');
  return { place: resolvePlace(c.place, stops), view: parseHash(u.hash), timeOfDay: c.timeGiven ? c.timeOfDay : undefined, weather: c.weather };
}

describe('the place link', () => {
  it('writes place, time and weather, in that order, then the camera hash, and reads them back (a point)', () => {
    const view: View = { x: -5731.4, z: -1801.6, dist: 345, tilt: 46, heading: 73.5 };
    const url = buildLinkUrl('https://ktm.example/', '', { view, timeOfDay: 20.5, weather: 'mist' }, stops);
    expect(url).toBe('https://ktm.example/?place=-5731,-1802&t=20:30&weather=mist#-5731,-1802,345,46.0,73.5');
    const r = restore(url);
    expect(r.place).toEqual({ x: -5731, z: -1802 });
    expect(r.timeOfDay).toBeCloseTo(20.5, 6);
    expect(r.weather).toBe('mist');
    expect(r.view).toEqual({ x: -5731, z: -1802, dist: 345, tilt: 46, heading: 73.5 });
  });

  it('names a landmark within 120 m by its slug', () => {
    const view: View = { x: boudha.x + 30, z: boudha.z - 40, dist: 200, tilt: 44, heading: 10 };
    const url = buildLinkUrl('http://localhost:5173/', '', { view, timeOfDay: 16.5, weather: 'clear' }, stops);
    expect(url).toContain('?place=boudhanath&t=16:30&weather=clear#');
    const r = restore(url);
    expect(r.place).toMatchObject({ slug: 'boudhanath', tile: boudha.tile, x: boudha.x, z: boudha.z });
    expect(formatHash(r.view!)).toBe(formatHash(view));
  });

  it('writes the nearest landmark within 120 m and a plain point beyond it', () => {
    expect(placeParamFor(boudha.x + 119, boudha.z, stops)).toBe('boudhanath');
    expect(placeParamFor(boudha.x + 130, boudha.z, stops)).toMatch(/^-?\d+,-?\d+$/);
  });

  it('round-trips every weather and the minutes of the day', () => {
    for (const w of ['live', 'clear', 'overcast', 'rain', 'mist'] as const) {
      const q = buildLinkQuery('', { x: 10, z: 20, timeOfDay: 6.25, weather: w }, stops);
      expect(readConfig(q, '/world/').weather).toBe(w);
    }
    for (const h of [0, 5.5, 12.75, 23.98]) expect(parseTimeParam(formatTimeParam(h))).toBeCloseTo(Math.round(h * 60) / 60, 6);
    expect(formatTimeParam(24)).toBe('00:00');
  });

  it('replaces the old place parameters and keeps the other flags', () => {
    const q = buildLinkQuery('?traffic=0&x=1&z=2&tile=x14_y17&hero=boudhanath&t=09:00&mood=day&mode=walk', { x: 0, z: 0, timeOfDay: 7, weather: 'rain' }, stops);
    expect(q).toBe('?place=0,0&t=07:00&weather=rain&traffic=0&mood=day');
  });

  it('rejects what it cannot read', () => {
    expect(parsePlaceRef('Boudha!')).toBeUndefined();
    expect(parsePlaceRef('1,2,3')).toBeUndefined();
    expect(parsePlaceRef(null)).toBeUndefined();
    expect(parseTimeParam('25:00')).toBeUndefined();
    expect(parseTimeParam('noon')).toBeUndefined();
    expect(readConfig('?weather=hail', '/world/').weather).toBeUndefined();
    expect(resolvePlace(parsePlaceRef('nowhere'), stops)).toBeUndefined();
  });

  it('opens a link without a hash on the landmark, tilted into the lens range, and a walker 60 m south of it', () => {
    const r = restore('http://x/?place=boudhanath&t=20:30&weather=mist');
    expect(r.view).toBeUndefined();
    const v = placeView(r.place!);
    expect(v).toMatchObject({ x: boudha.x, z: boudha.z, heading: 0 });
    expect(v.tilt).toBeGreaterThanOrEqual(40);
    expect(v.tilt).toBeLessThanOrEqual(54);
    expect(walkSpawn(r.place!)).toEqual({ x: boudha.x, z: boudha.z + LANDMARK_SPAWN_OFFSET_M });
    expect(walkSpawn({ x: 5, z: 6 })).toEqual({ x: 5, z: 6 });
  });

  it('is what the game config reads at start', () => {
    const c = readConfig('?place=boudhanath&t=20:30&weather=mist', '/world/');
    expect(c.place).toEqual({ slug: 'boudhanath' });
    expect(c.weather).toBe('mist');
    expect(c.timeGiven).toBe(true);
    expect(c.timeOfDay).toBeCloseTo(20.5, 6);
    expect(readConfig('?place=-5731,-1802', '/world/').place).toEqual({ x: -5731, z: -1802 });
    expect(readConfig('', '/world/').place).toBeUndefined();
  });

  it('wins over the saved position but not over the saved progress', () => {
    const s = new Map<string, string>();
    const storage: SaveStorage = { getItem: (k) => s.get(k) ?? null, setItem: (k, v) => { s.set(k, v); }, removeItem: (k) => { s.delete(k); } };
    storage.setItem(SAVE_KEY, JSON.stringify({ version: 1, x: 1, y: 2, z: 3, heading: 0, timeOfDay: 8, playing: true, vehicle: null, savedAt: 1, visited: ['boudhanath'] }));
    const r = loadResume(storage, '?place=boudhanath&t=20:30');
    expect(r.position).toBeUndefined();
    expect(r.timeOfDay).toBeUndefined();
    expect(r.visited).toEqual(['boudhanath']);
    expect(loadResume(storage, '').position).toMatchObject({ x: 1, z: 3 });
  });
});

describe('presetFor (a live sky written as the preset it looks like)', () => {
  it('maps each of the four chosen skies to itself', () => {
    for (const name of Object.keys(PRESETS) as PresetName[]) expect(presetFor(PRESETS[name])).toBe(name);
  });

  it('reads a rainy, a misty and a dry reading as rain, mist and clear', () => {
    expect(presetFor({ ...PRESETS.clear, cloud: 85, precipMm: 1.2, code: 61, visibilityM: 8000 })).toBe('rain');
    expect(presetFor({ ...PRESETS.clear, cloud: 40, visibilityM: 1200, code: 45 })).toBe('mist');
    expect(presetFor({ ...PRESETS.clear, cloud: 20, visibilityM: 30000 })).toBe('clear');
    expect(presetFor({ ...PRESETS.clear, cloud: 80, visibilityM: 15000 })).toBe('overcast');
  });
});
