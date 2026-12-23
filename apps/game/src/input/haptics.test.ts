import { describe, expect, it, vi } from 'vitest';
import {
  CRASH_FULL_MS, CRASH_MIN_DROP_MS, DOOR_PULSE, LAND_FULL_MS, LAND_MIN_MS, SETTLE_READS, Haptics, HapticSense, PULSE_GAP_MS, PulsePlanner,
  REWARD_PULSE, crashPulse, landPulse, planPulse,
  type GamepadLike, type HapticEvent,
} from './haptics.ts';

describe('planPulse (event in, pulse out)', () => {
  it('gives enter and exit a short light tick', () => {
    expect(planPulse({ kind: 'door' })).toEqual(DOOR_PULSE);
    expect(DOOR_PULSE.durationMs).toBeLessThanOrEqual(40);
    expect(DOOR_PULSE.strong).toBe(0);
    expect(DOOR_PULSE.weak).toBeGreaterThan(0);
  });

  it('gives a fare paid or a delivery made its own pulse', () => {
    expect(planPulse({ kind: 'reward' })).toEqual(REWARD_PULSE);
    expect(REWARD_PULSE.durationMs).toBeGreaterThan(DOOR_PULSE.durationMs);
  });

  it('makes a crash stronger and longer with the impact, held to full strength', () => {
    const soft = planPulse({ kind: 'crash', impact: 4 });
    const hard = planPulse({ kind: 'crash', impact: 12 });
    const wall = planPulse({ kind: 'crash', impact: 40 });
    expect(soft).toEqual(crashPulse(4));
    expect(hard.strong).toBeGreaterThan(soft.strong);
    expect(hard.durationMs).toBeGreaterThan(soft.durationMs);
    expect(wall.strong).toBe(1);
    expect(wall.weak).toBeLessThanOrEqual(1);
    expect(wall.durationMs).toBeLessThanOrEqual(200);
    expect(planPulse({ kind: 'crash', impact: 0 }).strong).toBeGreaterThan(0); // a crash is always felt
  });
});

describe('PulsePlanner (the rate limit)', () => {
  it('gives one pulse for two events within 80 ms', () => {
    const p = new PulsePlanner();
    expect(p.plan({ kind: 'door' }, 1000)).toEqual(DOOR_PULSE);
    expect(p.plan({ kind: 'crash', impact: 10 }, 1000 + PULSE_GAP_MS - 1)).toBeUndefined();
  });

  it('gives the next pulse once 80 ms have passed since the last pulse', () => {
    const p = new PulsePlanner();
    p.plan({ kind: 'door' }, 1000);
    expect(p.plan({ kind: 'door' }, 1050)).toBeUndefined();
    // the dropped event does not move the window: 80 ms after the pulse, not after the dropped event
    expect(p.plan({ kind: 'reward' }, 1000 + PULSE_GAP_MS)).toEqual(REWARD_PULSE);
  });
});

