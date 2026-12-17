/** The first visit teaches one action at a time, in the controls that work here. */
import { describe, expect, it } from 'vitest';
import { advanceStep, stepHint } from './firstSteps.ts';

describe('first steps', () => {
  it('waits for each action, ignores repeats and stays done', () => {
    expect(advanceStep('move', 'look')).toBe('move');
    const look = advanceStep('move', 'move');
    expect(look).toBe('look');
    expect(advanceStep(look, 'move')).toBe('look');
    expect(advanceStep(look, 'enter')).toBe('look');
    const enter = advanceStep(look, 'look');
    expect(enter).toBe('enter');
    expect(advanceStep(enter, 'look')).toBe('enter');
    const done = advanceStep(enter, 'enter');
    expect(done).toBeUndefined();
    expect(advanceStep(done, 'move')).toBeUndefined();
    expect(advanceStep('look', 'skip')).toBeUndefined();
  });

  it('teaches the map gestures in Explore, not the hidden stick', () => {
    expect(stepHint('move', 'explore', 'touch', false)).toMatch(/drag.*map/i);
    expect(stepHint('look', 'explore', 'touch', false)).toMatch(/two fingers/i);
    expect(stepHint('move', 'walk', 'touch', false)).toMatch(/stick/i);
    expect(stepHint('look', 'walk', 'touch', false)).toMatch(/drag.*right/i);
  });

  it('names the picker away from a parked vehicle, and lets the action prompt take over in reach', () => {
    expect(stepHint('enter', 'explore', 'touch', false)).toMatch(/Drive.*Start driving/);
    expect(stepHint('enter', 'walk', 'keys', false)).toMatch(/G.*Enter/);
    expect(stepHint('enter', 'explore', 'pad', false)).toMatch(/D-pad.*up.*down/i);
    for (const device of ['keys', 'pad'] as const) {
      expect(stepHint('enter', 'walk', device, true)).toBeUndefined();
    }
    expect(stepHint('enter', 'walk', 'touch', true)).toMatch(/tap/i);
  });

  it('does not ask a rider to walk or to board again', () => {
    for (const mode of ['drive', 'sail', 'fly'] as const) {
      expect(stepHint('move', mode, 'keys', false)).toBeUndefined();
      expect(stepHint('enter', mode, 'touch', false)).toBeUndefined();
    }
  });
});
