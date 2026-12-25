/**
 * Save and resume.
 *
 * The game writes `{version: 1, x, y, z, heading, timeOfDay, vehicle, savedAt}` to localStorage under
 * `ktm.save.v1` every 5 s and on `visibilitychange`. On load the entry is restored field by field, and explicit
 * URL parameters win:
 * - `reset=1` clears the entry and restores nothing;
 * - `tile`, `x`, `z`, `hero` or `place` keep the saved position (and the vehicle, which lives at that position) unused;
 * - `t` keeps the saved time unused;
 * - `vehicle` keeps the saved vehicle unused.
 * Entries that fail to parse, carry another version or hold malformed fields are ignored and cleared.
 * `controlsSeen` (optional) records that the player has seen the controls (the first-run steps are done); a value that is not
 * `true` counts as unseen. `firstStep` (optional) is the step still to do; without it and `controlsSeen`, the steps start at the first.
 */
import { isVehicleType, type VehicleKind as VehicleType } from '@ktm/schema/vehicle-types';

export const SAVE_KEY = 'ktm.save.v1';
export const SAVE_INTERVAL_MS = 5000;

/** A first-run step (`ui/firstSteps.ts`). */
export type FirstStep = 'move' | 'look' | 'enter';
export interface SaveData {
  version: 1; x: number; y: number; z: number; heading: number; timeOfDay: number; vehicle: VehicleType | null; savedAt: number;
  /** The first-run steps are done (older entries: the first-load controls card was dismissed); they are not shown again (`reset=1` forgets it). */
  controlsSeen?: boolean;
  /** The first-run step still to do, once the first is done. */
  firstStep?: FirstStep;
  /** How long that step has been on show, seconds (the tag goes for good after a limit). */
  stepTime?: number;
  /** The clock was in play mode (a played day or a `?t=` start): its time is restored. A live clock follows Kathmandu's real time and is not saved. */
  playing?: boolean;
  /** Landmark slugs visited (the tour counter); progress, not position, so a link never clears it. Absent in older entries. */
  visited?: string[];
}
export interface SaveStorage { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }
export interface Resume { position?: { x: number; y: number; z: number; heading: number }; timeOfDay?: number; vehicle?: VehicleType; controlsSeen?: boolean; firstStep?: FirstStep; stepTime?: number; visited?: string[] }
export interface VisibilityTarget {
  addEventListener(type: 'visibilitychange', fn: () => void): void;
  removeEventListener(type: 'visibilitychange', fn: () => void): void;
}

const NUMBER_FIELDS = ['x', 'y', 'z', 'heading', 'timeOfDay', 'savedAt'] as const;

export function serialiseSave(d: SaveData): string {
  return JSON.stringify(d);
}

export function parseSave(raw: string | null): SaveData | null {
  if (raw === null) return null;
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return null; }
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  if (o.version !== 1) return null;
  for (const k of NUMBER_FIELDS) if (typeof o[k] !== 'number' || !Number.isFinite(o[k])) return null;
  let vehicle: VehicleType | null = null;
  if (o.vehicle !== null) {
    if (!isVehicleType(o.vehicle)) return null;
    vehicle = o.vehicle;
  }
  const n = o as Record<(typeof NUMBER_FIELDS)[number], number>;
  const visited = Array.isArray(o.visited) && o.visited.every((s) => typeof s === 'string') ? (o.visited as string[]) : undefined;
  return { version: 1, x: n.x, y: n.y, z: n.z, heading: n.heading, timeOfDay: n.timeOfDay, vehicle, savedAt: n.savedAt, ...(o.controlsSeen === true ? { controlsSeen: true } : {}), ...(o.firstStep === 'look' || o.firstStep === 'enter' ? { firstStep: o.firstStep } : {}), ...(typeof o.stepTime === 'number' && o.stepTime > 0 && Number.isFinite(o.stepTime) ? { stepTime: o.stepTime } : {}), ...(o.playing === true ? { playing: true } : {}), ...(visited ? { visited } : {}) };
}

/** Writes the entry; storage errors (quota, private mode) are swallowed. */
export function writeSave(storage: SaveStorage, d: SaveData): void {
  try { storage.setItem(SAVE_KEY, serialiseSave(d)); } catch { /* storage unavailable */ }
}

/**
 * Remembers the first-run step still to do (undefined: all are done). An existing entry keeps its place and time; on a first
 * visit (nothing stored yet) the entry is made from `snapshot()`. Storage errors and a snapshot that is not ready are swallowed.
 */
export function rememberFirstStep(storage: SaveStorage, snapshot: () => SaveData, step: FirstStep | undefined): void {
  let base: SaveData | null = null;
  try { base = parseSave(storage.getItem(SAVE_KEY)); } catch { /* storage unavailable */ }
  if (!base) { try { base = snapshot(); } catch { return; } }
  const { firstStep: _old, stepTime: _time, ...rest } = base;
  writeSave(storage, step ? { ...rest, firstStep: step } : { ...rest, controlsSeen: true });
}

function clear(storage: SaveStorage): void {
  try { storage.removeItem(SAVE_KEY); } catch { /* storage unavailable */ }
}

/** The URL parameters that name a place: with one of them the saved position stays unused. */
const PLACE_PARAMS = ['tile', 'x', 'z', 'hero', 'mission', 'place'];

/**
 * The address for the Reload button. `mode` and `reset=1` go (a reset would clear the save just written). A walker also loses the
 * camera hash (it opens in Explore and wins over the save) and a link's place, and gets `mode=walk` (a saved walker does not
 * start in Walk by itself).
 */
export function reloadUrl(href: string, walking: boolean): string {
  const url = new URL(href);
  url.searchParams.delete('mode');
  url.searchParams.delete('reset');
  if (walking) {
    url.hash = '';
    for (const k of PLACE_PARAMS) url.searchParams.delete(k);
    url.searchParams.set('mode', 'walk');
  }
  return url.href;
}

/** What to restore for this page load, given the stored entry and the URL query string. */
export function loadResume(storage: SaveStorage, search: string): Resume {
  const q = new URLSearchParams(search);
  if (q.get('reset') === '1') { clear(storage); return {}; }
  let raw: string | null;
  try { raw = storage.getItem(SAVE_KEY); } catch { return {}; }
  const save = parseSave(raw);
  if (!save) { if (raw !== null) clear(storage); return {}; }
  const out: Resume = {};
  const explicitPlace = PLACE_PARAMS.some((k) => q.has(k));
  if (!explicitPlace) {
    out.position = { x: save.x, y: save.y, z: save.z, heading: save.heading };
    if (save.vehicle && !q.has('vehicle')) out.vehicle = save.vehicle;
  }
  if (!q.has('t') && save.playing) out.timeOfDay = save.timeOfDay;
  if (save.controlsSeen) out.controlsSeen = true;
  if (save.firstStep) out.firstStep = save.firstStep;
  if (save.stepTime) out.stepTime = save.stepTime;
  if (save.visited) out.visited = save.visited;
  return out;
}

/** Writes `snapshot()` every interval and on each visibility change; returns a stop function. */
export function startAutosave(opts: { storage: SaveStorage; snapshot: () => SaveData; target: VisibilityTarget; intervalMs?: number }): () => void {
  const write = () => {
    let d: SaveData;
    try { d = opts.snapshot(); } catch { return; }
    writeSave(opts.storage, d);
  };
  const id = setInterval(write, opts.intervalMs ?? SAVE_INTERVAL_MS);
  opts.target.addEventListener('visibilitychange', write);
  return () => {
    clearInterval(id);
    opts.target.removeEventListener('visibilitychange', write);
  };
}