describe('HapticSense (the game state to events)', () => {
  const at = (mode: string, extra: { speed?: number; ride?: unknown; paid?: number } = {}) => ({ mode, ...extra });

  it('says nothing on the first reading', () => {
    expect(new HapticSense().read(at('drive', { speed: 10, ride: 1 }), 1 / 60)).toEqual([]);
  });

  it('says nothing while the game starts: a start in a vehicle is no door', () => {
    const s = new HapticSense(SETTLE_READS);
    s.read(at('walk'), 1 / 60);
    expect(s.read(at('drive', { speed: 0, ride: 1 }), 1 / 60)).toEqual([]);
    for (let i = 2; i < SETTLE_READS; i++) s.read(at('drive', { speed: 0, ride: 1 }), 1 / 60);
    expect(s.read(at('walk'), 1 / 60)).toEqual([{ kind: 'door' }]);
  });

  it('ticks once when the player gets into a ride and once when they get out', () => {
    const s = new HapticSense();
    s.read(at('walk'), 1 / 60);
    expect(s.read(at('drive', { speed: 0, ride: 1 }), 1 / 60)).toEqual([{ kind: 'door' }]);
    expect(s.read(at('drive', { speed: 0, ride: 1 }), 1 / 60)).toEqual([]);
    expect(s.read(at('walk'), 1 / 60)).toEqual([{ kind: 'door' }]);
    expect(s.read(at('sail'), 1 / 60)).toEqual([{ kind: 'door' }]);
    expect(s.read(at('explore'), 1 / 60)).toEqual([{ kind: 'door' }]);
    expect(s.read(at('walk'), 1 / 60)).toEqual([]); // the map camera to the street is not a door
  });

  it('feels a crash: a sudden loss of speed, with the impact in m/s', () => {
    const s = new HapticSense();
    s.read(at('drive', { speed: 14, ride: 1 }), 1 / 60);
    const out = s.read(at('drive', { speed: 2, ride: 1 }), 1 / 60);
    expect(out).toHaveLength(1);
    expect(out[0]!.kind).toBe('crash');
    expect((out[0] as Extract<HapticEvent, { kind: 'crash' }>).impact).toBeCloseTo(12);
  });

  it('feels a bounce off a wall (the speed changes sign) as a crash', () => {
    const s = new HapticSense();
    s.read(at('drive', { speed: 10, ride: 1 }), 1 / 60);
    const out = s.read(at('drive', { speed: -2, ride: 1 }), 1 / 60);
    expect(out.map((e) => e.kind)).toEqual(['crash']);
  });

  it('does not feel braking, even over a long frame', () => {
    const s = new HapticSense();
    let v = 20;
    s.read(at('drive', { speed: v, ride: 1 }), 1 / 60);
    // 9 m/s2, harder than the vehicles brake
    for (let i = 0; i < 60 && v > 0; i++) { v = Math.max(0, v - 9 / 60); expect(s.read(at('drive', { speed: v, ride: 1 }), 1 / 60)).toEqual([]); }
    s.read(at('drive', { speed: 20, ride: 1 }), 1 / 60);
    expect(s.read(at('drive', { speed: 20 - CRASH_MIN_DROP_MS + 0.5, ride: 1 }), 0.25)).toEqual([]); // a stalled frame of braking
  });

  it('does not feel a change of vehicle or a new start as a crash', () => {
    const s = new HapticSense();
    s.read(at('drive', { speed: 15, ride: 1 }), 1 / 60);
    expect(s.read(at('drive', { speed: 0, ride: 2 }), 1 / 60)).toEqual([]);
    s.read(at('walk'), 1 / 60);
    expect(s.read(at('drive', { speed: 15, ride: 3 }), 1 / 60)).toEqual([{ kind: 'door' }]);
    expect(s.read(at('drive', { speed: 15, ride: 3 }), 1 / 60)).toEqual([]);
  });

  it('feels one crash for one impact, not each frame of the bounce after it', () => {
    const s = new HapticSense();
    const seq = [14, 3, 5, 0.5, 4, 0];
    const crashes = seq.flatMap((v) => s.read(at('drive', { speed: v, ride: 1 }), 1 / 60)).filter((e) => e.kind === 'crash');
    expect(crashes).toHaveLength(1);
  });

  it('pulses when a fare is paid or a delivery made, not when the count resets', () => {
    const s = new HapticSense();
    s.read(at('drive', { speed: 5, ride: 1, paid: 0 }), 1 / 60);
    expect(s.read(at('drive', { speed: 5, ride: 1, paid: 1 }), 1 / 60)).toEqual([{ kind: 'reward' }]);
    expect(s.read(at('drive', { speed: 5, ride: 1, paid: 1 }), 1 / 60)).toEqual([]);
    expect(s.read(at('drive', { speed: 5, ride: 1, paid: 0 }), 1 / 60)).toEqual([]);
  });
});

