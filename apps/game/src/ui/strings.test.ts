import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { EN_LATE } from './strings.late.ts';
import { NE } from './strings.ne.ts';
import { distance, EN, lang, npr, num, pickLang, plural, setTable, t, useLang, type Key } from './strings.ts';

const ALL: Record<Key, string> = { ...EN, ...EN_LATE };
const keys = Object.keys(ALL) as Key[];
const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const DEVANAGARI = /[\u0900-\u097F]/;

afterEach(() => setTable('en'));

describe('the interface text table', () => {
  it('gives each key an English and a Nepali text, and no Nepali text is empty, its key or the English text', () => {
    expect(keys.length).toBeGreaterThan(100);
    expect(Object.keys(NE).sort()).toEqual([...keys].sort());
    for (const k of keys) {
      expect(ALL[k].trim(), k).not.toBe('');
      expect(NE[k].trim(), k).not.toBe('');
      expect(NE[k], k).not.toBe(k);
      expect(NE[k], k).not.toBe(ALL[k]);
      expect(DEVANAGARI.test(NE[k]), `${k} is written in Devanagari`).toBe(true);
    }
  });
  it('fills the same blanks in both languages', () => {
    for (const k of keys) expect(holes(NE[k]), k).toEqual(holes(ALL[k]));
  });
  it('holds each key once: in the part of the first frame or in the late part', () => {
    expect(Object.keys(EN).filter((k) => k in EN_LATE)).toEqual([]);
  });
  it('a module that prints a late key takes `t` from the late part (it carries that text)', () => {
    const src = new URL('..', import.meta.url);
    const late = new Set(Object.keys(EN_LATE));
    for (const dir of ['', 'ui/', 'activities/', 'modes/', 'map/', 'missions/']) {
      for (const f of readdirSync(new URL(dir, src)).filter((x: string) => x.endsWith('.ts') && !x.endsWith('.test.ts') && !x.startsWith('strings'))) {
        const code = readFileSync(new URL(`${dir}${f}`, src), 'utf8');
        if (!/from '(\.\/|\.\.\/ui\/)strings\.ts'/.test(code)) continue;
        const used = [...code.matchAll(/\b(?:t|tr|plural\([^,]+,)\(?\s*'([a-z]+\.[\w.]+)'/g)].map((m) => m[1]!);
        const prefixes = [...code.matchAll(/\bt\(`([a-z]+)\.\$\{/g)].map((m) => `${m[1]}.`);
        expect(used.filter((k) => late.has(k)), `${dir}${f}`).toEqual([]);
        expect(prefixes.filter((p) => [...late].some((k) => k.startsWith(p))), `${dir}${f}`).toEqual([]);
      }
    }
  });
  it('fills a text from its values, numbers in the language digits', () => {
    expect(t('ex.someVisited', { a: 3, n: 42 })).toBe('3 of 42 visited.');
    expect(t('hud.pause', { k: 'P' })).toBe('Pause (P)');
    expect(plural(1, 'ah.ride.one', 'ah.ride.other')).toBe('1 ride');
    expect(plural(1234, 'ah.ride.one', 'ah.ride.other')).toBe('1,234 rides');
    setTable('ne', NE);
    expect(lang()).toBe('ne');
    expect(t('ex.someVisited', { a: 3, n: 42 })).toBe('४२ मध्ये ३ पुगियो।');
    expect(t('pause.resume')).toBe('जारी राख्नुहोस्');
  });
  it('writes numbers, rupees and distances with Intl for the language', () => {
    expect(npr(1234.4)).toBe('NPR 1,234');
    expect(distance(850)).toBe('850 m');
    expect(distance(1234)).toBe('1.2 km');
    expect(num(12345)).toBe('12,345');
    setTable('ne', NE);
    expect(npr(1234.4)).toBe('रु १,२३४');
    expect(distance(850)).toBe('८५० मि.');
    expect(distance(1234)).toBe('१.२ कि.मि.');
  });
});

describe('the language', () => {
  it('comes from the URL, then the setting, then the browser', () => {
    expect(pickLang({ search: '?lang=ne', stored: 'en', languages: ['en-US'] })).toBe('ne');
    expect(pickLang({ search: '', stored: 'ne', languages: ['en-US'] })).toBe('ne');
    expect(pickLang({ search: '?lang=xx', stored: null, languages: ['ne-NP', 'en'] })).toBe('ne');
    expect(pickLang({ stored: 'fr', languages: ['de-DE', 'en-GB', 'ne'] })).toBe('en');
    expect(pickLang({})).toBe('en');
  });
  it('loads the Nepali table late and marks the page', async () => {
    const doc = { documentElement: { lang: '' } };
    await useLang('ne', doc);
    expect(doc.documentElement.lang).toBe('ne');
    expect(t('controls.gotIt')).toBe('बुझेँ');
    await useLang('en', doc);
    expect(doc.documentElement.lang).toBe('en');
    expect(t('controls.gotIt')).toBe('Got it');
  });
});
