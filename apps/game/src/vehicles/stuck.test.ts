import { describe, expect, it } from 'vitest';
import { vehicleNear } from '../activities/roadSpot.ts';
import { WalkWorld } from '../physics/walker.ts';
import { StuckWatch } from './stuck.ts';

const TAXI = { width: 1.7, length: 4, height: 1 };
const at = { x: 10, z: 20 };

/** One stretch of driving: a pedal held for `s` seconds while the vehicle moves at `speed` m/s. */
interface Stretch { pedal: number; s: number; speed?: number; turn?: number; upY?: number }

/** Drive the stretches; the times (s) at which the watch calls for help. */
function drive(stretches: Stretch[], blocked: () => boolean = () => false, watch = new StuckWatch()): number[] {
  const out: number[] = [];
  let x = at.x, yaw = Math.PI / 2, t = 0;
  for (const { pedal, s, speed = 0, turn = 0, upY = 1 } of stretches) {
    for (let i = 0; i < s * 60; i++) {
      x += speed / 60; yaw += (turn * Math.PI) / 180 / 60; t += 1 / 60;
      if (watch.step(1 / 60, { x, z: at.z }, yaw, upY, pedal, blocked)) out.push(t);
    }
  }
  return out;
}

/** Whether a vehicle that faces east at `at` has another one `gap` metres off its nose (negative: off its tail). */
function behindOrAhead(gap: number): () => boolean {
  const world = new WalkWorld();
  const x = at.x + Math.sign(gap) * (TAXI.length + Math.abs(gap));
  world.boxes = () => [{ x, z: at.z, yaw: Math.PI / 2, halfWidth: 0.85, halfLength: 2, top: 2 }];
  return () => vehicleNear(world, TAXI, () => 0, { ...at, yaw: Math.PI / 2 });
}

describe('StuckWatch leaves a normal case alone', () => {
  it('behind stopped traffic, forward and back', () => {
    expect(drive([{ pedal: 1, s: 10 }], behindOrAhead(0.3))).toEqual([]);
    expect(drive([{ pedal: 1, s: 5 }, { pedal: -1, s: 5 }], behindOrAhead(0.3))).toEqual([]);
  });

  it('in reverse with a vehicle behind', () => {
    expect(drive([{ pedal: -1, s: 10 }, { pedal: 1, s: 1 }], behindOrAhead(-0.3))).toEqual([]);
  });

  it('in a three-point turn that stops against each kerb', () => {
    const turn: Stretch[] = [{ pedal: 1, s: 1, speed: 3 }, { pedal: 1, s: 2 }, { pedal: -1, s: 1, speed: -3 }, { pedal: -1, s: 2 }, { pedal: 1, s: 2, speed: 3 }];
    expect(drive(turn)).toEqual([]);
  });

  it('in a tight three-point turn that gains little ground, only heading', () => {
    // 2 s for each leg: the car swings 20 degrees, then stands against the kerb
    const leg = (pedal: number): Stretch[] => [{ pedal, s: 1, turn: 20, speed: pedal * 0.4 }, { pedal, s: 1 }];
    expect(drive([...leg(1), ...leg(-1), ...leg(1), ...leg(-1)])).toEqual([]);
  });

  it('nose against a wall with the road behind free', () => {
    expect(drive([{ pedal: 1, s: 8 }, { pedal: 0, s: 2 }, { pedal: -1, s: 2, speed: -3 }])).toEqual([]);
  });

  it('when it is parked, or a pedal is only tapped', () => {
    expect(drive([{ pedal: 0, s: 10 }, { pedal: 1, s: 1 }, { pedal: 0, s: 1 }, { pedal: -1, s: 1 }, { pedal: 0, s: 1 }])).toEqual([]);
  });
});

describe('StuckWatch helps', () => {
  it('a wedged upright vehicle once forward and back have both failed', () => {
    const times = drive([{ pedal: 1, s: 1.6 }, { pedal: 0, s: 1 }, { pedal: -1, s: 1.6 }]);
    expect(times).toHaveLength(1);
    expect(times[0]).toBeCloseTo(4.1, 1);
  });

  it('a wedged vehicle that the pedals only rock by a few degrees', () => {
    expect(drive([{ pedal: 1, s: 1.6, turn: 4 }, { pedal: -1, s: 1.6, turn: -4 }])).toHaveLength(1);
  });

  it('a vehicle on its roof that spins', () => {
    expect(drive([{ pedal: 0, s: 2.5, upY: -1, turn: 20 }])[0]).toBeCloseTo(2, 1);
  });

  it('a vehicle on its nose, whose heading flips', () => {
    const watch = new StuckWatch(), times: number[] = [];
    for (let i = 1; i <= 150; i++) if (watch.step(1 / 60, at, i % 2 ? 0 : Math.PI, 0, 0, () => false)) times.push(i / 60);
    expect(times[0]).toBeCloseTo(2, 1);
  });

  it('an upright vehicle that swings 15 degrees with each pedal against a wall', () => {
    const pair: Stretch[] = [{ pedal: 1, s: 0.5, turn: 30 }, { pedal: 1, s: 1.1 }, { pedal: -1, s: 0.5, turn: -30 }, { pedal: -1, s: 1.1 }];
    expect(drive([...pair, ...pair]).length).toBeGreaterThan(0);
  });

  it('a vehicle on its side, with no pedal down', () => {
    expect(drive([{ pedal: 0, s: 2.5, upY: 0 }])[0]).toBeCloseTo(2, 1);
  });

  it('later each time when the help leaves it in the same place', () => {
    const times = drive([{ pedal: 0, s: 15, upY: 0 }]);
    expect(times.map((t) => Math.round(t))).toEqual([2, 6, 14]);
  });
});
