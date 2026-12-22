// Tests for the trailer's camera path: its length, its keys, its smoothness and its clock.
import { describe, expect, it } from 'vitest';
import { DURBAR, KEYS, SWAYAMBHU, TRAILER_SECONDS, clockAt, frameCount, viewAt } from './path.ts';

const dist2 = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

describe('the trailer path', () => {
  it('lasts 60 seconds, from the first key to the last', () => {
    expect(TRAILER_SECONDS).toBe(60);
    expect(KEYS[0]!.t).toBe(0);
    expect(KEYS.at(-1)!.t).toBe(60);
    for (let i = 1; i < KEYS.length; i++) expect(KEYS[i]!.t, `key ${i}`).toBeGreaterThan(KEYS[i - 1]!.t);
  });
  it('starts over Kathmandu Durbar Square and ends over Swayambhunath', () => {
    expect(dist2(viewAt(0), DURBAR)).toBeLessThan(50);
    expect(dist2(viewAt(60), SWAYAMBHU)).toBeLessThan(50);
  });
  it('passes through every key', () => {
    for (const k of KEYS) {
      const v = viewAt(k.t);
      expect(v.x).toBeCloseTo(k.view.x, 6);
      expect(v.z).toBeCloseTo(k.view.z, 6);
      expect(v.dist).toBeCloseTo(k.view.dist, 6);
      expect(v.tilt).toBeCloseTo(k.view.tilt, 6);
      expect(((v.heading - k.view.heading) % 360 + 360) % 360).toBeCloseTo(0, 6);
    }
  });
  it('holds the time outside the path at its ends', () => {
    expect(viewAt(-5)).toEqual(viewAt(0));
    expect(viewAt(70)).toEqual(viewAt(60));
  });
  it('moves smoothly: no jump between frames at 30 fps', () => {
    const fps = 30;
    let prev = viewAt(0);
    for (let i = 1; i <= TRAILER_SECONDS * fps; i++) {
      const v = viewAt(i / fps);
      expect(dist2(v, prev), `ground move at frame ${i}`).toBeLessThan(15);
      expect(Math.abs(v.dist - prev.dist), `distance at frame ${i}`).toBeLessThan(15);
      expect(Math.abs(v.tilt - prev.tilt), `tilt at frame ${i}`).toBeLessThan(0.5);
      const turn = Math.abs(((v.heading - prev.heading + 540) % 360) - 180);
      expect(turn, `turn at frame ${i}`).toBeLessThan(1);
      prev = v;
    }
  });
  it('stays inside the Explore limits: 30 m to 18 km out, 3 to 85 degrees of tilt, heading in [0, 360)', () => {
    for (let t = 0; t <= TRAILER_SECONDS; t += 0.25) {
      const v = viewAt(t);
      expect(v.dist).toBeGreaterThanOrEqual(30);
      expect(v.dist).toBeLessThanOrEqual(18000);
      expect(v.tilt).toBeGreaterThanOrEqual(3);
      expect(v.tilt).toBeLessThanOrEqual(85);
      expect(v.heading).toBeGreaterThanOrEqual(0);
      expect(v.heading).toBeLessThan(360);
    }
  });
  it('counts the frames of a render', () => {
    expect(frameCount(30)).toBe(1800);
    expect(frameCount(24)).toBe(1440);
  });
});

describe('the trailer clock', () => {
  it('runs through the sunset: from 35 minutes before it to 10 minutes after', () => {
    expect(clockAt(0, 17.9)).toBeCloseTo(17.9 - 35 / 60, 6);
    expect(clockAt(60, 17.9)).toBeCloseTo(17.9 + 10 / 60, 6);
    expect(clockAt(30, 17.9)).toBeGreaterThan(clockAt(29, 17.9));
  });
  it('reaches the sunset over Swayambhunath, in the last third of the film', () => {
    const t = KEYS.find((k) => dist2(k.view, SWAYAMBHU) < 50)!.t;
    let at = 0;
    while (clockAt(at, 18) < 18) at += 0.1;
    expect(at).toBeGreaterThan(40);
    expect(at).toBeGreaterThanOrEqual(t - 10);
  });
});
