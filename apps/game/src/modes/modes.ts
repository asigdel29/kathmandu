/**
 * The four ways of getting about (Walk, Drive, Sail, Fly) and what each picker offers, as plain data: the names the
 * pickers print and the order they print them in. Pure: the mode bar (ui/ModeBar.ts) draws it, the game acts on it.
 */
import type { VehicleType } from '@ktm/schema';
import type { BoatKind } from '../sail/boat.ts';
import type { FlightKind } from '../fly/FlightSession.ts';

export type Mode = 'walk' | 'drive' | 'sail' | 'fly';

export const MODE_KEYS: Record<'drive' | 'sail' | 'fly', { cap: string; code: string }> = {
  drive: { cap: 'V', code: 'KeyV' },
  sail: { cap: 'B', code: 'KeyB' },
  fly: { cap: 'G', code: 'KeyG' },
};

/** The Drive picker's names, in the order they are listed: the two-wheelers first, then the cars, the buses and the trucks. */
export const DRIVE_CHOICES: readonly { type: VehicleType; label: string }[] = [
  { type: 'scooter', label: 'Scooter' },
  { type: 'motorbike', label: 'Motorbike' },
  { type: 'delivery', label: 'Delivery scooter' },
  { type: 'rickshaw', label: 'Rickshaw' },
  { type: 'taxi', label: 'Taxi' },
  { type: 'tempo', label: 'Safa tempo' },
  { type: 'bolero', label: 'Bolero jeep' },
  { type: 'police', label: 'Police jeep' },
  { type: 'micro', label: 'Microbus' },
  { type: 'localbus', label: 'Local bus' },
  { type: 'bus', label: 'Sajha bus' },
  { type: 'ebus', label: 'Electric bus' },
  { type: 'truck', label: 'Truck' },
  { type: 'tractor', label: 'Tractor and trailer' },
];

export const BOAT_CHOICES: readonly { kind: BoatKind; label: string; detail: string }[] = [
  { kind: 'dunga', label: 'Dunga', detail: 'rowing boat' },
  { kind: 'pedal', label: 'Pedal boat', detail: 'with a swan' },
];

export const FLY_CHOICES: readonly { kind: FlightKind; label: string; detail: string }[] = [
  { kind: 'pigeon', label: 'Pigeon', detail: 'take off from here' },
  { kind: 'glider', label: 'Paraglider', detail: 'from a hill launch' },
];

export function driveLabel(type: VehicleType): string { return DRIVE_CHOICES.find((c) => c.type === type)?.label ?? type; }

/** What the mode bar shows as active, given what the player is doing. */
export function modeOf(s: { driving: boolean; sailing: boolean; flying: boolean }): Mode {
  return s.flying ? 'fly' : s.sailing ? 'sail' : s.driving ? 'drive' : 'walk';
}
