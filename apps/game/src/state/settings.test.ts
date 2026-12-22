import { describe, expect, it } from 'vitest';
import { applyMotion, DEFAULT_SETTINGS, loadSettings, parseSettings, saveSettings, SETTINGS_KEY, TEXT_SCALES } from './settings.ts';

const store = (raw?: string) => {
  const m = new Map<string, string>(raw === undefined ? [] : [[SETTINGS_KEY, raw]]);
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, m };
};

describe('the settings entry', () => {
  it('gives the defaults for an entry that does not parse, or is of another version, or of the wrong shape', () => {
    for (const raw of [undefined, '', '{', 'null', '42', '"x"', '[]', '{"v":2,"text":1.5}', '{"v":1,"text":"big","motion":7,"keys":"KeyK"}']) {
      expect(loadSettings(store(raw)), String(raw)).toEqual(DEFAULT_SETTINGS);
    }
  });
  it('keeps what is valid and drops what is not, field by field', () => {
    const s = parseSettings(JSON.stringify({ v: 1, text: 1.5, motion: { shake: false, lead: 'x', ui: true }, keys: { jump: 'KeyK', run: 5, nope: 'KeyZ' }, lang: 'ne' }));
    expect(s.text).toBe(1.5);
    expect(s.motion).toEqual({ shake: false, lead: null, ui: true });
    expect(s.keys).toEqual({ jump: 'KeyK' });
    expect(s.lang).toBe('ne');
    expect(parseSettings(JSON.stringify({ v: 1, text: 2 })).text).toBe(1);
  });
  it('drops a key map in which two actions share a key', () => {
    expect(parseSettings(JSON.stringify({ v: 1, keys: { jump: 'KeyK', horn: 'KeyK' } })).keys).toEqual({});
    expect(parseSettings(JSON.stringify({ v: 1, keys: { jump: 'KeyH' } })).keys).toEqual({}); // H is still the horn's
  });
  it('writes its own entry with a version, and reads it back', () => {
    const st = store();
    const s = { ...DEFAULT_SETTINGS, text: 1.25 as const, keys: { jump: 'KeyK' } };
    saveSettings(st, s);
    expect(JSON.parse(st.m.get(SETTINGS_KEY)!)).toMatchObject({ v: 1, text: 1.25 });
    expect(loadSettings(st)).toEqual(s);
    expect(TEXT_SCALES).toEqual([1, 1.25, 1.5]);
  });
  it('motion follows the system until the player chooses', () => {
    expect(applyMotion(DEFAULT_SETTINGS.motion, false)).toEqual({ shake: true, lead: true, ui: true });
    expect(applyMotion(DEFAULT_SETTINGS.motion, true)).toEqual({ shake: false, lead: false, ui: false });
    expect(applyMotion({ shake: true, lead: null, ui: false }, true)).toEqual({ shake: true, lead: false, ui: false });
  });
});
