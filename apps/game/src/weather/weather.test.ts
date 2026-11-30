import { describe, expect, it } from 'vitest';
import { adjustHaze, hazeFromPm25, hazeFromVisibility, lookFor, PRISTINE } from './mapping.ts';
import { parseAir, parseWeather, AIR_URL, WEATHER_URL } from './openMeteo.ts';
import { WeatherPoller, AIR_EVERY_MS, REQUEST_TIMEOUT_MS, WEATHER_EVERY_MS, WEATHER_STALE_MS } from './poller.ts';
import { FALLBACK, PRESETS } from './presets.ts';
import { WeatherSystem } from './system.ts';
import { parseWeatherMode } from './types.ts';

const WEATHER_JSON = {
  latitude: 27.7, longitude: 85.3, current_units: { temperature_2m: '°C', visibility: 'm', wind_speed_10m: 'km/h' },
  current: { time: '2026-11-30T09:15', interval: 900, temperature_2m: 19.4, cloud_cover: 35, precipitation: 0, weather_code: 2, visibility: 24140, wind_speed_10m: 7.6, is_day: 1 },
};
const AIR_JSON = { latitude: 27.7, longitude: 85.3, current: { time: '2026-11-30T09:00', interval: 3600, pm2_5: 61.2, us_aqi: 154 } };

describe('hazeFromPm25', () => {
  it('hits the anchors and is monotone', () => {
    expect(hazeFromPm25(0)).toBe(0);
    expect(hazeFromPm25(8)).toBe(0);
    expect(Math.abs(hazeFromPm25(35) - 0.25)).toBeLessThan(0.03);
    expect(Math.abs(hazeFromPm25(100) - 0.6)).toBeLessThan(0.03);
    expect(hazeFromPm25(250)).toBe(1);
    expect(hazeFromPm25(900)).toBe(1);
    let prev = -1;
    for (let p = 0; p <= 400; p += 0.5) { const h = hazeFromPm25(p); expect(h).toBeGreaterThanOrEqual(prev); expect(h).toBeLessThanOrEqual(1); prev = h; }
  });
  it('treats junk as clean air', () => { expect(hazeFromPm25(NaN)).toBe(0); expect(hazeFromVisibility(NaN)).toBe(0); });
});

describe('hazeFromVisibility', () => {
  it('is 0 in clear air, 1 in fog, monotone', () => {
    expect(hazeFromVisibility(40000)).toBe(0);
    expect(hazeFromVisibility(500)).toBe(1);
    let prev = 2;
    for (let v = 0; v <= 50000; v += 250) { const h = hazeFromVisibility(v); expect(h).toBeLessThanOrEqual(prev); prev = h; }
  });
});

