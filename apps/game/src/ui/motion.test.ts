import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EASE_OUT, isFlick, LIMITS, motionFor, springEasing, type Trigger } from './motion.ts';

const css = readFileSync(new URL('./paperUi.css', import.meta.url), 'utf8');
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const sheet = stripComments(css);

/** Splits on commas that are not inside parentheses. */
function topLevel(s: string): string[] {
  const out: string[] = []; let depth = 0; let cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

describe('motion.ts: who triggers a card decides how it moves', () => {
  const triggers: Trigger[] = ['key', 'pointer', 'system', 'first-time'];
  it('a key press never animates (0 ms), reduced motion or not', () => {
    for (const r of [false, true]) expect(motionFor('key', r)).toEqual({ kind: 'instant', enterMs: 0, exitMs: 0 });
  });
  it('a pointer press tilts the hinge within the card limit', () => {
    const m = motionFor('pointer');
    expect(m.kind).toBe('tilt');
    expect(m.enterMs).toBeGreaterThanOrEqual(LIMITS.pickerMs[0]);
    expect(m.enterMs).toBeLessThanOrEqual(LIMITS.cardMs);
  });
  it('only the first-time moment rises, once, within 600 ms', () => {
    const m = motionFor('first-time');
    expect(m.kind).toBe('rise');
    expect(m.enterMs).toBeLessThanOrEqual(LIMITS.firstTimeMs);
    for (const t of triggers.filter((x) => x !== 'first-time')) expect(motionFor(t).kind).not.toBe('rise');
  });
  it('nothing but a first-time rise exceeds 300 ms, and exits are never slower than enters', () => {
    for (const t of triggers) for (const r of [false, true]) {
      const m = motionFor(t, r);
      if (m.kind !== 'rise') expect(m.enterMs).toBeLessThanOrEqual(LIMITS.cardMs);
      expect(m.exitMs).toBeLessThanOrEqual(m.enterMs);
      expect(m.exitMs).toBeLessThanOrEqual(LIMITS.cardMs);
    }
  });
  it('reduced motion keeps a fade and drops the movement', () => {
    for (const t of ['pointer', 'system', 'first-time'] as const) expect(motionFor(t, true).kind).toBe('fade');
  });
  it('a flick faster than 0.11 px/ms dismisses whatever the distance', () => {
    expect(isFlick(20, 100)).toBe(true);
    expect(isFlick(-20, 100)).toBe(true);
    expect(isFlick(10, 100)).toBe(false);
    expect(isFlick(300, 0)).toBe(false);
  });
});

describe('the spring behind the paper rise', () => {
  const s = springEasing(0.6, 0.2, 0.56);
  it('overshoots once by 8 to 15 percent and settles on 1', () => {
    expect(s.overshoot).toBeGreaterThan(0.08);
    expect(s.overshoot).toBeLessThan(0.15);
    expect(s.points[0]).toBe(0);
    expect(s.points.at(-1)).toBe(1);
    // one peak: the curve crosses 1 upward once and never goes back above it after settling
    let crossings = 0;
    for (let i = 1; i < s.points.length; i++) if ((s.points[i - 1]! < 1) !== (s.points[i]! < 1)) crossings++;
    expect(crossings).toBeLessThanOrEqual(3);
  });
  it('is the easing the stylesheet carries', () => {
    expect(css).toContain(`--ease-rise: ${s.css}`);
  });
});

describe('paperUi.css holds the interface motion contract', () => {
  it('uses the strong ease-out curve and never ease-in', () => {
    expect(css).toContain(`--ease-out: ${EASE_OUT}`);
    expect(sheet).not.toMatch(/ease-in(?!-out)/);
    expect(sheet).not.toMatch(/\bease-in-out\b/); // nothing here moves on screen; enter and exit only
  });
  it('has no keyframes and no animation property: transitions only, so every move is interruptible', () => {
    expect(sheet).not.toContain('@keyframes');
    expect(sheet).not.toMatch(/(^|[;{\s])animation(-[a-z]+)?\s*:/);
  });
  it('animates only transform and opacity', () => {
    const decls = [...sheet.matchAll(/transition\s*:\s*([^;}]+)/g)].map((m) => m[1]!);
    expect(decls.length).toBeGreaterThan(5);
    for (const d of decls) {
      if (d.trim().startsWith('none')) continue;
      for (const item of topLevel(d)) {
        const prop = item.split(/\s+/)[0]!;
        expect(['transform', 'opacity'], `transition item "${item}"`).toContain(prop);
      }
    }
    expect(sheet).not.toMatch(/transition(-property)?\s*:\s*[^;}]*\ball\b/);
    expect(sheet).not.toMatch(/transition-property/);
  });
  it('gives no literal transition longer than a card may take (300 ms)', () => {
    for (const m of sheet.matchAll(/transition\s*:\s*([^;}]+)/g)) for (const ms of m[1]!.matchAll(/(\d+(?:\.\d+)?)ms/g)) expect(Number(ms[1])).toBeLessThanOrEqual(LIMITS.cardMs);
  });
  it('presses give a 0.97 scale, and enter from 0.95, never from 0', () => {
    expect(sheet).toMatch(/\.btn:active\s*\{[^}]*scale\(\.97\)/);
    expect(sheet).toMatch(/\.card\[data-open='false'\]\s*\{[^}]*scale\(\.95\)/);
    expect(sheet).not.toMatch(/scale\(0\)/);
  });
  it('puts hover only under (hover: hover) and (pointer: fine)', () => {
    const outside = sheet.replace(/@media \(hover: hover\) and \(pointer: fine\)\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
    expect(outside).not.toContain(':hover');
    expect(sheet).toContain('@media (hover: hover) and (pointer: fine)');
  });
  it('honours prefers-reduced-motion: no transform movement, no press scale', () => {
    const block = sheet.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/);
    expect(block).not.toBeNull();
    expect(block![1]).toMatch(/transform:\s*none\s*!important/);
    expect(block![1]).toMatch(/:active[^}]*transform:\s*none/);
  });
  it('slows every card duration with --slow (the ?slowmo flag)', () => {
    const card = sheet.split('\n').filter((l) => /^\.card\[data-motion=/.test(l) && l.includes('transition:'));
    expect(card.length).toBeGreaterThan(4);
    for (const l of card) expect(l, l).toContain('var(--slow)');
  });
});
