/**
 * The time and drag helpers the Drive interface shares (docs/paper-spec.md, "Interface motion", rules 5, 6 and 8): a flick
 * rule for toasts, damping past a boundary, a countdown that does not run on a hidden tab, and tooltip timing.
 * The curves and durations live in motion.ts and paperUi.css.
 */
import { LIMITS } from './motion.ts';

/** A release dismisses a toast when it was dragged far enough, or flicked faster than 0.11 px/ms whatever the distance. */
export function flickDismiss(distancePx: number, elapsedMs: number, thresholdPx = 80): boolean {
  const d = Math.abs(distancePx);
  if (d >= thresholdPx) return true;
  return elapsedMs > 0 && d / elapsedMs > LIMITS.flickPxPerMs;
}

/** Past the natural boundary a drag meets friction, not a wall: the further it is pulled, the less the element moves. */
export function dampedDrag(distancePx: number, boundaryPx = 0): number {
  const over = distancePx - boundaryPx;
  if (over <= 0) return distancePx;
  return boundaryPx + (over * 40) / (over + 40);
}

/**
 * A countdown that does not run while paused (a hidden tab): `tick(dt)` is what the page's clock hands it; pause() and
 * resume() are the visibility events. A zero or negative dt never spends anything.
 */
export class PausableTimer {
  private left: number;
  private paused = false;
  private fired = false;
  constructor(readonly totalMs: number, private onDone: () => void) { this.left = totalMs; }

  get remainingMs(): number { return this.left; }
  get isPaused(): boolean { return this.paused; }

  tick(dtMs: number): void {
    if (this.paused || this.fired || dtMs <= 0) return;
    this.left -= dtMs;
    if (this.left <= 0) { this.fired = true; this.onDone(); }
  }
  pause(): void { this.paused = true; }
  resume(): void { this.paused = false; }
  cancel(): void { this.fired = true; }
}

/** Reads wall time between calls and gives the delta, zero when the page was hidden in between. */
export class VisibleClock {
  private last: number;
  constructor(private now: () => number, private hidden: () => boolean) { this.last = now(); }
  delta(): number {
    const t = this.now();
    const d = t - this.last;
    this.last = t;
    return this.hidden() ? 0 : Math.max(0, d);
  }
}

/**
 * Tooltip timing: the first one waits `firstDelayMs`; while one is open, or within `graceMs` of the last closing,
 * the next opens at once and without animation (the whole toolbar then feels fast).
 */
export class TooltipTiming {
  private openId: string | null = null;
  private closedAt = -Infinity;
  constructor(private firstDelayMs = 500, private graceMs = 300) {}

  /** How the tooltip for `id` should open at time `nowMs`: after how many ms, and whether it skips its animation. */
  enter(id: string, nowMs: number): { delayMs: number; instant: boolean } {
    void id;
    const warm = this.openId !== null || nowMs - this.closedAt <= this.graceMs;
    return warm ? { delayMs: 0, instant: true } : { delayMs: this.firstDelayMs, instant: false };
  }
  opened(id: string): void { this.openId = id; }
  closed(id: string, nowMs: number): void { if (this.openId === id) { this.openId = null; this.closedAt = nowMs; } }
}

/** A yes or no that must not flicker: it turns on once the input has been on for `onMs`, and off once it has been off for `offMs`. */
export class Steady {
  private value = false;
  private since: number | undefined;

  constructor(private onMs: number, private offMs: number) {}

  read(input: boolean, nowMs: number): boolean {
    if (input === this.value) { this.since = undefined; return this.value; }
    this.since ??= nowMs;
    if (nowMs - this.since >= (input ? this.onMs : this.offMs)) { this.value = input; this.since = undefined; }
    return this.value;
  }
}
