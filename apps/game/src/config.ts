import type { TileId } from '@ktm/geo';
import { VehicleType } from '@ktm/schema';
import type { ActivityId } from './activities/types.ts';
import { slowmoFromSearch } from './ui/motion.ts';
import { parseMood, type MoodName } from './paper/moods.ts';

/** `follow` is the diorama camera (default), `iso` the same camera at pitch 54; `street` is a debug flag only. */
export type View = 'follow' | 'iso' | 'street';
export interface Config {
  worldBase: string; tile: TileId; spawn?: { x: number; z: number }; view: View; timeOfDay: number; freeze: boolean;
  /** Start already driving a vehicle of this type. */
  vehicle?: VehicleType;
  /** `?activity=taxi|bus|momo|ride|free`: start the Drive activity at ready (with `?vehicle=` or the one it prefers). */
  activity?: ActivityId;
  /** `?slowmo=5`: every interface transition takes 5 times as long (the review captures). */
  slowmo: number;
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
    activity: (['free', 'bus', 'taxi', 'momo', 'ride'] as const).find((a) => a === q.get('activity')),
    slowmo: slowmoFromSearch(search),
    autodrive: q.get('autodrive') === '1',
    hero: hero && /^[a-z0-9-]+$/.test(hero) ? hero : undefined,
    traffic: q.get('traffic') !== '0',
    peds: q.get('peds') !== '0',
    tileGiven: q.has('tile'),
    mission: q.get('mission') || undefined,
    test: q.has('test'),
    diagKey: q.get('diag') === 'key',
    mood: parseMood(q.get('mood')),
  };
}
