/** The first-run steps: the model that moves through move, look and enter, and the control each device shows. */
import { describe, expect, it } from 'vitest';
import { NE } from './strings.ne.ts';
import { setTable } from './strings.ts';
import { advanceStep, type FirstStep, stepHint } from './firstSteps.ts';

const STEPS: FirstStep[] = ['move', 'look', 'enter'];
/** A name of a keyboard key, as a step would print it. */
const KEY_NAME = /\b(W|A|S|D|E|G|Q|WASD|Enter|Esc|Shift|Space)\b|↵/;

describe('the step model', () => {
  it('goes through move, look and enter, then is done', () => {
    expect(advanceStep('move', 'move')).toBe('look');
    expect(advanceStep('look', 'look')).toBe('enter');
    expect(advanceStep('enter', 'enter')).toBeUndefined();
  });
  it('a repeated or an early action does not move it back or on', () => {
    expect(advanceStep('look', 'move')).toBe('look');
    expect(advanceStep('enter', 'move')).toBe('enter');
    expect(advanceStep('enter', 'look')).toBe('enter');
    expect(advanceStep('move', 'enter')).toBe('move');
    for (const a of STEPS) expect(advanceStep(undefined, a)).toBeUndefined();
  });
});

describe('the control a step shows', () => {
  it('the keys and the pad name their control', () => {
    expect(STEPS.map((s) => stepHint(s, 'walk', 'key', false).control)).toEqual(['W A S D', 'Q', 'G']);
    expect(stepHint('look', 'explore', 'key', false).control).toBe('Q E');
    expect(stepHint('enter', 'walk', 'key', true).control).toBe('E');
    expect(stepHint('enter', 'walk', 'pad', true).control).toBe('A');
    for (const s of STEPS) expect(stepHint(s, 'walk', 'pad', false).control, s).not.toBe('');
  });
  it('touch names no keyboard key, in either camera', () => {
    for (const s of STEPS) for (const mode of ['walk', 'explore'] as const) for (const near of [false, true]) {
      const h = stepHint(s, mode, 'touch', near);
      expect(`${h.control} ${h.text}`, `${s} ${mode} ${near}`).not.toMatch(KEY_NAME);
    }
  });
  it('speaks Nepali when the language is Nepali', () => {
    setTable('ne', NE);
    for (const s of STEPS) for (const d of ['key', 'pad', 'touch'] as const) expect(stepHint(s, 'walk', d, false).text, `${s} ${d}`).toMatch(/[ऀ-ॿ]/);
    setTable('en');
  });
});
