import { describe, expect, it } from 'vitest';
import { TRACKED } from '../input/Input.ts';
import { VEHICLE_TYPES } from '@ktm/schema/vehicle-types';
import { PAD_BUTTON, PAD_BUTTON_KEYS } from '../input/padMap.ts';
import { actionPrompt, CONTROLS, EXPLORE_CONTROLS, INTERACT_CONTROL, MOVE_CODES } from './controls.ts';

describe('the controls card rows', () => {
  for (const [name, list] of [['Walk', CONTROLS], ['Explore', EXPLORE_CONTROLS]] as const) {
    const caps = list.flatMap((r) => r.keys.flat());
    it(`${name}: only lists keys the game listens to`, () => {
      for (const c of caps) expect(TRACKED.has(c.code), `${c.cap} (${c.code})`).toBe(true);
    });
    it(`${name}: gives every row a label and at least one key, and no key twice`, () => {
      for (const r of list) { expect(r.label.length).toBeGreaterThan(0); expect(r.keys.flat().length).toBeGreaterThan(0); }
      expect(new Set(caps.map((c) => c.code)).size).toBe(caps.length);
    });
  }
  it('Walk lists what the card was asked for: WASD and arrows, E, M, P and the sound key, and the camera keys', () => {
    const codes = new Set(CONTROLS.flatMap((r) => r.keys.flat()).map((c) => c.code));
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'KeyE', 'KeyM', 'KeyP', 'KeyN']) expect(codes.has(code), code).toBe(true);
    for (const code of ['KeyQ', 'PageUp', 'PageDown', 'KeyV']) expect(codes.has(code), code).toBe(true);
  });
  it('Explore lists pan, turn, zoom, tilt, north, home and walk', () => {
    const codes = new Set(EXPLORE_CONTROLS.flatMap((r) => r.keys.flat()).map((c) => c.code));
    for (const code of ['KeyW', 'ArrowUp', 'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'PageUp', 'PageDown', 'KeyN', 'Home', 'KeyV']) expect(codes.has(code), code).toBe(true);
  });
  it('moving is the WASD and arrow keys', () => {
    expect([...MOVE_CODES].sort()).toEqual(['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'KeyA', 'KeyD', 'KeyS', 'KeyW']);
  });
});
describe('the prompt for the action in reach', () => {
  it('on foot beside a vehicle: enter it, with the key or the pad button of the interact action', () => {
    expect(actionPrompt({ mode: 'walk', near: 'taxi' }, 'key')).toEqual({ control: 'E', text: 'Enter taxi' });
    expect(actionPrompt({ mode: 'walk', near: 'taxi' }, 'pad')).toEqual({ control: 'A', text: 'Enter taxi' });
    expect(actionPrompt({ mode: 'walk', near: 'bus' }, 'key')).toEqual({ control: 'E', text: 'Enter Sajha bus' });
    expect(actionPrompt({ mode: 'walk', near: 'motorbike' }, 'key')).toEqual({ control: 'E', text: 'Ride motorbike' });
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
