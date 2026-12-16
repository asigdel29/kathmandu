/**
 * The prompt for the action in reach, as text: which words and which control the tag shows for each moment of the game and
 * each input device, and that the tag writes to the page only when its content changes.
 */
import { describe, expect, it } from 'vitest';
import { VEHICLE_TYPES } from '@ktm/schema/vehicle-types';
import { PAD_BUTTON, PAD_BUTTON_KEYS } from '../input/padMap.ts';
import { CONTROLS } from './controls.ts';
import { type ActionPrompt, actionPrompt, PromptState, type PromptView } from './actionPrompt.ts';

describe('actionPrompt', () => {
  it('offers the vehicle in reach on foot, by its name', () => {
    expect(actionPrompt({ mode: 'walk', near: 'taxi' }, 'keys')).toEqual({ glyph: 'E', text: 'Enter taxi' });
    expect(actionPrompt({ mode: 'walk', near: 'tempo' }, 'keys')).toEqual({ glyph: 'E', text: 'Enter Safa tempo' });
  });

  it('offers the way out of each ride', () => {
    expect(actionPrompt({ mode: 'drive', near: undefined }, 'keys')).toEqual({ glyph: 'E', text: 'Step out' });
    expect(actionPrompt({ mode: 'sail', near: undefined }, 'keys')).toEqual({ glyph: 'E', text: 'Step ashore' });
    expect(actionPrompt({ mode: 'fly', near: undefined }, 'keys')).toEqual({ glyph: 'E', text: 'Land' });
  });

  it('shows nothing on foot with no vehicle in reach, and nothing in Explore', () => {
    expect(actionPrompt({ mode: 'walk', near: undefined }, 'keys')).toBeNull();
    expect(actionPrompt({ mode: 'explore', near: undefined }, 'keys')).toBeNull();
    expect(actionPrompt({ mode: 'explore', near: 'taxi' }, 'pad')).toBeNull();
  });

  it('shows the control of the device used last: the key, the button of the gamepad, and nothing on touch', () => {
    expect(actionPrompt({ mode: 'walk', near: 'bus' }, 'pad')).toEqual({ glyph: 'A', text: 'Enter Sajha bus' });
    expect(actionPrompt({ mode: 'drive', near: undefined }, 'pad')).toEqual({ glyph: 'A', text: 'Step out' });
    // the touch layout has its own Enter and Exit button
    expect(actionPrompt({ mode: 'walk', near: 'taxi' }, 'touch')).toBeNull();
    expect(actionPrompt({ mode: 'drive', near: undefined }, 'touch')).toBeNull();
  });

  it('names the controls that the game obeys', () => {
    const glyph = actionPrompt({ mode: 'drive', near: undefined }, 'keys')!.glyph;
    const code = PAD_BUTTON_KEYS[PAD_BUTTON.a];
    expect(CONTROLS.some((row) => row.keys.flat().some((cap) => cap.code === code && cap.cap === glyph))).toBe(true);
  });

  it('has a name for each vehicle type', () => {
    for (const near of VEHICLE_TYPES) expect(actionPrompt({ mode: 'walk', near }, 'keys')?.text, near).toMatch(/^Enter \S/);
  });
});

describe('PromptState (what the tag shows now)', () => {
  /** A page stand-in that counts the writes. */
  const view = (): PromptView & { shows: (ActionPrompt & { device: string })[]; hides: number } => {
    const v = { shows: [] as (ActionPrompt & { device: string })[], hides: 0, show(p: ActionPrompt, device: string) { v.shows.push({ ...p, device }); }, hide() { v.hides++; } };
    return v;
  };

  it('writes in the call in which the vehicle comes in reach, and once only while nothing changes', () => {
    const v = view();
    const state = new PromptState(v);
    for (let i = 0; i < 10; i++) state.sync('walk', undefined, 'keys');
    expect(v.shows).toEqual([]);
    expect(v.hides).toBe(0); // the tag starts hidden: nothing to write
    state.sync('walk', 'taxi', 'keys');
    expect(v.shows).toEqual([{ glyph: 'E', text: 'Enter taxi', device: 'keys' }]);
    for (let i = 0; i < 100; i++) state.sync('walk', 'taxi', 'keys');
    expect(v.shows).toHaveLength(1);
    state.sync('walk', undefined, 'keys');
    expect(v.hides).toBe(1);
    for (let i = 0; i < 100; i++) state.sync('walk', undefined, 'keys');
    expect(v.hides).toBe(1);
  });

  it('changes the control when the player changes the device, and goes for a finger', () => {
    const v = view();
    const state = new PromptState(v);
    state.sync('drive', undefined, 'keys');
    state.sync('drive', undefined, 'pad');
    expect(v.shows.map((s) => s.glyph)).toEqual(['E', 'A']);
    state.sync('drive', undefined, 'touch');
    expect(v.hides).toBe(1);
    state.sync('explore', undefined, 'touch');
    expect(v.hides).toBe(1); // hidden already
  });

  it('hides under a menu and restores the current action once, without a new movement', () => {
    const v = view();
    const state = new PromptState(v);
    state.sync('walk', 'taxi', 'keys');
    state.sync(undefined, 'taxi', 'keys');
    state.sync(undefined, 'bus', 'pad');
    expect(v.hides).toBe(1);
    expect(v.shows).toHaveLength(1);
    state.sync('walk', 'bus', 'pad');
    expect(v.shows.at(-1)).toEqual({ glyph: 'A', text: 'Enter Sajha bus', device: 'pad' });
  });
});
