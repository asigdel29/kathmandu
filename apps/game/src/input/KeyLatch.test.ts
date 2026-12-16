/** Checks that held virtual keys reach the game as one key down and one key up each. */
import { describe, expect, it } from 'vitest';
import { KeyLatch } from './KeyLatch.ts';

describe('KeyLatch', () => {
  it('sends a key down when a key is first held and a key up when it is let go', () => {
    const sent: string[] = [];
    const latch = new KeyLatch((type, code) => { sent.push(`${type}:${code}`); });
    latch.set(['KeyE']);
    latch.set(['KeyE']);
    expect(sent).toEqual(['keydown:KeyE']);
    latch.set(['KeyE', 'KeyH']);
    expect(sent).toEqual(['keydown:KeyE', 'keydown:KeyH']);
    latch.set(['KeyH']);
    expect(sent).toEqual(['keydown:KeyE', 'keydown:KeyH', 'keyup:KeyE']);
    latch.set([]);
    expect(sent.at(-1)).toBe('keyup:KeyH');
    expect(latch.size).toBe(0);
  });
  it('sends nothing while nothing changes', () => {
    let n = 0;
    const latch = new KeyLatch(() => { n++; });
    for (let i = 0; i < 5; i++) latch.set([]);
    expect(n).toBe(0);
  });
});
