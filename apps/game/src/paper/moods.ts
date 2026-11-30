/**
 * The four light moods of docs/paper-spec.md (LIGHT line) and the schedule that blends them as the game clock turns.
 * Pure data and maths (no three.js): look.ts applies a blend to the key, fill, sky, shadow tint, lit panes, lamps and
 * the lens, the way the kit's harness H.mixMood does.
 *
 * Directions: the key's elevation comes from the mood. In the game the key is world-fixed (azimuth from the game clock,
 * see `sunAzimuth`); the `az` here is the camera-frame azimuth the test card and the landmark pages use (the light
 * rig turns with their camera, so the key stays 55 deg off its axis, to its left, a little toward the camera).
 */
import type { LensOptions } from './lib/paperkit-3d.js';

export type MoodName = 'day' | 'golden' | 'dusk' | 'night';

export interface Mood {
  /** Key light colour and intensity; azimuth off the camera axis toward its left and elevation, degrees. */
  key: string; ki: number; az: number; elev: number;
  /** Frontal fill (no shadow), from the camera side. */
  fill: string; fi: number;
  /** Hemisphere: sky over ground bounce. */
  sky: string; skyG: string; si: number;
  /** What a shadow lets through: the world's shadow colour, never grey or black. */
  leak: string;
  /** Soft terminator (0.3 by day, 0.42 at night). */
  wrap: number;
  /** Lit panes (printed windows) and the lamp pools (multiplier on the streetlight intensity). */
  glow: number; lamp: number;
  /** Lens and grade keys this mood overrides. */
  post: Partial<LensOptions>;
}

/** Day lens: the kit template's values scaled to metres (hero 1.7 m against the kit's 3.6 units), haze from the spec. */
export const LENS_DAY: Partial<LensOptions> = {
  focusBand: 0.4, ramp: 0.3, maxBlur: 14, nearGain: 1.6, farGain: 1.0, depthWeight: 0.8,
  falloff: 0.1, falloffTint: 0.06,
  // The silhouette depth line is the interim cut edge on every piece that is not yet a printed card.
  edgeLine: 0.55, edgeLineColor: '#8a6a54', edgeLinePx: 1.2,
  ao: 1.1, aoRadius: 0.75, aoBias: 0.04, aoTint: '#6b4524',
  exposure: 0.84, tint: [1.01, 0.99, 0.985], saturation: 0.86, contrast: 1.14, greenDesat: 0.3, shadowTint: '#3a2410', shadowLift: 0.03,
  haze: '#E6D6BC', hazeStart: 22, hazeEnd: 70, hazeAmount: 0.3,
  vignette: 0.06, vignetteColor: '#3a2410',
  grain: 0, chroma: 0, sharpen: 0.3,
};

export const MOODS: Record<MoodName, Mood> = {
  day: {
    key: '#FFE2B8', ki: 3.0, az: 55, elev: 50, fill: '#F3E6D2', fi: 0.9,
    sky: '#FFF1DC', skyG: '#B9A98A', si: 0.4, leak: '#B98753', wrap: 0.3, glow: 0.35, lamp: 0,
    post: { haze: '#E6D6BC', grain: 0, chroma: 0 },
  },
  golden: {
    key: '#FFB873', ki: 3.2, az: 55, elev: 28, fill: '#C9C2D8', fi: 0.8,
    sky: '#FFE4C4', skyG: '#9C8670', si: 0.38, leak: '#A9704E', wrap: 0.3, glow: 0.5, lamp: 0,
    post: { exposure: 0.98, saturation: 0.8, haze: '#C9A48C', grain: 0, chroma: 0 },
  },
  dusk: {
    key: '#D9A0B8', ki: 2.7, az: 55, elev: 18, fill: '#7C72AE', fi: 2.7 * 0.33,
    sky: '#A898C8', skyG: '#5E4C72', si: 0.85, leak: '#9B6E8A', wrap: 0.36, glow: 1.0, lamp: 0.45,
    post: {
      exposure: 0.98, tint: [1.02, 0.975, 1.0], saturation: 0.95, haze: '#A8889A', hazeStart: 18, hazeEnd: 60, hazeAmount: 0.4,
      vignette: 0.1, vignetteColor: '#1a1430', shadowTint: '#1e2050', aoTint: '#4a3658', grain: 0, chroma: 0,
    },
  },
  night: {
    // The spec's moon key 0.18 and navy fill 0.12 are read as relative levels (fill two thirds of the key), set
    // against the night profile of the frame gates; warmth comes from the lit panes and the lamp pools.
    key: '#9FB1D9', ki: 1.3, az: 55, elev: 45, fill: '#3E4E8C', fi: 1.3 * 0.67,
    sky: '#3A50A0', skyG: '#1E2238', si: 0.8, leak: '#2B3556', wrap: 0.42, glow: 1.5, lamp: 1,
    post: {
      exposure: 0.98, tint: [0.98, 0.98, 1.03], saturation: 1.08, haze: '#3A4466', hazeStart: 14, hazeEnd: 50, hazeAmount: 0.75,
      vignette: 0.12, vignetteColor: '#0a0c24', shadowTint: '#141c48', shadowLift: 0.04, aoTint: '#1e2650', grain: 0, chroma: 0,
    },
  },
};

