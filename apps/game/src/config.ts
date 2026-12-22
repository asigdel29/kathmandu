import type { TileId } from '@ktm/geo';
import { isVehicleType, VEHICLE_TYPES, type VehicleKind as VehicleType } from '@ktm/schema/vehicle-types';
import type { ActivityId } from './activities/types.ts';
import { parsePlaceRef, type PlaceRef } from './explore/link.ts';
import { parseMood, type MoodName } from './paper/moods.ts';
import type { Action } from './modes/pickers.ts';
import { parseRide } from './modes/ride.ts';
import { parseLocalDate } from './world/kathmanduTime.ts';
import type { LocalDate } from './world/sun.ts';
import { parseWeatherMode, type WeatherMode } from './weather/types.ts';

/** `follow` is the Walk chase camera (default), `iso` the same camera at pitch 54. */
export type View = 'follow' | 'iso';
export interface Config {
  worldBase: string; tile: TileId; spawn?: { x: number; z: number }; view: View; timeOfDay: number; freeze: boolean;
  /** Start already driving a vehicle of this type. */
  vehicle?: VehicleType;
  /** `?activity=taxi|bus|momo|ride|free`: start the Drive activity at ready (with `?vehicle=` or the one it prefers). */
  activity?: ActivityId;
  /** Hold the throttle for a few seconds from ready (scripted checks). */
  autodrive: boolean;
  /** Start facing this hero landmark (manifest slug). */
  hero?: string;
  /** Ambient traffic; off with `traffic=0`. */
  traffic: boolean;
  /** Pedestrians; off with `peds=0`. */
  peds: boolean;
  /** Printed words (shop boards, bus stops, place tags, road names); off with `signs=0` (the frame-time check compares with and without). */
  signs: boolean;
  /** The paper sky, the far range and the peak tags; off with `sky=0` (the frame-time check compares with and without). */
  sky: boolean;
  /** `tile=` was in the URL (otherwise `tile` is the default). */
  tileGiven: boolean;
  /** Debug: accept this mission id at ready and spawn at its start (missions/debug.ts). */
  mission?: string;
  /** `?test`: the paper test card on a printed ground instead of the city (the material check). */
  test: boolean;
  /** `?props`: every street piece and variant on the printed page (the props material check). */
  props: boolean;
  /** `?diag=key`: the key light alone (fill, sky and shadow leak off): the cast-shadow check. */
  diagKey: boolean;
  /** `?mood=day|golden|dusk|night`: hold one light mood instead of following the clock. */
  mood?: MoodName;
  /** `?place=<landmark slug>|<x>,<z>`: open there (a shared link; the camera hash, when present, wins; the saved position does not). */
  place?: PlaceRef;
  /** `?mode=walk|explore`: the camera mode to open in (otherwise Explore, or Walk when the URL names a spawn, vehicle, hero or mission). */
  mode?: 'explore' | 'walk';
  /** `?garage=1` (every type) or `?garage=scooter,bus`: park one vehicle of each in a row ahead of the start (the roster check). */
  garage: VehicleType[];
  /** `?pigeons=0`: no ambient pigeons on the tiers and rooftops (default on). */
  pigeons: boolean;
  /** `?sail=dunga&launch=pashupati` or `?fly=glider&launch=chandragiri`: start afloat or aloft. */
  ride?: Action;
  /** `?t=` was in the URL: the clock starts at that time and plays the day (otherwise it follows Kathmandu's real time). */
  timeGiven: boolean;
  /** `?date=YYYY-MM-DD`: the local day the sun and Tihar are computed for (default: today in Kathmandu). */
  date?: LocalDate;
  /** `?weather=live|clear|overcast|rain|mist` (default live; offline falls back to a default sky). */
  weather?: WeatherMode;
  /** `?clearair=1`: the "Preview clear air" state. */
  clearAir: boolean;
  /** `?tihar=1` shows the Tihar light strings out of season; `?tihar=0` hides them in it. */
  tihar?: boolean;
  /** `?flights=<url>`: play a recorded aircraft response (a fixture) instead of the live feed. */
  flights?: string;
  /** `?exposure=2`: multiply the grade's exposure. A test flag: the look gate (tools/look) uses it to prove a blown-out frame fails. */
  exposureScale?: number;
  /** `?camlag=0`: the Walk camera follows the hero rigidly instead of trailing him (seconds, 0 to 1; unset keeps the paper-spec trail). It never delays the player's own turn, tilt or zoom. */
  cameraLag?: number;
  /** `?camlead=0`: the chase camera does not lead a ride (a share of the lead, 0 to 1; unset keeps the whole lead). Reduced motion sets it to 0. */
  cameraLead?: number;
  /** `?shake=0`: no camera shake on a crash (the motion comfort switch, until the settings card holds it). Reduced motion turns it off too. */
  shake: boolean;
}

