import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { DIFF_LIMIT, compareWithReference, decodePng, diffImages, diffPicture, downscale, encodePng, judgeDiff, platformKey, type Image } from './diff.ts';

const solid = (width: number, height: number, rgb: [number, number, number]): Image => {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set([...rgb, 255], i * 4);
  return { width, height, data };
};

/** A copy of `img` with a `size` px square of `rgb` at (x, y). */
const withSquare = (img: Image, x: number, y: number, size: number, rgb: [number, number, number]): Image => {
  const data = img.data.slice();
  for (let j = y; j < y + size; j++) for (let i = x; i < x + size; i++) data.set([...rgb, 255], (j * img.width + i) * 4);
  return { ...img, data };
};

describe('diffImages', () => {
  const base = solid(64, 48, [200, 180, 150]);

  it('equal frames give 0', () => {
    const r = diffImages(base, { ...base, data: base.data.slice() });
    expect(r).toMatchObject({ changed: 0, changedPct: 0, mad: 0, maxDelta: 0 });
  });

  it('a 10 px square of change gives 100 changed pixels', () => {
    const r = diffImages(base, withSquare(base, 20, 10, 10, [40, 40, 40]));
    expect(r.changed).toBe(100);
    expect(r.changedPct).toBeCloseTo((100 / (64 * 48)) * 100, 6);
    expect(r.mad).toBeGreaterThan(0);
    expect(r.maxDelta).toBeGreaterThan(0.5);
  });

  it('a change under the threshold is not counted, but moves the mean', () => {
    const r = diffImages(base, withSquare(base, 0, 0, 10, [202, 181, 151]));
    expect(r.changed).toBe(0);
    expect(r.mad).toBeGreaterThan(0);
  });

  it('refuses frames of different sizes', () => {
    expect(() => diffImages(base, solid(32, 48, [0, 0, 0]))).toThrow(/size/);
  });
});

describe('downscale', () => {
  it('averages each block, so a lone noisy pixel fades under the threshold', () => {
    const img = withSquare(solid(8, 8, [100, 100, 100]), 0, 0, 1, [120, 100, 100]);
    const small = downscale(img, 4);
    expect([small.width, small.height]).toEqual([2, 2]);
    expect(Array.from(small.data.slice(0, 4))).toEqual([101, 100, 100, 255]); // (120 + 15 * 100) / 16 rounds to 101
    expect(diffImages(downscale(solid(8, 8, [100, 100, 100]), 4), small).changed).toBe(0);
  });
});

describe('png', () => {
  it('round-trips an RGBA image', () => {
    const img = withSquare(solid(5, 3, [10, 20, 30]), 1, 1, 2, [250, 0, 128]);
    const back = decodePng(encodePng(img));
    expect(back.width).toBe(5);
    expect(back.height).toBe(3);
    expect(Array.from(back.data)).toEqual(Array.from(img.data));
  });

  it('reads an 8-bit RGB file with every row filter (the browser screenshots are RGB)', () => {
    const w = 4, h = 5, rgb = new Uint8Array(w * h * 3).map((_, i) => (i * 37) % 256);
    const bpp = 3, stride = w * bpp, raw: number[] = [];
    for (let y = 0; y < h; y++) {
      const ft = y % 5; // 0 none, 1 sub, 2 up, 3 average, 4 paeth
      raw.push(ft);
      for (let x = 0; x < stride; x++) {
        const cur = rgb[y * stride + x]!, a = x >= bpp ? rgb[y * stride + x - bpp]! : 0, b = y ? rgb[(y - 1) * stride + x]! : 0;
        const c = x >= bpp && y ? rgb[(y - 1) * stride + x - bpp]! : 0;
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][ft]!;
        raw.push((cur - pred) & 255);
      }
    }
    const chunk = (type: string, body: Uint8Array) => {
      const out = Buffer.alloc(12 + body.length);
      out.writeUInt32BE(body.length, 0); out.write(type, 4, 'latin1'); Buffer.from(body).copy(out, 8);
      return out; // the reader does not check the CRC
    };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 2, 0, 0, 0], 8);
    const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.from(raw))), chunk('IEND', new Uint8Array())]);
    const img = decodePng(png);
    for (let i = 0; i < w * h; i++) expect(Array.from(img.data.slice(i * 4, i * 4 + 4))).toEqual([...rgb.slice(i * 3, i * 3 + 3), 255]);
  });
});