describe('landings (a vertical impact)', () => {
  const G = 9.81, DT = 1 / 60;
  type M = { mode: string; speed?: number; ride?: unknown; vy?: number };
  /**
   * Free fall from rest until the body moves down at `v` m/s, then `after` (the vertical speeds of the frames of the contact,
   * with the forward speeds `speeds` in them, if given), then a stand.
   */
  function drop(s: HapticSense, base: Omit<M, 'vy'>, v: number, after: number[], speeds?: number[]): HapticEvent[] {
    const out: HapticEvent[] = [];
    for (let vy = 0; vy > -v; vy -= G * DT) out.push(...s.read({ ...base, vy: Math.max(vy, -v) }, DT));
    out.push(...s.read({ ...base, vy: -v }, DT));
    after.forEach((vy, i) => out.push(...s.read({ ...base, vy, ...(speeds ? { speed: speeds[i] } : {}) }, DT)));
    for (let i = 0; i < 40; i++) out.push(...s.read({ ...base, vy: 0, ...(speeds ? { speed: speeds.at(-1) } : {}) }, DT)); // standing
    return out;
  }
  const lands = (out: HapticEvent[]) => out.filter((e) => e.kind === 'land') as Extract<HapticEvent, { kind: 'land' }>[];
  const walk = { mode: 'walk' };
  const car = { mode: 'drive', speed: 0, ride: 1 };

  it('feels the walker come down from a drop, with the speed just before the ground', () => {
    const got = lands(drop(new HapticSense(), walk, 7, [-0.5]));
    expect(got).toHaveLength(1);
    expect(got[0]!.impact).toBeCloseTo(7, 1);
  });

  it('feels a vehicle come down on its springs once, not each frame of the bounce', () => {
    // the springs take the fall over a few frames and the body bounces up and down again
    const got = lands(drop(new HapticSense(), car, 8, [-7.2, -5, -2.5, -0.5, 1, 1.5, 0.5, -0.8, -1.2, -0.4, 0.2]));
    expect(got).toHaveLength(1);
    expect(got[0]!.impact).toBeCloseTo(8, 1);
  });

  it('does not feel a kerb or a small step down', () => {
    expect(lands(drop(new HapticSense(), walk, LAND_MIN_MS - 0.5, [-0.5]))).toEqual([]);
    expect(lands(drop(new HapticSense(), car, 2, [-1, 0]))).toEqual([]);
  });

  it('does not feel the end of a downhill run (the speed down eases off slowly)', () => {
    const s = new HapticSense();
    const out: HapticEvent[] = [];
    for (let i = 0; i < 30; i++) out.push(...s.read({ ...car, speed: 15, vy: -5 }, DT));
    for (let vy = -5; vy < 0; vy += 0.15) out.push(...s.read({ ...car, speed: 15, vy }, DT)); // 9 m/s2 up: the road levels out
    expect(lands(out)).toEqual([]);
  });

  it('scales the pulse with the impact: stronger and longer from higher up, held to full strength', () => {
    const soft = landPulse(LAND_MIN_MS), hard = landPulse(LAND_FULL_MS - 1), top = landPulse(LAND_FULL_MS * 3);
    expect(planPulse({ kind: 'land', impact: 6 })).toEqual(landPulse(6));
    expect(soft.strong).toBeGreaterThan(0); // every landing that counts is felt
    expect(hard.strong).toBeGreaterThan(soft.strong);
    expect(hard.durationMs).toBeGreaterThan(soft.durationMs);
    expect(top.strong).toBe(1);
    expect(top.weak).toBeLessThanOrEqual(1);
    expect(top.durationMs).toBeLessThanOrEqual(crashPulse(CRASH_FULL_MS).durationMs);
  });

  it('plays only the crash for a landing that is also a crash (same frame)', () => {
    const out = drop(new HapticSense(), { mode: 'drive', speed: 12, ride: 1 }, 8, [-0.5, 0], [1, 1]);
    expect(out.map((e) => e.kind)).toEqual(['crash']);
  });

  it('plays only the crash when the crash comes a frame after the landing', () => {
    const out = drop(new HapticSense(), { mode: 'drive', speed: 12, ride: 1 }, 8, [-0.5, 0, 0], [12, 1, 1]);
    expect(out.map((e) => e.kind)).toEqual(['crash']);
  });

  it('plays only the crash when the landing comes just after it', () => {
    const s = new HapticSense();
    const out: HapticEvent[] = [];
    for (let i = 0; i < 5; i++) out.push(...s.read({ ...car, speed: 14, vy: -6 }, DT));
    out.push(...s.read({ ...car, speed: 1, vy: -6 }, DT)); // the wall
    out.push(...s.read({ ...car, speed: 1, vy: -0.5 }, DT), ...s.read({ ...car, speed: 1, vy: 0 }, DT)); // and the ground
    expect(out.map((e) => e.kind)).toEqual(['crash']);
  });

  it('does not feel a landing across a door, a new vehicle or the map camera', () => {
    const s = new HapticSense();
    for (let i = 0; i < 20; i++) s.read({ ...car, vy: -8 }, DT);
    expect(s.read({ mode: 'walk', vy: -0.5 }, DT)).toEqual([{ kind: 'door' }]);
    expect(s.read({ mode: 'walk', vy: -0.5 }, DT)).toEqual([]);
    for (let i = 0; i < 20; i++) s.read({ ...car, ride: 2, vy: -8 }, DT);
    expect(lands([...s.read({ ...car, ride: 3, vy: 0 }, DT), ...s.read({ ...car, ride: 3, vy: 0 }, DT)])).toEqual([]);
    for (let i = 0; i < 20; i++) s.read({ mode: 'walk', vy: -8 }, DT);
    expect(lands([...s.read({ mode: 'explore', vy: 0 }, DT), ...s.read({ mode: 'walk', vy: 0 }, DT), ...s.read({ mode: 'walk', vy: 0 }, DT)])).toEqual([]);
  });

  it('says nothing for a landing while the game starts', () => {
    const s = new HapticSense(SETTLE_READS);
    for (let i = 0; i < SETTLE_READS - 2; i++) s.read({ mode: 'walk', vy: -8 }, DT);
    const out = [s.read({ mode: 'walk', vy: -0.5 }, DT), s.read({ mode: 'walk', vy: -0.5 }, DT), s.read({ mode: 'walk', vy: -0.5 }, DT)].flat();
    expect(out).toEqual([]);
  });

  it('goes through the same channels: the rate limit, and nothing with reduced motion', () => {
    const p = new PulsePlanner();
    expect(p.plan({ kind: 'door' }, 1000)).toEqual(DOOR_PULSE);
    expect(p.plan({ kind: 'land', impact: 8 }, 1000 + PULSE_GAP_MS - 1)).toBeUndefined();
    const { pad, calls } = stubPad();
    const off = new Haptics({ pad: () => pad, nav: {}, phone: () => false, off: () => true });
    expect(off.fire({ kind: 'land', impact: 8 }, 0)).toBe(false);
    expect(calls).toEqual([]);
    const on = new Haptics({ pad: () => pad, nav: {}, phone: () => false, off: () => false });
    expect(on.fire({ kind: 'land', impact: 8 }, 0)).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]![1]).toMatchObject({ duration: landPulse(8).durationMs, strongMagnitude: landPulse(8).strong });
  });
});

