/**
 * Dynamic resolution: holds the frame near 16.7 ms by trading pixels for time.
 *
 * Fed the time between animation frames, it answers with the share of the base pixel ratio to draw at. A slow stretch
 * (the median of the last frames over ~18.5 ms) steps down at once; a fast one steps up only after a cool-down, since a
 * vsync-locked 16.7 ms says nothing about headroom: the step up is a probe, and a probe that fails (the median goes
 * back over the limit) steps down again and doubles the cool-down before the next one. One slow frame (a tile build, a
 * garbage collection) never moves it: it acts on the median of a window.
 *
 * Pure: no DOM, no clock of its own. Off (always 1) when `enabled` is false: captures and tests draw at full quality.
 */
export interface DynResOptions {
  enabled?: boolean;
  /** The scales it steps between, best first. */
  levels?: readonly number[];
  /** Frames in the window the median is taken over, and the frames to wait after a step before judging again. */
  window?: number;
  /** Median frame time (ms) over which the resolution steps down, and at or under which a step up is tried. */
  downMs?: number;
  upMs?: number;
  /** Shortest and longest wait (ms) between a step down and the next step up. */
  upAfterMs?: number;
  maxUpAfterMs?: number;
  /** Frames longer than this are not frames of the game (a hidden tab, a debugger stop, a mode switch's hitch). */
  ignoreOverMs?: number;
}

export const DYN_LEVELS: readonly number[] = [1, 0.75, 0.5];

export class DynamicResolution {
  private readonly o: Required<DynResOptions>;
  private ring: number[] = [];
  private level = 0;
  private sinceStep = 0;
  private lastStepAt = -Infinity;
  private upAfterMs: number;
  private probing = false;

  constructor(opts: DynResOptions = {}) {
    this.o = { enabled: true, levels: DYN_LEVELS, window: 24, downMs: 18.5, upMs: 17.4, upAfterMs: 8000, maxUpAfterMs: 64000, ignoreOverMs: 250, ...opts };
    this.upAfterMs = this.o.upAfterMs;
  }

  /** The scale to draw at now, 1 = the base pixel ratio. */
  get scale(): number { return this.o.enabled ? this.o.levels[this.level]! : 1; }

  /** Median of the frames in the window, ms (0 until there are any). */
  get median(): number {
    if (!this.ring.length) return 0;
    const s = [...this.ring].sort((a, b) => a - b);
    return s[s.length >> 1]!;
  }

  /** One frame took `frameMs` (the time since the last one) and ended at `now` (ms). Returns the new scale when it changed. */
  sample(frameMs: number, now: number): number | undefined {
    if (!this.o.enabled || !(frameMs > 0) || frameMs > this.o.ignoreOverMs) return undefined;
    this.ring.push(frameMs);
    if (this.ring.length > this.o.window) this.ring.shift();
    this.sinceStep++;
    if (this.ring.length < this.o.window || this.sinceStep < this.o.window) return undefined;
    const m = this.median, last = this.o.levels.length - 1;
    if (m > this.o.downMs && this.level < last) {
      // a probe that failed: the resolution above is too much for this scene, so wait longer before the next try
      if (this.probing) this.upAfterMs = Math.min(this.o.maxUpAfterMs, this.upAfterMs * 2);
      return this.step(this.level + 1, now, false);
    }
    if (m <= this.o.upMs && this.level > 0 && now - this.lastStepAt >= this.upAfterMs) return this.step(this.level - 1, now, true);
    if (this.probing && this.sinceStep >= this.o.window * 3) { this.probing = false; this.upAfterMs = this.o.upAfterMs; } // the probe held: the cool-down is forgiven
    return undefined;
  }

  private step(level: number, now: number, probing: boolean): number {
    this.level = level; this.sinceStep = 0; this.lastStepAt = now; this.probing = probing;
    this.ring = [];
    return this.scale;
  }

  /** Forget what was measured (a different scene is coming: a mode switch, a new place). The level stays. */
  reset(): void { this.ring = []; this.sinceStep = 0; }
}

/** Dynamic resolution is off for captures, tests and `?dynres=0`. */
export function dynamicResolutionEnabled(search: string, capture: boolean): boolean {
  if (capture) return false;
  return new URLSearchParams(search).get('dynres') !== '0';
}
