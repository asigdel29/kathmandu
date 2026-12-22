// Tests for the credits screen: its attributions match the docs, it loads after the first frame, and it holds the interface motion rules.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CREDITS, creditLine } from './credits.ts';
import { EASE_OUT, LIMITS } from './motion.ts';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
const stripComments = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '');
const all = CREDITS.flatMap((s) => s.credits);

describe('the credits the screen lists', () => {
  it('names every source the release must credit', () => {
    const who = all.map((c) => c.who).join(' | ');
    for (const name of ['OpenStreetMap contributors', 'Overture Maps Foundation', 'Google Open Buildings v3', 'Mapzen/AWS Terrain Tiles', 'Open-Meteo.com', 'adsb.lol', 'adsb.fi', 'The OpenSky Network', 'adsbdb', 'DeVern', 'Shikhar', 'Georgia']) {
      expect(who, name).toContain(name);
    }
  });
  it('gives the licence or the terms of the sources that have one', () => {
    const licence = (who: string): string | undefined => all.find((c) => c.who.includes(who))!.licence;
    expect(licence('OpenStreetMap contributors')).toBe('ODbL 1.0');
    expect(licence('Open-Meteo.com')).toBe('CC BY 4.0');
    expect(licence('Google Open Buildings v3')).toBe('CC BY 4.0');
    expect(licence('adsb.lol')).toBe('ODbL 1.0');
    expect(licence('DeVern')).toBe('CC0 1.0');
    expect(licence('Shikhar')).toBe('MIT');
  });
  it('gives every credit a subject and a name, and only https links', () => {
    for (const c of all) {
      expect(c.what.length, c.who).toBeGreaterThan(0);
      expect(c.who.length, c.what).toBeGreaterThan(0);
      if (c.url) expect(c.url).toMatch(/^https:\/\//);
    }
    expect(new Set(CREDITS.map((s) => s.title)).size).toBe(CREDITS.length);
  });
  it('writes a credit as one line of text', () => {
    expect(creditLine({ what: 'Weather and air quality', who: 'Open-Meteo.com', licence: 'CC BY 4.0', url: 'https://open-meteo.com/' })).toBe('Weather and air quality: Open-Meteo.com (CC BY 4.0)');
    expect(creditLine({ what: 'Latin type', who: 'Georgia' })).toBe('Latin type: Georgia');
  });
  it('has the same names, licences and links as the README and docs/credits.md', () => {
    const readme = read('../../../../README.md');
    const doc = read('../../../../docs/credits.md');
    for (const c of all) {
      for (const [name, text] of [['README.md', readme], ['docs/credits.md', doc]] as const) {
        expect(text, `${c.who} in ${name}`).toContain(c.who);
        if (c.licence) expect(text, `${c.licence} in ${name}`).toContain(c.licence);
      }
      if (c.url) expect(readme, `${c.url} in README.md`).toContain(c.url);
    }
  });
  it('names the CC0 asset sources the project permits, as the README does', () => {
    const assets = CREDITS.find((s) => s.title === 'Assets');
    expect(assets, 'an Assets group').toBeDefined();
    const readme = read('../../../../README.md');
    for (const source of ['Poly Haven', 'Kenney', 'Quaternius', 'ambientCG']) {
      expect(assets!.note, source).toContain(source);
      expect(readme, `${source} in README.md`).toContain(source);
    }
    expect(assets!.note).toContain('CC0');
  });
  it('credits every library the game bundles', () => {
    const dependencies = (path: string): string[] => Object.keys((JSON.parse(read(path)) as { dependencies?: Record<string, string> }).dependencies ?? {});
    // the libraries of the game and of the workspace packages it bundles (`@ktm/schema`, `@ktm/geo`)
    const bundled = dependencies('../../package.json').flatMap((name) => (name.startsWith('@ktm/') ? dependencies(`../../../../packages/${name.slice(5)}/package.json`) : [name]));
    // a new library must be added here, on the screen and in the docs, with the licence its package states
    const credited: Record<string, { who: string; licence: string }> = {
      three: { who: 'three.js', licence: 'MIT' },
      '@dimforge/rapier3d-compat': { who: 'Rapier', licence: 'Apache-2.0' },
      zod: { who: 'Zod', licence: 'MIT' },
    };
    expect(bundled.sort()).toEqual(Object.keys(credited).sort());
    const doc = read('../../../../docs/credits.md');
    const code = CREDITS.find((s) => s.title === 'Code')!.credits;
    for (const [name, { who, licence }] of Object.entries(credited)) {
      expect(code.find((c) => c.who === who)?.licence, name).toBe(licence);
      expect(doc, `${name} in docs/credits.md`).toContain(`\`${name}\``);
    }
  });
});

describe('the credits screen loads after the first frame', () => {
  const core = ['../main.ts', './Menus.ts', './Hud.ts', './Cards.ts', './parts.ts', '../boot/entry.ts'];
  it('is mounted by the late interface chunk', () => {
    const uiKit = read('../late/uiKit.ts');
    expect(uiKit).toContain("from '../ui/CreditsCard.ts'");
    expect(stripComments(uiKit)).toMatch(/mountCredits\(/);
  });
  it('is not imported by the code of the first frame', () => {
    for (const file of core) expect(read(file), file).not.toMatch(/CreditsCard|mountCredits|credits\.(ts|css)/);
  });
  it('carries its stylesheet inside its own chunk, not in the core stylesheet', () => {
    expect(read('../style.css')).not.toMatch(/credits/i);
    expect(read('../../index.html')).not.toMatch(/credits/i);
    expect(read('./CreditsCard.ts')).toContain("from './credits.css?inline'");
  });
});

describe('the credits screen holds the interface motion rules', () => {
  const css = stripComments(read('./credits.css'));
  const card = read('./CreditsCard.ts');
  const shared = stripComments(read('./paperUi.css'));
  it('opens and closes as a paper card, by the trigger that asked', () => {
    expect(card).toMatch(/new Card\(/);
    expect(card).toMatch(/'pointer'/);
    expect(card).toMatch(/'key'/);
  });
  it('adds no motion of its own: no keyframes, no animation, no transition', () => {
    expect(css).not.toContain('@keyframes');
    expect(css).not.toMatch(/\banimation\s*:/);
    expect(css).not.toMatch(/\btransition\s*:/);
    expect(css).not.toContain(':hover');
  });
  it('rides the shared card and button rules: ease-out, transform and opacity only, buttons 100-160 ms, reduced motion', () => {
    expect(EASE_OUT).toBe('cubic-bezier(0.23, 1, 0.32, 1)');
    expect(shared).toContain(`--ease-out: ${EASE_OUT}`);
    const button = /\.btn\s*\{[^}]*transition:\s*transform (\d+)ms var\(--ease-out\)/.exec(shared);
    expect(button).not.toBeNull();
    expect(Number(button![1])).toBeGreaterThanOrEqual(LIMITS.buttonMs[0]);
    expect(Number(button![1])).toBeLessThanOrEqual(LIMITS.buttonMs[1]);
    for (const t of [...shared.matchAll(/\.card[^{]*\{[^}]*transition:\s*([^;}]+)/g)].map((m) => m[1]!)) {
      if (t.trim().startsWith('none')) continue;
      for (const part of t.split(/,(?![^(]*\))/)) expect(['opacity', 'transform'], t).toContain(part.trim().split(/\s+/)[0]);
      expect(t).toMatch(/var\(--ease-(out|rise)\)/);
    }
    expect(shared).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.card, \.card > \.hinge \{ transform: none !important; \}/);
  });
});
