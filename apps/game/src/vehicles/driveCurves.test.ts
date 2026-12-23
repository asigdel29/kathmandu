/**
 * The engine's torque curve, the coast and the drag, and the response of the analog controls. The simulation runs the same
 * forces `VehicleBody.controls` gives the wheels (`driveForceN`, `resistanceN`) on the vehicle's mass, with the body's linear
 * damping, at the physics step: the longitudinal part of the drive, without the tyres and the suspension.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VehicleTunings, type VehicleTuning } from '@ktm/schema';
import { BODY_LINEAR_DAMPING, driveForceN, resistanceN, torqueAt } from './driveCurves.ts';
import { kmhToMs, responseCurve, STEER_RESPONSE, THROTTLE_RESPONSE } from './driveMath.ts';

const tunings = VehicleTunings.parse(JSON.parse(readFileSync(new URL('../../../../world/vehicles.json', import.meta.url), 'utf8'))).vehicles;
const STEP = 1 / 60;

/** The documented ranges (docs/vehicles.md, "Acceleration and coast"): seconds from rest to the test speed, metres to coast from it. */
const RANGES: Record<keyof typeof tunings, { accel: [number, number]; coast: [number, number] }> = {
  motorbike: { accel: [1.5, 3], coast: [60, 100] }, scooter: { accel: [3, 5], coast: [60, 100] }, delivery: { accel: [4, 6.5], coast: [60, 100] },
  rickshaw: { accel: [2, 4.5], coast: [25, 50] }, tempo: { accel: [3.5, 6.5], coast: [55, 95] },
  taxi: { accel: [2.5, 4.5], coast: [90, 130] }, police: { accel: [3, 5], coast: [90, 130] }, bolero: { accel: [3.5, 5.5], coast: [90, 130] }, micro: { accel: [3, 5], coast: [90, 130] },
  ebus: { accel: [5, 8], coast: [110, 160] }, localbus: { accel: [6, 9], coast: [110, 160] }, bus: { accel: [6, 9.5], coast: [110, 160] }, truck: { accel: [6, 9.5], coast: [110, 160] },
  tractor: { accel: [3, 6], coast: [25, 50] },
};

/** The test speed: 40 km/h, or 80 % of the top speed for the vehicles slower than 50 km/h. */
const testSpeedMs = (t: VehicleTuning): number => kmhToMs(Math.min(40, 0.8 * t.maxSpeedKmh));
const stepV = (t: VehicleTuning, v: number, throttle: number): number => {
  const f = driveForceN(t, throttle, v) - Math.sign(v) * resistanceN(t, v);
  return (v + (f / t.massKg) * STEP) / (1 + STEP * BODY_LINEAR_DAMPING);
};
function timeTo(t: VehicleTuning, target: number): number {
  let v = 0, s = 0;
  while (v < target && s < 60) { v = stepV(t, v, 1); s += STEP; }
  return s;
}
function coastFrom(t: VehicleTuning, v0: number): number {
  let v = v0, x = 0, s = 0;
  while (v > kmhToMs(5) && s < 120) { v = stepV(t, v, 0); x += v * STEP; s += STEP; }
  return x;
}

describe('torqueAt (the share of the engine force at a share of the top speed)', () => {
  const curves = Object.entries(tunings).map(([k, t]) => [k, t.torqueCurve] as const);
  it('gives the full force at rest and none at the top speed, for every vehicle', () => {
    for (const [k, c] of curves) { expect(torqueAt(c, 0), k).toBe(1); expect(torqueAt(c, 1), k).toBe(0); expect(torqueAt(c, 1.3), k).toBe(0); }
  });
  it('never grows with the speed between the points, and stays within 0 and 1', () => {
    for (const [k, c] of curves) {
      let last = 1;
      for (let s = 0; s <= 1; s += 0.01) { const f = torqueAt(c, s); expect(f, `${k} at ${s.toFixed(2)}`).toBeLessThanOrEqual(last + 1e-12); expect(f).toBeGreaterThanOrEqual(0); last = f; }
    }
  });
  it('runs straight between two points', () => {
    expect(torqueAt([[0, 1], [0.5, 0.8], [1, 0]], 0.25)).toBeCloseTo(0.9, 9);
    expect(torqueAt([[0, 1], [0.5, 0.8], [1, 0]], 0.75)).toBeCloseTo(0.4, 9);
    expect(torqueAt([[0, 1], [1, 0]], -0.2)).toBe(1); // reversing reads its own speed share
  });
});

