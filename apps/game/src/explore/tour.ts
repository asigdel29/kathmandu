import { clampView, EXPLORE_LIMITS, type View } from '../camera/view.ts';
import type { Stop } from './landmarks.ts';

/** The tilt the tour looks at a landmark with: inside the lens' 40-54 degrees. */
export const TOUR_TILT_DEG = 46;
/** How far back the camera stands from a landmark, by tier: a stupa dome needs more page around it than a gate. */
export const TOUR_DIST_M = { A: 190, B: 150, C: 120 } as const;

/** The view the tour holds at a stop: the anchor in the middle, a quarter-turn of heading varying stop to stop so the sequence does not repeat one angle. */
export function stopView(s: Pick<Stop, 'x' | 'z' | 'tier'>, index: number): View {
  const heading = ((index * 47) % 90) - 45; // -45 .. 44, wrapped by clampView
  return clampView({ x: s.x, z: s.z, dist: TOUR_DIST_M[s.tier], tilt: TOUR_TILT_DEG, heading }, EXPLORE_LIMITS);
}

/** Seconds a fly over `distM` takes: a hop is quick (a spring that settles in 0.9 s), the far side of the valley still reads as a flight. */
export function flySeconds(distM: number): number {
  return Math.min(1.8, Math.max(0.9, 0.9 + distM / 9000));
}

export type TourPhase = 'idle' | 'fly' | 'wait' | 'dwell';

export type TourEvent =
  /** Send the camera to `view`. */
  | { type: 'fly'; stop: Stop; index: number; view: View; seconds: number }
  /** The camera has landed and the stop's tile is in: this landmark is visited. */
  | { type: 'arrive'; stop: Stop; index: number }
  | { type: 'end' };

export interface TourOptions { dwellS?: number; waitMaxS?: number }
export interface TourEnv {
  /** The camera is in a flight. */
  flying: boolean;
  /** Where the camera looks now (the length of a fly sets its time). */
  at: { x: number; z: number };
  /** The stop's tile is loaded (the camera never dwells over an empty page). */
  ready(s: Stop): boolean;
}

/**
 * The guided tour: a fly to each stop in turn, a dwell with its caption, then on. It goes round the list from the stop
 * it began at and ends after the one before it, so every landmark is on the run whichever one it began at. Pure state:
 * the caller feeds the seconds that passed and the camera's state, and carries out the events. Pause holds the dwell
 * (a fly in progress finishes); previous and next fly at once.
 */
export class Tour {
  phase: TourPhase = 'idle';
  index = 0;
  paused = false;
  /** The stop this run began at: the run goes round the list from here and ends at the stop before it. */
  private first = 0;
  private dwellT = 0;
  private waitT = 0;
  private pending?: TourEvent;
  private dwellS: number;
  private waitMaxS: number;

  constructor(readonly order: readonly Stop[], opts: TourOptions = {}) {
    this.dwellS = opts.dwellS ?? 7;
    this.waitMaxS = opts.waitMaxS ?? 20;
  }

  get active(): boolean { return this.phase !== 'idle'; }
  get stop(): Stop | undefined { return this.active ? this.order[this.index] : undefined; }
  get length(): number { return this.order.length; }
  /** How far into this run the tour is, 0 at the stop it began at: what the caption counts. */
  get position(): number { return (this.index - this.first + this.order.length) % this.order.length; }
  /** Seconds of the dwell left (the caption's progress), or undefined outside a dwell. */
  get dwellLeft(): number | undefined { return this.phase === 'dwell' ? Math.max(0, this.dwellS - this.dwellT) : undefined; }

  /** Begin at the stop nearest (x, z). */
  start(x: number, z: number): void {
    if (this.order.length === 0) return;
    let best = 0, bestD = Infinity;
    this.order.forEach((s, i) => { const d = Math.hypot(s.x - x, s.z - z); if (d < bestD) { bestD = d; best = i; } });
    this.paused = false;
    this.first = best;
    this.goTo(best);
  }

  /** Begin at a named stop (a row of the landmark list). */
  startAt(slug: string): boolean {
    const i = this.order.findIndex((s) => s.slug === slug);
    if (i < 0) return false;
    this.paused = false;
    this.first = i;
    this.goTo(i);
    return true;
  }

  end(): void { if (this.active) { this.phase = 'idle'; this.paused = false; this.pending = { type: 'end' }; } }
  next(): void { if (this.active) this.goTo((this.index + 1) % this.order.length); }
  prev(): void { if (this.active) this.goTo((this.index - 1 + this.order.length) % this.order.length); }
  togglePause(): void { if (this.active) this.paused = !this.paused; }
  /** The player took the camera: the tour holds where it is (it does not drag the camera back). */
  interrupt(): void { if (this.active) { this.paused = true; if (this.phase !== 'dwell') { this.phase = 'dwell'; this.dwellT = 0; } } }

  private goTo(i: number): void {
    const s = this.order[i]!;
    this.index = i;
    this.dwellT = 0; this.waitT = 0;
    this.phase = 'fly';
    this.pending = { type: 'fly', stop: s, index: i, view: stopView(s, i), seconds: 1 };
  }

  /** Advance by dt seconds; the events that happened (a fly to start, an arrival, the end). */
  update(dt: number, env: TourEnv): TourEvent[] {
    const out: TourEvent[] = [];
    const flush = () => {
      const p = this.pending;
      if (!p) return false;
      this.pending = undefined;
      out.push(p.type === 'fly' ? { ...p, seconds: flySeconds(Math.hypot(p.view.x - env.at.x, p.view.z - env.at.z)) } : p);
      return p.type === 'fly';
    };
    if (flush()) return out; // a fly was just asked for: the camera has not started it yet
    if (!this.active) return out;
    const s = this.order[this.index]!;
    if (this.phase === 'fly') {
      if (!env.flying) { this.phase = 'wait'; this.waitT = 0; }
    } else if (this.phase === 'wait') {
      this.waitT += dt;
      if (env.ready(s) || this.waitT >= this.waitMaxS) { this.phase = 'dwell'; this.dwellT = 0; out.push({ type: 'arrive', stop: s, index: this.index }); }
    } else if (!this.paused) {
      this.dwellT += dt;
      if (this.dwellT >= this.dwellS) {
        if (this.position === this.order.length - 1) { this.phase = 'idle'; out.push({ type: 'end' }); }
        else { this.goTo((this.index + 1) % this.order.length); flush(); }
      }
    }
    return out;
  }
}
