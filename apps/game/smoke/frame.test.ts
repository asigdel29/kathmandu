// Tests for the smoke check's frame figures and its report table.
import { describe, expect, it } from 'vitest';
import { frameStats, frameVerdict, reportTable, type SmokeResult } from './frame.ts';

/** An RGBA buffer of `n` pixels, each from `pick(i)`. */
function rgba(n: number, pick: (i: number) => [number, number, number]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) { const [r, g, b] = pick(i); out.set([r, g, b, 255], i * 4); }
  return out;
}

describe('frameStats', () => {
  it('gives the mean and the spread of the luma, from 0 to 1', () => {
    expect(frameStats(rgba(4, () => [0, 0, 0]))).toEqual({ mean: 0, spread: 0 });
    expect(frameStats(rgba(4, () => [255, 255, 255]))).toEqual({ mean: 1, spread: 0 });
    const half = frameStats(rgba(4, (i) => (i % 2 ? [255, 255, 255] : [0, 0, 0])));
    expect(half.mean).toBeCloseTo(0.5, 5);
    expect(half.spread).toBeCloseTo(0.5, 5);
  });
  it('weighs green over red over blue (Rec. 709)', () => {
    const g = frameStats(rgba(1, () => [0, 255, 0])).mean, r = frameStats(rgba(1, () => [255, 0, 0])).mean, b = frameStats(rgba(1, () => [0, 0, 255])).mean;
    expect(g).toBeGreaterThan(r);
    expect(r).toBeGreaterThan(b);
  });
  it('returns zeros for an empty buffer', () => {
    expect(frameStats(new Uint8ClampedArray(0))).toEqual({ mean: 0, spread: 0 });
  });
});

describe('frameVerdict', () => {
  it('fails a flat frame: a canvas that drew nothing, or one colour', () => {
    expect(frameVerdict({ mean: 0, spread: 0 })).toMatch(/flat/);
    expect(frameVerdict({ mean: 0.6, spread: 0.004 })).toMatch(/flat/);
  });
  it('fails a frame that is all black or all white', () => {
    expect(frameVerdict({ mean: 0.005, spread: 0.05 })).toMatch(/black/);
    expect(frameVerdict({ mean: 0.995, spread: 0.05 })).toMatch(/white/);
  });
  it('passes a frame with a picture in it', () => {
    expect(frameVerdict({ mean: 0.45, spread: 0.18 })).toBe('');
    expect(frameVerdict({ mean: 0.08, spread: 0.06 })).toBe('');
  });
});

describe('reportTable', () => {
  const r = (browser: string, page: string, over: Partial<SmokeResult> = {}): SmokeResult => ({
    browser, version: '1.0', page, url: `/?${page}`, readyS: 12.34, mean: 0.4, spread: 0.2, clock: 12, errors: [], pass: true, ...over,
  });
  it('prints one row for each browser and page, in browser order, as a Markdown table', () => {
    const lines = reportTable([r('webkit', 'b'), r('chromium', 'a'), r('chromium', 'b')]).split('\n');
    expect(lines[0]).toBe('| Browser | Page | Ready (s) | Luma mean | Luma spread | Clock | Page errors | Result |');
    expect(lines[1]).toBe('|---|---|---|---|---|---|---|---|');
    expect(lines.slice(2).map((l) => l.split(' | ').slice(0, 2).join(' | '))).toEqual(['| chromium 1.0 | `/?a`', '| chromium 1.0 | `/?b`', '| webkit 1.0 | `/?b`']);
    expect(lines[2]).toBe('| chromium 1.0 | `/?a` | 12.3 | 0.40 | 0.20 | 12:00 | 0 | pass |');
  });
  it('shows a failure with its first page error', () => {
    const line = reportTable([r('firefox', 'a', { pass: false, errors: ['TypeError: x is undefined', 'two'], clock: 20.5 })]).split('\n')[2]!;
    expect(line).toContain('| 20:30 | 2 | fail: TypeError: x is undefined |');
  });
});
