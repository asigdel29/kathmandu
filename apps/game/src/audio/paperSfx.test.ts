import { describe, expect, it } from 'vitest';
import { flapParams, synthFlap, synthStep, SURFACES } from '../paper/lib/paper-sound.js';
import { mulberry32 } from './bhupali.ts';
import { ActionSounds, type ActionSound, FLAP_GAP_S, FlapPlanner, KNOCK_LEVEL, knockLevel, synthKnock, FootfallTracker, footSurface, panFor, rumbleCutoff, rumbleLevel, rumbleSource, synthWings, type Gesture, type SpokenFlap } from './paperSfx.ts';

const gesture = (over: Partial<Gesture> = {}): Gesture => ({ size: 0.4, up: true, pan: 0, distance: 10, key: 'tile', seed: 1, ...over });

/** Fraction of a signal's energy below `hz` (radix-2 FFT of the first 2^k samples, zero padded). */
function energyBelow(buf: Float32Array, sr: number, hz: number): number {
  let n = 1; while (n < buf.length) n <<= 1;
  const re = new Float64Array(n), im = new Float64Array(n);
  re.set(buf);
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = i + k + len / 2;
        const xr = re[b]! * cr - im[b]! * ci, xi = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - xr; im[b] = im[a]! - xi; re[a] = re[a]! + xr; im[a] = im[a]! + xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  let low = 0, all = 0;
  for (let k = 1; k < n / 2; k++) { const e = re[k]! ** 2 + im[k]! ** 2; all += e; if ((k * sr) / n < hz) low += e; }
  return low / all;
}

describe('FlapPlanner: one flap per gesture, never closer than the floor', () => {
  it('keeps every flap at least 0.5 s (in fact FLAP_GAP_S) after the one before, over a busy ten minutes', () => {
    const spoken: SpokenFlap[] = [];
    const planner = new FlapPlanner((f) => spoken.push(f));
    const r = mulberry32(7);
    for (let step = 0; step < 36000; step++) {
      const t = step / 60;
      // a burst of tiles rising now and then, folds behind, a lone hinge: several gestures in one step, many steps
      const n = r() < 0.08 ? 1 + Math.floor(r() * 6) : 0;
      for (let k = 0; k < n; k++) planner.add(gesture({ key: `tile-${Math.floor(r() * 40)}`, up: r() < 0.7, size: r(), distance: r() * 120, seed: Math.floor(r() * 1e6), pan: r() * 2 - 1 }));
      planner.flush(t);
    }
    expect(spoken.length).toBeGreaterThan(100);
    expect(FLAP_GAP_S).toBeGreaterThanOrEqual(0.5);
    for (let i = 1; i < spoken.length; i++) expect(spoken[i]!.t - spoken[i - 1]!.t).toBeGreaterThanOrEqual(0.5);
    const gaps = spoken.slice(1).map((f, i) => f.t - spoken[i]!.t);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(FLAP_GAP_S - 1e-9);
  });

  it('lets only the first of a gesture speak: the many fold events of one tile are one flap', () => {
    const spoken: SpokenFlap[] = [];
    const planner = new FlapPlanner((f) => spoken.push(f));
    for (let s = 0; s < 9; s++) { planner.add(gesture({ key: 'tile-a' })); planner.flush(s * 0.05); }
    expect(spoken).toHaveLength(1);
    // the same tile folding is another gesture; after the window it may speak again
    planner.add(gesture({ key: 'tile-a', up: false })); planner.flush(1.5);
    expect(spoken).toHaveLength(2);
  });

  it('picks the nearest and largest gesture of a step, and a refused one does not use up its key', () => {
    const spoken: SpokenFlap[] = [];
    const planner = new FlapPlanner((f) => spoken.push(f), 60);
    planner.add(gesture({ key: 'far', distance: 90, size: 1 }));
    planner.add(gesture({ key: 'near', distance: 8, size: 0.3 }));
    planner.flush(1);
    expect(spoken.map((f) => f.key)).toEqual(['near']);
    // inside the gap: refused (silent), but its key is still free once the gap has passed
    planner.add(gesture({ key: 'far', distance: 20, size: 1 })); planner.flush(1.2);
    expect(spoken).toHaveLength(1);
    planner.add(gesture({ key: 'far', distance: 20, size: 1 })); planner.flush(1.7);
    expect(spoken.map((f) => f.key)).toEqual(['near', 'far']);
  });

  it('keeps nothing that is too far away to hear, and forgets everything on reset', () => {
    const spoken: SpokenFlap[] = [];
    const planner = new FlapPlanner((f) => spoken.push(f), 60);
    planner.add(gesture({ distance: 60 * 2.5 })); planner.flush(1);
    expect(spoken).toHaveLength(0);
    planner.add(gesture({ key: 'x' })); planner.flush(2);
    planner.reset();
    planner.add(gesture({ key: 'x' })); planner.flush(0.1); // a restarted clock may speak at once
    expect(spoken).toHaveLength(2);
  });
});