describe('the drive: each type in its documented range', () => {
  for (const [k, t] of Object.entries(tunings) as [keyof typeof tunings, VehicleTuning][]) {
    it(`${k}: from rest to ${Math.round(testSpeedMs(t) * 3.6)} km/h, and the coast from there`, () => {
      const target = testSpeedMs(t), r = RANGES[k];
      const accel = timeTo(t, target), coast = coastFrom(t, target);
      expect(accel, `${k} 0-${Math.round(target * 3.6)} km/h (s)`).toBeGreaterThanOrEqual(r.accel[0]);
      expect(accel, `${k} 0-${Math.round(target * 3.6)} km/h (s)`).toBeLessThanOrEqual(r.accel[1]);
      expect(coast, `${k} coast (m)`).toBeGreaterThanOrEqual(r.coast[0]);
      expect(coast, `${k} coast (m)`).toBeLessThanOrEqual(r.coast[1]);
    });
  }
  it('the motorbike reaches 40 km/h in less than half the time of the bus', () => {
    expect(timeTo(tunings.motorbike, kmhToMs(40))).toBeLessThan(0.5 * timeTo(tunings.bus, kmhToMs(40)));
  });
  it('a heavy vehicle coasts farther than a scooter', () => {
    expect(coastFrom(tunings.truck, kmhToMs(40))).toBeGreaterThan(coastFrom(tunings.scooter, kmhToMs(40)));
  });
  it('every type gets near its top speed: the curve and the resistance meet above 85 % of it', () => {
    for (const [k, t] of Object.entries(tunings)) {
      let v = 0;
      for (let i = 0; i < 60 * 90; i++) v = stepV(t, v, 1);
      expect(v * 3.6, k).toBeGreaterThan(0.85 * t.maxSpeedKmh);
      expect(v * 3.6, k).toBeLessThan(t.maxSpeedKmh);
    }
  });
  it('the force follows the throttle, and reverse is slower', () => {
    const t = tunings.taxi;
    expect(driveForceN(t, 0, 3)).toBe(0);
    expect(driveForceN(t, 0.5, 3)).toBeCloseTo(0.5 * driveForceN(t, 1, 3), 9);
    expect(driveForceN(t, -1, -2)).toBeLessThan(0);
    expect(Math.abs(driveForceN(t, -1, -2))).toBeLessThan(driveForceN(t, 1, 2));
    expect(driveForceN(t, -1, -kmhToMs(0.3 * t.maxSpeedKmh))).toBeCloseTo(0, 9); // the reverse limit
  });
  it('the resistance is the coast at rest and grows with the square of the speed', () => {
    const t = tunings.bus;
    expect(resistanceN(t, 0)).toBeCloseTo(t.massKg * t.coast, 9);
    expect(resistanceN(t, -10)).toBeCloseTo(resistanceN(t, 10), 9);
    expect(resistanceN(t, 20) - resistanceN(t, 0)).toBeCloseTo(4 * (resistanceN(t, 10) - resistanceN(t, 0)), 6);
  });
});

describe('responseCurve (the analog throttle and stick)', () => {
  for (const [name, exp] of [['throttle', THROTTLE_RESPONSE], ['steer', STEER_RESPONSE]] as const) {
    it(`${name}: leaves rest and full travel as they are, and is finer near the centre`, () => {
      expect(responseCurve(0, exp)).toBe(0);
      expect(responseCurve(1, exp)).toBe(1);
      expect(responseCurve(-1, exp)).toBe(-1);
      expect(responseCurve(0.5, exp)).toBeLessThan(0.5);
      expect(responseCurve(0.5, exp)).toBeGreaterThan(0.2);
      expect(responseCurve(-0.4, exp)).toBeCloseTo(-responseCurve(0.4, exp), 12);
      let last = -1;
      for (let x = -1; x <= 1.0001; x += 0.05) { const y = responseCurve(x, exp); expect(y).toBeGreaterThanOrEqual(last); last = y; }
      expect(responseCurve(2, exp)).toBe(1);
    });
  }
});