/** A pad whose actuator records its calls. */
function stubPad(): { pad: GamepadLike; calls: unknown[][] } {
  const calls: unknown[][] = [];
  return { calls, pad: { vibrationActuator: { playEffect: (...a: unknown[]) => { calls.push(a); return Promise.resolve('complete'); } } } };
}

describe('Haptics (the devices)', () => {
  it('plays a dual rumble on a pad with an actuator', () => {
    const { pad, calls } = stubPad();
    const h = new Haptics({ pad: () => pad, nav: {}, phone: () => false, off: () => false });
    expect(h.fire({ kind: 'crash', impact: 30 }, 0)).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]![0]).toBe('dual-rumble');
    expect(calls[0]![1]).toMatchObject({ duration: crashPulse(30).durationMs, strongMagnitude: 1, startDelay: 0 });
  });

  it('vibrates a phone with no pad', () => {
    const vibrate = vi.fn(() => true);
    const h = new Haptics({ pad: () => undefined, nav: { vibrate }, phone: () => true, off: () => false });
    h.fire({ kind: 'door' }, 0);
    expect(vibrate).toHaveBeenCalledWith(DOOR_PULSE.durationMs);
  });

  it('does not vibrate a desktop with no pad', () => {
    const vibrate = vi.fn(() => true);
    new Haptics({ pad: () => undefined, nav: { vibrate }, phone: () => false, off: () => false }).fire({ kind: 'door' }, 0);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('throws nothing in a browser without vibrate and without an actuator', () => {
    const h = new Haptics({ pad: () => ({}), nav: {}, phone: () => true, off: () => false });
    expect(() => h.fire({ kind: 'crash', impact: 10 }, 0)).not.toThrow();
    const bare = new Haptics({ pad: () => ({ vibrationActuator: null }), nav: {}, phone: () => true, off: () => false });
    expect(() => bare.fire({ kind: 'reward' }, 200)).not.toThrow();
  });

  it('throws nothing when the device refuses', async () => {
    const pad: GamepadLike = { vibrationActuator: { playEffect: () => Promise.reject(new Error('NotSupportedError')) } };
    const throws: GamepadLike = { vibrationActuator: { playEffect: () => { throw new Error('busy'); } } };
    expect(() => new Haptics({ pad: () => pad, nav: {}, phone: () => false, off: () => false }).fire({ kind: 'door' }, 0)).not.toThrow();
    expect(() => new Haptics({ pad: () => throws, nav: { vibrate: () => { throw new Error('no'); } }, phone: () => true, off: () => false }).fire({ kind: 'door' }, 0)).not.toThrow();
    await new Promise((r) => setTimeout(r, 0)); // the rejected promise is caught: no unhandled rejection fails the run
  });

  it('sends nothing with reduced motion or the switch off', () => {
    const { pad, calls } = stubPad();
    const vibrate = vi.fn(() => true);
    let off = true;
    const h = new Haptics({ pad: () => pad, nav: { vibrate }, phone: () => true, off: () => off });
    expect(h.fire({ kind: 'crash', impact: 20 }, 0)).toBe(false);
    expect(calls).toHaveLength(0);
    expect(vibrate).not.toHaveBeenCalled();
    off = false;
    expect(h.fire({ kind: 'crash', impact: 20 }, 10)).toBe(true); // the dropped pulse does not count for the rate limit
    expect(calls).toHaveLength(1);
  });

  it('holds to the rate limit across devices', () => {
    const { pad, calls } = stubPad();
    const h = new Haptics({ pad: () => pad, nav: {}, phone: () => false, off: () => false });
    h.fire({ kind: 'door' }, 0);
    h.fire({ kind: 'crash', impact: 10 }, 40);
    expect(calls).toHaveLength(1);
  });
});
