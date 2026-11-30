import { describe, expect, it } from 'vitest';
import { RING_RADII, SINK_RING, facesSun, heightFade, ridgeLift, seededThermals, thermalInCell, thermalLift, thermalLiftAt, type Thermal } from './thermals.ts';

const T: Thermal = { x: 100, z: -50, radius: 60, strength: 3, base: 400 };

describe('thermal lift', () => {
  it('rises strongest at the centre, falls smoothly to nothing at the edge of the core', () => {
    expect(thermalLift(T, 100, -50)).toBeCloseTo(3, 9);
    let last = Infinity;
    for (let d = 0; d < 60; d += 5) { const v = thermalLift(T, 100 + d, -50); expect(v).toBeLessThanOrEqual(last); last = v; }
    expect(thermalLift(T, 100 + 59.999, -50)).toBeCloseTo(0, 2);
    expect(thermalLift(T, 100 + 30, -50)).toBeCloseTo(3 * 0.75 ** 2, 9);
  });

  it('is symmetric about the centre', () => {
    expect(thermalLift(T, 130, -50)).toBeCloseTo(thermalLift(T, 70, -50), 9);
    expect(thermalLift(T, 100, -20)).toBeCloseTo(thermalLift(T, 100, -80), 9);
  });

  it('sinks in a ring outside the core, at most the sink share of the peak, and is nothing beyond it', () => {
    const ring = [65, 80, 90, 100].map((d) => thermalLift(T, 100 + d, -50));
    for (const v of ring) { expect(v).toBeLessThan(0); expect(v).toBeGreaterThanOrEqual(-3 * SINK_RING - 1e-9); }
    expect(thermalLift(T, 100 + RING_RADII * 60 + 1, -50)).toBe(0);
    expect(thermalLift(T, 5000, 5000)).toBe(0);
  });

  it('fades to nothing on the ground and at the cloud base, and is full between', () => {
    expect(heightFade(0, 400)).toBe(0);
    expect(heightFade(400, 400)).toBe(0);
    expect(heightFade(10, 400)).toBeLessThan(0.5);
    expect(heightFade(200, 400)).toBe(1);
    expect(heightFade(380, 400)).toBeLessThan(0.4);
    expect(thermalLiftAt([T], 100, -50, 200)).toBeCloseTo(3, 9);
    expect(thermalLiftAt([T], 100, -50, 0)).toBe(0);
    expect(thermalLiftAt([T], 100, -50, 500)).toBe(0);
  });

  it('adds overlapping thermals', () => {
    const a: Thermal = { ...T, x: 0, z: 0 }, b: Thermal = { ...T, x: 20, z: 0 };
    expect(thermalLiftAt([a, b], 10, 0, 200)).toBeCloseTo(thermalLift(a, 10, 0) + thermalLift(b, 10, 0), 9);
  });
});

describe('seeded thermals', () => {
  it('are the same on every run for a seed, different for another, and a few rather than a field', () => {
    const a = seededThermals(7, { x: 0, z: 0 }), b = seededThermals(7, { x: 0, z: 0 }), c = seededThermals(8, { x: 0, z: 0 });
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect(a.length).toBeGreaterThan(3);
    expect(a.length).toBeLessThan(20);
  });

  it('keep every thermal in its own cell with sane size and strength, and agree across overlapping queries', () => {
    for (let i = -6; i < 6; i++) for (let j = -6; j < 6; j++) {
      const t = thermalInCell(3, i, j);
      if (!t) continue;
      expect(Math.floor(t.x / 480)).toBe(i); expect(Math.floor(t.z / 480)).toBe(j);
      expect(t.radius).toBeGreaterThanOrEqual(45); expect(t.radius).toBeLessThanOrEqual(90);
      expect(t.strength).toBeGreaterThanOrEqual(1.6); expect(t.strength).toBeLessThanOrEqual(3.4);
      expect(t.base).toBeGreaterThanOrEqual(320); expect(t.base).toBeLessThanOrEqual(540);
    }
    const near = seededThermals(3, { x: 0, z: 0 }, 1000), far = seededThermals(3, { x: 600, z: 0 }, 1000);
    for (const t of near) if (Math.hypot(t.x - 600, t.z) <= 1000) expect(far).toContainEqual(t);
  });
});

describe('ridge lift', () => {
  const sunWest = { x: -1, z: 0 };
  const windFromWest = { x: 1, z: 0 }; // blows toward +x
  it('lifts wind that runs up a slope, and not wind that runs down it', () => {
    // uphill toward +x: a west-facing... the slope rises to the east, so its face looks west
    const up = ridgeLift({ x: 0.4, z: 0 }, 20, windFromWest, 6, sunWest);
    const down = ridgeLift({ x: -0.4, z: 0 }, 20, windFromWest, 6, sunWest);
    expect(up).toBeGreaterThan(1);
    expect(down).toBe(0);
    expect(ridgeLift({ x: 0, z: 0.4 }, 20, windFromWest, 6, sunWest)).toBe(0); // wind along the slope
  });

  it('is stronger on a slope that faces the sun than on the shaded side of the same ridge', () => {
    const sunny = ridgeLift({ x: 0.4, z: 0 }, 20, windFromWest, 6, sunWest); // face looks west, sun in the west
    const shaded = ridgeLift({ x: 0.4, z: 0 }, 20, windFromWest, 6, { x: 1, z: 0 });
    expect(sunny).toBeGreaterThan(shaded);
    expect(facesSun({ x: 0.4, z: 0 }, sunWest)).toBe(true);
    expect(facesSun({ x: 0.4, z: 0 }, { x: 1, z: 0 })).toBe(false);
    expect(facesSun({ x: 0, z: 0 }, sunWest)).toBe(false);
  });

  it('grows with the wind and the slope, and fades with height over the ground', () => {
    const f = (grad: number, agl: number, wind: number) => ridgeLift({ x: grad, z: 0 }, agl, windFromWest, wind, sunWest);
    expect(f(0.4, 20, 8)).toBeGreaterThan(f(0.4, 20, 4));
    expect(f(0.5, 20, 6)).toBeGreaterThan(f(0.2, 20, 6));
    expect(f(0.4, 150, 6)).toBeLessThan(f(0.4, 20, 6) * 0.25);
    expect(f(0.01, 20, 6)).toBe(0);
  });
});