/** Hours at which a blend starts and ends: [from, to, mood a, mood b]. Outside every window the last mood holds. */
const SCHEDULE: readonly [number, number, MoodName, MoodName][] = [
  [5, 6, 'night', 'dusk'],
  [6, 7, 'dusk', 'golden'],
  [7, 8.5, 'golden', 'day'],
  [16, 16.5, 'day', 'golden'],
  [17.5, 18.5, 'golden', 'dusk'],
  [18.5, 19.5, 'dusk', 'night'],
];

const smooth = (x: number) => x * x * (3 - 2 * x);

/** Sunrise and sunset (local hours) the day's schedule is shifted to. */
export interface SunHours { sunrise: number; sunset: number }
/** The schedule above is authored around sunrise 06:30 and sunset 17:45. */
export const REF_SUNRISE = 6.5;
export const REF_SUNSET = 17.75;

/** Move an hour onto the authored schedule: the morning follows sunrise, the afternoon and evening follow sunset. */
export function scheduleHour(hours: number, sun?: SunHours): number {
  const t = ((hours % 24) + 24) % 24;
  if (!sun) return t;
  const shifted = t < 12 ? t - (sun.sunrise - REF_SUNRISE) : t - (sun.sunset - REF_SUNSET);
  return ((shifted % 24) + 24) % 24;
}

/** The mood blend for a time of day (hours): mood a, blended k of the way to mood b. With the day's sun times the windows shift through the year. */
export function moodAt(hours: number, sun?: SunHours): { a: MoodName; b: MoodName; k: number } {
  const t = scheduleHour(hours, sun);
  for (const [from, to, a, b] of SCHEDULE) if (t >= from && t < to) return { a, b, k: smooth((t - from) / (to - from)) };
  const hold: MoodName = t < 5 || t >= 19.5 ? 'night' : t >= 8.5 && t < 16 ? 'day' : t >= 16.5 && t < 17.5 ? 'golden' : 'day';
  return { a: hold, b: hold, k: 0 };
}

/** Unit vector toward the key in the camera frame (camera looks down -z, +x is its right): az toward the left. */
export function keyDirection(azDeg: number, elevDeg: number): [number, number, number] {
  const az = (azDeg * Math.PI) / 180, el = (elevDeg * Math.PI) / 180;
  return [-Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
}

/**
 * The key is world-fixed in the free camera: it sits in the sky where the game clock puts it, so shadows keep their
 * direction while the camera orbits. The sun's arc is rotated toward the west (235 deg, south-west, at noon; the real
 * arc crosses due south) so that the default north-facing view at midday has the key 55 deg to the left of its back,
 * the spec's camera-frame key; it turns 15 deg an hour, so golden hour (16:30) comes from the west, about 90 deg off a
 * north-facing camera. At night the moon takes over: a fixed key in the corner of the sky the midday sun leaves, at
 * its mood's elevation (the sun is below the horizon then, and a key is never lit from under the ground), blended in
 * over dusk (`keyAzimuth`).
 */
export const SUN_NOON_AZIMUTH_DEG = 235;
export const SUN_DEG_PER_HOUR = 15;
export const MOON_AZIMUTH_DEG = 235;

/** Compass azimuth (degrees clockwise from north, [0, 360)) of the key at a game hour. */
export function sunAzimuth(hours: number): number {
  return (((SUN_NOON_AZIMUTH_DEG + (hours - 12) * SUN_DEG_PER_HOUR) % 360) + 360) % 360;
}

/** The key's compass azimuth for a game hour and the night's share of the mood blend (0 day .. 1 night): the sun's by day, the fixed moon's at night, the short way round between. */
export function keyAzimuth(hours: number, night: number): number {
  const sun = sunAzimuth(hours), d = ((((MOON_AZIMUTH_DEG - sun) % 360) + 540) % 360) - 180;
  return (((sun + d * Math.min(1, Math.max(0, night))) % 360) + 360) % 360;
}

/** Unit vector toward the key in world axes (X east, Y up, Z = -north) for a compass azimuth and an elevation. */
export function sunDirection(azDeg: number, elevDeg: number): [number, number, number] {
  const az = (azDeg * Math.PI) / 180, el = (elevDeg * Math.PI) / 180;
  return [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
}

/** A mood name from a URL value (`?mood=`), or undefined. */
export function parseMood(v: string | null | undefined): MoodName | undefined {
  return v === 'day' || v === 'golden' || v === 'dusk' || v === 'night' ? v : undefined;
}
