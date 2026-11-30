import { describe, expect, it } from 'vitest';
import { TRACKED } from '../input/Input.ts';
import { CONTROLS, EXPLORE_CONTROLS, MOVE_CODES } from './controls.ts';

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
