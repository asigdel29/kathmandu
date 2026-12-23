import { describe, expect, it } from 'vitest';
import { VEHICLE_TYPES } from '@ktm/schema/vehicle-types';
import { keymap } from '../input/keymap.ts';
import { PAD_BUTTON, PAD_BUTTON_KEYS } from '../input/padMap.ts';
import { NE } from './strings.ne.ts';
import { setTable } from './strings.ts';
import { actionPrompt, INTERACT_CONTROL } from './actionPrompt.ts';
import { CONTROLS } from './controls.ts';

describe('the prompt for the action in reach', () => {
  it('on foot beside a vehicle: enter it, with the key or the pad button of the interact action', () => {
    expect(actionPrompt({ mode: 'walk', near: 'taxi' }, 'key')).toEqual({ control: 'E', text: 'Enter Taxi' });
    expect(actionPrompt({ mode: 'walk', near: 'taxi' }, 'pad')).toEqual({ control: 'A', text: 'Enter Taxi' });
    expect(actionPrompt({ mode: 'walk', near: 'bus' }, 'key')).toEqual({ control: 'E', text: 'Enter Sajha bus' });
    expect(actionPrompt({ mode: 'walk', near: 'motorbike' }, 'key')).toEqual({ control: 'E', text: 'Ride Motorbike' });
  });
  it('in a ride: step out of a vehicle or the glider, step ashore from a boat', () => {
    expect(actionPrompt({ mode: 'drive' }, 'key')).toEqual({ control: 'E', text: 'Step out' });
    expect(actionPrompt({ mode: 'sail' }, 'key')).toEqual({ control: 'E', text: 'Step ashore' });
    expect(actionPrompt({ mode: 'fly' }, 'pad')).toEqual({ control: 'A', text: 'Step out' });
  });
  it('none: on foot with no vehicle in reach, and in the map camera', () => {
    expect(actionPrompt({ mode: 'walk' }, 'key')).toBeUndefined();
    expect(actionPrompt({ mode: 'explore', near: 'taxi' }, 'key')).toBeUndefined();
  });
  it('speaks Nepali when the language is Nepali', () => {
    setTable('ne', NE);
    expect(actionPrompt({ mode: 'walk', near: 'taxi' }, 'key')?.text).toBe('ट्याक्सी चढ्नुहोस्');
    expect(actionPrompt({ mode: 'sail' }, 'key')?.text).toBe('किनारमा ओर्लनुहोस्');
    setTable('en');
  });
  it('names the key the player put the action on', () => {
    keymap.set('enter', 'KeyI');
    expect(actionPrompt({ mode: 'drive' }, 'key')?.control).toBe('I');
    expect(actionPrompt({ mode: 'drive' }, 'pad')?.control).toBe('A');
    keymap.reset();
  });
  it('on touch the Enter button of the layout is the prompt: no tag', () => {
    expect(actionPrompt({ mode: 'walk', near: 'taxi' }, 'touch')).toBeUndefined();
    expect(actionPrompt({ mode: 'drive' }, 'touch')).toBeUndefined();
  });
  it('the controls it names are the ones that do it: E on the keys, the button that holds E on the pad', () => {
    expect(INTERACT_CONTROL.key).toBe('E');
    expect(CONTROLS.some((r) => r.keys.flat().some((c) => c.cap === INTERACT_CONTROL.key && c.code === 'KeyE'))).toBe(true);
    const padIndex = { A: PAD_BUTTON.a, B: PAD_BUTTON.b, X: PAD_BUTTON.x, Y: PAD_BUTTON.y }[INTERACT_CONTROL.pad as 'A'];
    expect(PAD_BUTTON_KEYS[padIndex]).toBe('KeyE');
  });
  it('every vehicle type has a name for the prompt', () => {
    for (const v of VEHICLE_TYPES) expect(actionPrompt({ mode: 'walk', near: v }, 'key')?.text, v).toMatch(/^(Enter|Ride) \S/);
  });
});
