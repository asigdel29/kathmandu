import { describe, expect, it } from 'vitest';
import { isBhupali } from './bhupali.ts';
import { BELL_MIN_GAP_S, BELL_RANGE_M, LifeTimer, WINGS_MIN_GAP_S, WINGS_RANGE_M, type LifeEvent } from './life.ts';

function run(seed: number, seconds: number, templeM: number | undefined, night = 0): { t: number; e: LifeEvent }[] {
  const timer = new LifeTimer(seed), out: { t: number; e: LifeEvent }[] = [];
  for (let t = 0; t < seconds; t += 1 / 30) for (const e of timer.tick(1 / 30, templeM, night)) out.push({ t, e });
  return out;
}

describe('LifeTimer', () => {
  it('rings a temple bell now and then near a temple: rare, never closer than 40 s, in the key', () => {
    const bells = run(1, 1800, 30).filter((x) => x.e.kind === 'bell');
    expect(bells.length).toBeGreaterThanOrEqual(8);
    expect(bells.length).toBeLessThanOrEqual(40); // under one every 45 s on average: rare
    for (let i = 1; i < bells.length; i++) expect(bells[i]!.t - bells[i - 1]!.t).toBeGreaterThanOrEqual(BELL_MIN_GAP_S - 0.1);
    for (const b of bells) if (b.e.kind === 'bell') { expect(isBhupali(b.e.midi)).toBe(true); expect(b.e.vel).toBeLessThan(0.12); }
  });
  it('is silent with no temple, and out of range', () => {
    expect(run(2, 1200, undefined)).toEqual([]);
    expect(run(2, 1200, BELL_RANGE_M + 5)).toEqual([]);
  });
  it('lets pigeons rise only beside a temple, by day, and not often', () => {
    expect(run(3, 1200, WINGS_RANGE_M + 10).filter((x) => x.e.kind === 'wings')).toEqual([]);
    expect(run(3, 1200, 10, 1).filter((x) => x.e.kind === 'wings')).toEqual([]);
    const flocks = run(3, 1800, 10).filter((x) => x.e.kind === 'wings');
    expect(flocks.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < flocks.length; i++) expect(flocks[i]!.t - flocks[i - 1]!.t).toBeGreaterThanOrEqual(WINGS_MIN_GAP_S - 0.1);
  });
  it('is quieter at night and with distance, and the same run gives the same bells', () => {
    const vel = (night: number, d: number) => { const b = run(5, 400, d, night).find((x) => x.e.kind === 'bell'); return b && b.e.kind === 'bell' ? b.e.vel : 0; };
    expect(vel(1, 20)).toBeLessThan(vel(0, 20));
    expect(vel(0, 60)).toBeLessThan(vel(0, 20));
    expect(run(9, 600, 25)).toEqual(run(9, 600, 25));
  });
  it('waits for the hero to arrive: a bell due while he is away sounds soon after he comes, not before', () => {
    const timer = new LifeTimer(11);
    for (let t = 0; t < 200; t += 0.5) expect(timer.tick(0.5, undefined, 0)).toEqual([]);
    let at = -1;
    for (let t = 0; t < 30 && at < 0; t += 0.5) if (timer.tick(0.5, 20, 0).some((e) => e.kind === 'bell')) at = t;
    expect(at).toBeGreaterThanOrEqual(0);
    expect(at).toBeLessThanOrEqual(10);
  });
});
