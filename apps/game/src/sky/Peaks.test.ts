import { describe, expect, it } from 'vitest';
import { BASE_ELEVATION_M } from '@ktm/geo';
import { chooseTags, heightLabel, MAX_TAGS, reservedRects, summitY, tagsVisible, type Candidate, type Peak } from './Peaks.ts';

const peak = (over: Partial<Peak>): Peak => ({ id: 'n1', en: 'Test', ne: 'टेस्ट', ele: 2732, x: 1400, z: -12400, kind: 'rim', ...over });
const cand = (id: string, x: number, y: number, priority = 1): Candidate => ({ id, x, y, w: 168, h: 62, priority });

describe('peak tags', () => {
  it('stand on the smooth surface under the summit, stood up like the far range', () => {
    // Shivapuri, 12.4 km out: no exaggeration yet; before the range is in the stick stands at the named elevation
    expect(summitY(peak({}))).toBe(2732 - BASE_ELEVATION_M);
    expect(summitY(peak({ surface: 2690 }))).toBe(2690 - BASE_ELEVATION_M);
    // Langtang Lirung, 63 km out: stood up 1.3 to 1.7 times
    const l = peak({ id: 'n3', ele: 7227, x: 14465, z: -61652, kind: 'himal', surface: 7100 });
    const flat = 7100 - BASE_ELEVATION_M;
    expect(summitY(l)).toBeGreaterThan(flat * 1.3);
    expect(summitY(l)).toBeLessThan(flat * 1.7);
  });

  it('shows at most 20 and never two that overlap', () => {
    const many = Array.from({ length: 40 }, (_, i) => cand(`p${i}`, 100 + (i % 20) * 190, 50 + Math.floor(i / 20) * 200, i));
    const ids = chooseTags(many);
    expect(ids.length).toBeLessThanOrEqual(MAX_TAGS);
    expect(MAX_TAGS).toBe(20);
    const by = new Map(many.map((c) => [c.id, c]));
    for (const a of ids) for (const b of ids) if (a < b) {
      const A = by.get(a)!, B = by.get(b)!;
      expect(Math.abs(A.x - B.x) >= (A.w + B.w) / 2 || Math.abs(A.y - B.y) >= (A.h + B.h) / 2).toBe(true);
    }
  });
  it('keeps the higher priority of two that clash', () => {
    expect(chooseTags([cand('low', 500, 100, 1), cand('high', 520, 110, 9)])).toEqual(['high']);
    expect(chooseTags([cand('a', 100, 100, 1), cand('b', 900, 100, 2)]).sort()).toEqual(['a', 'b']);
  });

  it('show in Explore at a low tilt, and in Walk only when the camera looks at the skyline', () => {
    expect(tagsVisible('explore', 15)).toBe(true);
    expect(tagsVisible('explore', 40)).toBe(true);
    expect(tagsVisible('explore', 55)).toBe(false);
    expect(tagsVisible('walk', 38)).toBe(false);
    expect(tagsVisible('walk', 10)).toBe(true);
    expect(tagsVisible('walk', 16)).toBe(true);
    expect(tagsVisible('walk', 17)).toBe(false);
  });

  it('writes the height with a thousands separator', () => {
    expect(heightLabel(7227)).toBe('7,227 m');
    expect(heightLabel(2732.4)).toBe('2,732 m');
  });
});

describe('the interface over the frame', () => {
  it('reserves the corners the place tag, mode bar, clock and missions button sit in', () => {
    const r = reservedRects(1920);
    expect(r).toHaveLength(3);
    expect(r[0]).toMatchObject({ x: 0, y: 0 });
    expect(r[1]!.x + r[1]!.w).toBe(1920);
    expect(r[2]!.x + r[2]!.w / 2).toBe(960);
  });
});