describe('warmth of the paper sounds', () => {
  const mean = (f: (seed: number) => number, n = 16) => { let s = 0; for (let seed = 1; seed <= n; seed++) s += f(seed); return s / n; };
  it('a flap keeps at least 80 % of its energy under 1.5 kHz at every size, rising and closing (mean of 16 cards)', () => {
    for (const size of [0.1, 0.3, 0.6, 1]) for (const up of [true, false]) {
      const m = mean((seed) => {
        const P = flapParams({ size, up, seed });
        return energyBelow(synthFlap({ size, up, pitch: P.pitch, dur: P.dur, seed: P.synthSeed }), 48000, 1500);
      });
      expect(m, `size ${size} up ${up}`).toBeGreaterThanOrEqual(0.8);
    }
  });
  it('footsteps and the pigeons are warm too', () => {
    for (const surface of ['page', 'brick']) {
      expect(mean((seed) => energyBelow(synthStep({ surface, foot: seed & 1, seed }).buf, 48000, 1500)), surface).toBeGreaterThanOrEqual(0.8);
    }
    expect(mean((seed) => energyBelow(synthWings({ seed }).buf, 48000, 1500)), 'wings').toBeGreaterThanOrEqual(0.8);
  });
  it('wings are deterministic, start without a click and are a flurry rather than a hiss', () => {
    const a = synthWings({ seed: 5 }), b = synthWings({ seed: 5 });
    expect(Array.from(a.buf)).toEqual(Array.from(b.buf));
    expect(Math.abs(a.buf[0]!)).toBeLessThan(0.02);
    expect(Math.abs(a.buf[a.buf.length - 1]!)).toBeLessThan(0.001);
    const peak = a.buf.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(peak).toBeGreaterThan(0.8);
    expect(peak).toBeLessThanOrEqual(1.3); // the kit's finish allows up to 1.25 (loudness-aware normalisation)
    let s2 = 0, s4 = 0; for (const v of a.buf) { s2 += v * v; s4 += v ** 4; }
    expect((s4 / a.buf.length) / (s2 / a.buf.length) ** 2).toBeGreaterThan(8); // impulsive, not enveloped noise
    expect(a.level).toBeLessThan(0.1); // well under a flap's 0.13 x the kit's gain
  });
  it('the page and the brick core sound a little apart, both dull', () => {
    expect(SURFACES.page!.lpHz).toBeLessThanOrEqual(2100);
    expect(SURFACES.brick!.lpHz).toBeLessThanOrEqual(2100);
    expect(SURFACES.brick!.lpHz).toBeGreaterThan(SURFACES.page!.lpHz);
    expect(SURFACES.brick!.knock).toBeGreaterThan(SURFACES.page!.knock);
    const p = synthStep({ surface: 'page', foot: 0, seed: 3 }).buf, b = synthStep({ surface: 'brick', foot: 0, seed: 3 }).buf;
    expect(Array.from(p)).not.toEqual(Array.from(b));
  });
});

