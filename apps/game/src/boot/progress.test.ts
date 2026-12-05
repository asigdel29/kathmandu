import { describe, expect, it } from 'vitest';
import { BYTES_SHARE, LoadProgress, partOf } from './progress.ts';

describe('partOf', () => {
  it('knows the files the start is made of', () => {
    expect(partOf('http://h/world/tiles/x14_y17/abc/buildings.glb')).toBe('tile:x14_y17');
    expect(partOf('https://bucket.example/tiles/x13_y16/aa11/lod1/buildings.glb')).toBe('tile:x13_y16');
    expect(partOf('https://h/assets/index-C2C16sc0.js')).toBe('js');
    expect(partOf('https://h/audio/horn.mp3')).toBe('audio');
    expect(partOf('https://h/world/heroes/boudhanath/ff/model.glb')).toBe('heroes');
    expect(partOf('https://h/world/range/peaks.json')).toBe('range');
  });
  it('leaves out what it does not count', () => {
    expect(partOf('https://h/world/manifest.json')).toBeUndefined();
    expect(partOf('https://h/api/flights')).toBeUndefined();
  });
});

describe('LoadProgress', () => {
  it('is bytes in over bytes expected, and a part that is not done never counts in full', () => {
    const p = new LoadProgress();
    p.expect('js', 1000); p.expect('tile:a', 3000);
    expect(p.bytes).toBe(0);
    p.got('js', 1000);
    expect(p.bytes).toBeCloseTo(0.95 * 1000 / 4000, 5);
    p.finish('js'); p.finish('tile:a');
    expect(p.bytes).toBe(1);
  });
  it('takes the first weight a part is given', () => {
    const p = new LoadProgress();
    p.expect('a', 100); p.expect('a', 900); p.finish('a');
    p.expect('b', 100);
    expect(p.bytes).toBe(0.5);
  });
  it('splits the bar between the bytes and the steps after them, and is full only when told', () => {
    const p = new LoadProgress();
    p.expect('a', 100); p.finish('a');
    expect(p.fraction).toBeCloseTo(BYTES_SHARE, 5);
    p.step(5, 5);
    expect(p.fraction).toBeLessThan(1);
    expect(p.complete()).toBe(1);
    expect(p.fraction).toBe(1);
  });
  it('never goes back, even when more is expected than was', () => {
    const p = new LoadProgress();
    p.expect('a', 100); p.finish('a');
    const before = p.fraction;
    p.expect('b', 10_000);
    expect(p.fraction).toBe(before);
    p.got('b', 9000);
    expect(p.fraction).toBe(before); // a bar that has been seen at 85 % does not step back to 76
    p.finish('b'); p.step(1, 2);
    expect(p.fraction).toBeGreaterThan(before);
  });
});
