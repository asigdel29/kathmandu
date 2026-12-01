import { describe, expect, it } from 'vitest';
import { gradientOf, makeSky, sunDirection, valleyWind } from './sky.ts';

describe('sky', () => {
  it('puts the sun east at six, south at noon and west at six in the evening, always a unit vector', () => {
    expect(sunDirection(6).x).toBeCloseTo(1, 6);
    expect(sunDirection(12).z).toBeCloseTo(1, 6);
    expect(sunDirection(18).x).toBeCloseTo(-1, 6);
    for (const h of [0, 4.5, 9, 13.3, 17, 23]) { const s = sunDirection(h); expect(Math.hypot(s.x, s.z)).toBeCloseTo(1, 9); }
  });
  it('blows up the valley by day and gently back down at night', () => {
    const d = valleyWind(12), n = valleyWind(22);
    expect(d.speed).toBeGreaterThan(n.speed);
    expect(d.wind.x * n.wind.x + d.wind.z * n.wind.z).toBeLessThan(0);
    expect(Math.hypot(d.wind.x, d.wind.z)).toBeCloseTo(1, 3);
  });
  it('reads the gradient of a slope', () => {
    const g = gradientOf((x, z) => 0.3 * x - 0.1 * z, 10, 20);
    expect(g.x).toBeCloseTo(0.3, 9); expect(g.z).toBeCloseTo(-0.1, 9);
  });
  it('builds a Sky from a ground function and the hour', () => {
    const sky = makeSky((x) => x * 0.2, 12);
    expect(sky.groundY(10, 0)).toBeCloseTo(2, 9);
    expect(sky.gradient(0, 0).x).toBeCloseTo(0.2, 9);
    expect(sky.thermals).toEqual([]);
    expect(sky.sunward.z).toBeCloseTo(1, 6);
  });
});
