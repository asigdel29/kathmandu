import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadResume, parseSave, rememberFirstStep, SAVE_KEY, type SaveData, type SaveStorage, serialiseSave, reloadUrl, startAutosave, writeSave } from './Save.ts';

class FakeStorage implements SaveStorage {
  readonly map = new Map<string, string>();
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { this.map.set(k, v); }
  removeItem(k: string) { this.map.delete(k); }
}

const save: SaveData = { version: 1, x: 120.5, y: 3.2, z: -40.25, heading: 1.57, timeOfDay: 7.75, vehicle: 'taxi', savedAt: 1_800_000_000_000, playing: true };
const stored = (extra: Record<string, unknown> = {}) => {
  const s = new FakeStorage();
  s.setItem(SAVE_KEY, JSON.stringify({ ...save, ...extra }));
  return s;
};

describe('serialise and parse', () => {
  it('round trips', () => {
    expect(parseSave(serialiseSave(save))).toEqual(save);
    expect(parseSave(serialiseSave({ ...save, vehicle: null }))).toEqual({ ...save, vehicle: null });
  });
  it('rejects corrupt, mismatched and malformed entries', () => {
    expect(parseSave(null)).toBeNull();
    expect(parseSave('{not json')).toBeNull();
    expect(parseSave('42')).toBeNull();
    expect(parseSave('null')).toBeNull();
    expect(parseSave(JSON.stringify({ ...save, version: 2 }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...save, x: 'a' }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...save, timeOfDay: null }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...save, vehicle: 'hovercraft' }))).toBeNull();
  });
  it('drops unknown fields', () => {
    expect(parseSave(JSON.stringify({ ...save, extra: true }))).toEqual(save);
  });
});

describe('reloadUrl', () => {
  it('opens a walker on foot where the save is, whatever place the link named', () => {
    expect(reloadUrl('https://k.test/?lang=ne&place=boudha&tile=x1_y2&reset=1#@27,85,300', true)).toBe('https://k.test/?lang=ne&mode=walk');
    expect(reloadUrl('https://k.test/?mode=walk', true)).toBe('https://k.test/?mode=walk');
  });
  it('keeps the view in Explore, without the walk or the reset of an earlier address', () => {
    expect(reloadUrl('https://k.test/?lang=ne&mode=walk&reset=1#@27,85,300', false)).toBe('https://k.test/?lang=ne#@27,85,300');
  });
});

describe('loadResume', () => {
  it('restores position, time and vehicle after a write', () => {
    const s = new FakeStorage();
    writeSave(s, save);
    expect(loadResume(s, '')).toEqual({ position: { x: 120.5, y: 3.2, z: -40.25, heading: 1.57 }, timeOfDay: 7.75, vehicle: 'taxi' });
  });
  it('restores on foot when no vehicle was saved', () => {
    expect(loadResume(stored({ vehicle: null }), '').vehicle).toBeUndefined();
  });
  it('returns nothing without an entry', () => {
    expect(loadResume(new FakeStorage(), '')).toEqual({});
  });
  it('ignores and clears corrupt JSON', () => {
    const s = new FakeStorage();
    s.setItem(SAVE_KEY, '{"version":1,');
    expect(loadResume(s, '')).toEqual({});
    expect(s.map.has(SAVE_KEY)).toBe(false);
  });
  it('ignores and clears a version mismatch', () => {
    const s = stored({ version: 2 });
    expect(loadResume(s, '')).toEqual({});
    expect(s.map.has(SAVE_KEY)).toBe(false);
  });
  it('ignores a bad field', () => {
    expect(loadResume(stored({ x: 'a' }), '')).toEqual({});
    expect(loadResume(stored({ vehicle: 'hovercraft' }), '')).toEqual({});
  });
  it('reset=1 clears the entry', () => {
    const s = stored();
    expect(loadResume(s, '?reset=1')).toEqual({});
    expect(s.map.has(SAVE_KEY)).toBe(false);
  });
  it('lets explicit position parameters win', () => {
    for (const q of ['?tile=x14_y17', '?x=1&z=2', '?x=1', '?hero=foo', '?mission=thamel-to-patan']) {
      const r = loadResume(stored(), q);
      expect(r.position, q).toBeUndefined();
      expect(r.vehicle, q).toBeUndefined();
      expect(r.timeOfDay, q).toBe(7.75);
    }
  });
  it('lets an explicit time win', () => {
    const r = loadResume(stored(), '?t=06:00');
    expect(r.timeOfDay).toBeUndefined();
    expect(r.position).toEqual({ x: 120.5, y: 3.2, z: -40.25, heading: 1.57 });
    expect(r.vehicle).toBe('taxi');
  });
  it('lets an explicit vehicle win', () => {
    const r = loadResume(stored(), '?vehicle=motorbike');
    expect(r.vehicle).toBeUndefined();
    expect(r.position).toBeDefined();
  });
  it('keeps the entry when explicit parameters win', () => {
    const s = stored();
    loadResume(s, '?tile=x14_y17&t=06:00');
    expect(parseSave(s.getItem(SAVE_KEY))).toEqual(save);
  });
  it('survives a storage that throws', () => {
    const s: SaveStorage = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); }, removeItem: () => { throw new Error('denied'); } };
    expect(loadResume(s, '')).toEqual({});
    expect(loadResume(s, '?reset=1')).toEqual({});
    expect(() => writeSave(s, save)).not.toThrow();
  });
});

