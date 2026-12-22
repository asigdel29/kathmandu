import { describe, expect, it } from 'vitest';
import { compareFrames, DEFAULT_LIMIT, diffImages, diffTable, judge, type Img } from './diff.ts';
import { decodePng, encodePng } from './png.ts';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** A w x h image of one colour. */
const flat = (w: number, h: number, rgb: [number, number, number]): Img => {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...rgb, 255], i * 4);
  return { width: w, height: h, data };
};
/** The image with a size x size square at (x0, y0) painted `rgb`. */
const square = (img: Img, x0: number, y0: number, size: number, rgb: [number, number, number]): Img => {
  const data = img.data.slice();
  for (let y = y0; y < y0 + size; y++) for (let x = x0; x < x0 + size; x++) data.set([...rgb, 255], (y * img.width + x) * 4);
  return { ...img, data };
};

describe('diffImages', () => {
  it('gives 0 for equal frames', () => {
    const a = square(flat(64, 48, [200, 180, 150]), 5, 5, 20, [40, 30, 20]);
    const d = diffImages(a, { ...a, data: a.data.slice() });
    expect(d.mad).toBe(0);
    expect(d.over).toBe(0);
    expect(d.overPct).toBe(0);
  });

  it('counts a 10 px square of change as 100 pixels', () => {
    const a = flat(64, 48, [200, 180, 150]);
    const b = square(a, 30, 20, 10, [60, 60, 60]);
    const d = diffImages(a, b, { blur: 0 });
    expect(d.over).toBe(100);
    expect(d.overPct).toBeCloseTo((100 / (64 * 48)) * 100, 9);
    // mean absolute difference over the RGB channels of every pixel
    expect(d.mad).toBeCloseTo((100 * (140 + 120 + 90)) / 3 / (64 * 48), 9);
  });

  it('ignores a change under the threshold, and single-pixel noise once blurred', () => {
    const a = flat(64, 48, [200, 180, 150]);
    expect(diffImages(a, square(a, 0, 0, 40, [210, 190, 160]), { blur: 0 }).over).toBe(0); // 10 steps, under the default threshold
    // scattered single pixels (the software renderer's dithering) fade under the 3x3 blur
    let b = a;
    for (let i = 0; i < 40; i++) b = square(b, (i * 7) % 60 + 2, (i * 11) % 44 + 2, 1, [150, 130, 100]);
    expect(diffImages(a, b, { blur: 0 }).over).toBeGreaterThan(30);
    expect(diffImages(a, b).over).toBe(0);
  });

  it('draws a difference image of the same size, with the changed pixels in red', () => {
    const a = flat(16, 16, [200, 180, 150]);
    const d = diffImages(a, square(a, 4, 4, 4, [0, 0, 0]), { blur: 0 });
    expect(d.image.width).toBe(16);
    const at = (x: number, y: number) => [...d.image.data.slice((y * 16 + x) * 4, (y * 16 + x) * 4 + 3)];
    expect(at(5, 5)[0]).toBe(255);
    expect(at(5, 5)[1]).toBeLessThan(80);
    expect(at(0, 0)[0]).toBe(at(0, 0)[1]); // unchanged: grey
  });

  it('rejects frames of different sizes', () => {
    expect(() => diffImages(flat(4, 4, [0, 0, 0]), flat(4, 5, [0, 0, 0]))).toThrow(/size/);
  });
});

describe('judge', () => {
  it('passes a frame inside its limit, fails one past it, and warns with the paper label', () => {
    expect(judge({ mad: 0.3, overPct: 0.05 }, DEFAULT_LIMIT, false)).toBe('same');
    expect(judge({ mad: 9, overPct: 6 }, DEFAULT_LIMIT, false)).toBe('FAIL');
    expect(judge({ mad: 9, overPct: 6 }, DEFAULT_LIMIT, true)).toBe('accepted');
  });
});

describe('png', () => {
  it('reads back what it writes', () => {
    const a = square(flat(23, 17, [12, 200, 99]), 3, 4, 5, [250, 1, 128]);
    const b = decodePng(encodePng(a));
    expect(b.width).toBe(23); expect(b.height).toBe(17);
    expect([...b.data]).toEqual([...a.data]);
  });
});

describe('compareFrames', () => {
  it('reports "no baseline" when the baseline has no frames, and compares the frames it has', () => {
    const dir = mkdtempSync(join(tmpdir(), 'look-diff-'));
    const frames = join(dir, 'frames'); const base = join(dir, 'base');
    for (const d of [frames, base]) mkdirSync(d);
    const img = flat(32, 32, [200, 180, 150]);
    writeFileSync(join(frames, 'a.png'), encodePng(img));
    writeFileSync(join(frames, 'b.png'), encodePng(square(img, 0, 0, 16, [0, 0, 0])));
    expect(compareFrames(frames, join(dir, 'none'), ['a', 'b'], { accept: false }).baseline).toBe(false);
    writeFileSync(join(base, 'a.png'), encodePng(img));
    writeFileSync(join(base, 'b.png'), encodePng(img));
    const r = compareFrames(frames, base, ['a', 'b', 'c'], { accept: false });
    expect(r.baseline).toBe(true);
    expect(r.rows.map((x) => x.status)).toEqual(['same', 'FAIL', 'no baseline']);
    expect(r.result).toBe('FAIL');
    expect(existsSync(join(frames, 'b.diff.png'))).toBe(true);
    expect(diffTable(r)).toContain('| b |');
    expect(compareFrames(frames, base, ['a', 'b'], { accept: true }).result).toBe('WARN');
  });
});
