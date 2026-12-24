import { describe, expect, it } from 'vitest';
import { StuckWatch } from './stuck.ts';

const at = { x: 10, z: 20 };
/** Seconds until the watch speaks, or undefined within ten. */
const until = (watch: StuckWatch, upY: number, throttle: number, speed = 0) => {
  for (let i = 1; i <= 600; i++) if (watch.step(1 / 60, { x: at.x + (speed * i) / 60, z: at.z }, upY, throttle)) return i / 60;
  return undefined;
};

describe('StuckWatch', () => {
  it('helps a vehicle on its side, with no pedal down', () => {
    expect(until(new StuckWatch(), 0, 0)).toBeCloseTo(2, 1);
  });

  it('helps a vehicle that stays put under a pedal, forward or back', () => {
    expect(until(new StuckWatch(), 1, 1)).toBeCloseTo(3, 1);
    expect(until(new StuckWatch(), 1, -1)).toBeCloseTo(3, 1);
  });

  it('leaves a parked vehicle and a moving one alone', () => {
    expect(until(new StuckWatch(), 1, 0)).toBeUndefined();
    expect(until(new StuckWatch(), 1, 1, 3)).toBeUndefined();
  });
});
