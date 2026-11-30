/**
 * Polls the live weather every 10 minutes and the air quality every 30, driven by the game loop (no timers, so a
 * fixed-clock capture or a test controls time). A failed or hanging request never blocks the game: it retries with
 * a growing delay and `live()` answers undefined until data is fresh again.
 */
import { AIR_URL, parseAir, parseWeather, WEATHER_URL } from './openMeteo.ts';
import { FALLBACK } from './presets.ts';
import type { WeatherState } from './types.ts';

export const WEATHER_EVERY_MS = 10 * 60_000;
export const AIR_EVERY_MS = 30 * 60_000;
/** Live data older than this is not shown as live. */
export const WEATHER_STALE_MS = 40 * 60_000;
export const AIR_STALE_MS = 2 * 3_600_000;
/** A request with no answer after this long is abandoned and retried. */
export const REQUEST_TIMEOUT_MS = 30_000;
const RETRY_MS = [60_000, 120_000, 300_000];

type Kind = 'weather' | 'air';
interface Feed {
  url: string; every: number; parse: (j: unknown) => Partial<WeatherState> | undefined;
  nextAt: number; inFlight: boolean; startedAt: number; gen: number; fails: number; okAt?: number; data?: Partial<WeatherState>;
}

export class WeatherPoller {
  error: string | undefined;
  private listeners: (() => void)[] = [];
  private feeds: Record<Kind, Feed> = {
    weather: { url: WEATHER_URL, every: WEATHER_EVERY_MS, parse: parseWeather, nextAt: 0, inFlight: false, startedAt: 0, gen: 0, fails: 0 },
    air: { url: AIR_URL, every: AIR_EVERY_MS, parse: parseAir, nextAt: 0, inFlight: false, startedAt: 0, gen: 0, fails: 0 },
  };

  constructor(private fetchFn: (url: string) => Promise<unknown>) {}

  get lastWeatherAt(): number | undefined { return this.feeds.weather.okAt; }
  get lastAirAt(): number | undefined { return this.feeds.air.okAt; }
  get weatherOk(): boolean { return this.feeds.weather.data !== undefined && this.feeds.weather.fails === 0; }
  get airOk(): boolean { return this.feeds.air.data !== undefined && this.feeds.air.fails === 0; }
  /** The last good weather merged with the last good air. */
  get state(): Partial<WeatherState> { return { ...this.feeds.air.data, ...this.feeds.weather.data }; }

  onChange(cb: () => void): void { this.listeners.push(cb); }

  /** Both feeds have answered once, well or badly (the game waits a moment for this before its first frame). */
  get settled(): boolean {
    const done = (f: Feed) => f.data !== undefined || f.fails > 0;
    return done(this.feeds.weather) && done(this.feeds.air);
  }

  /** Call every frame with the wall clock in ms: starts whichever request is due. */
  poll(nowMs: number): void {
    this.tick('weather', nowMs);
    this.tick('air', nowMs);
  }

  /** The current weather as live data, or undefined when it never arrived or is stale. */
  live(nowMs: number): WeatherState | undefined {
    const w = this.feeds.weather, a = this.feeds.air;
    if (!w.data || w.okAt === undefined || nowMs - w.okAt > WEATHER_STALE_MS) return undefined;
    const air = a.data && a.okAt !== undefined && nowMs - a.okAt <= AIR_STALE_MS ? a.data : undefined;
    return {
      tempC: w.data.tempC ?? FALLBACK.tempC, cloud: w.data.cloud ?? FALLBACK.cloud, precipMm: w.data.precipMm ?? FALLBACK.precipMm, code: w.data.code ?? FALLBACK.code,
      visibilityM: w.data.visibilityM ?? FALLBACK.visibilityM, windKmh: w.data.windKmh ?? FALLBACK.windKmh, isDay: w.data.isDay ?? FALLBACK.isDay,
      pm25: air?.pm25 ?? FALLBACK.pm25, aqi: air?.aqi ?? FALLBACK.aqi,
    };
  }

  private tick(kind: Kind, nowMs: number): void {
    const f = this.feeds[kind];
    if (f.inFlight) {
      if (nowMs - f.startedAt < REQUEST_TIMEOUT_MS) return;
      f.gen++; // abandon the hanging request: its answer, if it ever comes, is ignored
      this.fail(f, nowMs, 'request timed out');
    }
    if (nowMs < f.nextAt) return;
    f.inFlight = true; f.startedAt = nowMs;
    const gen = ++f.gen;
    let p: Promise<unknown>;
    try { p = this.fetchFn(f.url); } catch (e) { p = Promise.reject(e); }
    p.then(
      (json) => {
        if (gen !== f.gen) return;
        f.inFlight = false;
        const data = f.parse(json);
        if (!data) { this.fail(f, nowMs, `${kind}: unexpected response`); return; }
        f.data = { ...f.data, ...data }; f.okAt = nowMs; f.fails = 0; f.nextAt = nowMs + f.every;
        this.error = undefined;
        this.emit();
      },
      (e: unknown) => {
        if (gen !== f.gen) return;
        f.inFlight = false;
        this.fail(f, nowMs, `${kind}: ${e instanceof Error ? e.message : String(e)}`);
      },
    );
  }

  private fail(f: Feed, nowMs: number, why: string): void {
    f.inFlight = false;
    f.nextAt = nowMs + RETRY_MS[Math.min(f.fails, RETRY_MS.length - 1)]!;
    f.fails++;
    this.error = why;
    this.emit();
  }

  private emit(): void { for (const cb of this.listeners) cb(); }
}
