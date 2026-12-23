/**
 * What the Sail and Fly pickers list, and what choosing a row does, as plain data and one small state machine. (Drive's
 * picker, with its activities, is ui/DrivePicker.ts.) The DOM (ui/ModePickers.ts) draws these rows; the game (main.ts)
 * acts on the actions. Pure: no DOM, no three.js.
 */
import type { BoatKind } from '../sail/boat.ts';
import type { FlightKind } from '../fly/FlightSession.ts';
import { BOAT_CHOICES, type Mode } from './modes.ts';
import { GLIDE_LAUNCHES, SAIL_LAUNCHES, formatLaunchDistance, nearestLaunches } from './launches.ts';
import { t } from '../ui/strings.late.ts';

export interface XZ { x: number; z: number }
export type PickerMode = 'sail' | 'fly';

export type Action =
  | { kind: 'walk' }
  | { kind: 'sail'; boat: BoatKind; launch: string }
  | { kind: 'fly'; flight: 'pigeon' }
  | { kind: 'fly'; flight: 'glider'; launch: string };

export interface Row { id: string; label: string; sub: string; action: Action }

/** Boat launches nearest the player first, each with its water and distance. */
export function sailRows(from: XZ, boat: BoatKind): Row[] {
  return nearestLaunches(SAIL_LAUNCHES, from).map(({ launch, distance }) => ({
    id: launch.id, label: launch.name, sub: `${launch.water} · ${formatLaunchDistance(distance)}`, action: { kind: 'sail', boat, launch: launch.id },
  }));
}

/** The pigeon (from here), then the hill launches nearest first. */
export function flyRows(from: XZ): Row[] {
  const rows: Row[] = [{ id: 'pigeon', label: t('fly.pigeon'), sub: t('fly.pigeon.detail'), action: { kind: 'fly', flight: 'pigeon' } }];
  for (const { launch, distance } of nearestLaunches(GLIDE_LAUNCHES, from)) {
    rows.push({ id: launch.id, label: t('fly.glider', { place: launch.name }), sub: formatLaunchDistance(distance), action: { kind: 'fly', flight: 'glider', launch: launch.id } });
  }
  return rows;
}

export function pickerRows(mode: PickerMode, from: XZ, boat: BoatKind = 'dunga'): Row[] {
  return mode === 'sail' ? sailRows(from, boat) : flyRows(from);
}

/** What a key or a pointer press did to the pickers: which one is open now and who opened it (that decides how it moves). */
export interface PickerChange { open: PickerMode | null; via: 'key' | 'pointer'; changed: boolean }

/** At most one picker is open. The same mode again closes it, another mode swaps; choosing a row closes it. */
export class PickerState {
  open: PickerMode | null = null;
  boat: BoatKind = BOAT_CHOICES[0]!.kind;

  toggle(mode: PickerMode, via: 'key' | 'pointer'): PickerChange {
    this.open = this.open === mode ? null : mode;
    return { open: this.open, via, changed: true };
  }
  close(via: 'key' | 'pointer' = 'key'): PickerChange {
    const changed = this.open !== null;
    this.open = null;
    return { open: null, via, changed };
  }
  setBoat(boat: BoatKind): void { this.boat = boat; }
}

export const MODE_LABELS: Record<Mode, string> = { walk: 'Walk', drive: 'Drive', sail: 'Sail', fly: 'Fly' };
