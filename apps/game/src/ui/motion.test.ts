import { describe, expect, it } from 'vitest';
import { applyMotionVars, dampedDrag, DURATION_MS, EASE_OUT, flickDismiss, PausableTimer, slowmoFromSearch, TooltipTiming, VisibleClock } from './motion.ts';

describe('the contract numbers', () => {
  it('keeps every duration inside its band, and the rise under 600 ms', () => {
    expect(DURATION_MS.press).toBeGreaterThanOrEqual(100); expect(DURATION_MS.press).toBeLessThanOrEqual(160);
    expect(DURATION_MS.tooltip).toBeGreaterThanOrEqual(125); expect(DURATION_MS.tooltip).toBeLessThanOrEqual(200);
    expect(DURATION_MS.picker).toBeGreaterThanOrEqual(150); expect(DURATION_MS.picker).toBeLessThanOrEqual(250);
    expect(DURATION_MS.card).toBeGreaterThanOrEqual(200); expect(DURATION_MS.card).toBeLessThanOrEqual(300);
    expect(DURATION_MS.toast).toBeLessThanOrEqual(300);
    expect(DURATION_MS.rise).toBeLessThanOrEqual(600);
    expect(EASE_OUT).toBe('cubic-bezier(0.23, 1, 0.32, 1)');
  });

  it('puts the curves and the slow-motion factor on the root', () => {
    const props = new Map<string, string>();
    applyMotionVars({ style: { setProperty: (k: string, v: string) => props.set(k, v) } } as unknown as HTMLElement, 5);
    expect(props.get('--slowmo')).toBe('5');
    expect(props.get('--ease-out')).toBe(EASE_OUT);
    expect(props.get('--dur-picker')).toBe('calc(200ms * var(--slowmo))');
  });

  it('reads ?slowmo= as 1 to 10 and ignores anything else', () => {
    expect(slowmoFromSearch('?slowmo=5')).toBe(5);
    expect(slowmoFromSearch('?slowmo=50')).toBe(10);
    for (const s of ['', '?slowmo=0.2', '?slowmo=abc', '?slowmo=-3']) expect(slowmoFromSearch(s)).toBe(1);
  });
});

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
    expect(c - b).toBeLessThan(120 - 20 + 1e-9); // the same pull moves it less and less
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
    expect(tip.enter('drive', 900)).toEqual({ delayMs: 0, instant: true }); // within the grace period
    tip.opened('drive'); tip.closed('drive', 1000);
    expect(tip.enter('sail', 2000)).toEqual({ delayMs: 500, instant: false }); // cooled down
  });
});
