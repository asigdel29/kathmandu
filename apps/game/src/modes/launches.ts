/**
 * Where a boat or a paraglider can start: the ghats and the lake shores for boats, the hill launches for the
 * paraglider. Positions are lon/lat (public geography); a boat's launch snaps to the nearest water the tiles carry, a
 * glider's faces down the slope. Pure functions over plain numbers.
 */
import { lonLatToLocal } from '@ktm/geo';
import type { WaterField, XZ } from '../sail/waterField.ts';
import { distance } from '../ui/strings.ts';

export interface Launch { id: string; name: string; /** Devanagari name for the picker. */ dev: string; lon: number; lat: number; water?: string }

export const SAIL_LAUNCHES: readonly Launch[] = [
  { id: 'pashupati', name: 'Pashupatinath ghat', dev: 'पशुपतिनाथ घाट', lon: 85.3488, lat: 27.7105, water: 'Bagmati' },
  { id: 'tilganga', name: 'Tilganga ghat', dev: 'तिलगंगा घाट', lon: 85.3550, lat: 27.7080, water: 'Bagmati' },
  { id: 'teku', name: 'Teku Dovan', dev: 'टेकु दोभान', lon: 85.3045, lat: 27.6962, water: 'Bagmati' },
  { id: 'tankeshwor', name: 'Tankeshwor', dev: 'टंकेश्वर', lon: 85.3010, lat: 27.7030, water: 'Bishnumati' },
  { id: 'rani-pokhari', name: 'Rani Pokhari', dev: 'रानी पोखरी', lon: 85.3146, lat: 27.7073, water: 'Rani Pokhari' },
  { id: 'taudaha', name: 'Taudaha shore', dev: 'तौदह', lon: 85.2810, lat: 27.6490, water: 'Taudaha' },
];

export const GLIDE_LAUNCHES: readonly Launch[] = [
  { id: 'chandragiri', name: 'Chandragiri', dev: 'चन्द्रागिरि', lon: 85.2021, lat: 27.6717 },
  { id: 'phulchowki', name: 'Phulchowki', dev: 'फुल्चोकी', lon: 85.3935, lat: 27.5895 },
  { id: 'nagarkot', name: 'Nagarkot', dev: 'नगरकोट', lon: 85.5205, lat: 27.7157 },
];

export function launchXZ(l: Pick<Launch, 'lon' | 'lat'>): XZ { return lonLatToLocal(l.lon, l.lat); }

/** The launches nearest to a point first, each with its distance in metres. */
export function nearestLaunches(list: readonly Launch[], from: XZ): { launch: Launch; distance: number }[] {
  return list.map((launch) => { const p = launchXZ(launch); return { launch, distance: Math.hypot(p.x - from.x, p.z - from.z) }; }).sort((a, b) => a.distance - b.distance);
}

/** "840 m" or "3.2 km". */
export function formatLaunchDistance(m: number): string { return distance(m < 999.5 ? Math.round(m / 10) * 10 : m); }

export interface WaterStart { x: number; z: number; y: number; yaw: number }

/**
 * Where a boat starts for a launch: the nearest water within `maxM` of it, a little into the water, facing downstream
 * on a river (its current runs that way) and along the long side of a lake. Undefined when no water is loaded there.
 */
export function waterStart(water: WaterField, at: XZ, maxM = 260): WaterStart | undefined {
  const n = water.nearest(at.x, at.z, maxM);
  if (!n) return undefined;
  const f = water.flowAt(n.x, n.z);
  let yaw: number;
  if (Math.hypot(f.x, f.z) > 0.05) yaw = Math.atan2(f.x, f.z);
  else { const a = water.axisAt(n.x, n.z).axis; yaw = Math.atan2(a.x, a.z); }
  return { x: n.x, z: n.z, y: n.y, yaw };
}

/** Heading that faces down a slope (the glider's launch run): forward = (sin yaw, cos yaw) along minus the gradient. */
export function downhillYaw(grad: XZ, fallback = 0): number {
  return Math.hypot(grad.x, grad.z) < 1e-6 ? fallback : Math.atan2(-grad.x + 0, -grad.z + 0);
}
