import { describe, expect, it } from 'vitest';
import { HeatBar, MOMO, momoPay } from './momo.ts';

describe('the heat bar', () => {
  it('drains from hot to cold in exactly six minutes of simulated time', () => {
    expect(MOMO.heatDrainS).toBe(360);
    const bar = new HeatBar();
    expect(bar.heat).toBe(1);
    for (let i = 0; i < 180 * 60; i++) bar.update(1 / 60);
    expect(bar.heat).toBeCloseTo(0.5, 6);
    expect(bar.secondsLeft).toBeCloseTo(180, 4);
    for (let i = 0; i < 180 * 60 - 1; i++) bar.update(1 / 60);
    expect(bar.heat).toBeGreaterThan(0);
    bar.update(1 / 60);
    expect(bar.heat).toBeCloseTo(0, 6);
    expect(bar.cold).toBe(true);
  });

  it('never goes below 0 or back up, and a tick of 0 s (a hidden tab) spends nothing', () => {
    const bar = new HeatBar();
    bar.update(100);
    const h = bar.heat;
    bar.update(0); bar.update(0);
    expect(bar.heat).toBe(h);
    bar.update(-5);
    expect(bar.heat).toBe(h);
    bar.update(1000);
    expect(bar.heat).toBe(0);
    bar.update(1);
    expect(bar.heat).toBe(0);
  });
});

describe('what a delivery pays', () => {
  it('tips in proportion to the heat left', () => {
    expect(momoPay(1)).toEqual({ fee: 120, tip: 100, total: 220 });
    expect(momoPay(0.5)).toEqual({ fee: 120, tip: 50, total: 170 });
    expect(momoPay(0.25)).toEqual({ fee: 120, tip: 25, total: 145 });
  });
  it('cuts the fee and gives no tip when the momo are cold', () => {
    expect(momoPay(0)).toEqual({ fee: 60, tip: 0, total: 60 });
  });
  it('clamps a heat outside 0..1', () => {
    expect(momoPay(7).tip).toBe(100);
    expect(momoPay(-1).tip).toBe(0);
  });
});
