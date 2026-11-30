import { describe, expect, it } from 'vitest';
import { buildClouds, cloudProfile } from './clouds.ts';

describe('cut-paper clouds', () => {
  it('are three layers each (cut edge, shade, lit): 6 triangles a profile step per layer', () => {
    const d = buildClouds(14, 7);
    expect(d.clouds).toBe(14);
    expect(d.vertices).toBe(d.layer.length);
    expect(d.local.length).toBe(d.vertices * 2);
    expect(d.place.length).toBe(d.vertices * 3);
    const n = [0, 0, 0];
    for (const l of d.layer) n[l]!++;
    expect(n[0]).toBe(n[1]); expect(n[1]).toBe(n[2]);
    expect(d.vertices % (3 * 6 * 14)).toBe(0);
  });
  it('come back the same every time and differ with the seed', () => {
    expect(Array.from(buildClouds(8, 3).local)).toEqual(Array.from(buildClouds(8, 3).local));
    expect(Array.from(buildClouds(8, 3).place)).not.toEqual(Array.from(buildClouds(8, 4).place));
  });
  it('have ranks spread over 0..1 so the cover brings them in one by one', () => {
    const d = buildClouds(10, 7), ranks = new Set<number>();
    for (let i = 0; i < d.vertices; i++) ranks.add(d.place[i * 3 + 2]!);
    expect(ranks.size).toBe(10);
    expect(Math.min(...ranks)).toBeGreaterThan(0); expect(Math.max(...ranks)).toBeLessThan(1);
  });
  it('sit above the horizon, in the lower half of the sky', () => {
    const d = buildClouds(14, 7);
    for (let i = 0; i < d.vertices; i++) { const el = d.place[i * 3 + 1]!; expect(el).toBeGreaterThan(0.05); expect(el).toBeLessThan(0.65); }
  });
  it('have a flat bottom, a scalloped top and ends that come down to the baseline', () => {
    let s = 5; const rand = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const p = cloudProfile(rand, 0.2);
    expect(p[0]!.h).toBe(0); expect(p[p.length - 1]!.h).toBe(0);
    expect(Math.max(...p.map((q) => q.h))).toBeGreaterThan(0.05);
    for (let i = 1; i < p.length; i++) expect(p[i]!.x).toBeGreaterThan(p[i - 1]!.x);
  });
});
