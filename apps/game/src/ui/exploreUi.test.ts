import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EASE_OUT } from './motion.ts';

// the cards' rules (with the explore chunk) and the HUD buttons' (in the core stylesheet) are one contract
const raw = ['./exploreUi.css', './exploreHud.css'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
const exploreKit = readFileSync(new URL('../late/exploreKit.ts', import.meta.url), 'utf8');
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');
const paper = readFileSync(new URL('./paperUi.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const style = readFileSync(new URL('../style.css', import.meta.url), 'utf8');

describe('the tour, search and Photo stylesheet holds the interface motion contract', () => {
  it('has the HUD buttons in the app stylesheet and the cards with the explore chunk', () => {
    expect(style).toContain("@import './ui/exploreHud.css';");
    expect(style).not.toContain('exploreUi.css');
    expect(exploreKit).toContain("from '../ui/exploreUi.css?inline'");
  });

  it('animates nothing of its own: no keyframes, no animation, no transition (every card moves by the shared .card rules)', () => {
    expect(css).not.toContain('@keyframes');
    expect(css).not.toMatch(/\banimation(-[a-z]+)?\s*:/);
    expect(css).not.toMatch(/\btransition(-[a-z]+)?\s*:/);
  });

  it('puts no hover style of its own and never uses ease-in', () => {
    expect(css).not.toContain(':hover');
    expect(css).not.toMatch(/ease-in/);
    expect(EASE_OUT).toBe('cubic-bezier(0.23, 1, 0.32, 1)');
    expect(paper).toContain(`--ease-out: ${EASE_OUT}`);
  });

  it('never sets a transform of its own on a card (the shared enter and exit own it)', () => {
    expect(css).not.toMatch(/(^|[;{\s])transform\s*:/);
  });

  it('takes the interface away for Photo mode and leaves only the photo panel', () => {
    for (const sel of ['#hud', '#modebar', '#minimap', '#road-names', '#toasts', '#air-tags']) expect(css, sel).toContain(`body.photo ${sel}`);
    expect(css).toMatch(/body\.photo #paper-ui > :not\(#photo-ui\)\s*\{\s*display:\s*none !important/);
  });

  it('is cream card and dark ink under the paper tokens: no white, no black', () => {
    for (const cls of ['.ex-counter', '.ex-caption', '.ex-search', '.ex-hit', '.ex-lm', '.ex-photo']) expect(css, cls).toContain(cls);
    expect(css).not.toMatch(/#fff\b|#ffffff|\bwhite\b|\bblack\b|#000\b/i);
  });
});