/** The vehicle types a `garage` value names: `1` is all of them; a comma list keeps the valid names. */
export function garageTypes(value: string | null): VehicleType[] {
  if (!value) return [];
  if (value === '1') return [...VEHICLE_TYPES];
  return value.split(',').flatMap((v) => (isVehicleType(v) ? [v] : []));
}

/** A number from 0 to 1 of the URL (`camlag`, `camlead`), or undefined for a value that is absent or outside the range. */
function parseCameraLag(v: string | null): number | undefined {
  const n = v === null || v === '' ? NaN : Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : undefined;
}

function parseExposureScale(v: string | null): number | undefined {
  const n = v === null ? NaN : Number(v);
  return Number.isFinite(n) && n > 0 && n <= 8 ? n : undefined;
}

export function readConfig(search: string, worldBase: string): Config {
  const q = new URLSearchParams(search);
  const [hh = '16', mm = '30'] = (q.get('t') ?? '16:30').split(':');
  const view = q.get('view');
  const vehicle = q.get('vehicle');
  const hero = q.get('hero');
  return {
    worldBase,
    tile: (q.get('tile') as TileId | null) ?? 'x14_y17',
    spawn: q.has('x') && q.has('z') ? { x: Number(q.get('x')), z: Number(q.get('z')) } : undefined,
    view: view === 'iso' ? view : 'follow',
    timeOfDay: Number(hh) + Number(mm) / 60,
    freeze: q.get('freeze') === '1',
    vehicle: isVehicleType(vehicle) ? vehicle : undefined,
    activity: (['free', 'bus', 'taxi', 'momo', 'ride'] as const).find((a) => a === q.get('activity')),
    autodrive: q.get('autodrive') === '1',
    hero: hero && /^[a-z0-9-]+$/.test(hero) ? hero : undefined,
    traffic: q.get('traffic') !== '0',
    peds: q.get('peds') !== '0',
    signs: q.get('signs') !== '0',
    sky: q.get('sky') !== '0',
    tileGiven: q.has('tile'),
    mission: q.get('mission') || undefined,
    test: q.has('test'),
    props: q.has('props'),
    diagKey: q.get('diag') === 'key',
    mood: parseMood(q.get('mood')),
    place: parsePlaceRef(q.get('place')),
    mode: q.get('mode') === 'walk' ? 'walk' : q.get('mode') === 'explore' ? 'explore' : undefined,
    garage: garageTypes(q.get('garage')),
    pigeons: q.get('pigeons') !== '0',
    ride: parseRide(search),
    timeGiven: q.has('t'),
    date: parseLocalDate(q.get('date')),
    weather: parseWeatherMode(q.get('weather')),
    clearAir: q.get('clearair') === '1',
    tihar: q.get('tihar') === '1' ? true : q.get('tihar') === '0' ? false : undefined,
    flights: q.get('flights') && /^[\w./-]+$/.test(q.get('flights')!) ? q.get('flights')! : undefined,
    exposureScale: parseExposureScale(q.get('exposure')),
    cameraLag: parseCameraLag(q.get('camlag')),
    cameraLead: parseCameraLag(q.get('camlead')),
    shake: q.get('shake') !== '0',
  };
}
