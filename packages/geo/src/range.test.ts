import { describe, expect, it } from 'vitest';
import { decodeRange, encodeRange, rangeHeightAt, RANGE_RINGS, RANGE_MAGIC, ringHeightAt, sampleRing, type RangeRing } from './range.ts';

const ramp = (spec: (typeof RANGE_RINGS)[number]): RangeRing => {
  const heights = new Int16Array(spec.cols * spec.rows);
  for (let j = 0; j < spec.rows; j++) for (let i = 0; i < spec.cols; i++) heights[j * spec.cols + i] = 1300 + i * 7 - j * 3 + ((i * j) % 5) * 100;
  return { ...spec, heights };
};

describe('range rings', () => {
  it('the inner ring ends on an outer grid line, so the two meet without a gap', () => {
    const [a, b] = RANGE_RINGS as [typeof RANGE_RINGS[number], typeof RANGE_RINGS[number]];
    const edgeX = a.x0 + (a.cols - 1) * a.spacing, edgeZ = a.z0 + (a.rows - 1) * a.spacing;
    expect((a.x0 - b.x0) % b.spacing).toBe(0);
    expect((edgeX - b.x0) % b.spacing).toBe(0);
    expect((a.z0 - b.z0) % b.spacing).toBe(0);
    expect((edgeZ - b.z0) % b.spacing).toBe(0);
  });
  it('reaches 120 km north, 60 km south and the far peaks east and west', () => {
    const b = RANGE_RINGS[1]!;
    expect(b.z0).toBe(-120_000);
    expect(b.z0 + (b.rows - 1) * b.spacing).toBe(60_000);
    expect(b.x0).toBe(-90_000);
    expect(b.x0 + (b.cols - 1) * b.spacing).toBe(105_000);
  });
});

describe('range file', () => {
  it('round-trips every height of both rings', () => {
    const rings = RANGE_RINGS.map(ramp);
    const back = decodeRange(encodeRange(rings));
    expect(back).toHaveLength(2);
    for (let r = 0; r < 2; r++) {
      expect(back[r]!.cols).toBe(rings[r]!.cols);
      expect(back[r]!.x0).toBe(rings[r]!.x0);
      expect(Array.from(back[r]!.heights)).toEqual(Array.from(rings[r]!.heights));
    }
  });
  it('holds heights that step by more than an Int16 can hold as a difference', () => {
    const spec = { spacing: 500, x0: 0, z0: 0, cols: 3, rows: 2 };
    const heights = Int16Array.from([-9000, 8848, -9000, 8848, 8848, -9000]);
    const back = decodeRange(encodeRange([{ ...spec, heights }]));
    expect(Array.from(back[0]!.heights)).toEqual(Array.from(heights));
  });
  it('is about two bytes a sample plus a small header', () => {
    const bytes = encodeRange(RANGE_RINGS.map(ramp));
    const samples = RANGE_RINGS.reduce((n, r) => n + r.cols * r.rows, 0);
    expect(bytes.byteLength).toBe(8 + 2 * 16 + samples * 2);
  });
  it('refuses a wrong magic, a wrong version and a short file', () => {
    const good = encodeRange(RANGE_RINGS.map(ramp));
    const bad = good.slice(); new DataView(bad.buffer).setUint32(0, RANGE_MAGIC ^ 1, true);
    expect(() => decodeRange(bad)).toThrow(/magic/);
    const ver = good.slice(); new DataView(ver.buffer).setUint16(4, 9, true);
    expect(() => decodeRange(ver)).toThrow(/version/);
    expect(() => decodeRange(good.slice(0, good.length - 2))).toThrow(/expected/);
    expect(() => decodeRange(new Uint8Array(3))).toThrow(/short/);
  });
});

describe('range lookup', () => {
  it('interpolates bilinearly inside a ring and says nothing outside it', () => {
    const spec = { spacing: 100, x0: -100, z0: -100, cols: 3, rows: 3 };
    const heights = Int16Array.from([0, 100, 200, 0, 100, 200, 0, 100, 200]); // a slope up to the east
    const r = { ...spec, heights };
    expect(ringHeightAt(r, 0, 0)).toBe(100);
    expect(ringHeightAt(r, 50, -30)).toBe(150);
    expect(ringHeightAt(r, 101, 0)).toBeUndefined();
    expect(ringHeightAt(r, 0, -101)).toBeUndefined();
  });
  it('takes the finest ring that covers the point', () => {
    const fine = { spacing: 10, x0: 0, z0: 0, cols: 2, rows: 2, heights: Int16Array.from([500, 500, 500, 500]) };
    const coarse = { spacing: 100, x0: -100, z0: -100, cols: 5, rows: 5, heights: new Int16Array(25).fill(900) };
    expect(rangeHeightAt([fine, coarse], 5, 5)).toBe(500);
    expect(rangeHeightAt([fine, coarse], 50, 50)).toBe(900);
    expect(rangeHeightAt([fine, coarse], 500, 500)).toBeUndefined();
  });
});

describe('sampling a ring', () => {
  it('keeps most of a summit that a point sample on the coarse grid would shave', () => {
    // a 7000 m spike 100 m wide on a 1500 m plateau, sampled on a 1,500 m grid whose nodes miss it by 500 m
    const spike = (x: number, z: number) => (Math.hypot(x - 500, z) < 100 ? 7000 : 1500);
    const spec = { spacing: 1500, x0: 0, z0: 0, cols: 2, rows: 2 };
    const sampled = sampleRing(spec, spike, 1);
    expect(sampled.heights[0]).toBeGreaterThan(5000);
    const flat = sampleRing(spec, spike, 0);
    expect(flat.heights[0]).toBeLessThan(sampled.heights[0]!);
  });
  it('reproduces a plateau exactly', () => {
    const spec = { spacing: 500, x0: 0, z0: 0, cols: 4, rows: 4 };
    const s = sampleRing(spec, () => 1345.4);
    expect(new Set(s.heights)).toEqual(new Set([1345]));
  });
});