describe('footfalls and surfaces', () => {
  it('reports one footfall per half turn of the gait phase, alternating feet, none while standing', () => {
    const t = new FootfallTracker();
    expect(t.update(0.1, true)).toEqual([]);
    expect(t.update(Math.PI + 0.1, true)).toEqual([1]);
    expect(t.update(Math.PI + 0.5, true)).toEqual([]);
    expect(t.update(2 * Math.PI + 0.1, true)).toEqual([0]);
    expect(t.update(5 * Math.PI, false)).toEqual([]); // not walking: nothing, and no burst when he starts again
    expect(t.update(5 * Math.PI + 0.1, true)).toEqual([]);
    expect(t.update(6 * Math.PI + 0.1, true)).toEqual([0]);
    expect(t.update(40 * Math.PI, true).length).toBeLessThanOrEqual(2);
    t.reset();
    expect(t.update(100, true)).toEqual([]);
  });
  it('is the brick core in a *-core zone and on built ground, the page elsewhere', () => {
    expect(footSurface('old-core', false)).toBe('brick');
    expect(footSurface('patan-core', false)).toBe('brick');
    expect(footSurface('suburb', true)).toBe('brick');
    expect(footSurface('suburb', false)).toBe('page');
    expect(footSurface('hills', false)).toBe('page');
    expect(footSurface(undefined, false)).toBe('page');
  });
});

describe('rumble under driving', () => {
  it('is silent at rest, grows with speed and stays within 0..1', () => {
    expect(rumbleLevel(0)).toBe(0);
    expect(rumbleLevel(0.3)).toBe(0);
    expect(rumbleLevel(Number.NaN)).toBe(0);
    let prev = 0;
    for (let s = 0; s <= 40; s += 0.25) { const l = rumbleLevel(s); expect(l).toBeGreaterThanOrEqual(prev); expect(l).toBeLessThanOrEqual(1); prev = l; }
    expect(rumbleLevel(2)).toBeGreaterThan(0);
    expect(rumbleLevel(20)).toBeGreaterThan(rumbleLevel(5) * 1.5);
    expect(rumbleLevel(-12)).toBe(rumbleLevel(12));
  });
  it('stays a low rumble: its corner never passes 500 Hz, and its source loops without a click', () => {
    for (const s of [0, 5, 25, 90]) expect(rumbleCutoff(s)).toBeLessThanOrEqual(500);
    const loop = rumbleSource(48000, 2);
    expect(loop.length).toBe(96000);
    expect(Math.abs(loop[0]! - loop[loop.length - 1]!)).toBeLessThan(0.5);
  });
});

