import { describe, expect, it } from 'vitest';
import { lonLatToLocal } from '@ktm/geo';
import { FootprintIndex, assignGrade, dedupe, guessLevels, iou, ringArea, ringFromPairs, snapSimplify, zoneAtLocal, type Candidate } from './merge.ts';

/** Axis-aligned square with its south-west corner at (x, z), side s. */
const sq = (x: number, z: number, s: number) => ringFromPairs([[x, z], [x + s, z], [x + s, z + s], [x, z + s]]);
const cand = (id: string, ring: Float64Array, extra: Partial<Candidate> = {}): Candidate => ({ id, ring, ...extra });

describe('iou', () => {
  it('is 1 for identical squares, 0 for disjoint ones, and the exact ratio for partial overlap', () => {
    expect(iou(sq(0, 0, 10), sq(0, 0, 10))).toBeCloseTo(1, 9);
    expect(iou(sq(0, 0, 10), sq(20, 0, 10))).toBe(0);
    // 10x10 and 10x10 shifted by 5 in x: intersection 50, union 150
    expect(iou(sq(0, 0, 10), sq(5, 0, 10))).toBeCloseTo(50 / 150, 9);
  });
  it('handles a small square inside a large one', () => {
    expect(iou(sq(0, 0, 20), sq(5, 5, 4))).toBeCloseTo(16 / 400, 9);
  });
});

describe('dedupe', () => {
  const osm = new FootprintIndex([sq(0, 0, 10), sq(50, 0, 10)]);

  it('drops a candidate whose IoU with an existing footprint is 0.3 or more, keeps one under 0.3', () => {
    // shift 5 -> IoU 0.333 (duplicate); shift 7 -> intersection 30, union 170, IoU 0.176 (kept)
    const { kept, stats } = dedupe([cand('same', sq(0, 0, 10)), cand('shift5', sq(5, 0, 10)), cand('shift7', sq(7, 0, 10)), cand('far', sq(100, 0, 10))], osm, { snap: false });
    expect(kept.map((k) => k.id)).toEqual(['shift7', 'far']);
    expect(stats).toEqual({ read: 4, slivers: 0, duplicates: 2, contained: 0, added: 2 });
  });

  it('drops a candidate lying mostly inside one existing footprint although its IoU is under 0.3', () => {
    const big = new FootprintIndex([sq(0, 0, 30)]);
    // 6x6 inside a 30x30: IoU 0.04, but 100 % of the candidate is covered
    const inside = dedupe([cand('inside', sq(10, 10, 6))], big, { snap: false });
    expect(inside.kept).toHaveLength(0);
    expect(inside.stats).toMatchObject({ duplicates: 0, contained: 1 });
    // 6x6 straddling the edge, 1/3 covered: kept
    expect(dedupe([cand('edge', sq(28, 10, 6))], big, { snap: false }).kept).toHaveLength(1);
    // a large candidate around a small existing footprint is kept: the mapped building stays, the large one is added
    expect(dedupe([cand('around', sq(-5, -5, 40))], new FootprintIndex([sq(0, 0, 6)]), { snap: false }).kept).toHaveLength(1);
  });

  it('compares with every existing footprint, not only the first one found', () => {
    // clear of the first square, mostly on top of the second (IoU 0.67)
    const { kept } = dedupe([cand('second', sq(52, 0, 10))], osm, { snap: false });
    expect(kept).toHaveLength(0);
  });

  it('drops slivers under 8 m2 after snapping and keeps a 3x3 m building', () => {
    const { kept, stats } = dedupe([cand('sliver', sq(200, 0, 2.5)), cand('shed', sq(200, 20, 3))], new FootprintIndex([]), { snap: true });
    expect(kept.map((k) => k.id)).toEqual(['shed']);
    expect(stats.slivers).toBe(1);
  });

  it('works against an empty index', () => {
    expect(dedupe([cand('a', sq(0, 0, 10))], new FootprintIndex([])).kept).toHaveLength(1);
  });
});

describe('snapSimplify', () => {
  it('snaps to 0.5 m and removes vertices within 0.5 m of a straight edge', () => {
    const r = ringFromPairs([[0.12, 0.1], [5.02, 0.2], [10.1, 0.07], [10.2, 10.1], [0.1, 9.9]]);
    const out = snapSimplify(r)!;
    expect(out.length / 2).toBe(4);
    for (const v of out) expect(Math.abs(v / 0.5 - Math.round(v / 0.5))).toBeLessThan(1e-9);
    expect(ringArea(out)).toBeCloseTo(100, -1);
  });
  it('returns null when the ring collapses', () => {
    expect(snapSimplify(ringFromPairs([[0, 0], [0.1, 0], [0.1, 0.1]]))).toBeNull();
  });
});

describe('assignGrade', () => {
  const core = { core: true };
  it('tall wins over everything when the known height is over 20 m, from metres or storeys', () => {
    expect(assignGrade({ src: 'osm', heightM: 24, ...core })).toBe('tall');
    expect(assignGrade({ src: 'overture', levels: 8, core: false })).toBe('tall');
    expect(assignGrade({ src: 'osm', heightM: 20, core: false })).toBe('real');
  });
  it('real: height or storeys known from either set', () => {
    expect(assignGrade({ src: 'osm', heightM: 9, core: false })).toBe('real');
    expect(assignGrade({ src: 'osm', levels: 3, ...core })).toBe('real');
    expect(assignGrade({ src: 'overture', heightM: 6, core: false })).toBe('real');
  });
  it('core: height unknown inside a historic-core zone, whatever the source', () => {
    expect(assignGrade({ src: 'osm', ...core })).toBe('core');
    expect(assignGrade({ src: 'overture', ...core })).toBe('core');
    expect(assignGrade({ src: 'openbuildings', ...core })).toBe('core');
  });
  it('detected, infill and osm by source outside the cores', () => {
    expect(assignGrade({ src: 'openbuildings', core: false })).toBe('detected');
    expect(assignGrade({ src: 'overture', core: false })).toBe('infill');
    expect(assignGrade({ src: 'osm', core: false })).toBe('osm');
  });
});

describe('zone defaults', () => {
  it('guessLevels stays within 1-4 and within one storey of the zone default, deterministically', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 400; i++) {
      const v = guessLevels('suburb', `ov:${i}`);
      expect(v).toBeGreaterThanOrEqual(1); expect(v).toBeLessThanOrEqual(4);
      expect(Math.abs(v - 3)).toBeLessThanOrEqual(1);
      expect(guessLevels('suburb', `ov:${i}`)).toBe(v);
      seen.add(v);
    }
    expect([...seen].sort()).toEqual([2, 3, 4]);
    for (let i = 0; i < 50; i++) expect(guessLevels('commercial', `c${i}`)).toBeLessThanOrEqual(4);
  });
  it('finds the historic core circle at Basantapur and suburb far away', () => {
    const basantapur = lonLatToLocal(85.3085, 27.7055);
    expect(zoneAtLocal(basantapur.x, basantapur.z)).toBe('old-core');
    expect(zoneAtLocal(5000, 5000)).toBe('suburb');
  });
});
