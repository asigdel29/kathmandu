/** The first-run steps: the model that moves through move, look and enter, and the control each device shows. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NE } from './strings.ne.ts';
import { setTable } from './strings.ts';
import { advanceStep, type FirstStep, FirstStepTag, STEP_LIMIT_S, stepHint, type StepMoment } from './firstSteps.ts';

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

describe('a step the player never does', () => {
  // just enough of a document for the tag: the test drives its clock by the frame times it gives
  const node = () => ({ hidden: false, textContent: '', setAttribute() {}, append() {}, prepend() {}, addEventListener() {} });
  beforeAll(() => { vi.stubGlobal('document', { createElement: node }); });
  afterAll(() => { vi.unstubAllGlobals(); });
  const still: StepMoment = { mode: 'walk', x: 0, z: 0, heading: 0, dist: 20, near: false };
  const play = (tag: FirstStepTag, seconds: number, m: StepMoment | null = still) => { for (let i = 0; i < seconds * 2; i++) tag.show(m ?? undefined, 'key', 0.5); };

  it('goes for good after 3 minutes on show, and only the time on show counts', () => {
    const done: (FirstStep | undefined)[] = [];
    const tag = new FirstStepTag(node() as unknown as HTMLElement, 'enter', (next) => done.push(next));
    play(tag, STEP_LIMIT_S - 1);
    play(tag, 600, null); // paused or in a menu: no tag
    play(tag, 600, { ...still, mode: 'fly' });
    expect(done).toEqual([]);
    play(tag, 2);
    expect(done).toEqual([undefined]);
    expect(tag.el.hidden).toBe(true);
  });

  it('counts on from the time of earlier plays, and starts again for the next step', () => {
    const done: (FirstStep | undefined)[] = [];
    const tag = new FirstStepTag(node() as unknown as HTMLElement, 'move', (next) => done.push(next), STEP_LIMIT_S - 10);
    play(tag, 5);
    expect(tag.shownS).toBe(STEP_LIMIT_S - 5);
    play(tag, 1, { ...still, x: 2 });
    expect(done).toEqual(['look']);
    expect(tag.shownS).toBeLessThan(2);
  });
});
