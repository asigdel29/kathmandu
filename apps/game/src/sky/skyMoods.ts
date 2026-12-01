/**
 * The colours of the paper sky and of the range per mood (docs/paper-spec.md, SKY and RANGE). Pure data and maths, no
 * three.js. Every colour here is a DISPLAY colour (what the player sees); `linear` turns one into the value the
 * backdrop's shaders write, which the grade then sends straight to the screen unchanged (the backdrop skips the film
 * grade, so a hex chosen here is the hex on the screen).
 */
import type { MoodName } from '../paper/moods.ts';

export type RGB = readonly [number, number, number];

export interface SkyPalette {
  /** The printed sky card, top to bottom: overhead, mid-sky, and the band at the horizon. */
  zenith: string; mid: string; horizon: string;
  /** The paper haze that joins the far range and the sky (the spec's haze per mood). */
  haze: string;
  /** The cool tint the far bands drift toward (aerial perspective, a value step lighter and cooler each band). */
  cool: string;
  /** Light on the range: the world's ambient and key, linear multipliers on the card colours. */
  amb: RGB; key: RGB;
  /** The paper sun's face and its pale halo, the moon, the colour of a cut edge on the range. */
  sun: string; sunHalo: string; moon: string; edge: string;
  /** Cut-paper clouds: lit top, shaded underside. */
  cloud: string; cloudShade: string;
}

export const SKY: Record<MoodName, SkyPalette> = {
  day: {
    zenith: '#9DB8CB', mid: '#C7D4D3', horizon: '#E6D8BE', haze: '#E6D6BC', cool: '#BCC9D6',
    amb: [0.64, 0.62, 0.62], key: [0.55, 0.47, 0.36],
    sun: '#FFE9B5', sunHalo: '#F6E8CC', moon: '#EFE7CE', edge: '#3B2A1F',
    cloud: '#F4EDE0', cloudShade: '#C9CBD0',
  },
  golden: {
    zenith: '#A9AFC7', mid: '#E4C4AE', horizon: '#EDB48A', haze: '#C9A48C', cool: '#BCA3B0',
    amb: [0.50, 0.44, 0.48], key: [0.82, 0.54, 0.32],
    sun: '#FFC98A', sunHalo: '#F6CFA6', moon: '#EFE7CE', edge: '#3B2A1F',
    cloud: '#F6D2B4', cloudShade: '#B79AA6',
  },
  dusk: {
    zenith: '#57548C', mid: '#9A88BC', horizon: '#D2A2AE', haze: '#A8889A', cool: '#8C84AC',
    amb: [0.40, 0.38, 0.54], key: [0.46, 0.30, 0.36],
    sun: '#F0B3A0', sunHalo: '#C9A4BC', moon: '#EFE7CE', edge: '#2A2036',
    cloud: '#C3A4C0', cloudShade: '#7C6C9A',
  },
  night: {
    zenith: '#10163A', mid: '#1D2859', horizon: '#36416E', haze: '#3A4466', cool: '#2B3560',
    amb: [0.20, 0.23, 0.40], key: [0.14, 0.18, 0.30],
    sun: '#F0B3A0', sunHalo: '#C9A4BC', moon: '#EFE7CE', edge: '#0F1430',
    cloud: '#4A5784', cloudShade: '#2C3562',
  },
};

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** A `#rrggbb` colour as display values 0..1. */
export function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
/** The linear value of a display colour. */
export const linear = (rgb: RGB): [number, number, number] => [srgbToLinear(rgb[0]), srgbToLinear(rgb[1]), srgbToLinear(rgb[2])];
/** Display colours blended (in display space, where the eye is even). */
export const mixRgb = (a: RGB, b: RGB, k: number): [number, number, number] => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** What the shaders take: every colour as display RGB, blended between two moods. */
export interface ResolvedSky {
  zenith: RGB; mid: RGB; horizon: RGB; haze: RGB; cool: RGB; sun: RGB; sunHalo: RGB; moon: RGB; edge: RGB; cloud: RGB; cloudShade: RGB;
  amb: RGB; key: RGB;
}

