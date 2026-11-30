import { kathmanduNow } from './kathmanduTime.ts';
import { scheduleHour } from '../paper/moods.ts';
import { KATHMANDU, sunTimes, type LocalDate, type SunTimes } from './sun.ts';

/** `live` follows Kathmandu's real time; `play` runs the day fast (the `?t=` start and the "Play day" control). */
export type ClockMode = 'live' | 'play';

/** Real seconds per game hour: 1 game hour per 2 real minutes. */
export const REAL_SECONDS_PER_GAME_HOUR = 120;
/** Sun elevation (degrees) at or above which night = 0. */
export const DAY_ELEVATION_DEG = 10;
/** Sun elevation (degrees) at or below which night = 1. */
export const NIGHT_ELEVATION_DEG = -5;

const HOURS_PER_DAY = 24;

const wrapHours = (t: number): number => {
  const w = t % HOURS_PER_DAY;
  return w < 0 ? w + HOURS_PER_DAY : w;
};

/** Sun elevation in radians for time of day t (hours); same curve as Sky.ts. */
export function sunElevation(t: number): number {
  const h = ((t - 12) / 12) * Math.PI;
  return Math.max(-0.2, Math.cos(h) * 1.2 - 0.2);
}

/** 0 when elevation >= 10 deg, 1 when <= -5 deg, linear in degrees between. */
export function nightAmount(t: number, sun?: { sunrise: number; sunset: number }): number {
  const elevDeg = (sunElevation(scheduleHour(t, sun)) * 180) / Math.PI;
  if (elevDeg >= DAY_ELEVATION_DEG) return 0;
  if (elevDeg <= NIGHT_ELEVATION_DEG) return 1;
  return (DAY_ELEVATION_DEG - elevDeg) / (DAY_ELEVATION_DEG - NIGHT_ELEVATION_DEG);
}

/** Game time of day in hours, advanced from wall-clock seconds. */
export class Clock {
  readonly frozen: boolean;
  private t: number;
  private userPaused = false;
  private mode_: ClockMode = 'play';
  private date_: LocalDate;
  private sun_?: { key: string; times: SunTimes };

  /** start: hours (e.g. 16.5), wrapped into [0,24). frozen clocks never advance. `date` is the local day the sun is computed for (default: today in Kathmandu). */
  constructor(start: number, opts: { frozen?: boolean; date?: LocalDate } = {}) {
    this.t = wrapHours(start);
    this.frozen = opts.frozen ?? false;
    const now = kathmanduNow(Date.now());
    this.date_ = opts.date ?? { year: now.year, month: now.month, day: now.day };
  }

  /** A clock on Kathmandu's real time at `nowMs`. */
  static live(nowMs: number, opts: { frozen?: boolean } = {}): Clock {
    const n = kathmanduNow(nowMs);
    const c = new Clock(n.hours, { ...opts, date: { year: n.year, month: n.month, day: n.day } });
    c.mode_ = 'live';
    return c;
  }

  get mode(): ClockMode {
    return this.mode_;
  }

  /** The local calendar day the sun is computed for. */
  get date(): LocalDate {
    return this.date_;
  }

  setDate(d: LocalDate): void {
    this.date_ = d;
  }

  /** Sunrise, solar noon and sunset (local hours) of `date` at Kathmandu; cached per day. */
  sunTimes(): SunTimes {
    const d = this.date_, key = `${d.year}-${d.month}-${d.day}`;
    if (this.sun_?.key !== key) this.sun_ = { key, times: sunTimes(d, KATHMANDU.lat, KATHMANDU.lon, KATHMANDU.tzOffsetMin) };
    return this.sun_.times;
  }

  /** Back to the real Kathmandu time ("Live clock"). */
  goLive(nowMs: number): void {
    this.mode_ = 'live';
    this.syncLive(nowMs);
  }

  /** Run the day fast from the current time ("Play day"): 1 game hour per 2 real minutes. */
  playDay(): void {
    this.mode_ = 'play';
  }

  /** In live mode, snap time and date to the real instant (a frozen or playing clock ignores it). */
  syncLive(nowMs: number): void {
    if (this.mode_ !== 'live' || this.frozen) return;
    const n = kathmanduNow(nowMs);
    this.t = wrapHours(n.hours);
    this.date_ = { year: n.year, month: n.month, day: n.day };
  }

  get time(): number {
    return this.t;
  }

  get paused(): boolean {
    return this.frozen || this.userPaused;
  }

  /** The player paused (P, Esc or the pause button); a frozen clock (`freeze=1`, a debug run) is not a pause the menus show. */
  get pausedByPlayer(): boolean {
    return this.userPaused;
  }

  togglePause(): void {
    this.userPaused = !this.userPaused;
  }

  /** Jump to a time of day (hours), paused or not (the capture hook's restart). */
  setTime(hours: number): void {
    this.t = wrapHours(hours);
  }

  /** Advance by realSeconds of wall time (no-op when paused/frozen); returns the new time. */
  advance(realSeconds: number): number {
    if (this.paused) return this.t;
    this.t = wrapHours(this.t + realSeconds / (this.mode_ === 'live' ? 3600 : REAL_SECONDS_PER_GAME_HOUR));
    return this.t;
  }
}

/**
 * The clock a session starts with: `?t=` (or a played day restored from the save) starts the day-fast clock at that
 * time; `?date=` alone plays from the real time of day on that date; otherwise the clock is Kathmandu's real time.
 */
export function createClock(o: { timeGiven: boolean; timeOfDay: number; resumeTime?: number; date?: LocalDate; frozen: boolean; nowMs: number }): Clock {
  if (o.timeGiven) return new Clock(o.timeOfDay, { frozen: o.frozen, date: o.date });
  if (o.resumeTime !== undefined) return new Clock(o.resumeTime, { frozen: o.frozen, date: o.date });
  if (o.date) return new Clock(kathmanduNow(o.nowMs).hours, { frozen: o.frozen, date: o.date });
  return Clock.live(o.nowMs, { frozen: o.frozen });
}
