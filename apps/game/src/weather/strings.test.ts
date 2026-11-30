import { expect, it } from 'vitest';
import { buildStringArrays, CORD_HEIGHT_M, stringPairs, STRING_MAX_M, STRING_MIN_M } from './strings.ts';

const pole = (x: number, z: number, y = 10) => ({ x, y, z });

it('joins each pole to its nearest neighbours within the span limits, once per pair', () => {
  const poles = [pole(0, 0), pole(15, 0), pole(30, 2), pole(3, 1), pole(100, 100)];
  const s = stringPairs(poles);
  expect(s.length).toBeGreaterThan(0);
  const pairs = new Set(s.map((x) => [poles.indexOf(x.a), poles.indexOf(x.b)].sort().join('-')));
  expect(pairs.size).toBe(s.length);
  for (const x of s) { expect(x.length).toBeGreaterThanOrEqual(STRING_MIN_M); expect(x.length).toBeLessThanOrEqual(STRING_MAX_M); }
  expect(s.some((x) => x.a === poles[4] || x.b === poles[4])).toBe(false); // too far from everything
  expect(s.some((x) => x.a === poles[3] && x.b === poles[0])).toBe(false); // 3 m: too short
});
it('caps the strings of a tile, shortest kept', () => {
  const poles = Array.from({ length: 200 }, (_, i) => pole((i % 20) * 9, Math.floor(i / 20) * 9));
  const s = stringPairs(poles, { cap: 40 });
  expect(s.length).toBe(40);
  expect(s[0]!.length).toBeLessThanOrEqual(s[39]!.length);
});
it('builds a cord and hung bulbs with a lit core, all inside the span', () => {
  const g = buildStringArrays([{ a: pole(0, 0), b: pole(21, 0), length: 21 }]);
  const n = g.position.length / 3;
  expect(g.color.length).toBe(n * 3); expect(g.lamp.length).toBe(n); expect(g.origin.length).toBe(n * 3); expect(g.axis.length).toBe(n * 3);
  expect(Math.max(...g.index)).toBeLessThan(n);
  expect(g.lamp.some((l) => l === 1)).toBe(true); // lit cores
  expect(g.lamp.some((l) => l === 0)).toBe(true); // the cord is not lit
  for (let i = 0; i < n; i++) {
    expect(g.position[i * 3]!).toBeGreaterThanOrEqual(-0.5); expect(g.position[i * 3]!).toBeLessThanOrEqual(21.5);
    expect(g.position[i * 3 + 1]!).toBeLessThan(10 + CORD_HEIGHT_M + 0.1);
    expect(g.position[i * 3 + 1]!).toBeGreaterThan(10 + 3); // hung at pole height, not on the ground
  }
  expect(g.axis.slice(0, 3)).toEqual([1, 0, 0]);
});
it('is empty for no strings', () => {
  expect(buildStringArrays([]).index.length).toBe(0);
});