describe('lookFor (weather onto paper)', () => {
  it('a clear day keeps the far layers crisp, a hazy or misty one pales them', () => {
    const clear = lookFor(PRESETS.clear), dusty = lookFor(FALLBACK), mist = lookFor(PRESETS.mist);
    expect(clear.hazeScale).toBeLessThan(0.6);
    expect(clear.hazeRangeScale).toBeGreaterThan(0.9);
    expect(dusty.hazeScale).toBeGreaterThan(1.0);
    expect(mist.hazeScale).toBeGreaterThan(1.2);
    expect(mist.mist).toBeGreaterThan(0.5);
    expect(dusty.hazeTint).not.toBe(mist.hazeTint); // warm dust against pale cool mist
    expect(clear.mist).toBe(0); expect(clear.rain).toBe(0);
  });
  it('cloud softens the key and lifts the fill; rain darkens the page a step', () => {
    expect(lookFor(PRESETS.overcast).keyScale).toBeLessThan(0.7);
    expect(lookFor(PRESETS.overcast).fillBoost).toBeGreaterThan(1.3);
    const rain = lookFor(PRESETS.rain);
    expect(rain.rain).toBeGreaterThanOrEqual(0.6);
    expect(rain.exposureScale).toBeLessThan(1);
    expect(lookFor(PRESETS.clear).exposureScale).toBe(1);
  });
  it('rain needs a rain code: drizzle on a dry code is not rain', () => {
    expect(lookFor({ ...PRESETS.clear, precipMm: 1, code: 3 }).rain).toBe(0);
    expect(lookFor({ ...PRESETS.clear, precipMm: 0.2, code: 61 }).rain).toBeGreaterThanOrEqual(0.25);
  });
  it('"Preview clear air" shows the pristine state and leaves cloud, rain and wind alone', () => {
    const base = lookFor(FALLBACK), clean = lookFor(FALLBACK, { clearAir: true });
    expect(clean.hazeScale).toBe(lookFor({ ...FALLBACK, ...PRISTINE, pm25: PRISTINE.pm25, visibilityM: PRISTINE.visibilityM }).hazeScale);
    expect(clean.hazeScale).toBeLessThan(base.hazeScale);
    expect(clean.hazeTintMix).toBe(0);
    expect(clean.keyScale).toBe(base.keyScale); expect(clean.windScale).toBe(base.windScale); expect(clean.rain).toBe(base.rain);
  });
  it('wind sway stays subtle and the temperature passes through', () => {
    expect(lookFor({ ...FALLBACK, windKmh: 0 }).windScale).toBeCloseTo(0.35, 6);
    expect(lookFor({ ...FALLBACK, windKmh: 90 }).windScale).toBeCloseTo(1.5, 6);
    expect(lookFor({ ...FALLBACK, tempC: 3.5 }).tempC).toBe(3.5);
  });
  it('every output is finite for odd inputs', () => {
    let s = 12345;
    const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < 500; i++) {
      const st = { tempC: r() * 60 - 15, cloud: r() * 140 - 20, precipMm: r() * 30 - 2, code: Math.floor(r() * 100), visibilityM: r() * 80000, windKmh: r() * 120, isDay: r() > 0.5, pm25: r() * 600, aqi: r() * 500 };
      const l = lookFor(st, { clearAir: r() > 0.5 });
      for (const [k, v] of Object.entries(l)) if (typeof v === 'number') expect(Number.isFinite(v), k).toBe(true);
      expect(l.hazeScale).toBeGreaterThanOrEqual(0.35); expect(l.hazeScale).toBeLessThanOrEqual(2.2);
    }
  });
});

describe('Open-Meteo parsing', () => {
  it('reads the forecast and air payloads', () => {
    expect(parseWeather(WEATHER_JSON)).toEqual({ tempC: 19.4, cloud: 35, precipMm: 0, code: 2, visibilityM: 24140, windKmh: 7.6, isDay: true });
    expect(parseAir(AIR_JSON)).toEqual({ pm25: 61.2, aqi: 154 });
  });
  it('skips null fields and refuses malformed payloads without throwing', () => {
    expect(parseAir({ current: { pm2_5: null, us_aqi: 80 } })).toEqual({ aqi: 80 });
    expect(parseAir({ current: { pm2_5: null, us_aqi: null } })).toBeUndefined();
    expect(parseWeather({ current: { ...WEATHER_JSON.current, visibility: null } })?.visibilityM).toBeUndefined();
    for (const bad of [undefined, null, 5, 'x', [], {}, { current: 3 }, { current: { temperature_2m: 'warm' } }, { current: { ...WEATHER_JSON.current, cloud_cover: NaN } }]) {
      expect(parseWeather(bad)).toBeUndefined();
    }
    expect(parseAir({ current: { pm2_5: Infinity } })).toBeUndefined();
  });
  it('asks the documented endpoints for Kathmandu', () => {
    expect(WEATHER_URL).toContain('api.open-meteo.com/v1/forecast?latitude=27.7172&longitude=85.324&current=temperature_2m,cloud_cover,precipitation,weather_code,visibility,wind_speed_10m,is_day');
    expect(AIR_URL).toContain('air-quality-api.open-meteo.com/v1/air-quality?latitude=27.7172&longitude=85.324&current=pm2_5,us_aqi');
  });
});

