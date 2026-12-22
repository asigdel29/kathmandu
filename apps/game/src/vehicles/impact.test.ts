import { describe, expect, it } from 'vitest';
import { doorDipMs, IMPACT_FULL_LOSS_MS, IMPACT_MIN_LOSS_MS, ImpactDetector, impactStrength } from './impact.ts';
import { ImpactBus } from './impactBus.ts';

const STEP = 1 / 60;

describe('impactStrength (the loss of speed between two physics steps)', () => {
  it('gives no event under a 2 m/s loss in one step', () => {
    expect(IMPACT_MIN_LOSS_MS).toBe(2);
    expect(impactStrength(0)).toBe(0);
    expect(impactStrength(1.99)).toBe(0);
    expect(impactStrength(2)).toBe(0);
    expect(impactStrength(-5)).toBe(0); // a gain of speed is no hit
  });
  it('is 1 at a 15 m/s loss and stays 1 above it', () => {
    expect(IMPACT_FULL_LOSS_MS).toBe(15);
    expect(impactStrength(15)).toBe(1);
    expect(impactStrength(40)).toBe(1);
  });
  it('grows with the loss between the two', () => {
    let last = 0;
    for (let loss = 2.5; loss <= 15; loss += 0.5) { const s = impactStrength(loss); expect(s).toBeGreaterThan(last); last = s; }
    expect(impactStrength(8.5)).toBeCloseTo(0.5, 5);
  });
  it('is 0 for a value that is not a number', () => { expect(impactStrength(Number.NaN)).toBe(0); });
});

describe('ImpactDetector', () => {
  it('gives no event from normal brakes: full brakes from 60 km/h to rest', () => {
    const d = new ImpactDetector();
    // a hard stop on dry tarmac is about 9 m/s^2, so 0.15 m/s per step
    for (let v = 16.7; v > 0; v -= 9 * STEP) expect(d.sample(0, v, STEP)).toBe(0);
    expect(d.sample(0, 0, STEP)).toBe(0);
  });
  it('gives no event at the wheel of a hard turn at speed (the speed holds, the heading changes)', () => {
    const d = new ImpactDetector();
    for (let i = 0; i < 120; i++) { const a = i * 1.2 * STEP; expect(d.sample(15 * Math.sin(a), 15 * Math.cos(a), STEP)).toBe(0); }
  });
  it('gives one event of strength 1 for a stop from 15 m/s in one step, then none while the body bounces', () => {
    const d = new ImpactDetector();
    for (let i = 0; i < 10; i++) d.sample(0, 15, STEP);
    expect(d.sample(0, 0, STEP)).toBe(1);
    // the bounce: it springs back and stops again within a few steps
    expect(d.sample(0, -3, STEP)).toBe(0);
    expect(d.sample(0, 2, STEP)).toBe(0);
    expect(d.sample(0, -0.5, STEP)).toBe(0);
  });
  it('hears a second crash once the first has settled', () => {
    const d = new ImpactDetector();
    d.sample(0, 12, STEP); expect(d.sample(0, 1, STEP)).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) d.sample(0, Math.min(12, i), STEP);
    expect(d.sample(0, 0, STEP)).toBeGreaterThan(0);
  });
  it('reads the horizontal speed: a loss to a side hit counts, a fall onto the wheels does not', () => {
    const d = new ImpactDetector();
    d.sample(10, 0, STEP);
    expect(d.sample(0, 0, STEP)).toBeCloseTo(impactStrength(10), 5);
  });
  it('forgets the last speed on reset (a teleport or a new vehicle is no crash)', () => {
    const d = new ImpactDetector();
    d.sample(0, 20, STEP);
    d.reset();
    expect(d.sample(0, 0, STEP)).toBe(0);
  });
});

describe('ImpactBus', () => {
  it('hands each impact to every listener, and a listener can leave', () => {
    const bus = new ImpactBus();
    const a: number[] = [], b: number[] = [];
    const offA = bus.on((e) => a.push(e.strength));
    bus.on((e) => b.push(e.strength));
    bus.emit({ strength: 0.5, x: 1, z: 2, t: 3 });
    offA();
    bus.emit({ strength: 1, x: 1, z: 2, t: 4 });
    expect(a).toEqual([0.5]);
    expect(b).toEqual([0.5, 1]);
    expect(bus.count).toBe(2);
    expect(bus.last?.strength).toBe(1);
  });
});
describe('doorDipMs (the body dips on its springs as the driver gets in, and rises a little as he gets out)', () => {
  it('pushes the body down on enter and up, less, on exit', () => {
    expect(doorDipMs('enter', 1100)).toBeLessThan(0);
    expect(doorDipMs('exit', 1100)).toBeGreaterThan(0);
    expect(Math.abs(doorDipMs('exit', 1100))).toBeLessThan(Math.abs(doorDipMs('enter', 1100)));
  });
  it('dips a light vehicle more than a heavy one, within small limits', () => {
    expect(Math.abs(doorDipMs('enter', 150))).toBeGreaterThan(Math.abs(doorDipMs('enter', 1100)));
    expect(Math.abs(doorDipMs('enter', 1100))).toBeGreaterThan(Math.abs(doorDipMs('enter', 12000)) - 1e-9);
    for (const m of [80, 150, 1100, 5000, 12000]) for (const k of ['enter', 'exit'] as const) {
      expect(Math.abs(doorDipMs(k, m))).toBeGreaterThanOrEqual(0.05);
      expect(Math.abs(doorDipMs(k, m))).toBeLessThanOrEqual(0.45);
    }
  });
});
