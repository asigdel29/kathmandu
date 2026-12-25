import { afterEach, describe, expect, it, vi } from 'vitest';
import { encodeRange, RANGE_KEYS } from '@ktm/geo';
import { TRIES } from '../world/tileFetch.ts';
import { backdropWeather, BUILD_SLICE_MS, FIRST_FRAMES, reachesBeyondPages, SkySystem, standOnSurface } from './SkySystem.ts';
import type { Peak } from './Peaks.ts';
import { lookFor } from '../weather/mapping.ts';
import type { WeatherState } from '../weather/types.ts';

const state = (over: Partial<WeatherState> = {}): WeatherState => ({
  cloud: 0, precipMm: 0, code: 0, pm25: 5, visibilityM: 60000, windKmh: 5, tempC: 22, aqi: 20, ...over,
} as WeatherState);

describe('the weather hooks of the sky', () => {
  it('a clear, clean day has no cloud, no haze, nothing wet', () => {
    const w = backdropWeather(lookFor(state()));
    expect(w.cloud).toBeCloseTo(0, 6); expect(w.haze).toBeLessThan(0.1); expect(w.wet).toBe(0);
  });
  it('cloud cover raises the cloud, pm2.5 raises the haze, rain raises the wet tint', () => {
    expect(backdropWeather(lookFor(state({ cloud: 100 }))).cloud).toBeCloseTo(1, 6);
    expect(backdropWeather(lookFor(state({ pm25: 120 }))).haze).toBeGreaterThan(0.6);
    expect(backdropWeather(lookFor(state({ precipMm: 2, code: 61 }))).wet).toBeGreaterThan(0.2);
  });
  it('every hook stays in 0..1', () => {
    const w = backdropWeather(lookFor(state({ cloud: 400, pm25: 900, precipMm: 90, code: 65 })));
    for (const v of Object.values(w)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
  });
});

describe('when the sky is drawn', () => {
  const base = { mode: 'explore' as const, fov: 40, height: 118, dist: 345 };
  it('shows when the top of the frame reaches the horizon (the owner view, 20 deg down)', () => {
    expect(reachesBeyondPages({ ...base, tilt: 20 })).toBe(true);
    expect(reachesBeyondPages({ ...base, tilt: 20, fov: 50 })).toBe(true);
  });
  it('does not draw while the top of the frame still lands on the loaded pages', () => {
    expect(reachesBeyondPages({ ...base, tilt: 50 })).toBe(false);          // 30 deg down from 118 m: 200 m out
    expect(reachesBeyondPages({ mode: 'walk', tilt: 38, fov: 28, height: 8.6, dist: 0 })).toBe(false);
  });
  it('Walk at its 10 deg floor shows rooftops against the sky', () => {
    expect(reachesBeyondPages({ mode: 'walk', tilt: 10, fov: 28, height: 2.4, dist: 0 })).toBe(true);
  });
  it('a high camera over the valley sees past the valley edge even tilted steeply', () => {
    expect(reachesBeyondPages({ mode: 'explore', tilt: 50, fov: 40, height: 13800, dist: 18000 })).toBe(true);
    expect(reachesBeyondPages({ mode: 'explore', tilt: 70, fov: 40, height: 3000, dist: 3200 })).toBe(false);
  });
});

describe('loading never touches the first frame', () => {
  it('waits for the first frames and builds in short slices', () => {
    expect(FIRST_FRAMES).toBeGreaterThanOrEqual(30);
    expect(BUILD_SLICE_MS).toBeLessThanOrEqual(4);
  });
});

describe('the sticks of the peak tags', () => {
  it('stand on the highest point of the range surface within a kilometre of the named summit', () => {
    const heights = new Int16Array(11 * 11).fill(4000); heights[5 * 11 + 5] = 6900;
    const rings = [{ spacing: 1500, x0: -7500, z0: -7500, cols: 11, rows: 11, heights }];
    const file = { version: 1 as const, peaks: [{ id: 'a', en: 'A', ne: 'ए', ele: 7000, x: 300, z: -300, kind: 'himal' as const }, { id: 'b', en: 'B', ne: 'बी', ele: 5000, x: 99_000, z: 0, kind: 'himal' as const }] };
    standOnSurface(file, rings);
    expect((file.peaks[0] as Peak).surface).toBeGreaterThan(6000);
    expect((file.peaks[0] as Peak).surface).toBeLessThanOrEqual(6900);
    expect((file.peaks[1] as Peak).surface).toBeUndefined(); // beyond the rings: the named elevation stands in
  });
});

describe('the files of the far range', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  interface Files { fetchHeights(): Promise<unknown[]>; fetchPeaks(): Promise<unknown> }
  const sky = () => new SkySystem('https://w.test/');
  const gz = async () => new Response(new Response(encodeRange([]) as BodyInit).body!.pipeThrough(new CompressionStream('gzip'))).arrayBuffer();

  it('asks again for each file, and reads it when the third try works', async () => {
    const heights = await gz(), seen = new Map<string, number>();
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const n = (seen.get(url) ?? 0) + 1;
      seen.set(url, n);
      if (n < 3) throw new TypeError('access control checks');
      return new Response(url.endsWith(RANGE_KEYS.heights) ? heights.slice(0) : '{"peaks":[]}');
    }));
    const files = sky() as unknown as Files;
    const both = Promise.all([files.fetchHeights(), files.fetchPeaks()]);
    await vi.runAllTimersAsync();
    expect(await both).toEqual([[], { peaks: [] }]);
    expect([...seen.values()]).toEqual([3, 3]);
  });

  it('gives the range up as before when a file never comes', async () => {
    vi.useFakeTimers();
    const f = vi.fn(async () => { throw new TypeError('access control checks'); });
    vi.stubGlobal('fetch', f);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const s = sky();
    const done = s.preload();
    await vi.runAllTimersAsync(); await done;
    expect(f).toHaveBeenCalledTimes(2 * TRIES);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(s.fetchedBytes).toBe(0);
  });
});
