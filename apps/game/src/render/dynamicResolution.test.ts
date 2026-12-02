import { describe, expect, it } from 'vitest';
import { DynamicResolution, dynamicResolutionEnabled, DYN_LEVELS } from './dynamicResolution.ts';

/** Feed `n` frames of `ms` each; returns the last scale change and the clock after them. */
function feed(d: DynamicResolution, n: number, ms: number, t0: number): { t: number; changed?: number } {
  let t = t0, changed: number | undefined;
  for (let i = 0; i < n; i++) { t += ms; const c = d.sample(ms, t); if (c !== undefined) changed = c; }
  return { t, changed };
}

describe('DynamicResolution', () => {
  it('starts at full resolution and stays there while frames are on time', () => {
    const d = new DynamicResolution();
    expect(d.scale).toBe(1);
    expect(feed(d, 200, 16.7, 0).changed).toBeUndefined();
    expect(d.scale).toBe(1);
  });

  it('steps down when the median frame is over the limit, once per window', () => {
    const d = new DynamicResolution();
    const r = feed(d, 24, 25, 0);
    expect(r.changed).toBe(DYN_LEVELS[1]);
    expect(feed(d, 10, 25, r.t).changed).toBeUndefined(); // it waits for the new level to show before judging again
    expect(feed(d, 14, 25, r.t).changed).toBe(DYN_LEVELS[2]);
  });

  it('is not moved by one slow frame, nor by a few', () => {
    const d = new DynamicResolution();
    let t = 0;
    for (let i = 0; i < 120; i++) { const ms = i % 12 === 0 ? 180 : 16.7; t += ms; d.sample(ms, t); }
    expect(d.scale).toBe(1);
  });

  it('ignores frames that are not frames of the game (a hidden tab, zero)', () => {
    const d = new DynamicResolution();
    for (let i = 0; i < 100; i++) d.sample(i % 2 ? 0 : 5000, i * 20);
    expect(d.median).toBe(0);
    expect(d.scale).toBe(1);
  });

  it('never leaves its levels', () => {
    const d = new DynamicResolution();
    feed(d, 24 * 40, 40, 0);
    expect(d.scale).toBe(DYN_LEVELS.at(-1));
  });

  it('steps up only after the cool-down, and only while there is headroom', () => {
    const d = new DynamicResolution();
    let r = feed(d, 24, 25, 0);
    expect(d.scale).toBe(0.75);
    r = feed(d, 24 * 3, 16.0, r.t); // fast, but the cool-down (8 s) has not passed: 72 frames is 1.2 s
    expect(d.scale).toBe(0.75);
    r = feed(d, 24 * 30, 16.0, r.t);
    expect(d.scale).toBe(1);
  });

  it('a failed probe goes back down and waits longer for the next', () => {
    const d = new DynamicResolution({ upAfterMs: 1000, maxUpAfterMs: 8000 });
    let r = feed(d, 24, 25, 0); // down to 0.9
    r = feed(d, 24 * 4, 16, r.t); // the cool-down passes: up to 1
    expect(d.scale).toBe(1);
    r = feed(d, 13, 25, r.t); // too much: the window turns slow after 13 of its 24 frames, and it goes down again
    expect(d.scale).toBe(0.75);
    const before = r.t;
    r = feed(d, 24 * 4, 16, r.t); // 1.5 s: past the first cool-down (1 s) but not the doubled one (2 s)
    expect(r.t - before).toBeLessThan(2000);
    expect(d.scale).toBe(0.75);
    r = feed(d, 24 * 10, 16, r.t);
    expect(d.scale).toBe(1);
  });

  it('draws at full quality when disabled, whatever the frames', () => {
    const d = new DynamicResolution({ enabled: false });
    expect(feed(d, 500, 60, 0).changed).toBeUndefined();
    expect(d.scale).toBe(1);
  });

  it('is off for a capture and for ?dynres=0', () => {
    expect(dynamicResolutionEnabled('', false)).toBe(true);
    expect(dynamicResolutionEnabled('?t=12:00', false)).toBe(true);
    expect(dynamicResolutionEnabled('?dynres=0', false)).toBe(false);
    expect(dynamicResolutionEnabled('', true)).toBe(false);
  });
});