describe('panFor', () => {
  it('puts a source on the side it is on, centres one ahead, and softens a near one', () => {
    // looking along +z: right is -x
    expect(panFor(0, 0, 0, 0, 30)).toBeCloseTo(0, 5);
    expect(panFor(0, 0, 0, -30, 0)).toBeGreaterThan(0.9);
    expect(panFor(0, 0, 0, 30, 0)).toBeLessThan(-0.9);
    // looking along +x: right is +z
    expect(panFor(0, 0, Math.PI / 2, 0, 30)).toBeGreaterThan(0.9);
    expect(Math.abs(panFor(0, 0, 0, -2, 0))).toBeLessThan(0.3);
    expect(panFor(5, 5, 1, 5, 5)).toBe(0);
  });
});
describe('ActionSounds: enter, exit and a crash through the flap planner', () => {
  const run = (script: [number, (a: ActionSounds) => void][], until = 3) => {
    const heard: ActionSound[] = [];
    const a = new ActionSounds((s) => heard.push(s));
    let i = 0;
    for (let step = 0; step <= until * 60; step++) {
      const t = step / 60;
      while (i < script.length && script[i]![0] <= t + 1e-9) script[i++]![1](a);
      a.flush(t);
    }
    return heard;
  };
  it('enter asks for one sound, and exit asks for one sound', () => {
    expect(run([[0.5, (a) => a.door('enter')]]).map((s) => s.kind)).toEqual(['enter']);
    expect(run([[0.5, (a) => a.door('exit')]]).map((s) => s.kind)).toEqual(['exit']);
    expect(run([[0.5, (a) => a.door('enter')], [2, (a) => a.door('exit')]]).map((s) => s.kind)).toEqual(['enter', 'exit']);
  });
  it('a second press within 0.6 s asks for none', () => {
    expect(run([[0.5, (a) => a.door('enter')], [0.9, (a) => a.door('exit')]]).map((s) => s.kind)).toEqual(['enter']);
    expect(run([[0.5, (a) => a.door('exit')], [1.05, (a) => a.door('enter')]]).map((s) => s.kind)).toEqual(['exit']);
  });
  it('a crash asks for one knock with its strength, and bumps that follow it do not stack', () => {
    const heard = run([[1, (a) => a.impact(0.8)], [1.2, (a) => a.impact(0.3)], [1.4, (a) => a.impact(0.5)]]);
    expect(heard).toHaveLength(1);
    expect(heard[0]).toMatchObject({ kind: 'impact', strength: 0.8 });
    expect(heard[0]!.t).toBeCloseTo(1, 5);
  });
  it('of a crash and a door in the same step, the crash speaks', () => {
    const heard = run([[1, (a) => { a.door('exit'); a.impact(0.6); }]]);
    expect(heard.map((s) => s.kind)).toEqual(['impact']);
  });
  it('forgets the window on reset', () => {
    const heard: ActionSound[] = [];
    const a = new ActionSounds((s) => heard.push(s));
    a.door('enter'); a.flush(1);
    a.reset();
    a.door('exit'); a.flush(0.1);
    expect(heard.map((s) => s.kind)).toEqual(['enter', 'exit']);
  });
});

describe('the card knock', () => {
  it('is louder for a harder hit, and quiet for a door', () => {
    expect(knockLevel(0)).toBeGreaterThan(0);
    let last = 0;
    for (let s = 0; s <= 1.0001; s += 0.1) { expect(knockLevel(s)).toBeGreaterThan(last); last = knockLevel(s); }
    expect(knockLevel(1)).toBeCloseTo(KNOCK_LEVEL, 6);
    // a flap is 0.13: a full crash is louder than a flap, a door's knock (0.2) is softer
    expect(knockLevel(1)).toBeGreaterThan(0.13);
    expect(knockLevel(0.2)).toBeLessThan(0.13);
  });
  it('is paper: short, dull (>= 80 % of its energy under 1.5 kHz) and the same for the same seed', () => {
    const sr = 48000;
    const a = synthKnock({ strength: 0.7, seed: 5, sr }), b = synthKnock({ strength: 0.7, seed: 5, sr }), c = synthKnock({ strength: 0.7, seed: 6, sr });
    expect(a.buf.length / sr).toBeLessThan(0.3);
    expect(Array.from(a.buf)).toEqual(Array.from(b.buf));
    expect(Array.from(a.buf)).not.toEqual(Array.from(c.buf));
    expect(energyBelow(a.buf, sr, 1500)).toBeGreaterThanOrEqual(0.8);
    expect(a.level).toBeCloseTo(knockLevel(0.7), 6);
    let peak = 0; for (const x of a.buf) peak = Math.max(peak, Math.abs(x));
    expect(peak).toBeGreaterThan(0.5);
    expect(peak).toBeLessThanOrEqual(1.3);
  });
  it('a harder hit rings lower and longer', () => {
    const soft = synthKnock({ strength: 0.1, seed: 3 }), hard = synthKnock({ strength: 1, seed: 3 });
    expect(hard.buf.length).toBeGreaterThan(soft.buf.length);
  });
});