/** A fetch that answers from a script and records its calls. */
function fakeFetch(answer: (url: string) => Promise<unknown>) {
  const calls: string[] = [];
  return { calls, fn: (url: string) => { calls.push(url); return answer(url); } };
}
const flush = () => new Promise((r) => setTimeout(r, 0));
const good = (url: string) => Promise.resolve(url === WEATHER_URL ? WEATHER_JSON : AIR_JSON);

describe('WeatherPoller', () => {
  it('fetches at once, then every 10 minutes (weather) and 30 minutes (air)', async () => {
    const f = fakeFetch(good);
    const p = new WeatherPoller(f.fn);
    p.poll(0); await flush();
    expect(f.calls).toEqual([WEATHER_URL, AIR_URL]);
    p.poll(WEATHER_EVERY_MS - 1); await flush();
    expect(f.calls.length).toBe(2);
    p.poll(WEATHER_EVERY_MS); await flush();
    expect(f.calls.filter((u) => u === WEATHER_URL).length).toBe(2);
    expect(f.calls.filter((u) => u === AIR_URL).length).toBe(1);
    p.poll(AIR_EVERY_MS); await flush();
    expect(f.calls.filter((u) => u === AIR_URL).length).toBe(2);
    expect(p.live(AIR_EVERY_MS)).toMatchObject({ tempC: 19.4, pm25: 61.2, aqi: 154, isDay: true });
    expect(p.weatherOk && p.airOk).toBe(true);
  });

  it('with the API blocked: no throw, no live data, retries 60 s then 120 s then 300 s, and recovers', async () => {
    let up = false;
    const f = fakeFetch((url) => (up ? good(url) : Promise.reject(new TypeError('Failed to fetch'))));
    const p = new WeatherPoller(f.fn);
    let changes = 0; p.onChange(() => changes++);
    const weatherCalls = () => f.calls.filter((u) => u === WEATHER_URL).length;
    p.poll(0); await flush();
    expect(p.live(0)).toBeUndefined();
    expect(p.error).toContain('Failed to fetch');
    expect(changes).toBeGreaterThan(0);
    p.poll(59_000); await flush(); expect(weatherCalls()).toBe(1);
    p.poll(60_000); await flush(); expect(weatherCalls()).toBe(2);
    p.poll(60_000 + 119_000); await flush(); expect(weatherCalls()).toBe(2);
    p.poll(60_000 + 120_000); await flush(); expect(weatherCalls()).toBe(3);
    p.poll(180_000 + 299_000); await flush(); expect(weatherCalls()).toBe(3);
    p.poll(180_000 + 300_000); await flush(); expect(weatherCalls()).toBe(4);
    up = true;
    p.poll(480_000 + 300_000); await flush();
    expect(p.live(780_000)).toBeDefined();
    expect(p.error).toBeUndefined();
  });

  it('a malformed answer counts as a failure', async () => {
    const f = fakeFetch(() => Promise.resolve({ current: { temperature_2m: 'warm' } }));
    const p = new WeatherPoller(f.fn);
    p.poll(0); await flush();
    expect(p.live(0)).toBeUndefined(); expect(p.error).toContain('unexpected response');
  });

  it('a hanging request is not doubled up, then is abandoned after the timeout', async () => {
    const f = fakeFetch(() => new Promise(() => {}));
    const p = new WeatherPoller(f.fn);
    p.poll(0); p.poll(1000); p.poll(REQUEST_TIMEOUT_MS - 1); await flush();
    expect(f.calls.length).toBe(2); // one weather, one air
    p.poll(REQUEST_TIMEOUT_MS); await flush();
    expect(f.calls.length).toBe(2); // timed out, now waiting out the 60 s retry
    expect(p.error).toContain('timed out');
    p.poll(REQUEST_TIMEOUT_MS + 60_000); await flush();
    expect(f.calls.length).toBe(4);
  });

  it('live data goes stale after 40 minutes and air falls back to the default after 2 hours', async () => {
    const f = fakeFetch(good);
    const p = new WeatherPoller(f.fn);
    p.poll(0); await flush();
    expect(p.live(WEATHER_STALE_MS)).toBeDefined();
    expect(p.live(WEATHER_STALE_MS + 1)).toBeUndefined();
    f.calls.length = 0;
    const g = fakeFetch((url) => (url === WEATHER_URL ? good(url) : Promise.reject(new Error('air down'))));
    const q = new WeatherPoller(g.fn);
    q.poll(0); await flush();
    expect(q.live(1000)?.pm25).toBe(FALLBACK.pm25);
  });
});