export function resolveSky(a: MoodName, b: MoodName = a, k = 0): ResolvedSky {
  const A = SKY[a], B = SKY[b];
  const col = (f: (p: SkyPalette) => string) => mixRgb(hexRgb(f(A)), hexRgb(f(B)), k);
  const mult = (x: RGB, y: RGB): RGB => mixRgb(x, y, k);
  return {
    zenith: col((p) => p.zenith), mid: col((p) => p.mid), horizon: col((p) => p.horizon), haze: col((p) => p.haze), cool: col((p) => p.cool),
    sun: col((p) => p.sun), sunHalo: col((p) => p.sunHalo), moon: col((p) => p.moon), edge: col((p) => p.edge),
    cloud: col((p) => p.cloud), cloudShade: col((p) => p.cloudShade),
    amb: mult(A.amb, B.amb), key: mult(A.key, B.key),
  };
}

// ---- the card colours of the range -------------------------------------------------------------------------------

/** Elevation stops (m above sea level, display colour): valley page, farmland, moss, forest, dry scrub, kraft rock, grey card. */
const STOPS: readonly [number, string][] = [
  [1300, '#D6C8A4'], [1500, '#C6BA8E'], [1800, '#7F8E58'], [2400, '#6E7E4C'], [3000, '#8E9560'], [3700, '#A39A72'], [4400, '#A58F78'], [5000, '#9E978F'],
];
export const LAYER_STOPS = STOPS.map(([e, h]) => [e, hexRgb(h)] as const);
/** The paper white of the snow (cream, never white) and its shaded step. */
export const SNOW_TOP = '#F6F1E6';
const COOL_NORTH = hexRgb('#8F9AB0');

/** The linear colour of a card top at an elevation: stepped lighter going up, a touch lighter on alternate layers so neighbours read as separate cards. */
export function layerColor(elevation: number, north: number, parity: number): [number, number, number] {
  let rgb: RGB = LAYER_STOPS[LAYER_STOPS.length - 1]![1];
  for (let i = 0; i + 1 < LAYER_STOPS.length; i++) {
    const [e0, c0] = LAYER_STOPS[i]!, [e1, c1] = LAYER_STOPS[i + 1]!;
    if (elevation < e1) { rgb = mixRgb(c0, c1, Math.max(0, Math.min(1, (elevation - e0) / (e1 - e0)))); break; }
  }
  // alternate layers are told apart in the shader, by how big a layer is on the screen (a thin layer would only stripe)
  void parity;
  const lift = 1 + 0.12 * Math.max(0, Math.min(1, (elevation - 1300) / 4500)) + 0.007;
  const shaded = mixRgb(rgb, COOL_NORTH, Math.max(0, north) * 0.08);
  return linear([Math.min(1, shaded[0] * lift), Math.min(1, shaded[1] * lift), Math.min(1, shaded[2] * lift)]);
}

/** The snow card: cream, never white. */
export function snowColor(_elevation: number, _parity: number): [number, number, number] {
  const c = hexRgb(SNOW_TOP);
  const k = 1;
  return linear([c[0] * k, c[1] * k, c[2] * k]);
}

// ---- when the backdrop is needed --------------------------------------------------------------------------------

/** The camera tilts below this (degrees below the horizon) and the far range may show. */
export const RANGE_TILT_DEG = 40;
/** A camera above this altitude (m) sees the rim and the range over the valley whatever its tilt. */
export const RANGE_ALTITUDE_M = 3000;

/** Does a view need the sky and the far range? Tilt low enough for the horizon band, or high enough to look over the rim. */
export function needsBackdrop(tiltDeg: number, altitudeM: number): boolean {
  return tiltDeg <= RANGE_TILT_DEG || altitudeM >= RANGE_ALTITUDE_M;
}

/**
 * Does the frame's top edge reach above the end of the page? The top ray's angle below the horizon is tilt minus half
 * the lens; while it is steeper than this it lands on ground the valley pages cover and the backdrop is skipped.
 */
export function topRayDeg(tiltDeg: number, fovDeg: number): number { return tiltDeg - fovDeg / 2; }

/** The paper moon rides this high (degrees) so it shows at a low tilt; its light still comes from the mood's key elevation. */
export const MOON_DISC_ELEV_DEG = 16;

/**
 * The far ranges are stood up a little taller than true, as a paper model would be (toy scale, and the skyline has to
 * read from 100 km): heights above the valley datum grow by up to `RANGE_EXAGGERATION` between 25 and 90 km from the
 * valley. The shader and the peak tags use this same function, so a stick always stands on its summit.
 */
export const RANGE_EXAGGERATION = 0.7;
export function rangeExaggeration(distanceM: number): number {
  const t = Math.max(0, Math.min(1, (distanceM - 25_000) / (90_000 - 25_000)));
  return 1 + RANGE_EXAGGERATION * t * t * (3 - 2 * t);
}
