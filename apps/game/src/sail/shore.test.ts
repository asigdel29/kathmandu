import { describe, expect, it } from 'vitest';
import { findShore } from './shore.ts';

const lake = (cx: number, cz: number, r: number) => ({ contains: (x: number, z: number) => Math.hypot(x - cx, z - cz) < r });
const river = (halfW: number) => ({ contains: (x: number) => Math.abs(x) < halfW });

describe('findShore', () => {
  it('finds dry land in front of the bow first', () => {
    const p = findShore(lake(0, 0, 20), 0, 0, 0)!;
    expect(p).toBeDefined();
    expect(p.z).toBeGreaterThan(19); // ahead (+z), just past the 20 m edge
    expect(Math.abs(p.x)).toBeLessThan(3);
    expect(Math.hypot(p.x, p.z)).toBeGreaterThan(20);
  });
  it('steps off to the side on a river whose banks are beside the boat', () => {
    const p = findShore(river(8), 0, 0, 0)!;
    expect(Math.abs(p.x)).toBeGreaterThan(8);
    expect(Math.abs(p.z)).toBeLessThan(14);
  });
  it('keeps clear of the water: the point and its neighbours are dry', () => {
    const w = lake(0, 0, 15);
    const p = findShore(w, 0, 0, 1)!;
    expect(w.contains(p.x, p.z)).toBe(false);
    expect(w.contains(p.x + 0.5, p.z)).toBe(false);
  });
  it('gives up when there is no bank in reach', () => {
    expect(findShore({ contains: () => true }, 0, 0, 0)).toBeUndefined();
    expect(findShore(lake(0, 0, 500), 0, 0, 0, 60)).toBeUndefined();
  });
});
