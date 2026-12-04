import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EASE_OUT } from './motion.ts';

// the Drive interface's rules (with the vehicles' chunk) and the mode bar's (in the core stylesheet) are one contract
const css = ['./driveUi.css', './modeBar.css'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
const style = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
const driveKit = readFileSync(new URL('../late/driveKit.ts', import.meta.url), 'utf8');
const decls = (prop: string): string[] => [...css.matchAll(new RegExp(`(?:^|[;{\\s])${prop}\\s*:\\s*([^;}]+)`, 'g'))].map((m) => m[1]!.trim());

describe('the Drive interface stylesheet holds the interface motion contract', () => {
  it('has the mode bar in the core stylesheet and the rest with the vehicles\' chunk', () => {
    expect(style).toContain("@import './ui/modeBar.css';");
    expect(style).not.toContain('driveUi.css');
    expect(driveKit).toContain("from '../ui/driveUi.css?inline'");
  });
  it('animates nothing but transform and opacity, by transition, never by keyframes', () => {
    expect(css).not.toContain('@keyframes');
    expect(css).not.toMatch(/\banimation\s*:/);
    for (const t of decls('transition')) {
      const props = t.split(/,(?![^(]*\))/).map((p) => p.trim().split(/\s+/)[0]);
      for (const p of props) expect(['opacity', 'transform'], `transition of ${p}`).toContain(p);
    }
  });
  it('eases out and never in, and slows with ?slowmo (--slow)', () => {
    expect(css).not.toMatch(/ease-in(?!-out)/);
    for (const t of decls('transition')) { expect(t).toContain('var(--ease-out)'); expect(t).toContain('var(--slow)'); }
    expect(EASE_OUT).toBe('cubic-bezier(0.23, 1, 0.32, 1)');
  });
  it('keeps tooltips inside 125-200 ms', () => {
    const ms = decls('transition').flatMap((t) => [...t.matchAll(/calc\((\d+)ms \* var\(--slow\)\)/g)].map((m) => Number(m[1])));
    expect(ms.length).toBeGreaterThan(0);
    for (const v of ms) { expect(v).toBeGreaterThanOrEqual(125); expect(v).toBeLessThanOrEqual(200); }
  });
  it('puts no hover style of its own (hover lives under the paper UI media query), and the heat bar has no transition', () => {
    expect(css).not.toContain(':hover');
    expect(/\.ah-heatfill\s*\{[^}]*transition/.test(css)).toBe(false);
    expect(/\.ah-stripfill\s*\{[^}]*transition/.test(css)).toBe(false);
  });
  it('honours prefers-reduced-motion for the tooltip', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\.mode-tip\s*\{[^}]*transform:\s*translateX\(-50%\)/);
  });
});