describe('startAutosave', () => {
  afterEach(() => { vi.useRealTimers(); });
  const target = () => {
    const fns = new Set<() => void>();
    return {
      addEventListener: (_: 'visibilitychange', fn: () => void) => { fns.add(fn); },
      removeEventListener: (_: 'visibilitychange', fn: () => void) => { fns.delete(fn); },
      fire: () => { for (const fn of fns) fn(); },
    };
  };

  it('writes every 5 s and on visibilitychange until stopped', () => {
    vi.useFakeTimers();
    const s = new FakeStorage();
    const t = target();
    let n = 0;
    const stop = startAutosave({ storage: s, target: t, snapshot: () => ({ ...save, savedAt: ++n }) });
    vi.advanceTimersByTime(4999);
    expect(s.map.has(SAVE_KEY)).toBe(false);
    vi.advanceTimersByTime(1);
    expect(parseSave(s.getItem(SAVE_KEY))?.savedAt).toBe(1);
    t.fire();
    expect(parseSave(s.getItem(SAVE_KEY))?.savedAt).toBe(2);
    stop();
    vi.advanceTimersByTime(20_000);
    t.fire();
    expect(n).toBe(2);
  });
  it('keeps running when a snapshot throws', () => {
    vi.useFakeTimers();
    const s = new FakeStorage();
    let n = 0;
    const stop = startAutosave({ storage: s, target: target(), snapshot: () => { if (++n === 1) throw new Error('not ready'); return save; } });
    vi.advanceTimersByTime(5000);
    expect(s.map.has(SAVE_KEY)).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(parseSave(s.getItem(SAVE_KEY))).toEqual(save);
    stop();
  });
});

describe('the controls-card flag', () => {
  it('round trips as part of the entry and is absent until set', () => {
    expect(parseSave(serialiseSave(save))).not.toHaveProperty('controlsSeen');
    expect(parseSave(serialiseSave({ ...save, controlsSeen: true }))).toEqual({ ...save, controlsSeen: true });
  });
  it('treats anything but true as not seen, without discarding the entry', () => {
    for (const bad of ['yes', 1, null, false]) {
      expect(parseSave(JSON.stringify({ ...save, controlsSeen: bad })), String(bad)).toEqual(save);
    }
  });
  it('is restored on load, whatever the URL says about place, time or vehicle', () => {
    const s = stored({ controlsSeen: true });
    expect(loadResume(s, '').controlsSeen).toBe(true);
    expect(loadResume(s, '?tile=x14_y17&t=06:00&vehicle=taxi').controlsSeen).toBe(true);
    expect(loadResume(stored(), '').controlsSeen).toBeUndefined();
  });
  it('reset=1 forgets it, so the first steps show again', () => {
    const s = stored({ controlsSeen: true });
    expect(loadResume(s, '?reset=1')).toEqual({});
    expect(loadResume(s, '').controlsSeen).toBeUndefined();
  });
  it('rememberFirstStep done keeps the stored position, sets the flag and drops the step', () => {
    const s = stored({ firstStep: 'enter' });
    rememberFirstStep(s, () => ({ ...save, x: 999 }), undefined);
    expect(parseSave(s.getItem(SAVE_KEY))).toEqual({ ...save, controlsSeen: true });
  });
  it('rememberFirstStep keeps the next step, and a load restores it', () => {
    const s = new FakeStorage();
    rememberFirstStep(s, () => ({ ...save, x: 5 }), 'look');
    expect(loadResume(s, '').firstStep).toBe('look');
    expect(loadResume(s, '').controlsSeen).toBeUndefined();
    expect(parseSave(s.getItem(SAVE_KEY))?.x).toBe(5);
    expect(parseSave(JSON.stringify({ ...save, firstStep: 'swim' }))).toEqual(save);
  });
  it('rememberFirstStep survives a storage that throws or a snapshot that is not ready', () => {
    const bad: SaveStorage = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); }, removeItem: () => { throw new Error('denied'); } };
    expect(() => rememberFirstStep(bad, () => save, undefined)).not.toThrow();
    const s = new FakeStorage();
    expect(() => rememberFirstStep(s, () => { throw new Error('not ready'); }, 'look')).not.toThrow();
    expect(s.map.has(SAVE_KEY)).toBe(false);
  });
  it('autosave snapshots that carry the flag keep it', () => {
    vi.useFakeTimers();
    const s = new FakeStorage();
    const stop = startAutosave({ storage: s, target: { addEventListener() {}, removeEventListener() {} }, snapshot: () => ({ ...save, controlsSeen: true }) });
    vi.advanceTimersByTime(5000);
    expect(loadResume(s, '').controlsSeen).toBe(true);
    stop();
    vi.useRealTimers();
  });
});

describe('the live clock is not restored', () => {
  it('a save from a live clock gives no time, a played day does', () => {
    const live = stored({ playing: undefined });
    expect(loadResume(live, '').timeOfDay).toBeUndefined();
    expect(loadResume(live, '').position).toBeDefined();
    expect(loadResume(stored(), '').timeOfDay).toBe(7.75);
    expect(parseSave(JSON.stringify({ ...save, playing: 'yes' }))?.playing).toBeUndefined();
  });
});

describe('the time a first-run step has been on show', () => {
  it('is restored with the step, and a new step starts without it', () => {
    const s = stored({ firstStep: 'look', stepTime: 90 });
    expect(loadResume(s, '').stepTime).toBe(90);
    rememberFirstStep(s, () => save, 'enter');
    expect(loadResume(s, '').stepTime).toBeUndefined();
    expect(parseSave(JSON.stringify({ ...save, stepTime: -1 }))).toEqual(save);
  });
});