describe('diffPicture', () => {
  it('puts the reference, the frame and the change side by side, the change in red', () => {
    const a = solid(10, 10, [200, 200, 200]), b = withSquare(a, 0, 0, 2, [0, 0, 0]);
    const pic = diffPicture(a, b, diffImages(a, b));
    expect([pic.width, pic.height]).toEqual([30, 10]);
    expect(Array.from(pic.data.slice(0, 4))).toEqual([200, 200, 200, 255]); // reference
    expect(Array.from(pic.data.slice(10 * 4, 10 * 4 + 4))).toEqual([0, 0, 0, 255]); // frame
    const red = pic.data.slice(20 * 4, 20 * 4 + 4);
    expect(red[0]).toBe(255);
    expect(red[1]).toBeLessThan(80);
    const calm = pic.data.slice((9 * 30 + 29) * 4, (9 * 30 + 29) * 4 + 4);
    expect(calm[0]).toBe(calm[1]); // unchanged pixels are grey
  });
});

describe('judgeDiff', () => {
  const r = (changedPct: number, mad = 0) => ({ changed: 0, changedPct, mad, maxDelta: 0 });
  it('passes inside the limit', () => {
    expect(judgeDiff(r(0), DIFF_LIMIT).result).toBe('PASS');
    expect(judgeDiff(r(DIFF_LIMIT.changedPct * 0.9, DIFF_LIMIT.mad * 0.9), DIFF_LIMIT).result).toBe('PASS');
  });
  it('fails over either limit, and names it', () => {
    expect(judgeDiff(r(DIFF_LIMIT.changedPct * 2), DIFF_LIMIT)).toMatchObject({ result: 'FAIL', note: expect.stringContaining('changed') });
    expect(judgeDiff(r(0, DIFF_LIMIT.mad * 2), DIFF_LIMIT)).toMatchObject({ result: 'FAIL', note: expect.stringContaining('mean') });
  });
  it('a paper pull request warns instead: the reviewer accepts the new frames', () => {
    expect(judgeDiff(r(50), DIFF_LIMIT, { accept: true })).toMatchObject({ result: 'WARN', note: expect.stringContaining('paper') });
  });
});

describe('compareWithReference', () => {
  const frame = solid(16, 8, [200, 180, 150]);
  it('without a reference: a warning, never a silent pass', () => {
    const c = compareWithReference(frame, undefined);
    expect(c.cell).toMatchObject({ result: 'WARN', note: expect.stringContaining('no baseline') });
    expect(c.picture).toBeUndefined();
    expect([c.small.width, c.small.height]).toEqual([4, 2]);
  });
  it('the same frame passes with zero numbers and a picture', () => {
    const c = compareWithReference(frame, downscale(frame, 4));
    expect(c.cell).toEqual({ result: 'PASS', note: '-', changedPct: 0, mad: 0 });
    expect(c.picture?.width).toBe(12);
  });
  it('a reference of another size fails and says to refresh it', () => {
    expect(compareWithReference(frame, solid(3, 2, [0, 0, 0])).cell).toMatchObject({ result: 'FAIL', note: expect.stringContaining('refresh') });
  });
  it('a changed frame fails, and warns with the paper label', () => {
    const changed = withSquare(frame, 0, 0, 8, [0, 0, 0]);
    expect(compareWithReference(changed, downscale(frame, 4)).cell.result).toBe('FAIL');
    expect(compareWithReference(changed, downscale(frame, 4), { accept: true }).cell.result).toBe('WARN');
  });
});

describe('platformKey', () => {
  it('names the operating system and the renderer', () => {
    expect(platformKey('linux', '--use-gl=angle --use-angle=swiftshader')).toBe('linux-swiftshader');
    expect(platformKey('darwin', '--use-angle=metal --enable-gpu')).toBe('darwin-metal');
    expect(platformKey('darwin', '')).toBe('darwin-default');
  });
});
