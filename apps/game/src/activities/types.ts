import type { PlaceKind, VehicleType } from '@ktm/schema';
import type { MarkerTarget } from '../missions/MissionSystem.ts';

/**
 * The shapes the Drive activities share: the logic (ActivitySystem and the modules under it), the world rendering
 * (passengers, stops, pins) and the interface (mode bar, picker, HUD) all meet here and nowhere else.
 */

export type Mode = 'walk' | 'drive' | 'sail' | 'fly';
export const MODES: readonly { id: Mode; label: string; labelNe: string; enabled: boolean }[] = [
  { id: 'walk', label: 'Walk', labelNe: 'हिँड्नु', enabled: true },
  { id: 'drive', label: 'Drive', labelNe: 'चलाउनु', enabled: true },
  { id: 'sail', label: 'Sail', labelNe: 'डुङ्गा', enabled: true },
  { id: 'fly', label: 'Fly', labelNe: 'उड्नु', enabled: true },
];

export type ActivityId = 'free' | 'bus' | 'taxi' | 'momo' | 'ride';

export interface ActivityInfo {
  id: ActivityId;
  label: string;
  /** One line under the label in the picker. */
  blurb: string;
  /** The vehicle the picker preselects for this activity (the delivery scooter for momo, a bus for the route). */
  preferred?: VehicleType;
}

export const ACTIVITIES: readonly ActivityInfo[] = [
  { id: 'free', label: 'Free drive', blurb: 'No fares, no clock: just the streets.' },
  { id: 'bus', label: 'Bus route', blurb: 'Stop to stop along a real route.', preferred: 'bus' },
  { id: 'taxi', label: 'Taxi fares', blurb: 'Pick up the people waving, run the meter.', preferred: 'taxi' },
  { id: 'momo', label: 'Momo delivery', blurb: 'Hot momo, six minutes, one address.', preferred: 'delivery' },
  { id: 'ride', label: 'Ride share', blurb: 'Accept a request, drive, get rated.', preferred: 'taxi' },
];

/** Vehicles the Drive picker offers: the whole roster, the two-wheelers first, then the cars, the buses and the trucks. */
export const VEHICLE_CHOICES: readonly { type: VehicleType; label: string }[] = [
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

/** World metres (docs/contracts.md section 1), after the tile-local data of the artifacts has been shifted by the tile origin. */
export interface WorldPlace { id: string; name: string; nameNe?: string; kind: PlaceKind; x: number; z: number }
export interface WorldStop { id: string; name: string; nameNe?: string; x: number; z: number }
export interface WorldRoute {
  id: string; ref?: string; name: string; nameNe?: string; operator?: string; kind: 'sajha' | 'local';
  /** The whole route's stops in driving order. */
  stops: WorldStop[];
  /** The line pieces of the loaded tiles, in driving order (gaps where a tile is not loaded). */
  pieces: [number, number][][];
}

/** What the activities read from the running game each frame. */
export interface ActivityTick {
  /** Simulated seconds since the last tick (0 while frozen). Already 0 on a hidden tab: timers pause there. */
  dt: number;
  /** The driven vehicle's position (world x, z), speed (m/s, absolute) and heading (radians, forward = (sin, cos)). */
  x: number; z: number; speed: number; yaw: number;
  /** Game clock, hours in [0, 24). */
  timeOfDay: number;
}

/** Tipped, paid, handed over: short lines the HUD shows once, in the order they happened. */
export interface Toast {
  id: number;
  /** The words ("Fare paid", "Momo aayo! Dhanyabad!"). */
  text: string;
  /** A second, smaller line (the amount, the rating). */
  detail?: string;
  /** `narrative` toasts may take the paper rise (<= 600 ms) once; `plain` ones follow the interface motion contract. */
  tone: 'plain' | 'narrative';
}

/** A paper person the world should show for an activity, and what they are doing. */
export interface ActivityActor {
  id: string;
  x: number; z: number;
  /** Heading the person faces, radians (forward = (sin, cos)). */
  yaw: number;
  /**
   * `wave`: standing at the kerb with an arm raised, `wait`: standing, `walk`: crossing to the vehicle's door at
   * (toX, toZ) and then gone inside it, `gone`: not shown.
   */
  pose: 'wave' | 'wait' | 'walk' | 'gone';
  toX?: number; toZ?: number;
  /** For `walk`: how far along the walk from (x, z) to (toX, toZ) the person is, 0..1 (the logic owns the timing; the world only draws it). */
  t?: number;
  /** Which of the paper people (FIGURE_KINDS index). */
  variant: number;
}

/** The activity HUD's whole state: the interface only reads this and draws it. Amounts are NPR. */
export type ActivityView =
  | { kind: 'none' }
  | {
      kind: 'taxi';
      /** seek: nobody picked up yet; haggle: the choice is up; ride: the meter runs; paid: "Fare paid" is showing. */
      phase: 'seek' | 'haggle' | 'ride' | 'paid';
      /** The running fare (the meter, or the fixed price once agreed). */
      fare: number;
      /** What has been paid this session, over all rides. */
      total: number;
      rides: number;
      night: boolean;
      meter: boolean;
      /** The passenger's destination, Latin and Devanagari. */
      destination?: { name: string; nameNe?: string; distanceM: number };
      /** Offered during `haggle`: the meter, or this fixed price (1.5x the estimate). */
      offer?: { fixed: number };
      /** `seek`: metres to the nearest waving passenger, if any is in range. */
      nearestM?: number;
      /** No named places are loaded yet, so nobody can ask for a destination. */
      noPlaces?: boolean;
    }
  | {
      kind: 'momo';
      phase: 'pickup' | 'deliver' | 'done';
      /** 1 hot .. 0 cold. */
      heat: number;
      secondsLeft: number;
      restaurant: string;
      destination?: { name: string; nameNe?: string; distanceM: number };
      /** The last delivery's tip, shown with "Momo aayo! Dhanyabad!". */
      tip?: number;
      total: number;
      deliveries: number;
      noPlaces?: boolean;
    }
  | {
      kind: 'bus';
      /** drive: between stops; dwell: at a stop while people board and alight; done: the last stop. */
      phase: 'drive' | 'dwell' | 'done';
      route: { id: string; ref?: string; name: string; nameNe?: string };
      stops: { name: string; nameNe?: string }[];
      /** Index in `stops` of the next stop (the stop we are at while dwelling). */
      next: number;
      onboard: number;
      distanceM: number;
    }
  | {
      kind: 'ride';
      /** request: a request is up (accept or decline); pickup / drive: pins shown; rate: the rating is showing. */
      phase: 'request' | 'pickup' | 'drive' | 'rate';
      pickup?: { name: string; nameNe?: string; distanceM: number };
      drop?: { name: string; nameNe?: string; distanceM: number };
      /** Stars 1..5, after the ride. */
      rating?: number;
      /** Rides in a row rated 4 or more; unlocks nothing. */
      streak: number;
      rides: number;
      noPlaces?: boolean;
    };

export type { MarkerTarget };
