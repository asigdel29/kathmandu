import type { ActivityActor, ActivityTick, ActivityView, MarkerTarget, Toast, WorldPlace } from './types.ts';

/** What every activity run is: ticked by the game, shows a view, pins, people and toasts. */
export interface Run {
  tick(t: ActivityTick): void;
  /** A key or button choice (1, 2). */
  choose(option: number): void;
  view(): ActivityView;
  markers(): MarkerTarget[];
  actors(): ActivityActor[];
}

/** Receives short lines for the HUD (the ActivitySystem drains them). */
export interface ToastSink { push(text: string, detail?: string, tone?: Toast['tone']): void }

export interface XZ { x: number; z: number }
export const dist = (a: XZ, b: XZ): number => Math.hypot(a.x - b.x, a.z - b.z);

/** A pickup or dropoff counts when the vehicle is within `radius` and at or below this speed (m/s): the missions' rule. */
export const STOP_SPEED_MS = 2;
export const arrived = (t: ActivityTick, at: XZ, radius: number): boolean => dist(t, at) <= radius && t.speed <= STOP_SPEED_MS;

/** A place described for the HUD: Latin and Devanagari names and the distance from the vehicle. */
export function describe(p: WorldPlace, from: XZ): { name: string; nameNe?: string; distanceM: number } {
  return { name: p.name, ...(p.nameNe ? { nameNe: p.nameNe } : {}), distanceM: dist(p, from) };
}

/**
 * A seeded pick from the places whose distance from `from` lies in [min, max] (kinds optional); when none fits, the one
 * nearest to the middle of the band, so a sparse area still yields a destination. Undefined only when there are no places.
 */
export function placeInBand(places: readonly WorldPlace[], from: XZ, min: number, max: number, r: () => number, kinds?: readonly WorldPlace['kind'][], skip?: ReadonlySet<string>): WorldPlace | undefined {
  const pool = places.filter((p) => (!kinds || kinds.includes(p.kind)) && !skip?.has(p.id));
  const inBand = pool.filter((p) => { const d = dist(p, from); return d >= min && d <= max; });
  if (inBand.length > 0) return inBand[Math.min(inBand.length - 1, Math.floor(r() * inBand.length))];
  const mid = (min + max) / 2;
  let best: WorldPlace | undefined, bd = Infinity;
  for (const p of pool) { const d = Math.abs(dist(p, from) - mid); if (d < bd && dist(p, from) > 80) { bd = d; best = p; } }
  return best;
}
