import { describe, expect, it } from 'vitest';
import { TRACKED } from '../input/Input.ts';
import { CONTROLS, MOVE_CODES } from './controls.ts';

describe('the controls card rows', () => {
  const caps = CONTROLS.flatMap((r) => r.keys.flat());
  it('only lists keys the game listens to', () => {
    for (const c of caps) expect(TRACKED.has(c.code), `${c.cap} (${c.code})`).toBe(true);
  });
  it('lists what the card was asked for: WASD and arrows, E, M, P and the sound key', () => {
    const codes = new Set(caps.map((c) => c.code));
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'KeyE', 'KeyM', 'KeyP', 'KeyN']) expect(codes.has(code), code).toBe(true);
  });
  it('gives every row a label and at least one key, and no key twice', () => {
    for (const r of CONTROLS) { expect(r.label.length).toBeGreaterThan(0); expect(r.keys.flat().length).toBeGreaterThan(0); }
    expect(new Set(caps.map((c) => c.code)).size).toBe(caps.length);
  });
  it('moving is the WASD and arrow keys', () => {
    expect([...MOVE_CODES].sort()).toEqual(['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'KeyA', 'KeyD', 'KeyS', 'KeyW']);
  });
});
