import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Interface text goes through the table (`strings.ts`), never straight into the page. A literal with a Latin word in it,
 * passed to `text:`, `title:`, `placeholder:`, `'aria-label':` or `say(` (or pushed as a toast), is English that a Nepali
 * reader would see untranslated. Key caps (one letter, `Esc`, `Enter`), symbols and class names are not sentences.
 */
const SRC = new URL('..', import.meta.url);
/** The tables themselves, and `credits.ts`: attributions are printed as their sources word them (credits.test.ts holds them to docs/credits.md). */
const EXEMPT = new Set(['strings.ts', 'strings.ne.ts', 'credits.ts']);
const files = (dir: string): string[] => readdirSync(new URL(dir, SRC)).filter((f: string) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !EXEMPT.has(f)).map((f: string) => `${dir}${f}`);
/** A line that prints for developers only (the `?debug` line, an error report) says so with this mark. */
const DEBUG_MARK = 'ui-text: debug';

/** A literal ('...', "..." or a template with its `${}` parts taken out) that holds a word of two or more Latin letters. */
const LITERAL = String.raw`(?:'([^'\\]*)'|"([^"\\]*)"|\x60((?:[^\x60\\]|\\.)*)\x60)`;
const SINKS = [
  new RegExp(String.raw`\b(?:text|title|placeholder|'aria-label')\s*:\s*${LITERAL}`, 'g'),
  new RegExp(String.raw`\bsay\(\s*${LITERAL}`, 'g'),
  new RegExp(String.raw`\btoasts\.push\(\s*${LITERAL}`, 'g'),
  new RegExp(String.raw`\.textContent\s*=\s*${LITERAL}`, 'g'),
];
/** Key caps the cards print as they are. */
const CAPS = new Set(['Esc', 'Enter', 'Shift', 'Space', 'PgUp', 'PgDn', 'Home']);

function englishIn(text: string): string[] {
  const src = text.split('\n').filter((l) => !l.includes(DEBUG_MARK)).join('\n');
  const out: string[] = [];
  for (const re of SINKS) {
    for (const m of src.matchAll(re)) {
      const lit = (m[1] ?? m[2] ?? m[3] ?? '').replace(/\$\{[^}]*\}/g, '');
      if (/^[a-z]+(\.\w+)+$/.test(lit)) continue; // a key of the table
      const words = lit.match(/[A-Za-z]{2,}/g) ?? [];
      if (words.some((w) => !CAPS.has(w))) out.push(m[0]);
    }
  }
  return out;
}

describe('interface text', () => {
  it('the check finds English sentences and lets key caps through', () => {
    expect(englishIn(`h('span', { text: 'Resume' })`)).toHaveLength(1);
    expect(englishIn('say(`Saved ${name}`)')).toHaveLength(1);
    expect(englishIn(`this.toasts.push('Fare paid', x)`)).toHaveLength(1);
    expect(englishIn(`h('kbd', { text: 'Esc' }), h('span', { text: 'N' }), h('b', { text: t('pause.resume') }), h('i', { text: \`\${a} / \${b}\` })`)).toEqual([]);
  });
  for (const f of [...files('ui/'), ...files('activities/'), 'main.ts']) {
    it(`${f} prints no English literal`, () => {
      expect(englishIn(readFileSync(new URL(f, SRC), 'utf8'))).toEqual([]);
    });
  }
});
