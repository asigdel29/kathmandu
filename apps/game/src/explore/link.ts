/**
 * The shared link: where the camera stands, what time it is and which sky. It is written as
 * `?place=<landmark|x,z>&t=HH:MM&weather=<preset>` followed by the camera's own hash (`#x,z,distance,tilt,heading`, the
 * one the map camera keeps in the address bar); the game reads it back through `readConfig` (`place`, `t`, `weather`)
 * and `parseHash`. The query names the place for people and survives a hash that was cut off; the hash gives the exact view.
 */
import type { View } from '../camera/view.ts';
import { formatHash } from '../camera/view.ts';
import { PRESETS } from '../weather/presets.ts';
import type { PresetName, WeatherMode, WeatherState } from '../weather/types.ts';
import type { Stop } from './landmarks.ts';

/** `?place=` names a landmark by slug (`boudhanath`) or a point by world metres (`-5731,-1801`). */
export type PlaceRef = { slug: string } | { x: number; z: number };

/** A place named by a landmark within this distance is written as the landmark, else as coordinates, m. */
export const NEAR_LANDMARK_M = 120;
/** Landmarks have no spawn of their own: a walker starts this far south of the anchor, as with `?hero=`. */
export const LANDMARK_SPAWN_OFFSET_M = 60;
/** How the map camera frames a landmark or a point it is sent to by a link. */
export const PLACE_VIEW = { landmark: { dist: 220, tilt: 46 }, point: { dist: 320, tilt: 46 } } as const;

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

/**
 * The preset sky closest to a live reading, so a link made under Live weather shows the sky the sharer saw (rain, mist,
 * cloud, clear) rather than whatever the recipient's own feed says.
 */
export function presetFor(s: WeatherState): PresetName {
  if (s.precipMm >= 0.2) return 'rain';
  let best: PresetName = 'clear', bestD = Infinity;
  for (const name of ['clear', 'overcast', 'mist'] as const) {
    const p = PRESETS[name];
    const d = ((s.cloud - p.cloud) / 100) ** 2 + ((Math.log10(s.visibilityM + 1) - Math.log10(p.visibilityM + 1)) / 1.5) ** 2;
    if (d < bestD) { bestD = d; best = name; }
  }
  return best;
}

/** The `place` value for a world point: the nearest landmark within NEAR_LANDMARK_M, else the point. */
export function placeParamFor(x: number, z: number, stops: readonly Pick<Stop, 'slug' | 'x' | 'z'>[], near = NEAR_LANDMARK_M): string {
  let best: string | undefined, bestD = near;
  for (const s of stops) { const d = Math.hypot(s.x - x, s.z - z); if (d <= bestD) { best = s.slug; bestD = d; } }
  return best ?? `${Math.round(x)},${Math.round(z)}`;
}

/** A place reference as a world point (a landmark's anchor); undefined when the slug is unknown. */
export function resolvePlace(ref: PlaceRef | undefined, stops: readonly Stop[]): { x: number; z: number; tile?: string; slug?: string } | undefined {
  if (!ref) return undefined;
  if ('slug' in ref) {
    const s = stops.find((l) => l.slug === ref.slug);
    return s ? { x: s.x, z: s.z, tile: s.tile, slug: s.slug } : undefined;
  }
  return { x: ref.x, z: ref.z };
}

/** The map-camera view a link without a hash opens on: the landmark (or point) from the south, tilted into the lens' range. */
export function placeView(p: { x: number; z: number; slug?: string }): View {
  const f = p.slug ? PLACE_VIEW.landmark : PLACE_VIEW.point;
  return { x: p.x, z: p.z, dist: f.dist, tilt: f.tilt, heading: 0 };
}

/** Where a walker who opens a link into Walk stands: a landmark's neighbourhood, 60 m south of its anchor. */
export function walkSpawn(p: { x: number; z: number; slug?: string }): { x: number; z: number } {
  return p.slug ? { x: p.x, z: p.z + LANDMARK_SPAWN_OFFSET_M } : { x: p.x, z: p.z };
}

export interface LinkState { view: View; timeOfDay: number; weather: WeatherMode }

/** Parameters the link replaces: the place, the clock, the weather and the old ways to name a spot. Other flags (`traffic=0`, `mood=`) survive. */
const OWNED = ['place', 't', 'weather', 'x', 'z', 'tile', 'hero', 'mission', 'reset', 'test', 'mode'];

/** The query string (with the leading `?`) that reopens the game at this place, time and weather: place, t, weather first. */
export function buildLinkQuery(currentSearch: string, state: { x: number; z: number; timeOfDay: number; weather: WeatherMode }, stops: readonly Pick<Stop, 'slug' | 'x' | 'z'>[]): string {
  const q = new URLSearchParams(currentSearch);
  for (const k of OWNED) q.delete(k);
  const head = new URLSearchParams([['place', placeParamFor(state.x, state.z, stops)], ['t', formatTimeParam(state.timeOfDay)], ['weather', state.weather]]);
  for (const [k, v] of q) head.append(k, v);
  return `?${head.toString().replace(/%2C/g, ',').replace(/%3A/g, ':')}`;
}

/** The whole link: `base` (origin and path), the query and the camera's hash. */
export function buildLinkUrl(base: string, currentSearch: string, state: LinkState, stops: readonly Pick<Stop, 'slug' | 'x' | 'z'>[]): string {
  return `${base}${buildLinkQuery(currentSearch, { x: state.view.x, z: state.view.z, timeOfDay: state.timeOfDay, weather: state.weather }, stops)}${formatHash(state.view)}`;
}
