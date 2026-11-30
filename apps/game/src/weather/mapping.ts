/**
 * Weather and air onto the paper world: pure numbers the look, the life and the sway read. Nothing here paints the
 * frame; rain and mist are paper pieces, and the lens haze is the paper lens's own far falloff.
 */
import type { WeatherState } from './types.ts';

export interface WeatherLook {
  /** Multiplies the key's intensity: cloud softens it. */
  keyScale: number;
  /** Multiplies the frontal fill: cloud lifts it. */
  fillBoost: number;
  /** Multiplies the lens exposure: a wet page is a step darker. */
  exposureScale: number;
  /** Multiplies the lens haze amount, against the clear-day baseline of the mood. */
  hazeScale: number;
  /** Multiplies how far the haze starts and ends: hazy air starts nearer (1 = crisp far layers). */
  hazeRangeScale: number;
  /** The pale colour the haze moves toward, and how far (0 leaves the mood's haze colour alone). */
  hazeTint: string;
  hazeTintMix: number;
  /** 0-1 amounts of the paper rain and the paper mist sails. */
  rain: number;
  mist: number;
  /** Multiplies flag and laundry sway (still subtle). */
  windScale: number;
  tempC: number;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** PM2.5 (ug/m3) to a 0-1 haze: 0 at 8 or less, about 0.25 at 35, 0.6 at 100, 1 at 250 or more. */
const PM_STOPS: readonly [number, number][] = [[8, 0], [35, 0.25], [100, 0.6], [250, 1]];
export function hazeFromPm25(pm25: number): number {
  if (!Number.isFinite(pm25)) return 0;
  if (pm25 <= PM_STOPS[0]![0]) return 0;
  for (let i = 1; i < PM_STOPS.length; i++) {
    const [x0, y0] = PM_STOPS[i - 1]!, [x1, y1] = PM_STOPS[i]!;
    if (pm25 <= x1) return lerp(y0, y1, (pm25 - x0) / (x1 - x0));
  }
  return 1;
}

/** Visibility (m) to a 0-1 haze: 0 at 30 km or more, 1 at 500 m or less. */
export function hazeFromVisibility(visM: number): number {
  if (!Number.isFinite(visM)) return 0;
  return clamp01((30000 - visM) / (30000 - 500));
}

const RAIN_CODES = (c: number) => (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || (c >= 95 && c <= 99);
const FOG_CODES = (c: number) => c === 45 || c === 48;

export const PRISTINE = { pm25: 5, visibilityM: 60000 } as const;
export const HAZE_TINT_DUST = '#EAD3AA';
export const HAZE_TINT_MIST = '#DCE2E2';

export function lookFor(state: WeatherState, opts: { clearAir?: boolean } = {}): WeatherLook {
  const pm25 = opts.clearAir ? PRISTINE.pm25 : state.pm25;
  const vis = opts.clearAir ? PRISTINE.visibilityM : state.visibilityM;
  const cloud = clamp01(state.cloud / 100);
  const wet = clamp01((state.precipMm - 0.1) / (2.5 - 0.1));
  const rain = state.precipMm > 0.05 && RAIN_CODES(state.code) ? Math.max(0.25, clamp01(state.precipMm / 3)) : 0;
  const mist = opts.clearAir ? 0 : Math.max(clamp01((3000 - vis) / 2500), FOG_CODES(state.code) ? 0.8 : 0);
  const dust = hazeFromPm25(pm25), seen = hazeFromVisibility(vis);
  const haze = Math.max(dust, seen);
  const misty = seen > dust;
  return {
    keyScale: lerp(1, 0.55, cloud),
    fillBoost: lerp(1, 1.4, cloud),
    exposureScale: lerp(1, 0.9, wet),
    hazeScale: lerp(0.35, 2.2, haze),
    hazeRangeScale: lerp(1, 0.55, haze),
    hazeTint: misty ? HAZE_TINT_MIST : HAZE_TINT_DUST,
    hazeTintMix: haze,
    rain,
    mist,
    windScale: 0.35 + clamp01(state.windKmh / 30) * 1.15,
    tempC: state.tempC,
  };
}

/**
 * The lens haze of the mood, moved by the weather. `dayness` is 1 by day and 0 at night: the night's navy haze keeps
 * its weight and colour, the day's follows the air. The colour moves only part of the way toward the pale tint (a
 * paper-pale far layer, never a colour wash over the frame).
 */
export function adjustHaze(base: { amount: number; start: number; end: number }, look: WeatherLook, dayness: number): { amount: number; start: number; end: number; tintMix: number } {
  const d = clamp01(dayness);
  const range = lerp(1, look.hazeRangeScale, d);
  return {
    amount: Math.min(0.95, base.amount * lerp(1, look.hazeScale, d)),
    start: base.start * range,
    end: base.end * range,
    tintMix: look.hazeTintMix * d * 0.6,
  };
}
