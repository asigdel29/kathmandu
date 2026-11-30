import { describe, expect, it } from 'vitest';
import { guardGrid } from './ground.ts';

describe('guardGrid', () => {
  const heightAt = (x: number, z: number): number => { const i = Math.floor((x + 10_000) / 800); if (i < 0) throw new RangeError('tile index outside grid'); return 1300 + z / 1000; };
  it('passes a point inside the grid through', () => {
    const f = guardGrid(heightAt);
    expect(f(-1200, 400)).toBeCloseTo(1300.4, 6);
  });
  it('answers undefined, not an error, for an aircraft far outside the valley grid', () => {
    const f = guardGrid(heightAt);
    expect(() => f(-75_853, 11_537)).not.toThrow();
    expect(f(-75_853, 11_537)).toBeUndefined();
  });
});
