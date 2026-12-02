import { describe, expect, it } from 'vitest';
import { feltBuffer, synthFeltPiano } from '../paper/lib/paper-music.js';
import { feltKey, prepareFelt } from './felt.ts';

/** The part of an AudioContext the note cache uses: buffers that hold their samples. */
const ctx = {
  sampleRate: 8000,
  createBuffer(_ch: number, length: number, rate: number) {
    const data = new Float32Array(length);
    return { length, sampleRate: rate, duration: length / rate, getChannelData: () => data } as unknown as AudioBuffer;
  },
};

describe('felt notes off the main thread', () => {
  it('files a note where feltBuffer looks for it', () => {
    const direct = new Map<unknown, unknown>();
    feltBuffer(ctx as unknown as BaseAudioContext, direct, 60, { seed: 3 });
    expect([...direct.keys()]).toEqual([feltKey(60, 3)]);
  });

  it('where there is no worker it gives every pitch back to be made here, and files nothing', async () => {
    const cache = new Map<unknown, unknown>();
    expect(await prepareFelt(ctx, cache, [57, 60, 64], 3)).toEqual([57, 60, 64]);
    expect(cache.size).toBe(0);
  });

  it('asks only for the pitches not filed yet', async () => {
    const cache = new Map<unknown, unknown>();
    feltBuffer(ctx as unknown as BaseAudioContext, cache, 60, { seed: 3 });
    expect(await prepareFelt(ctx, cache, [60, 64], 3)).toEqual([64]);
  });

  it('synthesises the same samples whoever runs it', () => {
    const a = synthFeltPiano(62, 5, 8000, { duration: null, warmth: 1 });
    const b = synthFeltPiano(62, 5, 8000);
    expect(Array.from(a.slice(0, 64))).toEqual(Array.from(b.slice(0, 64)));
    expect(a.length).toBe(b.length);
  });
});
