import { describe, expect, it } from 'vitest';
import { DUNGA_ROW, PEDAL_ROW, Rower, meanThrust, oarLift, oarSweep, strokeThrust, terminalSpeed } from './rowing.ts';

const run = (r: Rower, seconds: number, input: { row: boolean; back: boolean }, dt = 1 / 60) => {
  const speeds: number[] = [], phases: number[] = [];
  let dist = 0;
  for (let t = 0; t < seconds - 1e-9; t += dt) { dist += r.step(dt, input); speeds.push(r.speed); phases.push(r.phase); }
  return { dist, speeds, phases };
};

describe('stroke thrust', () => {
  it('pushes only in the drive, as one smooth pulse that peaks mid-drive', () => {
    const p = DUNGA_ROW;
    expect(strokeThrust(0, p)).toBeCloseTo(0, 9);
    expect(strokeThrust(p.drive / 2, p)).toBeCloseTo(p.thrust, 9);
    expect(strokeThrust(p.drive + 0.01, p)).toBe(0);
    expect(strokeThrust(0.9, p)).toBe(0);
    // the mean over a stroke matches the closed form
    let sum = 0; const n = 4000;
    for (let i = 0; i < n; i++) sum += strokeThrust(i / n, p) / n;
    expect(sum).toBeCloseTo(meanThrust(p), 3);
  });

  it('swings the blade from forward at the catch to aft at the finish, lifting it clear in the recovery', () => {
    const p = DUNGA_ROW;
    expect(oarSweep(0, p)).toBeCloseTo(0.6, 6);
    expect(oarSweep(p.drive, p)).toBeCloseTo(-0.6, 6);
    expect(oarSweep(0.999, p)).toBeCloseTo(0.6, 1);
    expect(oarLift(0.1, p)).toBe(0);
    expect(oarLift((1 + p.drive) / 2, p)).toBeGreaterThan(0.4);
    expect(oarSweep(0.7, PEDAL_ROW)).toBe(0);
  });
});

describe('the rowing surge integrator', () => {
  it('settles at the terminal speed the quadratic gives', () => {
    for (const p of [DUNGA_ROW, PEDAL_ROW]) {
      const r = new Rower(p);
      const { speeds } = run(r, 40, { row: true, back: false });
      const last = speeds.slice(-Math.round((3 * p.periodS) * 60));
      const mean = last.reduce((s, v) => s + v, 0) / last.length;
      expect(mean / terminalSpeed(p)).toBeGreaterThan(0.94);
      expect(mean / terminalSpeed(p)).toBeLessThan(1.06);
    }
  });

  it('surges: the boat speeds up through each drive and eases through each recovery', () => {
    const r = new Rower(DUNGA_ROW);
    run(r, 25, { row: true, back: false });
    // one full stroke from its catch
    const speeds: number[] = [], phases: number[] = [];
    while (r.phase > 0.02 || phases.length === 0) { r.step(1 / 120, { row: true, back: false }); if (r.phase < 0.02 && phases.length > 10) break; speeds.push(r.speed); phases.push(r.phase); if (phases.length > 400) break; }
    const at = (ph: number) => speeds[phases.findIndex((x) => x >= ph)]!;
    expect(at(DUNGA_ROW.drive)).toBeGreaterThan(at(0.05) + 0.1); // faster at the finish than at the catch
    expect(at(0.95)).toBeLessThan(at(DUNGA_ROW.drive) - 0.1); // eased off by the next catch
    const max = Math.max(...speeds), min = Math.min(...speeds);
    expect(max - min).toBeGreaterThan(0.25);
  });

  it('surges far less in a pedal boat, whose drive fills the whole turn', () => {
    const ripple = (p: typeof DUNGA_ROW) => { const r = new Rower(p); run(r, 30, { row: true, back: false }); const { speeds } = run(r, 2 * p.periodS, { row: true, back: false }); return Math.max(...speeds) - Math.min(...speeds); };
    expect(ripple(PEDAL_ROW)).toBeLessThan(ripple(DUNGA_ROW) * 0.6);
  });

  it('counts a stroke per period and signals each catch once', () => {
    const r = new Rower(DUNGA_ROW);
    let catches = 0;
    for (let i = 0; i < 60 * 19; i++) { r.step(1 / 60, { row: true, back: false }); if (r.caught) catches++; }
    expect(r.strokes).toBe(catches);
    expect(catches).toBeGreaterThanOrEqual(9);
    expect(catches).toBeLessThanOrEqual(11);
  });

  it('finishes the stroke in hand when the player lets go, then glides to a stop and never goes astern', () => {
    const r = new Rower(DUNGA_ROW);
    run(r, 12, { row: true, back: false });
    const { speeds, phases } = run(r, 20, { row: false, back: false });
    expect(phases[phases.length - 1]).toBe(0);
    expect(speeds[speeds.length - 1]!).toBeLessThan(0.08);
    for (const v of speeds) expect(v).toBeGreaterThanOrEqual(-1e-6);
    // gliding is a smooth decay: after the last push the speed only falls
    const tail = speeds.slice(Math.round(DUNGA_ROW.periodS * 60) + 5);
    for (let i = 1; i < tail.length; i++) expect(tail[i]!).toBeLessThanOrEqual(tail[i - 1]! + 1e-9);
  });

  it('backs water slowly astern and stops there', () => {
    const r = new Rower(DUNGA_ROW);
    run(r, 10, { row: false, back: true });
    expect(r.speed).toBeLessThan(-0.3);
    expect(r.speed).toBeGreaterThan(-DUNGA_ROW.maxAstern - 0.05);
    run(r, 10, { row: false, back: false });
    expect(Math.abs(r.speed)).toBeLessThan(0.05);
  });

  it('is deterministic and independent of the frame rate to within a hair', () => {
    const a = new Rower(DUNGA_ROW), b = new Rower(DUNGA_ROW);
    const da = run(a, 15, { row: true, back: false }, 1 / 60).dist;
    const db = run(b, 15, { row: true, back: false }, 1 / 30).dist;
    expect(Math.abs(da - db) / da).toBeLessThan(0.01);
    const c = new Rower(DUNGA_ROW);
    expect(run(c, 15, { row: true, back: false }, 1 / 60).dist).toBe(da);
  });

  it('covers the distance its speed integrates to', () => {
    const r = new Rower(PEDAL_ROW);
    const { dist, speeds } = run(r, 10, { row: true, back: false });
    const area = speeds.reduce((s, v) => s + v / 60, 0);
    expect(dist).toBeCloseTo(area, 1);
  });
});
