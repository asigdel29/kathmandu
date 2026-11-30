/**
 * What the Drive, Sail and Fly pickers list, and what choosing a row does, as plain data and one small state machine.
 * The DOM (ui/ModeBar.ts) draws these rows; the game (main.ts) acts on the actions. Pure: no DOM, no three.js.
 */
import type { VehicleType } from '@ktm/schema';
import type { BoatKind } from '../sail/boat.ts';
import type { FlightKind } from '../fly/FlightSession.ts';
import { BOAT_CHOICES, DRIVE_CHOICES, FLY_CHOICES, type Mode } from './modes.ts';
import { GLIDE_LAUNCHES, SAIL_LAUNCHES, formatLaunchDistance, nearestLaunches } from './launches.ts';

export interface XZ { x: number; z: number }
export type PickerMode = 'drive' | 'sail' | 'fly';

export type Action =
  | { kind: 'walk' }
  | { kind: 'drive'; type: VehicleType }
  | { kind: 'sail'; boat: BoatKind; launch: string }
  | { kind: 'fly'; flight: 'pigeon' }
  | { kind: 'fly'; flight: 'glider'; launch: string };

export interface Row { id: string; label: string; sub: string; action: Action }

export function driveRows(): Row[] {
  return DRIVE_CHOICES.map((c) => ({ id: c.type, label: c.label, sub: '', action: { kind: 'drive', type: c.type } }));
}

/** Boat launches nearest the player first, each with its water and distance. */
export function sailRows(from: XZ, boat: BoatKind): Row[] {
  return nearestLaunches(SAIL_LAUNCHES, from).map(({ launch, distance }) => ({
    id: launch.id, label: launch.name, sub: `${launch.water} · ${formatLaunchDistance(distance)}`, action: { kind: 'sail', boat, launch: launch.id },
  }));
}

/** The pigeon (from here), then the hill launches nearest first. */
export function flyRows(from: XZ): Row[] {
  const rows: Row[] = [{ id: 'pigeon', label: FLY_CHOICES[0]!.label, sub: FLY_CHOICES[0]!.detail, action: { kind: 'fly', flight: 'pigeon' } }];
  for (const { launch, distance } of nearestLaunches(GLIDE_LAUNCHES, from)) {
    rows.push({ id: launch.id, label: `Paraglider · ${launch.name}`, sub: formatLaunchDistance(distance), action: { kind: 'fly', flight: 'glider', launch: launch.id } });
  }
  return rows;
}

export function pickerRows(mode: PickerMode, from: XZ, boat: BoatKind = 'dunga'): Row[] {
  return mode === 'drive' ? driveRows() : mode === 'sail' ? sailRows(from, boat) : flyRows(from);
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
