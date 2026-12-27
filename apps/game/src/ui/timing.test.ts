import { describe, expect, it } from 'vitest';
import { dampedDrag, flickDismiss, PausableTimer, Steady, TooltipTiming, VisibleClock } from './timing.ts';

describe('flick dismissal', () => {
  it('dismisses past the distance, or faster than 0.11 px/ms whatever the distance', () => {
    expect(flickDismiss(100, 1000)).toBe(true); // far enough
    expect(flickDismiss(-100, 1000)).toBe(true); // either way
    expect(flickDismiss(30, 400)).toBe(false); // 0.075 px/ms
    expect(flickDismiss(30, 200)).toBe(true); // 0.15 px/ms
    expect(flickDismiss(11, 100)).toBe(false); // exactly 0.11 is not above it
    expect(flickDismiss(11.1, 100)).toBe(true);
    expect(flickDismiss(5, 0)).toBe(false);
  });

  it('meets friction, not a wall, past the boundary', () => {
    expect(dampedDrag(-20)).toBe(-20);
    const a = dampedDrag(20), b = dampedDrag(120), c = dampedDrag(400);
    expect(a).toBeLessThan(20); expect(b).toBeGreaterThan(a); expect(c).toBeGreaterThan(b);
    expect(c - b).toBeLessThan(120 - 20 + 1e-9);
    expect(c).toBeLessThan(40);
  });
});

describe('timers on a hidden tab', () => {
  it('a paused timer spends nothing, and a hidden page gives the clock a zero delta', () => {
    let done = 0;
    const t = new PausableTimer(1000, () => { done++; });
    t.tick(400); t.pause(); t.tick(5000); t.tick(-3); t.resume(); t.tick(500);
    expect(done).toBe(0); expect(t.remainingMs).toBe(100);
    t.tick(200);
    expect(done).toBe(1);
    t.tick(1000); expect(done).toBe(1);

    let now = 0, hidden = false;
    const clock = new VisibleClock(() => now, () => hidden);
    now = 100; expect(clock.delta()).toBe(100);
    hidden = true; now = 60_000; expect(clock.delta()).toBe(0);
    hidden = false; now = 60_050; expect(clock.delta()).toBe(50);
  });
});

describe('tooltips', () => {
  it('delays the first, then opens the neighbours at once and without animation', () => {
    const tip = new TooltipTiming(500, 300);
    expect(tip.enter('walk', 0)).toEqual({ delayMs: 500, instant: false });
    tip.opened('walk');
    expect(tip.enter('drive', 600)).toEqual({ delayMs: 0, instant: true });
    tip.closed('walk', 700);
    expect(tip.enter('drive', 900)).toEqual({ delayMs: 0, instant: true });
    tip.opened('drive'); tip.closed('drive', 1000);
    expect(tip.enter('sail', 2000)).toEqual({ delayMs: 500, instant: false });
  });
});

describe('a sign that must not flicker', () => {
  it('comes after a wait that lasts and goes after a pause that lasts', () => {
    const s = new Steady(400, 500);
    expect(s.read(true, 0)).toBe(false);
    expect(s.read(true, 399)).toBe(false);
    expect(s.read(false, 400)).toBe(false); // over before it was due
    expect(s.read(true, 410)).toBe(false);
    expect(s.read(true, 810)).toBe(true);
    expect(s.read(false, 820)).toBe(true);
    expect(s.read(true, 1000)).toBe(true); // a gap of a moment
    expect(s.read(false, 1100)).toBe(true);
    expect(s.read(false, 1600)).toBe(false);
  });
});
