import { describe, expect, it } from 'vitest';
import { ACTIONS, KeyMap } from './keymap.ts';

describe('the key map', () => {
  it('a remapped action answers to the new key and not to the old key', () => {
    const m = new KeyMap();
    expect(m.logical('Space')).toBe('Space');
    expect(m.set('jump', 'KeyK')).toBe(true);
    expect(m.logical('KeyK')).toBe('Space');
    expect(m.logical('Space')).toBeUndefined();
    expect(m.codeOf('jump')).toBe('KeyK');
    expect(m.capOf('Space')).toBe('K');
    // keys that are no action's pass as they are (the arrows stay with the moves)
    expect(m.logical('ArrowUp')).toBe('ArrowUp');
    expect(m.logical('KeyZ')).toBe('KeyZ');
  });
  it('two actions cannot share a key', () => {
    const m = new KeyMap();
    expect(m.set('jump', 'KeyH')).toBe(false); // the horn's
    expect(m.codeOf('jump')).toBe('Space');
    expect(m.owner('KeyH')).toBe('horn');
    expect(m.set('horn', 'KeyK')).toBe(true);
    expect(m.set('jump', 'KeyH')).toBe(true); // free now
    expect(new Set(ACTIONS.map((a) => m.codeOf(a.id))).size).toBe(ACTIONS.length);
  });
  it('keeps the keys the menus need', () => {
    const m = new KeyMap();
    for (const code of ['Escape', 'Enter', 'Tab', 'ArrowUp', 'Digit1', 'Slash', 'KeyL', 'KeyC']) expect(m.set('jump', code), code).toBe(false);
  });
  it('starts from the saved bindings, resets, and reports what differs from the defaults', () => {
    const m = new KeyMap({ jump: 'KeyK' });
    expect(m.bindings()).toEqual({ jump: 'KeyK' });
    m.reset();
    expect(m.bindings()).toEqual({});
    expect(m.codeOf('jump')).toBe('Space');
  });
  it('tells listeners of a change', () => {
    const m = new KeyMap();
    let n = 0;
    m.onChange(() => { n++; });
    m.set('jump', 'KeyK'); m.set('jump', 'KeyH'); m.reset();
    expect(n).toBe(2);
  });
});
