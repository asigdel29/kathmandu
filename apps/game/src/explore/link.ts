import type { Stop } from './landmarks.ts';

/** The weather presets the link carries (the world's weather system reads the same names). */
export const WEATHERS = ['clear', 'overcast', 'rain', 'mist'] as const;
export type WeatherName = (typeof WEATHERS)[number];

/** `?place=` names a landmark by slug (`boudhanath`) or a point by world metres (`-5731,-1801`). */
export type PlaceRef = { slug: string } | { x: number; z: number };

/** A place named by a landmark within this distance is written as the landmark, else as coordinates, m. */
export const NEAR_LANDMARK_M = 120;
/** Landmarks have no spawn of their own: the player starts this far south of the anchor, as with `?hero=`. */
export const LANDMARK_SPAWN_OFFSET_M = 60;

export function parseWeather(v: string | null | undefined): WeatherName | undefined {
  return (WEATHERS as readonly string[]).includes(v ?? '') ? (v as WeatherName) : undefined;
}

export function parsePlaceRef(v: string | null | undefined): PlaceRef | undefined {
  if (!v) return undefined;
  if (/^[a-z0-9-]+$/.test(v)) return { slug: v };
  const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(v);
  return m ? { x: Number(m[1]), z: Number(m[2]) } : undefined;
}

/** HH:MM on the 24 h game clock, as `?t=` reads it. */
export function formatTimeParam(hours: number): string {
  const mins = Math.round((((hours % 24) + 24) % 24) * 60) % (24 * 60);
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

export function parseTimeParam(v: string | null | undefined): number | undefined {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v ?? '');
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return undefined;
  return Number(m[1]) + Number(m[2]) / 60;
}

/** The `place` value for a world point: the nearest landmark within NEAR_LANDMARK_M, else the point. */
export function placeParamFor(x: number, z: number, stops: readonly Stop[], near = NEAR_LANDMARK_M): string {
  let best: Stop | undefined, bestD = near;
  for (const s of stops) { const d = Math.hypot(s.x - x, s.z - z); if (d <= bestD) { best = s; bestD = d; } }
  return best ? best.slug : `${Math.round(x)},${Math.round(z)}`;
}

/** A place reference as a world point, and the tile to centre the start on; undefined when the slug is unknown. */
export function resolvePlace(ref: PlaceRef | undefined, stops: readonly Stop[]): { x: number; z: number; tile?: string; slug?: string } | undefined {
  if (!ref) return undefined;
  if ('slug' in ref) {
    const s = stops.find((l) => l.slug === ref.slug);
    return s ? { x: s.x, z: s.z + LANDMARK_SPAWN_OFFSET_M, tile: s.tile, slug: s.slug } : undefined;
  }
  return { x: ref.x, z: ref.z };
}

export interface LinkState { x: number; z: number; timeOfDay: number; weather: WeatherName }

/** Parameters the link replaces: the place and the clock and weather. Other flags (`traffic=0`, `mood=`) survive. */
const OWNED = ['place', 't', 'weather', 'x', 'z', 'tile', 'hero', 'mission', 'reset', 'test'];

/** The query string (with the leading `?`) that reopens the game at this place, time and weather. */
export function buildLinkQuery(currentSearch: string, state: LinkState, stops: readonly Stop[]): string {
  const q = new URLSearchParams(currentSearch);
  for (const k of OWNED) q.delete(k);
  q.set('place', placeParamFor(state.x, state.z, stops));
  q.set('t', formatTimeParam(state.timeOfDay));
  q.set('weather', state.weather);
  // the link reads the way it is written: place, t, weather first
  const rest = [...q].filter(([k]) => !['place', 't', 'weather'].includes(k));
  const head = new URLSearchParams([['place', q.get('place')!], ['t', q.get('t')!], ['weather', q.get('weather')!]]);
  for (const [k, v] of rest) head.append(k, v);
  return `?${head.toString().replace(/%2C/g, ',').replace(/%3A/g, ':')}`;
}