describe('WeatherSystem', () => {
  it('Live mode with the API blocked shows the offline fallback', async () => {
    const poller = new WeatherPoller(() => Promise.reject(new Error('blocked')));
    const sys = new WeatherSystem({ poller });
    sys.poll(0); await flush();
    expect(sys.mode).toBe('live');
    expect(sys.source(0)).toBe('offline');
    expect(sys.state(0)).toEqual(FALLBACK);
    expect(sys.label(0)).toBe('Offline');
    for (const v of Object.values(sys.look(0))) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
  });
  it('Live mode with data, a preset by choice, and the clear air toggle', async () => {
    const poller = new WeatherPoller(good);
    const sys = new WeatherSystem({ poller });
    sys.poll(0); await flush();
    expect(sys.source(0)).toBe('live'); expect(sys.state(0).tempC).toBe(19.4); expect(sys.label(0)).toBe('Live');
    sys.setMode('rain');
    expect(sys.source(0)).toBe('preset'); expect(sys.state(0)).toEqual(PRESETS.rain); expect(sys.label(0)).toBe('Rain');
    expect(sys.look(0).rain).toBeGreaterThan(0.5);
    sys.setMode('mist');
    const hazy = sys.look(0).hazeScale;
    sys.setClearAir(true);
    expect(sys.look(0).hazeScale).toBeLessThan(hazy);
  });
  it('parses ?weather=', () => {
    expect(parseWeatherMode('Rain')).toBe('rain'); expect(parseWeatherMode('live')).toBe('live');
    expect(parseWeatherMode('snow')).toBeUndefined(); expect(parseWeatherMode(null)).toBeUndefined();
  });
});

describe('adjustHaze', () => {
  const base = { amount: 0.3, start: 22, end: 70 };
  it('keeps far layers crisp on a clear day and pales them in dust', () => {
    const clear = adjustHaze(base, lookFor(PRESETS.clear), 1), dusty = adjustHaze(base, lookFor(FALLBACK), 1);
    expect(clear.amount).toBeLessThan(base.amount / 2);
    expect(clear.tintMix).toBeLessThan(0.02);
    expect(dusty.amount).toBeGreaterThan(base.amount);
    expect(dusty.start).toBeLessThan(base.start);
    expect(dusty.tintMix).toBeGreaterThan(0.1); expect(dusty.tintMix).toBeLessThanOrEqual(0.6);
  });
  it('leaves the night haze alone', () => {
    const night = adjustHaze({ amount: 0.75, start: 14, end: 50 }, lookFor(PRESETS.mist), 0);
    expect(night).toEqual({ amount: 0.75, start: 14, end: 50, tintMix: 0 });
  });
  it('never exceeds an opaque haze', () => {
    expect(adjustHaze({ amount: 0.9, start: 10, end: 30 }, lookFor(PRESETS.mist), 1).amount).toBeLessThanOrEqual(0.95);
  });
});

describe('WeatherPoller.settled', () => {
  it('is true once both feeds have answered, well or badly', async () => {
    const p = new WeatherPoller(good);
    expect(p.settled).toBe(false);
    p.poll(0); expect(p.settled).toBe(false);
    await flush();
    expect(p.settled).toBe(true);
    const bad = new WeatherPoller(() => Promise.reject(new Error('blocked')));
    bad.poll(0); await flush();
    expect(bad.settled).toBe(true);
  });
});
