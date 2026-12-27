import { expect, it } from 'vitest';
import { desiredTiles, ringLevel } from './rings.ts';
it('wants 3x3 at lod0, 7x7 at lod1 and leaves the rest to the overview, clipped to the grid', () => {
  const d = desiredTiles({ i: 14, j: 17 });
  const count = (lod: number) => [...d.values()].filter((l) => l === lod).length;
  expect(count(0)).toBe(9); expect(count(1)).toBe(49 - 9); expect(count(2)).toBe(0);
  expect(d.get('x14_y17')).toBe(0); expect(d.get('x16_y17')).toBe(1); expect(d.has('x18_y17')).toBe(false);
  expect([...desiredTiles({ i: 0, j: 0 }).keys()]).toHaveLength(16);
});
it('keeps a landmark tile as bare ground out to five tiles, and lets it go with the rest from far out', () => {
  const c = { i: 14, j: 17 }, marks = new Set(['x19_y17', 'x20_y17', 'x14_y18'] as const);
  const d = desiredTiles(c, 0, marks);
  expect(d.get('x19_y17')).toBe(2); expect(d.has('x20_y17')).toBe(false); expect(d.get('x14_y18')).toBe(0);
  expect(desiredTiles(c, 2, marks).size).toBe(0);
});
it('thins the rings for a far camera: no full-detail tiles from 1.5 km, nothing at all from 5 km', () => {
  const c = { i: 14, j: 17 };
  const mid = desiredTiles(c, 1);
  expect([...mid.values()].filter((l) => l === 0)).toHaveLength(0);
  expect([...mid.values()].filter((l) => l === 1)).toHaveLength(49);
  expect(desiredTiles(c, 2).size).toBe(0);
});
it('steps the ring level with distance and keeps it a little longer on the way back (no reload at the line)', () => {
  expect(ringLevel(300)).toBe(0);
  expect(ringLevel(1499)).toBe(0);
  expect(ringLevel(1501)).toBe(1);
  expect(ringLevel(4999)).toBe(1);
  expect(ringLevel(5001)).toBe(2);
  expect(ringLevel(18000)).toBe(2);
  expect(ringLevel(1400, 1)).toBe(1); // already at level 1: it takes 15 % less distance to drop
  expect(ringLevel(1200, 1)).toBe(0);
  expect(ringLevel(4500, 2)).toBe(2);
  expect(ringLevel(4000, 2)).toBe(1);
});
