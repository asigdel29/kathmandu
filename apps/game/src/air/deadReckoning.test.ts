import { lonLatToLocal } from '@ktm/geo';
import { describe, expect, it } from 'vitest';
import { Blend, BLEND_MS, extrapolate, fixFromFeed, KT_MS, shortestTurn, type Fix } from './deadReckoning.ts';

const base: Fix = { x: 100, z: 200, altM: 3000, headingDeg: 90, speedMs: 200 * KT_MS, vsMs: 0, onGround: false, atMs: 1_000_000 };

describe('extrapolate', () => {
  it('a known fix at 200 kt heading east is 1028.9 m east after 10 s', () => {
    const s = extrapolate(base, base.atMs + 10_000);
    expect(s.x - base.x).toBeCloseTo(1028.9, 0);
    expect(s.z).toBeCloseTo(base.z, 6);
    expect(s.altM).toBe(3000);
    expect(s.headingDeg).toBe(90);
  });
  it('heading north moves toward -z (z is minus north)', () => {
    const s = extrapolate({ ...base, headingDeg: 0 }, base.atMs + 10_000);
    expect(s.z - base.z).toBeCloseTo(-1028.9, 0);
    expect(s.x).toBeCloseTo(base.x, 6);
  });
  it('carries the vertical rate: -3 m/s loses 30 m in 10 s', () => {
    expect(extrapolate({ ...base, vsMs: -3 }, base.atMs + 10_000).altM).toBeCloseTo(2970, 6);
  });
  it('an aircraft on the ground never sinks, and a stale fix stops extrapolating after 120 s', () => {
    expect(extrapolate({ ...base, onGround: true, vsMs: -3 }, base.atMs + 10_000).altM).toBe(3000);
    const late = extrapolate(base, base.atMs + 600_000), cap = extrapolate(base, base.atMs + 120_000);
    expect(late.x).toBeCloseTo(cap.x, 6);
  });
  it('before the fix time it stays at the fix', () => { expect(extrapolate(base, base.atMs - 5000).x).toBe(base.x); });
});

describe('fixFromFeed', () => {
  it('converts feet, knots and feet per minute, and dates the fix by seen_pos', () => {
    const f = fixFromFeed({ hex: 'a', flight: 'X', lat: 27.7, lon: 85.37, alt_baro: 10000, gs: 200, track: 370, baro_rate: -600, seen_pos: 2 }, 50_000, lonLatToLocal);
    expect(f.altM).toBeCloseTo(3048, 6);
    expect(f.speedMs).toBeCloseTo(102.89, 1);
    expect(f.vsMs).toBeCloseTo(-3.048, 3);
    expect(f.headingDeg).toBe(10);
    expect(f.atMs).toBe(48_000);
    expect(f.x).toBeCloseTo(0, 3);
    expect(f.z).toBeCloseTo(0, 3);
  });
  it('a ground record sits on the aerodrome', () => {
    const f = fixFromFeed({ hex: 'a', flight: '', lat: 27.7, lon: 85.37, alt_baro: 'ground' }, 0, lonLatToLocal);
    expect(f.onGround).toBe(true); expect(f.altM).toBe(1338); expect(f.speedMs).toBe(0);
  });
});

describe('Blend', () => {
  const t0 = 2_000_000;
  const a: Fix = { ...base, atMs: t0 };
  it('the first fix is shown directly', () => {
    const b = new Blend(); b.push(a, t0);
    expect(b.at(t0 + 3000)).toEqual(extrapolate(a, t0 + 3000));
  });
  it('a second fix 100 m off is continuous at push, then eases onto the new line over 4 s', () => {
    const b = new Blend(); b.push(a, t0);
    const now = t0 + 5000;
    const before = b.at(now);
    const next: Fix = { ...a, x: a.x + 5 * a.speedMs + 100, atMs: now };
    b.push(next, now);
    const at0 = b.at(now);
    expect(at0.x).toBeCloseTo(before.x, 6); expect(at0.z).toBeCloseTo(before.z, 6);
    const mid = b.at(now + BLEND_MS / 2), pure = extrapolate(next, now + BLEND_MS / 2), old = extrapolate(a, now + BLEND_MS / 2);
    expect(mid.x).toBeGreaterThan(old.x); expect(mid.x).toBeLessThan(pure.x);
    const end = b.at(now + BLEND_MS);
    expect(end.x).toBeCloseTo(extrapolate(next, now + BLEND_MS).x, 6);
  });
  it('turns the short way: 350 -> 10 degrees goes through north', () => {
    const b = new Blend(); const f: Fix = { ...a, headingDeg: 350, speedMs: 0 };
    b.push(f, t0);
    b.push({ ...f, headingDeg: 10 }, t0);
    const mid = b.at(t0 + BLEND_MS / 2).headingDeg;
    expect(mid === 0 || mid > 350 || mid < 10).toBe(true);
    expect(b.at(t0 + BLEND_MS).headingDeg).toBeCloseTo(10, 6);
  });
  it('shortestTurn', () => { expect(shortestTurn(350, 10)).toBe(20); expect(shortestTurn(10, 350)).toBe(-20); });
});
