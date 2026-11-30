/**
 * The interface motion contract in code (docs/paper-spec.md, "Interface motion"): the curves and durations every piece of
 * the interface uses, the slow-motion flag the reviews use, a flick rule for drawers and toasts, and a timer that does
 * not run on a hidden tab. Only `transform` and `opacity` ever animate; repeated actions do not animate at all.
 */

/** Enter and exit: a strong ease-out. Never ease-in. */
export const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
/** Moves of things already on screen. */
export const EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)';
/** Drawers. */
export const EASE_DRAWER = 'cubic-bezier(0.32, 0.72, 0, 1)';
/** The paper rise of a first-time narrative moment: ease-out with one small overshoot. */
export const EASE_RISE = 'cubic-bezier(0.34, 1.4, 0.64, 1)';

/** Durations in ms. Buttons 100-160, tooltips 125-200, pickers 150-250, cards 200-300; a first-time narrative moment up to 600. */
export const DURATION_MS = { press: 120, tooltip: 160, picker: 200, card: 240, toast: 240, rise: 480 } as const;

/** Pointer speed (px/ms) above which a flick dismisses a drawer or toast whatever the distance. */
export const FLICK_VELOCITY = 0.11;

/** `?slowmo=5` multiplies every interface duration (the 5x slow-motion captures of the reviews); 1 otherwise, at most 10. */
export function slowmoFromSearch(search: string): number {
  const v = Number(new URLSearchParams(search).get('slowmo'));
  return Number.isFinite(v) && v >= 1 ? Math.min(10, v) : 1;
}

/** Puts the curves, durations and the slow-motion factor on the root as CSS custom properties (set once, never during a drag). */
export function applyMotionVars(root: HTMLElement, slowmo = 1): void {
  const s = root.style;
  s.setProperty('--slowmo', String(slowmo));
  s.setProperty('--ease-out', EASE_OUT);
  s.setProperty('--ease-in-out', EASE_IN_OUT);
  s.setProperty('--ease-drawer', EASE_DRAWER);
  s.setProperty('--ease-rise', EASE_RISE);
  for (const [k, ms] of Object.entries(DURATION_MS)) s.setProperty(`--dur-${k}`, `calc(${ms}ms * var(--slowmo))`);
}

/** A release dismisses a drawer or toast when it was dragged far enough, or flicked faster than FLICK_VELOCITY. */
export function flickDismiss(distancePx: number, elapsedMs: number, thresholdPx = 80): boolean {
  const d = Math.abs(distancePx);
  if (d >= thresholdPx) return true;
  return elapsedMs > 0 && d / elapsedMs > FLICK_VELOCITY;
}

/** Past the natural boundary a drag meets friction, not a wall: the further it is pulled, the less the element moves. */
export function dampedDrag(distancePx: number, boundaryPx = 0): number {
  const over = distancePx - boundaryPx;
  if (over <= 0) return distancePx;
  return boundaryPx + (over * 40) / (over + 40);
}

/**
 * A countdown that does not run while paused (a hidden tab): `tick(dt)` is what the page's clock hands it; hide() and show()
 * are the visibility events. A zero or negative dt never spends anything.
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
    const warm = this.openId !== null || nowMs - this.closedAt <= this.graceMs;
    return warm ? { delayMs: 0, instant: true } : { delayMs: this.firstDelayMs, instant: false };
  }
  opened(id: string): void { this.openId = id; }
  closed(id: string, nowMs: number): void { if (this.openId === id) { this.openId = null; this.closedAt = nowMs; } }
}
