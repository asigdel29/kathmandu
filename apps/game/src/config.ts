import type { TileId } from '@ktm/geo';
import { VehicleType } from '@ktm/schema';
import { parseMood, type MoodName } from './paper/moods.ts';
import type { Action } from './modes/pickers.ts';
import { parseRide } from './modes/ride.ts';

/** `follow` is the diorama camera (default), `iso` the same camera at pitch 54; `street` is a debug flag only. */
export type View = 'follow' | 'iso' | 'street';
export interface Config {
  worldBase: string; tile: TileId; spawn?: { x: number; z: number }; view: View; timeOfDay: number; freeze: boolean;
  /** Start already driving a vehicle of this type. */
  vehicle?: VehicleType;
  /** Hold the throttle for a few seconds from ready (scripted checks). */
  autodrive: boolean;
  /** Start facing this hero landmark (manifest slug). */
  hero?: string;
  /** Ambient traffic; off with `traffic=0`. */
  traffic: boolean;
  /** Pedestrians; off with `peds=0`. */
  peds: boolean;
  /** `tile=` was in the URL (otherwise `tile` is the default). */
  tileGiven: boolean;
  /** Debug: accept this mission id at ready and spawn at its start (missions/debug.ts). */
  mission?: string;
  /** `?test`: the paper test card on a printed ground instead of the city (the material check). */
  test: boolean;
  /** `?diag=key`: the key light alone (fill, sky and shadow leak off): the cast-shadow check. */
  diagKey: boolean;
  /** `?mood=day|golden|dusk|night`: hold one light mood instead of following the clock. */
  mood?: MoodName;
  /** `?garage=1` (every type) or `?garage=scooter,bus`: park one vehicle of each in a row ahead of the start (the roster check). */
  garage: VehicleType[];
  /** `?pigeons=0`: no ambient pigeons on the tiers and rooftops (default on). */
  pigeons: boolean;
  /** `?sail=dunga&launch=pashupati` or `?fly=glider&launch=chandragiri`: start afloat or aloft. */
  ride?: Action;
  /** `?exposure=2`: multiply the grade's exposure. A test flag: the look gate (tools/look) uses it to prove a blown-out frame fails. */
  exposureScale?: number;
}

/** The vehicle types a `garage` value names: `1` is all of them; a comma list keeps the valid names. */
export function garageTypes(value: string | null): VehicleType[] {
  if (!value) return [];
  if (value === '1') return [...VehicleType.options];
  return value.split(',').flatMap((v) => { const p = VehicleType.safeParse(v); return p.success ? [p.data] : []; });
}

function parseExposureScale(v: string | null): number | undefined {
  const n = v === null ? NaN : Number(v);
  return Number.isFinite(n) && n > 0 && n <= 8 ? n : undefined;
}

export function readConfig(search: string, worldBase: string): Config {
  const q = new URLSearchParams(search);
  const [hh = '16', mm = '30'] = (q.get('t') ?? '16:30').split(':');
  const view = q.get('view');
  const vehicle = VehicleType.safeParse(q.get('vehicle'));
  const hero = q.get('hero');
  return {
    worldBase,
    tile: (q.get('tile') as TileId | null) ?? 'x14_y17',
    spawn: q.has('x') && q.has('z') ? { x: Number(q.get('x')), z: Number(q.get('z')) } : undefined,
    view: view === 'iso' || view === 'street' ? view : 'follow',
    timeOfDay: Number(hh) + Number(mm) / 60,
    freeze: q.get('freeze') === '1',
    vehicle: vehicle.success ? vehicle.data : undefined,
    autodrive: q.get('autodrive') === '1',
    hero: hero && /^[a-z0-9-]+$/.test(hero) ? hero : undefined,
    traffic: q.get('traffic') !== '0',
    peds: q.get('peds') !== '0',
    tileGiven: q.has('tile'),
    mission: q.get('mission') || undefined,
    test: q.has('test'),
    diagKey: q.get('diag') === 'key',
    mood: parseMood(q.get('mood')),
    garage: garageTypes(q.get('garage')),
    pigeons: q.get('pigeons') !== '0',
    ride: parseRide(search),
    exposureScale: parseExposureScale(q.get('exposure')),
  };
}
